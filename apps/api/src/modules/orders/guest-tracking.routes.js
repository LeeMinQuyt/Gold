const rateLimit = require("express-rate-limit");

const lookupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false });
const { confirmReceivedOrder } = require('./delivery-lifecycle');

module.exports = function registerGuestTrackingRoutes({ app, pool, fail }) {
  app.post("/api/orders/lookup", lookupLimiter, async (req, res) => {
    const code = typeof req.body.orderCode === "string" ? req.body.orderCode.trim().toUpperCase() : "";
    const phone = typeof req.body.phone === "string" ? req.body.phone.replace(/\s/g, "") : "";
    if (!/^YM[A-Z0-9]{8,24}$/.test(code) || !/^[0-9+]{9,15}$/.test(phone)) {
      return fail(res, 400, "INVALID_LOOKUP", "Vui lòng nhập mã đơn và số điện thoại hợp lệ.");
    }
    const [[order]] = await pool.execute(
      `SELECT id, order_code AS orderCode, status, payment_status AS paymentStatus,
       payment_method AS paymentMethod, total_amount AS total, created_at AS createdAt,
       delivered_at AS deliveredAt, completed_at AS completedAt, completion_source AS completionSource
       FROM orders WHERE order_code = ? AND REPLACE(recipient_phone, ' ', '') = ? AND source_channel = 'WEB' LIMIT 1`,
      [code, phone]
    );
    if (!order) return fail(res, 404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng với thông tin đã nhập.");
    const [items] = await pool.execute(
      `SELECT oi.product_name_snapshot AS name, oi.variant_name_snapshot AS variantName,
       oi.quantity, oi.line_total AS lineTotal,
       (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = v.product_id
        ORDER BY pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS image
       FROM order_items oi LEFT JOIN product_variants v ON v.id = oi.variant_id
       WHERE oi.order_id = ? ORDER BY oi.id`, [order.id]
    );
    res.set("Cache-Control", "no-store").json({ order: {
      orderCode: order.orderCode, status: order.status, paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod, total: Number(order.total), createdAt: order.createdAt,
      deliveredAt: order.deliveredAt, completedAt: order.completedAt, completionSource: order.completionSource
    }, items: items.map(item => ({ ...item, lineTotal: Number(item.lineTotal) })) });
  });
  app.post('/api/orders/lookup/confirm-received', lookupLimiter, async (req, res) => {
    const code = typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim().toUpperCase() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.replace(/\s/g, '') : '';
    if (!/^YM[A-Z0-9]{8,24}$/.test(code) || !/^[0-9+]{9,15}$/.test(phone)) return fail(res, 400, 'INVALID_LOOKUP', 'Mã đơn hoặc số điện thoại không hợp lệ.');
    const result = await confirmReceivedOrder(pool, { code, phone });
    if (result.error === 'ORDER_NOT_FOUND') return fail(res, 404, result.error, 'Không tìm thấy đơn hàng.');
    if (result.error) return fail(res, 409, result.error, 'Đơn chưa được ghi nhận đã giao hoặc đã hoàn tất.');
    res.json(result);
  });
};
