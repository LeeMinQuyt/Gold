const crypto = require('node:crypto');
const { activeProvider, generateJapanese } = require('./japanese-ai-provider');

function sourceHash(product) {
  return crypto.createHash('sha256').update(JSON.stringify({
    name: product.name, description: product.description || '', material: product.material || '',
    specifications: product.specifications || []
  })).digest('hex');
}

async function queueJapanese(connection, productId, product) {
  if (product.status !== 'ACTIVE') return;
  const hash = sourceHash(product);
  await connection.execute(`INSERT INTO product_japanese_content
    (product_id, source_hash, status, requested_at) VALUES (?, ?, 'PENDING', UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE
      status = IF(source_hash <> VALUES(source_hash), 'PENDING', status),
      requested_at = IF(source_hash <> VALUES(source_hash), UTC_TIMESTAMP(), requested_at),
      error_message = IF(source_hash <> VALUES(source_hash), NULL, error_message),
      source_hash = VALUES(source_hash)`, [productId, hash]);
}

function registerJapaneseRoutes({ app, pool, fail, checkOrigin, requireAdmin, requireEditor }) {
  const provider = activeProvider();
  const idOf = value => { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : null; };
  app.get('/api/admin/japanese-products', checkOrigin, requireAdmin, async (req, res) => {
    const page = Math.max(1, Math.min(1000000, Number.parseInt(req.query.page, 10) || 1));
    const limit = 12;
    const [[count]] = await pool.execute("SELECT COUNT(*) AS total FROM products WHERE status = 'ACTIVE'");
    const [rows] = await pool.execute(`SELECT p.id, p.name AS nameVi, p.description AS descriptionVi,
      v.sku, v.price, pi.image_url AS image,
      j.status AS translationStatus, j.title_ja AS titleJa, j.description_ja AS descriptionJa,
      j.specifications_ja AS specificationsJa, j.error_message AS errorMessage,
      j.updated_at AS updatedAt
      FROM products p JOIN product_variants v ON v.product_id = p.id AND v.is_default = TRUE
      LEFT JOIN product_japanese_content j ON j.product_id = p.id
      LEFT JOIN product_images pi ON pi.id = (SELECT pi2.id FROM product_images pi2 WHERE pi2.product_id = p.id ORDER BY pi2.sort_order, pi2.id LIMIT 1)
      WHERE p.status = 'ACTIVE' ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`);
    res.json({ page, total: Number(count.total), totalPages: Math.ceil(Number(count.total) / limit), aiConfigured: Boolean(provider.key), provider: provider.name, items: rows.map(row => ({ ...row, id: Number(row.id), price: Number(row.price), specificationsJa: typeof row.specificationsJa === 'string' ? JSON.parse(row.specificationsJa) : row.specificationsJa })) });
  });
  app.post('/api/admin/japanese-products/retry-failed', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const [result] = await pool.execute("UPDATE product_japanese_content SET status = 'PENDING', error_message = NULL, requested_at = UTC_TIMESTAMP() WHERE status = 'ERROR'");
    res.json({ queued: result.affectedRows });
  });
  app.post('/api/admin/japanese-products/:id/regenerate', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = idOf(req.params.id);
    if (!id) return fail(res, 400, 'INVALID_PRODUCT', 'Mã sản phẩm không hợp lệ.');
    const [[product]] = await pool.execute("SELECT id, status FROM products WHERE id = ?", [id]);
    if (!product || product.status !== 'ACTIVE') return fail(res, 404, 'PRODUCT_NOT_ACTIVE', 'Sản phẩm chưa được đăng bán.');
    const [[source]] = await pool.execute('SELECT name, description, material FROM products WHERE id = ?', [id]);
    const [specifications] = await pool.execute('SELECT label, value FROM product_specifications WHERE product_id = ? ORDER BY sort_order, id', [id]);
    const hash = sourceHash({ ...source, specifications });
    await pool.execute(`INSERT INTO product_japanese_content (product_id, source_hash, status, requested_at)
      VALUES (?, ?, 'PENDING', UTC_TIMESTAMP())
      ON DUPLICATE KEY UPDATE source_hash = VALUES(source_hash), status = 'PENDING', error_message = NULL, requested_at = UTC_TIMESTAMP()`, [id, hash]);
    res.json({ ok: true });
  });
  app.put('/api/admin/japanese-products/:id', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = idOf(req.params.id);
    const title = typeof req.body?.titleJa === 'string' ? req.body.titleJa.trim() : '';
    const description = typeof req.body?.descriptionJa === 'string' ? req.body.descriptionJa.trim() : '';
    if (!id || !title || title.length > 180 || !description || description.length > 20000) return fail(res, 400, 'INVALID_JAPANESE_CONTENT', 'Tên hoặc mô tả tiếng Nhật không hợp lệ.');
    const [result] = await pool.execute("UPDATE product_japanese_content SET title_ja = ?, description_ja = ?, status = 'READY', error_message = NULL, processed_at = UTC_TIMESTAMP() WHERE product_id = ?", [title, description, id]);
    if (!result.affectedRows) return fail(res, 404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy bản tiếng Nhật.');
    res.json({ ok: true });
  });
}

