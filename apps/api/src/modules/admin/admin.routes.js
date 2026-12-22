const crypto = require('node:crypto');
const { queueJapanese } = require('./product-japanese');

module.exports = function registerAdminRoutes({ app, pool, bcrypt, rateLimit, fail, readCookie, digest }) {
  const cookie = 'ym_admin_session';
  const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const allowedOrigins = new Set((process.env.ADMIN_FRONTEND_ORIGINS || 'http://localhost:4174,http://127.0.0.1:4174').split(',').map(x => x.trim()));
  const statuses = new Set(['DRAFT', 'ACTIVE', 'ARCHIVED']);

  function setCookie(res, value, maxAge) {
    res.append('Set-Cookie', `${cookie}=${value}; Path=/api/admin; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
  }
  function checkOrigin(req, res, next) {
    if (!allowedOrigins.has(req.get('origin'))) return fail(res, 403, 'ORIGIN_NOT_ALLOWED', 'Nguồn truy cập quản trị không hợp lệ.');
    next();
  }
  async function requireAdmin(req, res, next) {
    const token = readCookie(req, cookie);
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return fail(res, 401, 'ADMIN_AUTH_REQUIRED', 'Vui lòng đăng nhập quản trị.');
    try {
      const [[admin]] = await pool.execute(
        `SELECT u.id, u.full_name AS fullName, u.email, u.role FROM admin_sessions s
         JOIN admin_users u ON u.id = s.admin_user_id
         WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.status = 'ACTIVE' LIMIT 1`,
        [digest(token)]
      );
      if (!admin) return fail(res, 401, 'ADMIN_AUTH_REQUIRED', 'Phiên quản trị đã hết hạn.');
      req.admin = admin;
      next();
    } catch (error) { next(error); }
  }
  function requireEditor(req, res, next) {
    if (!['OWNER', 'ADMIN'].includes(req.admin.role)) return fail(res, 403, 'ADMIN_FORBIDDEN', 'Tài khoản này không có quyền quản lý sản phẩm.');
    next();
  }
  function positiveId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  function cleanText(value, max, required = false) {
    if (value == null && !required) return null;
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    if ((required && !text) || text.length > max) return undefined;
    return text || null;
  }
  function parseProduct(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const name = cleanText(body.name, 180, true);
    const slug = cleanText(body.slug, 200, true);
    const sku = cleanText(body.sku, 80, true);
    const description = cleanText(body.description, 20000);
    const material = cleanText(body.material, 180);
    const variantName = cleanText(body.variantName || 'Mặc định', 140, true);
    const status = body.status || 'DRAFT';
    const price = Number(body.price);
    const stockQuantity = Number(body.stockQuantity);
    const categoryId = positiveId(body.categoryId);
    const images = body.images === undefined ? [] : body.images;
    const specifications = body.specifications === undefined ? [] : body.specifications;
    if ([name, slug, sku, description, material, variantName].includes(undefined) ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !/^[A-Za-z0-9._-]+$/.test(sku) ||
      !statuses.has(status) || !Number.isSafeInteger(price) || price < 0 || price > 999999999999 ||
      !Number.isSafeInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 2147483647 || !categoryId ||
      !Array.isArray(images) || images.length > 10 || !Array.isArray(specifications) || specifications.length > 30) return null;
    const parsedImages = images.map((item, index) => {
      const url = cleanText(typeof item === 'string' ? item : item?.url, 1024, true);
      const alt = cleanText(typeof item === 'string' ? name : item?.alt, 240);
      if (!url || alt === undefined) return null;
      try { if (!['http:', 'https:'].includes(new URL(url).protocol)) return null; } catch { return null; }
      return { url, alt, sortOrder: index, isPrimary: index === 0 };
    });
    const parsedSpecs = specifications.map((item, index) => {
      const label = cleanText(item?.label, 80, true);
      const value = cleanText(item?.value, 255, true);
      return label && value ? { label, value, sortOrder: index } : null;
    });
    if (parsedImages.includes(null) || parsedSpecs.includes(null) || new Set(parsedSpecs.map(x => x.label)).size !== parsedSpecs.length) return null;
    return { name, slug, sku: sku.toUpperCase(), description, material, variantName, status, price, stockQuantity, categoryId, images: parsedImages, specifications: parsedSpecs };
  }
  async function readProduct(id) {
    const [[product]] = await pool.execute(
      `SELECT p.id, p.name, p.slug, p.description, p.material, p.status, p.created_at AS createdAt, p.updated_at AS updatedAt,
        v.id AS variantId, v.sku, v.variant_name AS variantName, v.price, v.stock_quantity AS stockQuantity,
        v.reserved_quantity AS reservedQuantity
       FROM products p JOIN product_variants v ON v.product_id = p.id AND v.is_default = TRUE
       WHERE p.id = ? LIMIT 1`, [id]);
    if (!product) return null;
    const [[category]] = await pool.execute('SELECT category_id AS id FROM product_category_map WHERE product_id = ? LIMIT 1', [id]);
    const [images] = await pool.execute('SELECT id, image_url AS url, alt_text AS alt FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [id]);
    const [specifications] = await pool.execute('SELECT label, value FROM product_specifications WHERE product_id = ? ORDER BY sort_order, id', [id]);
    return { ...product, id: Number(product.id), variantId: Number(product.variantId), price: Number(product.price), stockQuantity: Number(product.stockQuantity), reservedQuantity: Number(product.reservedQuantity), categoryId: category ? Number(category.id) : null, images, specifications };
  }
  function databaseError(error, res) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'PRODUCT_DUPLICATE', 'Slug hoặc SKU đã tồn tại.');
    throw error;
  }

  app.post('/api/admin/login', loginLimit, checkOrigin, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!email || email.length > 254 || typeof password !== 'string' || !password) return fail(res, 400, 'INVALID_LOGIN', 'Email hoặc mật khẩu không hợp lệ.');
    const [[admin]] = await pool.execute('SELECT id, full_name AS fullName, email, role, password_hash AS passwordHash FROM admin_users WHERE email = ? AND status = \'ACTIVE\' LIMIT 1', [email]);
    if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) return fail(res, 401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
    const token = crypto.randomBytes(32).toString('base64url');
    await pool.execute('INSERT INTO admin_sessions (token_hash, admin_user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 12 HOUR))', [digest(token), admin.id]);
    setCookie(res, token, 12 * 60 * 60);
    res.json({ admin: { id: Number(admin.id), fullName: admin.fullName, email: admin.email, role: admin.role } });
  });
  app.get('/api/admin/me', checkOrigin, requireAdmin, (req, res) => res.json({ admin: req.admin }));
  app.post('/api/admin/logout', checkOrigin, requireAdmin, async (req, res) => {
    await pool.execute('DELETE FROM admin_sessions WHERE token_hash = ?', [digest(readCookie(req, cookie))]);
    setCookie(res, '', 0);
    res.json({ ok: true });
  });

  app.get('/api/admin/products', checkOrigin, requireAdmin, async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && !statuses.has(status)) return fail(res, 400, 'INVALID_FILTER', 'Trạng thái lọc không hợp lệ.');
    const params = [];
    let where = 'WHERE 1=1';
    if (search) { where += ' AND (p.name LIKE ? OR v.sku LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
    if (status) { where += ' AND p.status = ?'; params.push(status); }
    const page = Math.max(1, Math.min(1000000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(200, Number.parseInt(req.query.limit, 10) || 200));
    const [counts] = await pool.execute(`SELECT COUNT(*) AS total FROM products p JOIN product_variants v ON v.product_id = p.id AND v.is_default = TRUE ${where}`, params);
    const [rows] = await pool.execute(
      `SELECT p.id, p.name, p.slug, p.material, p.status, p.created_at AS createdAt,
        v.id AS variantId, v.sku, v.price, v.stock_quantity AS stockQuantity, v.reserved_quantity AS reservedQuantity,
        (SELECT pcm.category_id FROM product_category_map pcm WHERE pcm.product_id = p.id LIMIT 1) AS categoryId,
        (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order, pi.id LIMIT 1) AS image
       FROM products p JOIN product_variants v ON v.product_id = p.id AND v.is_default = TRUE
       ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, params);
    const total = Number(counts[0].total);
    res.json({ page, limit, total, totalPages: Math.ceil(total / limit), items: rows.map(row => ({ ...row, id: Number(row.id), variantId: Number(row.variantId), price: Number(row.price), stockQuantity: Number(row.stockQuantity), reservedQuantity: Number(row.reservedQuantity) })) });
  });
  app.get('/api/admin/products/:id', checkOrigin, requireAdmin, async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return fail(res, 400, 'INVALID_PRODUCT', 'Mã sản phẩm không hợp lệ.');
    const product = await readProduct(id);
    if (!product) return fail(res, 404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    res.json({ product });
  });
  app.post('/api/admin/products', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const data = parseProduct(req.body);
    if (!data) return fail(res, 400, 'INVALID_PRODUCT', 'Thông tin sản phẩm không hợp lệ.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[category]] = await connection.execute('SELECT id FROM categories WHERE id = ? AND is_active = TRUE', [data.categoryId]);
      if (!category) { await connection.rollback(); return fail(res, 400, 'INVALID_CATEGORY', 'Danh mục không tồn tại.'); }
      const [result] = await connection.execute('INSERT INTO products (name, slug, description, material, status) VALUES (?, ?, ?, ?, ?)', [data.name, data.slug, data.description, data.material, data.status]);
      const id = result.insertId;
      await connection.execute('INSERT INTO product_variants (product_id, sku, variant_name, price, stock_quantity, is_default) VALUES (?, ?, ?, ?, ?, TRUE)', [id, data.sku, data.variantName, data.price, data.stockQuantity]);
      await connection.execute('INSERT INTO product_category_map (product_id, category_id) VALUES (?, ?)', [id, data.categoryId]);
      for (const item of data.images) await connection.execute('INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)', [id, item.url, item.alt, item.sortOrder, item.isPrimary]);
      for (const item of data.specifications) await connection.execute('INSERT INTO product_specifications (product_id, label, value, sort_order) VALUES (?, ?, ?, ?)', [id, item.label, item.value, item.sortOrder]);
      await queueJapanese(connection, id, data);
      await connection.commit();
      res.status(201).json({ product: await readProduct(id) });
    } catch (error) { await connection.rollback(); return databaseError(error, res); }
    finally { connection.release(); }
  });
  app.put('/api/admin/products/:id', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = positiveId(req.params.id);
    const data = parseProduct(req.body);
    if (!id || !data) return fail(res, 400, 'INVALID_PRODUCT', 'Thông tin sản phẩm không hợp lệ.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[product]] = await connection.execute('SELECT id FROM products WHERE id = ? FOR UPDATE', [id]);
      if (!product) { await connection.rollback(); return fail(res, 404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'); }
      const [[variant]] = await connection.execute('SELECT id, sku, reserved_quantity AS reservedQuantity FROM product_variants WHERE product_id = ? AND is_default = TRUE FOR UPDATE', [id]);
      if (!variant || variant.sku !== data.sku) { await connection.rollback(); return fail(res, 409, 'SKU_IMMUTABLE', 'Không thể đổi SKU của sản phẩm đã tạo.'); }
      if (data.stockQuantity < Number(variant.reservedQuantity)) { await connection.rollback(); return fail(res, 409, 'STOCK_RESERVED', 'Tồn kho không thể thấp hơn số lượng đang giữ.'); }
      const [[category]] = await connection.execute('SELECT id FROM categories WHERE id = ? AND is_active = TRUE', [data.categoryId]);
      if (!category) { await connection.rollback(); return fail(res, 400, 'INVALID_CATEGORY', 'Danh mục không tồn tại.'); }
      await connection.execute('UPDATE products SET name = ?, slug = ?, description = ?, material = ?, status = ? WHERE id = ?', [data.name, data.slug, data.description, data.material, data.status, id]);
      await connection.execute('UPDATE product_variants SET variant_name = ?, price = ?, stock_quantity = ? WHERE id = ?', [data.variantName, data.price, data.stockQuantity, variant.id]);
      await connection.execute('DELETE FROM product_category_map WHERE product_id = ?', [id]);
      await connection.execute('INSERT INTO product_category_map (product_id, category_id) VALUES (?, ?)', [id, data.categoryId]);
      await connection.execute('DELETE FROM product_images WHERE product_id = ?', [id]);
      for (const item of data.images) await connection.execute('INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)', [id, item.url, item.alt, item.sortOrder, item.isPrimary]);
      await connection.execute('DELETE FROM product_specifications WHERE product_id = ?', [id]);
      for (const item of data.specifications) await connection.execute('INSERT INTO product_specifications (product_id, label, value, sort_order) VALUES (?, ?, ?, ?)', [id, item.label, item.value, item.sortOrder]);
      await queueJapanese(connection, id, data);
      await connection.commit();
      res.json({ product: await readProduct(id) });
    } catch (error) { await connection.rollback(); return databaseError(error, res); }
    finally { connection.release(); }
  });
  app.delete('/api/admin/products/:id', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return fail(res, 400, 'INVALID_PRODUCT', 'Mã sản phẩm không hợp lệ.');
    const [result] = await pool.execute("UPDATE products SET status = 'ARCHIVED' WHERE id = ?", [id]);
    if (!result.affectedRows) return fail(res, 404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    res.json({ product: await readProduct(id) });
  });
  return { checkOrigin, requireAdmin, requireEditor };
};
