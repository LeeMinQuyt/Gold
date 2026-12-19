module.exports = function registerOrdersRoutes(ctx) {
  const { confirmReceivedOrder } = require('./delivery-lifecycle');
  const { app, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, cookieHeader, part, setSessionCookie, secure, maxAge, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, token, tlv, length, crc16Ccitt, crc, asciiName, makeTransferContent, code, name, makeVietQrPayload, beneficiary, merchant, payload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, durationDays, expiresAt, requireCustomer, getOrCreateCart, guestToken, connection, customerCartId, guestCartId, cartId, quantity, readCart, normalized, shippingFees, createOrderCode, datePart, checkoutOrderResponse, payment, expirePendingBankTransfers, pool } = ctx;

  app.get("/api/orders/mine/:id", requireCustomer, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_ORDER", "Đơn hàng không hợp lệ.");
    const [rows] = await pool.execute(
      `SELECT id, order_code AS orderCode, status, payment_status AS paymentStatus, payment_method AS paymentMethod,
        recipient_name AS recipientName, recipient_phone AS recipientPhone, shipping_address_line AS address,
        shipping_province AS province, subtotal_amount AS subtotal, shipping_amount AS shipping,
        total_amount AS total, payment_expires_at AS paymentExpiresAt, delivered_at AS deliveredAt,
        completed_at AS completedAt, completion_source AS completionSource, created_at AS createdAt
       FROM orders WHERE id = ? AND customer_id = ? LIMIT 1`,
      [id, req.customer.id]
    );
    if (!rows[0]) return fail(res, 404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
    const [items] = await pool.execute(
      `SELECT oi.sku_snapshot AS sku, oi.product_name_snapshot AS name, oi.variant_name_snapshot AS variantName,
        oi.unit_price AS unitPrice, oi.quantity, oi.line_total AS lineTotal,
        (SELECT pi.image_url FROM product_images pi JOIN product_variants v ON v.product_id = pi.product_id
         WHERE v.id = oi.variant_id ORDER BY pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS image
       FROM order_items oi WHERE oi.order_id = ? ORDER BY oi.id`,
      [id]
    );
    const payment = await checkoutOrderResponse(id);
    res.json({ order: { ...rows[0], subtotal: Number(rows[0].subtotal), shipping: Number(rows[0].shipping), total: Number(rows[0].total) }, items, payment: payment?.payment || null });
  });
  
  app.post("/api/orders/mine/:id/cancel", requireCustomer, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_ORDER", "Đơn hàng không hợp lệ.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [orders] = await connection.execute(
        "SELECT id, status, payment_status AS paymentStatus, payment_method AS paymentMethod, inventory_reserved AS inventoryReserved FROM orders WHERE id = ? AND customer_id = ? FOR UPDATE",
        [id, req.customer.id]
      );
      const order = orders[0];
      if (!order) {
        await connection.rollback();
        return fail(res, 404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
      }
      if (order.status !== "PENDING" || order.paymentStatus === "PAID") {
        await connection.rollback();
        return fail(res, 409, "ORDER_CANNOT_BE_CANCELLED", "Đơn hàng này không còn ở trạng thái có thể hủy trực tuyến.");
      }
      const [items] = await connection.execute("SELECT variant_id, quantity FROM order_items WHERE order_id = ? FOR UPDATE", [id]);
      for (const item of items) {
        if (!item.variant_id) continue;
        if (order.inventoryReserved) {
          await connection.execute("UPDATE product_variants SET reserved_quantity = GREATEST(reserved_quantity - ?, 0) WHERE id = ?", [item.quantity, item.variant_id]);
        } else if (order.paymentMethod === "COD") {
          await connection.execute("UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?", [item.quantity, item.variant_id]);
        }
      }
      await connection.execute(
        "UPDATE orders SET status = 'CANCELLED', payment_status = IF(payment_status = 'UNPAID', 'UNPAID', 'FAILED'), inventory_reserved = FALSE WHERE id = ?",
        [id]
      );
      await connection.execute("UPDATE payments SET status = 'FAILED' WHERE order_id = ? AND status = 'PENDING'", [id]);
      await connection.execute(
        "INSERT INTO order_status_history (order_id, previous_status, new_status, note) VALUES (?, 'PENDING', 'CANCELLED', 'Khách hàng hủy đơn trên website')",
        [id]
      );
      await connection.commit();
      res.json({ ok: true, status: "CANCELLED" });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });
  app.post('/api/orders/mine/:id/confirm-received', requireCustomer, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, 'INVALID_ORDER', 'Đơn hàng không hợp lệ.');
    const result = await confirmReceivedOrder(pool, { orderId: id, customerId: req.customer.id });
    if (result.error === 'ORDER_NOT_FOUND') return fail(res, 404, result.error, 'Không tìm thấy đơn hàng.');
    if (result.error) return fail(res, 409, result.error, 'Đơn chưa được ghi nhận đã giao hoặc đã hoàn tất.');
    res.json(result);
  });
};