function startJapaneseWorker(pool) {
  const provider = activeProvider();
  if (!provider.key) return;
  let busy = false;
  let blockedUntil = 0;
  async function tick() {
    if (busy || Date.now() < blockedUntil) return;
    busy = true;
    try {
      await pool.execute("UPDATE product_japanese_content SET status = 'PENDING' WHERE status = 'PROCESSING' AND updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE)");
      const [jobs] = await pool.execute(`SELECT j.product_id AS productId, j.source_hash AS sourceHash
        FROM product_japanese_content j JOIN products p ON p.id = j.product_id
        WHERE j.status = 'PENDING' AND p.status = 'ACTIVE' ORDER BY j.requested_at LIMIT 1`);
      if (!jobs.length) return;
      const job = jobs[0];
      const [claim] = await pool.execute("UPDATE product_japanese_content SET status = 'PROCESSING', attempts = attempts + 1 WHERE product_id = ? AND source_hash = ? AND status = 'PENDING'", [job.productId, job.sourceHash]);
      if (!claim.affectedRows) return;
      try {
        const [[product]] = await pool.execute('SELECT name, description, material FROM products WHERE id = ?', [job.productId]);
        if (!product?.description?.trim()) throw new Error('Hãy thêm mô tả tiếng Việt trước khi tạo bản tiếng Nhật.');
        const [specifications] = await pool.execute('SELECT label, value FROM product_specifications WHERE product_id = ? ORDER BY sort_order, id', [job.productId]);
        const result = await generateJapanese(provider, product, specifications);
        await pool.execute("UPDATE product_japanese_content SET title_ja = ?, description_ja = ?, specifications_ja = ?, status = 'READY', error_message = NULL, processed_at = UTC_TIMESTAMP() WHERE product_id = ? AND source_hash = ? AND status = 'PROCESSING'", [result.titleJa, result.descriptionJa, JSON.stringify(result.specificationsJa), job.productId, job.sourceHash]);
      } catch (error) {
        if ([400, 401, 403, 429].includes(error.status)) blockedUntil = Date.now() + 5 * 60 * 1000;
        console.error('Japanese content generation failed:', job.productId, provider.name, error.code || error.message, error.status === 400 ? error.detail : '');
        await pool.execute("UPDATE product_japanese_content SET status = 'ERROR', error_message = ? WHERE product_id = ? AND source_hash = ? AND status = 'PROCESSING'", [String(error.message).slice(0, 500), job.productId, job.sourceHash]);
      }
    } catch (error) { console.error('Japanese content worker:', error.message); }
    finally { busy = false; }
  }
  const timer = setInterval(tick, 10000);
  timer.unref();
  tick();
}

module.exports = { queueJapanese, registerJapaneseRoutes, startJapaneseWorker };
