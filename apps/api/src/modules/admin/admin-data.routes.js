module.exports = function registerAdminDataRoutes({ app, pool, bcrypt, fail, checkOrigin, requireAdmin, requireEditor }) {
  const idOf = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const text = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : null;
  const ownerOnly = (req, res, next) => req.admin.role === 'OWNER' ? next() : fail(res, 403, 'OWNER_ONLY', 'Chỉ chủ cửa hàng có quyền quản lý nhân viên.');

  app.get('/api/admin/dashboard', checkOrigin, requireAdmin, async (req, res) => {
    const [summary] = await pool.execute(
      `SELECT source_channel AS sourceChannel, status, payment_status AS paymentStatus, is_test AS isTest,
       COUNT(*) AS orderCount, SUM(total_amount) AS total FROM orders GROUP BY source_channel, status, payment_status, is_test`
    );
    const [trend] = await pool.execute(
      `SELECT DATE(created_at) AS day, source_channel AS sourceChannel, is_test AS isTest,
       COUNT(*) AS orderCount, SUM(total_amount) AS total
       FROM orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND status <> 'CANCELLED'
       GROUP BY DATE(created_at), source_channel, is_test ORDER BY day`
    );
    const [topProducts] = await pool.execute(
      `SELECT oi.sku_snapshot AS sku, oi.product_name_snapshot AS name, SUM(oi.quantity) AS quantity
       FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status <> 'CANCELLED'
       GROUP BY oi.sku_snapshot, oi.product_name_snapshot ORDER BY quantity DESC LIMIT 5`
    );
    res.json({ summary: summary.map(r => ({ ...r, orderCount: Number(r.orderCount), total: Number(r.total), isTest: Boolean(r.isTest) })),
      trend: trend.map(r => ({ ...r, orderCount: Number(r.orderCount), total: Number(r.total), isTest: Boolean(r.isTest) })),
      topProducts: topProducts.map(r => ({ ...r, quantity: Number(r.quantity) })) });
  });

  // Operational sales report. A completed order is grouped by its completion
  // time; an open order is grouped by its creation time. Both use Vietnam time.
  app.get('/api/admin/revenue-report', checkOrigin, requireAdmin, async (req, res) => {
    const period = req.query.period;
    const date = req.query.date;
    const channel = req.query.channel || 'all';
    const includeTest = req.query.includeTest === 'true';
    if (!['day', 'month'].includes(period) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !['all', 'WEB', 'STORE'].includes(channel)) {
      return fail(res, 400, 'INVALID_REPORT_FILTER', 'Bộ lọc báo cáo không hợp lệ.');
    }
    const selected = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(selected.getTime()) || selected.toISOString().slice(0, 10) !== date) {
      return fail(res, 400, 'INVALID_REPORT_DATE', 'Ngày báo cáo không hợp lệ.');
    }
    const start = new Date(selected);
    if (period === 'month') start.setUTCDate(1);
    const end = new Date(start);
    if (period === 'month') end.setUTCMonth(end.getUTCMonth() + 1);
    else end.setUTCDate(end.getUTCDate() + 1);
    const localDate = value => value.toISOString().slice(0, 10);
    const utcSql = value => new Date(`${localDate(value)}T00:00:00+07:00`).toISOString().slice(0, 19).replace('T', ' ');
    const startUtc = utcSql(start);
    const endUtc = utcSql(end);
    const scope = `source_channel IN ('WEB', 'STORE') ${channel === 'all' ? '' : 'AND source_channel = ?'} ${includeTest ? '' : 'AND is_test = FALSE'}`;
    const params = [startUtc, endUtc, ...(channel === 'all' ? [] : [channel])];
    const bucket = period === 'day'
      ? "DATE_FORMAT(DATE_ADD(completed_at, INTERVAL 7 HOUR), '%H')"
      : "DATE_FORMAT(DATE_ADD(completed_at, INTERVAL 7 HOUR), '%Y-%m-%d')";
    const [completed] = await pool.execute(
      `SELECT ${bucket} AS bucket, source_channel AS sourceChannel,
       COUNT(*) AS orderCount, COALESCE(SUM(total_amount), 0) AS total
       FROM orders WHERE completed_at >= ? AND completed_at < ? AND ${scope}
       AND status = 'COMPLETED' AND payment_status = 'PAID'
       GROUP BY bucket, source_channel ORDER BY bucket`, params
    );
    const [details] = period === 'day' ? await pool.execute(
      `SELECT id, order_code AS orderCode, source_channel AS sourceChannel,
       DATE_FORMAT(DATE_ADD(completed_at, INTERVAL 7 HOUR), '%Y-%m-%d %H:%i:%s') AS completedAtLocal,
       total_amount AS total
       FROM orders WHERE completed_at >= ? AND completed_at < ? AND ${scope}
       AND status = 'COMPLETED' AND payment_status = 'PAID'
       ORDER BY completed_at DESC, id DESC`, params
    ) : [[]];
    const [pending] = await pool.execute(
      `SELECT source_channel AS sourceChannel, COUNT(*) AS orderCount,
       COALESCE(SUM(total_amount), 0) AS total
       FROM orders WHERE created_at >= ? AND created_at < ? AND ${scope}
       AND status IN ('PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED')
       GROUP BY source_channel`, params
    );
    const [completedUnpaid] = await pool.execute(
      `SELECT source_channel AS sourceChannel, COUNT(*) AS orderCount,
       COALESCE(SUM(total_amount), 0) AS total
       FROM orders WHERE completed_at >= ? AND completed_at < ? AND ${scope}
       AND status = 'COMPLETED' AND payment_status IN ('UNPAID', 'PENDING', 'FAILED')
       GROUP BY source_channel`, params
    );
    res.json({ period, start: localDate(start), endExclusive: localDate(end), channel, includeTest,
      completed: completed.map(row => ({ ...row, orderCount: Number(row.orderCount), total: Number(row.total) })),
      details: details.map(row => ({ ...row, total: Number(row.total) })),
      completedUnpaid: completedUnpaid.map(row => ({ ...row, orderCount: Number(row.orderCount), total: Number(row.total) })),
      pending: pending.map(row => ({ ...row, orderCount: Number(row.orderCount), total: Number(row.total) })) });
  });

  app.get('/api/admin/inventory/movements', checkOrigin, requireAdmin, async (req, res) => {
    const [items] = await pool.execute(
      `SELECT m.id, m.variant_id AS variantId, v.sku, p.name, m.quantity_delta AS quantityDelta,
       m.reason, m.stock_after AS stockAfter, a.full_name AS actorName, m.created_at AS createdAt
       FROM inventory_movements m JOIN product_variants v ON v.id = m.variant_id
       JOIN products p ON p.id = v.product_id LEFT JOIN admin_users a ON a.id = m.changed_by_admin_id
       ORDER BY m.id DESC`
    );
    res.json({ items });
  });
  app.post('/api/admin/inventory/:variantId/adjust', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const variantId = idOf(req.params.variantId);
    const delta = Number(req.body?.quantityDelta);
    const reason = text(req.body?.reason, 255);
    if (!variantId || !Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 100000 || !reason) return fail(res, 400, 'INVALID_STOCK_ADJUSTMENT', 'Số lượng hoặc lý do điều chỉnh không hợp lệ.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[variant]] = await connection.execute('SELECT stock_quantity AS stock, reserved_quantity AS reserved FROM product_variants WHERE id = ? FOR UPDATE', [variantId]);
      if (!variant) { await connection.rollback(); return fail(res, 404, 'VARIANT_NOT_FOUND', 'Không tìm thấy SKU.'); }
      const nextStock = Number(variant.stock) + delta;
      if (nextStock < Number(variant.reserved) || nextStock > 2147483647) { await connection.rollback(); return fail(res, 409, 'STOCK_RESERVED', 'Tồn kho sau điều chỉnh không hợp lệ hoặc thấp hơn số đang giữ.'); }
      await connection.execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [nextStock, variantId]);
      await connection.execute('INSERT INTO inventory_movements (variant_id, changed_by_admin_id, quantity_delta, reason, stock_after) VALUES (?, ?, ?, ?, ?)', [variantId, req.admin.id, delta, reason, nextStock]);
      await connection.commit();
      res.json({ stockQuantity: nextStock, reservedQuantity: Number(variant.reserved) });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });

  app.get('/api/admin/promotions', checkOrigin, requireAdmin, async (req, res) => {
    const [rows] = await pool.execute(
      `SELECT id, code, name, description, discount_type AS discountType, discount_value AS discountValue,
       channel, minimum_order_amount AS minimumOrderAmount, starts_at AS startsAt, ends_at AS endsAt,
       usage_limit AS usageLimit, usage_count AS usageCount, is_active AS isActive
       FROM promotions ORDER BY id DESC`
    );
    res.json({ items: rows.map(r => ({ ...r, id: Number(r.id), discountValue: Number(r.discountValue), minimumOrderAmount: Number(r.minimumOrderAmount), isActive: Boolean(r.isActive) })) });
  });
  function parsePromo(body) {
    const name = text(body?.name, 160), code = text(body?.code, 40)?.toUpperCase(), description = text(body?.description || '', 20000);
    const type = body?.discountType, value = Number(body?.discountValue), channel = body?.channel;
    const startsAt = body?.startsAt ? new Date(body.startsAt) : null, endsAt = body?.endsAt ? new Date(body.endsAt) : null;
    if (!name || !/^[A-Z0-9_-]{2,40}$/.test(code || '') || !['FIXED', 'PERCENT'].includes(type) || !['WEB', 'STORE', 'BOTH'].includes(channel) ||
      !Number.isSafeInteger(value) || value < 1 || value > 999999999999 || (type === 'PERCENT' && value > 100) ||
      (startsAt && Number.isNaN(startsAt.valueOf())) || (endsAt && Number.isNaN(endsAt.valueOf())) ||
      (startsAt && endsAt && endsAt <= startsAt)) return null;
    return { name, code, description, type, value, channel, startsAt, endsAt, isActive: Boolean(body.isActive) };
  }
  async function savePromo(req, res, id = null) {
    const data = parsePromo(req.body);
    if (!data) return fail(res, 400, 'INVALID_PROMOTION', 'Thông tin khuyến mãi không hợp lệ.');
    try {
      let savedId = id;
      if (id) {
        const [result] = await pool.execute(
          'UPDATE promotions SET name = ?, code = ?, description = ?, discount_type = ?, discount_value = ?, channel = ?, starts_at = ?, ends_at = ?, is_active = ? WHERE id = ?',
          [data.name, data.code, data.description, data.type, data.value, data.channel, data.startsAt, data.endsAt, data.isActive, id]
        );
        if (!result.affectedRows) return fail(res, 404, 'PROMOTION_NOT_FOUND', 'Không tìm thấy khuyến mãi.');
      } else {
        const [result] = await pool.execute(
          'INSERT INTO promotions (name, code, description, discount_type, discount_value, channel, starts_at, ends_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [data.name, data.code, data.description, data.type, data.value, data.channel, data.startsAt, data.endsAt, data.isActive]
        );
        savedId = result.insertId;
      }
      const [[row]] = await pool.execute('SELECT id, name, code FROM promotions WHERE id = ?', [savedId]);
      res.status(id ? 200 : 201).json({ promotion: row });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'PROMOTION_DUPLICATE', 'Mã khuyến mãi đã tồn tại.');
      throw error;
    }
  }
  app.post('/api/admin/promotions', checkOrigin, requireAdmin, requireEditor, (req, res) => savePromo(req, res));
  app.put('/api/admin/promotions/:id', checkOrigin, requireAdmin, requireEditor, (req, res) => {
    const id = idOf(req.params.id); if (!id) return fail(res, 400, 'INVALID_PROMOTION', 'Mã khuyến mãi không hợp lệ.');
    return savePromo(req, res, id);
  });
  app.delete('/api/admin/promotions/:id', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = idOf(req.params.id); if (!id) return fail(res, 400, 'INVALID_PROMOTION', 'Mã khuyến mãi không hợp lệ.');
    const [result] = await pool.execute('UPDATE promotions SET is_active = FALSE WHERE id = ?', [id]);
    if (!result.affectedRows) return fail(res, 404, 'PROMOTION_NOT_FOUND', 'Không tìm thấy khuyến mãi.');
    res.json({ ok: true });
  });

  app.get('/api/admin/customers', checkOrigin, requireAdmin, async (req, res) => {
    const [rows] = await pool.execute(
      `SELECT c.id, c.full_name AS fullName, c.email, c.phone, c.status,
       COUNT(o.id) AS orderCount,
       COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' AND o.is_test = FALSE THEN o.total_amount ELSE 0 END), 0) AS completedValue
       FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id ORDER BY c.created_at DESC`
    );
    res.json({ items: rows.map(r => ({ ...r, id: Number(r.id), orderCount: Number(r.orderCount), completedValue: Number(r.completedValue) })) });
  });
  app.patch('/api/admin/customers/:id/status', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = idOf(req.params.id), status = req.body?.status;
    if (!id || !['ACTIVE', 'SUSPENDED'].includes(status)) return fail(res, 400, 'INVALID_CUSTOMER_STATUS', 'Trạng thái khách không hợp lệ.');
    const [result] = await pool.execute('UPDATE customers SET status = ? WHERE id = ?', [status, id]);
    if (!result.affectedRows) return fail(res, 404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng.');
    if (status === 'SUSPENDED') await pool.execute('DELETE FROM customer_sessions WHERE customer_id = ?', [id]);
    res.json({ ok: true, status });
  });

  app.get('/api/admin/staff', checkOrigin, requireAdmin, ownerOnly, async (req, res) => {
    const [rows] = await pool.execute('SELECT id, full_name AS fullName, email, role, status, created_at AS createdAt FROM admin_users ORDER BY id');
    res.json({ items: rows.map(r => ({ ...r, id: Number(r.id) })) });
  });
  app.post('/api/admin/staff', checkOrigin, requireAdmin, ownerOnly, async (req, res) => {
    const fullName = text(req.body?.fullName, 160), email = text(req.body?.email, 254)?.toLowerCase(), password = req.body?.password, role = req.body?.role;
    if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') || typeof password !== 'string' || password.length < 12 || !['ADMIN', 'STAFF'].includes(role)) return fail(res, 400, 'INVALID_STAFF', 'Thông tin nhân viên không hợp lệ; mật khẩu cần ít nhất 12 ký tự.');
    try {
      const hash = await bcrypt.hash(password, 12);
      const [result] = await pool.execute("INSERT INTO admin_users (full_name, email, password_hash, role, status) VALUES (?, ?, ?, ?, 'ACTIVE')", [fullName, email, hash, role]);
      res.status(201).json({ staff: { id: result.insertId, fullName, email, role, status: 'ACTIVE' } });
    } catch (error) { if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'STAFF_DUPLICATE', 'Email đã tồn tại.'); throw error; }
  });
  app.patch('/api/admin/staff/:id', checkOrigin, requireAdmin, ownerOnly, async (req, res) => {
    const id = idOf(req.params.id), role = req.body?.role, status = req.body?.status;
    if (!id || !['OWNER', 'ADMIN', 'STAFF'].includes(role) || !['ACTIVE', 'DISABLED'].includes(status)) return fail(res, 400, 'INVALID_STAFF', 'Quyền hoặc trạng thái không hợp lệ.');
    if (id === Number(req.admin.id) && (status !== 'ACTIVE' || role !== 'OWNER')) return fail(res, 409, 'SELF_LOCK', 'Không thể tự khóa hoặc hạ quyền tài khoản đang đăng nhập.');
    const [result] = await pool.execute('UPDATE admin_users SET role = ?, status = ? WHERE id = ?', [role, status, id]);
    if (!result.affectedRows) return fail(res, 404, 'STAFF_NOT_FOUND', 'Không tìm thấy nhân viên.');
    if (status === 'DISABLED') await pool.execute('DELETE FROM admin_sessions WHERE admin_user_id = ?', [id]);
    res.json({ ok: true, role, status });
  });

  app.get('/api/promotions', async (req, res) => {
    const [rows] = await pool.execute(
      `SELECT id, code, name, description, discount_type AS discountType, discount_value AS discountValue,
       starts_at AS startsAt, ends_at AS endsAt FROM promotions
       WHERE is_active = TRUE AND channel IN ('WEB', 'BOTH')
       AND (starts_at IS NULL OR starts_at <= UTC_TIMESTAMP()) AND (ends_at IS NULL OR ends_at >= UTC_TIMESTAMP())
       ORDER BY created_at DESC LIMIT 50`
    );
    res.json({ items: rows.map(r => ({ ...r, id: Number(r.id), discountValue: Number(r.discountValue) })) });
  });
};
