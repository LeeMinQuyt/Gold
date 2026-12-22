const QRCode = require('qrcode');
const { cancelAdminOrder } = require('../orders/admin-cancellation');

module.exports = function registerAdminOrderRoutes({ app, pool, fail, checkOrigin, requireAdmin, createOrderCode, makeTransferContent, makeVietQrPayload }) {
  const requireOperator = (req, res, next) => ['OWNER', 'ADMIN', 'STAFF'].includes(req.admin.role) ? next() : fail(res, 403, 'ADMIN_FORBIDDEN', 'Không có quyền xử lý đơn hàng.');
  const validId = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const money = value => Number(value || 0);
  app.post('/api/admin/orders/:id/cancel', checkOrigin, requireAdmin, requireOperator, async (req, res) => {
    const id = validId(req.params.id);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!id || reason.length < 5 || reason.length > 500 || req.body?.confirmed !== true) {
      return fail(res, 400, 'INVALID_CANCELLATION', 'Vui lòng xác nhận hủy và nhập lý do từ 5 đến 500 ký tự.');
    }
    const result = await cancelAdminOrder(pool, { id, adminId: req.admin.id, actorName: req.admin.fullName, actorRole: req.admin.role, reason });
    if (result.error) return fail(res, result.error === 'ORDER_NOT_FOUND' ? 404 : 409, result.error, 'Chỉ hủy đơn chưa giao hoặc đơn tại quầy chưa hoàn tất, khi chưa ghi nhận thanh toán.');
    res.json({ order: await readOrder(id) });
  });

  async function readOrder(id) {
    const [[row]] = await pool.execute(
      `SELECT o.id, o.order_code AS orderCode, o.customer_id AS customerId,
       o.source_channel AS sourceChannel, o.status, o.payment_method AS paymentMethod,
       o.payment_status AS paymentStatus, o.recipient_name AS recipientName,
       o.recipient_phone AS recipientPhone, o.recipient_email AS recipientEmail,
       o.shipping_address_line AS address, o.shipping_province AS province,
       o.customer_note AS customerNote, o.subtotal_amount AS subtotal,
       o.discount_amount AS discount, o.shipping_amount AS shipping, o.total_amount AS total,
       o.payment_expires_at AS paymentExpiresAt, o.delivered_at AS deliveredAt,
       o.completed_at AS completedAt, o.completion_source AS completionSource,
       o.created_at AS createdAt,
       p.transfer_content AS transferContent, p.qr_payload AS qrPayload,
       b.bank_name AS bankName, b.account_name AS accountName, b.account_number AS accountNumber
       FROM orders o LEFT JOIN payments p ON p.id = (SELECT id FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1)
       LEFT JOIN store_bank_accounts b ON b.id = p.store_bank_account_id
       WHERE o.id = ? LIMIT 1`, [id]
    );
    if (!row) return null;
    const [items] = await pool.execute(
      `SELECT oi.id, oi.sku_snapshot AS sku, oi.product_name_snapshot AS name,
       oi.variant_name_snapshot AS variantName, oi.unit_price AS unitPrice,
       oi.quantity, oi.line_total AS lineTotal,
       (SELECT pi.image_url FROM product_images pi JOIN product_variants v ON v.product_id = pi.product_id
        WHERE v.id = oi.variant_id ORDER BY pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS image
       FROM order_items oi WHERE oi.order_id = ? ORDER BY oi.id`, [id]
    );
    const [history] = await pool.execute(
      `SELECT h.previous_status AS previousStatus, h.new_status AS newStatus, h.note,
       h.created_at AS createdAt, h.changed_by_admin_id AS actorAdminId,
       COALESCE(h.actor_name_snapshot, a.full_name) AS actorName,
       COALESCE(h.actor_role_snapshot, a.role) AS actorRole
       FROM order_status_history h LEFT JOIN admin_users a ON a.id = h.changed_by_admin_id
       WHERE h.order_id = ? ORDER BY h.id`, [id]
    );
    return { ...row, id: Number(row.id), subtotal: money(row.subtotal), discount: money(row.discount), shipping: money(row.shipping), total: money(row.total), items: items.map(item => ({ ...item, unitPrice: money(item.unitPrice), lineTotal: money(item.lineTotal) })), history,
      qrImageDataUrl: row.qrPayload ? await QRCode.toDataURL(row.qrPayload, { margin: 2, width: 360 }) : null };
  }

  app.get('/api/admin/orders', checkOrigin, requireAdmin, async (req, res) => {
    const [rows] = await pool.execute(
      `SELECT o.id, o.order_code AS orderCode, o.source_channel AS sourceChannel,
       o.status, o.is_test AS isTest, o.payment_method AS paymentMethod, o.payment_status AS paymentStatus,
       o.recipient_name AS recipientName, o.total_amount AS total, o.created_at AS createdAt,
       (SELECT GROUP_CONCAT(product_name_snapshot SEPARATOR ', ') FROM order_items WHERE order_id = o.id) AS itemNames
       FROM orders o ORDER BY o.created_at DESC, o.id DESC`
    );
    res.json({ items: rows.map(row => ({ ...row, id: Number(row.id), isTest: Boolean(row.isTest), total: money(row.total) })) });
  });
  app.get('/api/admin/orders/:id', checkOrigin, requireAdmin, async (req, res) => {
    const id = validId(req.params.id);
    if (!id) return fail(res, 400, 'INVALID_ORDER', 'Mã đơn không hợp lệ.');
    const order = await readOrder(id);
    if (!order) return fail(res, 404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    res.json({ order });
  });

  async function transition(req, res, from, to, options = {}) {
    const id = validId(req.params.id);
    if (!id) return fail(res, 400, 'INVALID_ORDER', 'Mã đơn không hợp lệ.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[order]] = await connection.execute(
        'SELECT id, status, source_channel AS sourceChannel, payment_method AS paymentMethod, payment_status AS paymentStatus, inventory_reserved AS inventoryReserved, inventory_deducted AS inventoryDeducted FROM orders WHERE id = ? FOR UPDATE', [id]
      );
      if (!order) { await connection.rollback(); return fail(res, 404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.'); }
      if (!from.includes(order.status) || (options.webOnly && order.sourceChannel !== 'WEB') || (options.storeOnly && order.sourceChannel !== 'STORE')) {
        await connection.rollback(); return fail(res, 409, 'INVALID_ORDER_TRANSITION', 'Đơn hàng không ở trạng thái phù hợp để thực hiện thao tác này.');
      }
      if (order.paymentMethod === 'BANK_TRANSFER' && order.paymentStatus !== 'PAID' && ['SHIPPED', 'COMPLETED'].includes(to)) {
        await connection.rollback(); return fail(res, 409, 'PAYMENT_PENDING', 'Đơn chuyển khoản cần được đối soát trước khi tiếp tục.');
      }
      if (to === 'COMPLETED' && order.sourceChannel === 'STORE' && order.paymentMethod === 'CASH' && order.paymentStatus !== 'PAID') {
        await connection.rollback(); return fail(res, 409, 'CASH_PAYMENT_PENDING', 'Cần xác nhận đã nhận tiền mặt trước khi hoàn tất đơn.');
      }
      const deductBankInventory = order.paymentMethod === 'BANK_TRANSFER' && order.paymentStatus === 'PAID' && !order.inventoryDeducted && ['CONFIRMED', 'SHIPPED', 'COMPLETED'].includes(to);
      if (deductBankInventory) {
        const [items] = await connection.execute('SELECT variant_id AS variantId, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id FOR UPDATE', [id]);
        for (const item of items) {
          if (!item.variantId) continue;
          const [result] = order.inventoryReserved
            ? await connection.execute('UPDATE product_variants SET stock_quantity = stock_quantity - ?, reserved_quantity = reserved_quantity - ? WHERE id = ? AND reserved_quantity >= ? AND stock_quantity >= ?', [item.quantity, item.quantity, item.variantId, item.quantity, item.quantity])
            : await connection.execute('UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity - reserved_quantity >= ?', [item.quantity, item.variantId, item.quantity]);
          if (!result.affectedRows) { await connection.rollback(); return fail(res, 409, 'INSUFFICIENT_STOCK', 'Sản phẩm không còn đủ tồn kho để xác nhận đơn.'); }
        }
      }
      const extra = to === 'DELIVERED' ? ', delivered_at = UTC_TIMESTAMP()' : to === 'COMPLETED' ? ", completed_at = UTC_TIMESTAMP(), completion_source = 'STAFF'" : '';
      await connection.execute(`UPDATE orders SET status = ?, inventory_reserved = IF(?, FALSE, inventory_reserved), inventory_deducted = IF(?, TRUE, inventory_deducted) ${extra} WHERE id = ?`, [to, deductBankInventory, deductBankInventory, id]);
      await connection.execute('INSERT INTO order_status_history (order_id, changed_by_admin_id, actor_name_snapshot, actor_role_snapshot, previous_status, new_status, note) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, req.admin.id, req.admin.fullName, req.admin.role, order.status, to, options.note || null]);
      await connection.commit();
      res.json({ order: await readOrder(id) });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }
  app.post('/api/admin/orders/:id/confirm', checkOrigin, requireAdmin, requireOperator, (req, res) => transition(req, res, ['PENDING'], 'CONFIRMED', { note: 'Đã tiếp nhận đơn hàng' }));
  app.post('/api/admin/orders/:id/ship', checkOrigin, requireAdmin, requireOperator, (req, res) => transition(req, res, ['CONFIRMED', 'PROCESSING'], 'SHIPPED', { webOnly: true, note: 'Xác nhận đã bàn giao cho đơn vị vận chuyển' }));
  app.post('/api/admin/orders/:id/deliver', checkOrigin, requireAdmin, requireOperator, (req, res) => transition(req, res, ['SHIPPED'], 'DELIVERED', { webOnly: true, note: 'Nhân viên ghi nhận đã giao hàng; chờ khách xác nhận trong 1 giờ' }));
  app.post('/api/admin/orders/:id/complete-store', checkOrigin, requireAdmin, requireOperator, (req, res) => transition(req, res, ['CONFIRMED'], 'COMPLETED', { storeOnly: true, note: 'Đã giao hàng tại quầy và hoàn tất đơn' }));

  app.post('/api/admin/orders/:id/cash-paid', checkOrigin, requireAdmin, requireOperator, async (req, res) => {
    const id = validId(req.params.id);
    if (!id) return fail(res, 400, 'INVALID_ORDER', 'Mã đơn không hợp lệ.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[order]] = await connection.execute('SELECT id, order_code AS orderCode, source_channel AS sourceChannel, payment_method AS paymentMethod, payment_status AS paymentStatus, status FROM orders WHERE id = ? FOR UPDATE', [id]);
      if (!order || order.sourceChannel !== 'STORE' || order.paymentMethod !== 'CASH' || order.paymentStatus !== 'UNPAID' || !['PENDING','CONFIRMED'].includes(order.status)) {
        await connection.rollback(); return fail(res, 409, 'CASH_PAYMENT_NOT_ALLOWED', 'Không thể xác nhận tiền mặt cho đơn này.');
      }
      if(typeof req.body?.orderCode !== 'string' || req.body.orderCode.trim().toUpperCase() !== order.orderCode.toUpperCase()) {
        await connection.rollback(); return fail(res, 400, 'ORDER_CODE_MISMATCH', 'Mã đơn xác nhận không khớp.');
      }
      await connection.execute("UPDATE orders SET payment_status = 'PAID', status = 'COMPLETED', completed_at = UTC_TIMESTAMP(), completion_source = 'STAFF' WHERE id = ?", [id]);
      await connection.execute("UPDATE payments SET status = 'PAID', paid_at = UTC_TIMESTAMP() WHERE order_id = ? AND method = 'CASH'", [id]);
      await connection.execute('INSERT INTO order_status_history (order_id, changed_by_admin_id, actor_name_snapshot, actor_role_snapshot, previous_status, new_status, note) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, req.admin.id, req.admin.fullName, req.admin.role, order.status, 'COMPLETED', 'Xác nhận đã nhận tiền mặt tại quầy']);
      await connection.commit();
      res.json({ order: await readOrder(id) });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });

  app.post('/api/admin/orders/store', checkOrigin, requireAdmin, requireOperator, async (req, res) => {
    const lines = req.body?.items;
    const name = typeof req.body?.recipientName === 'string' ? req.body.recipientName.trim().slice(0, 160) : '';
    const method = req.body?.paymentMethod;
    if (!Array.isArray(lines) || !lines.length || lines.length > 30 || !['CASH', 'BANK_TRANSFER'].includes(method) ||
      lines.some(item => !validId(item.variantId) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100)) {
      return fail(res, 400, 'INVALID_STORE_ORDER', 'Thông tin đơn tại quầy không hợp lệ.');
    }
    const quantities = new Map();
    for (const item of lines) quantities.set(Number(item.variantId), (quantities.get(Number(item.variantId)) || 0) + item.quantity);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const variants = [];
      for (const [variantId, quantity] of [...quantities].sort((a, b) => a[0] - b[0])) {
        const [[variant]] = await connection.execute(
          `SELECT v.id, v.sku, v.variant_name AS variantName, v.price, v.stock_quantity AS stock,
           v.reserved_quantity AS reserved, p.name, p.status AS productStatus, v.status AS variantStatus
           FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? FOR UPDATE`, [variantId]
        );
        if (!variant || variant.productStatus !== 'ACTIVE' || variant.variantStatus !== 'ACTIVE' || Number(variant.stock) - Number(variant.reserved) < quantity) {
          await connection.rollback(); return fail(res, 409, 'INSUFFICIENT_STOCK', 'Sản phẩm không còn đủ tồn kho tại quầy.');
        }
        variants.push({ ...variant, quantity });
      }
      const subtotal = variants.reduce((sum, item) => sum + money(item.price) * item.quantity, 0);
      const orderCode = createOrderCode();
      let bankAccount = null, transferContent = null, qrPayload = null;
      if (method === 'BANK_TRANSFER') {
        const [[account]] = await connection.execute('SELECT id, bank_name, bank_bin, account_number, account_name FROM store_bank_accounts WHERE is_active = TRUE ORDER BY id LIMIT 1');
        if (!account) { await connection.rollback(); return fail(res, 503, 'BANK_ACCOUNT_UNAVAILABLE', 'Chưa có tài khoản nhận chuyển khoản.'); }
        bankAccount = account;
        transferContent = makeTransferContent(orderCode, name || 'KHACH TAI QUAY');
        qrPayload = makeVietQrPayload(account, subtotal, transferContent);
      }
      const [[existingCode]] = await connection.execute('SELECT id FROM orders WHERE order_code = ?', [orderCode]);
      if (existingCode) throw new Error('Order code collision; retry.');
      const [created] = await connection.execute(
        `INSERT INTO orders (order_code, source_channel, created_by_admin_id, status, payment_method, payment_status,
         payment_expires_at, inventory_reserved, inventory_deducted, recipient_name, recipient_phone, shipping_address_line,
         shipping_province, subtotal_amount, total_amount)
         VALUES (?, 'STORE', ?, 'PENDING', ?, ?, ?, ?, ?, ?, '—', 'Nhận tại cửa hàng', 'TP. Hồ Chí Minh', ?, ?)`,
        [orderCode, req.admin.id, method, method === 'CASH' ? 'UNPAID' : 'PENDING', method === 'BANK_TRANSFER' ? new Date(Date.now() + 30 * 60 * 1000) : null,
          method === 'BANK_TRANSFER', method === 'CASH', name || 'Khách tại quầy', subtotal, subtotal]
      );
      const orderId = created.insertId;
      for (const item of variants) {
        const update = method === 'CASH'
          ? 'UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity - reserved_quantity >= ?'
          : 'UPDATE product_variants SET reserved_quantity = reserved_quantity + ? WHERE id = ? AND stock_quantity - reserved_quantity >= ?';
        const [result] = await connection.execute(update, [item.quantity, item.id, item.quantity]);
        if (!result.affectedRows) throw new Error('Stock changed during store order.');
        await connection.execute('INSERT INTO order_items (order_id, variant_id, sku_snapshot, product_name_snapshot, variant_name_snapshot, unit_price, quantity, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [orderId, item.id, item.sku, item.name, item.variantName, item.price, item.quantity, money(item.price) * item.quantity]);
      }
      await connection.execute('INSERT INTO payments (order_id, store_bank_account_id, method, status, amount, transfer_content, qr_payload) VALUES (?, ?, ?, \'PENDING\', ?, ?, ?)',
        [orderId, bankAccount?.id || null, method, subtotal, transferContent, qrPayload]);
      await connection.execute("INSERT INTO order_status_history (order_id, changed_by_admin_id, actor_name_snapshot, actor_role_snapshot, previous_status, new_status, note) VALUES (?, ?, ?, ?, NULL, 'PENDING', 'Đơn được tạo tại quầy')", [orderId, req.admin.id, req.admin.fullName, req.admin.role]);
      await connection.commit();
      res.status(201).json({ order: await readOrder(orderId) });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
};

