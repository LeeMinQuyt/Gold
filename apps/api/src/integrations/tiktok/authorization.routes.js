const crypto = require('node:crypto');

const config = () => ({ key: process.env.TTS_APP_KEY, secret: process.env.TTS_APP_SECRET,
  service: process.env.TTS_SERVICE_ID, encryption: process.env.TTS_TOKEN_ENCRYPTION_KEY });
const configured = c => Boolean(c.key && c.secret && c.service && /^[a-f0-9]{64}$/i.test(c.encryption || ''));
const digest = value => crypto.createHash('sha256').update(value).digest('hex');

function seal(value, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  const body = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(x => x.toString('base64url')).join('.');
}
function unseal(value, key) {
  const [iv, tag, body] = String(value).split('.').map(x => Buffer.from(x, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}
function sign(path, params, body, secret) {
  const canonical = Object.entries(params).filter(([key]) => !['sign', 'access_token'].includes(key))
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => key + value).join('');
  return crypto.createHmac('sha256', secret).update(secret + path + canonical + body + secret).digest('hex');
}
async function openApi(path, token, params = {}, body = null) {
  const c = config();
  const query = { app_key: c.key, timestamp: String(Math.floor(Date.now() / 1000)), ...params };
  const serialized = body === null ? '' : JSON.stringify(body);
  query.sign = sign(path, query, serialized, c.secret);
  const response = await fetch(`https://open-api.tiktokglobalshop.com${path}?${new URLSearchParams(query)}`, {
    method: body === null ? 'GET' : 'POST',
    headers: { 'x-tts-access-token': token, 'Content-Type': 'application/json' },
    body: body === null ? undefined : serialized, signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`TikTok HTTP ${response.status}`);
  const result = await response.json();
  if (Number(result.code) !== 0) throw new Error(`TikTok code ${result.code}`);
  return result.data;
}
async function exchange(code) {
  const c = config();
  const url = new URL('https://auth.tiktok-shops.com/api/v2/token/get');
  url.search = new URLSearchParams({ app_key: c.key, app_secret: c.secret, auth_code: code, grant_type: 'authorized_code' }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`TikTok token HTTP ${response.status}`);
  const result = await response.json();
  if (Number(result.code) !== 0) throw new Error(`TikTok token code ${result.code}`);
  return result.data;
}
async function refreshToken(value) {
  const c = config();
  const url = new URL('https://auth.tiktok-shops.com/api/v2/token/refresh');
  url.search = new URLSearchParams({ app_key: c.key, app_secret: c.secret, refresh_token: value, grant_type: 'refresh_token' }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`TikTok refresh HTTP ${response.status}`);
  const result = await response.json();
  if (Number(result.code) !== 0) throw new Error(`TikTok refresh code ${result.code}`);
  return result.data;
}
function expiresAt(value) {
  const seconds = Number(value);
  if (!Number.isSafeInteger(seconds) || seconds < Date.now() / 1000 + 60 || seconds > 9999999999) throw new Error('Invalid TikTok token expiry');
  return new Date(seconds * 1000);
}
async function accessFor(pool, connectionId) {
  const c = config();
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[row]] = await db.execute('SELECT * FROM tiktok_seller_connections WHERE id = ? AND app_key = ? FOR UPDATE', [connectionId, c.key]);
    if (!row || row.status !== 'CONNECTED') throw new Error('TikTok connection unavailable');
    if (new Date(row.access_expires_at).getTime() > Date.now() + 5 * 60 * 1000) {
      await db.commit();
      return unseal(row.access_token_ciphertext, c.encryption);
    }
    if (new Date(row.refresh_expires_at).getTime() <= Date.now() + 60 * 1000) throw new Error('TikTok authorization expired');
    const data = await refreshToken(unseal(row.refresh_token_ciphertext, c.encryption));
    if (Number(data?.user_type) !== 0 || data.open_id !== row.seller_open_id || !data.access_token || !data.refresh_token ||
      !Array.isArray(data.granted_scopes) || !data.granted_scopes.includes('seller.product.basic'))
      throw new Error('TikTok seller identity or scope changed');
    await db.execute(`UPDATE tiktok_seller_connections SET access_token_ciphertext = ?, refresh_token_ciphertext = ?,
      access_expires_at = ?, refresh_expires_at = ?, granted_scopes = ? WHERE id = ?`,
      [seal(data.access_token, c.encryption), seal(data.refresh_token, c.encryption),
        expiresAt(data.access_token_expire_in), expiresAt(data.refresh_token_expire_in), JSON.stringify(data.granted_scopes), row.id]);
    await db.commit();
    return data.access_token;
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}

module.exports = function register({ app, pool, fail, checkOrigin, requireAdmin, requireEditor }) {
  app.get('/api/admin/integrations/tiktok/status', checkOrigin, requireAdmin, async (req, res) => {
    const [rows] = await pool.execute(`SELECT c.id AS connectionId, c.seller_name AS sellerName, c.status,
      s.id AS bindingId, s.shop_id AS shopId, s.shop_name AS shopName, s.region, s.selected
      FROM tiktok_seller_connections c LEFT JOIN tiktok_shop_bindings s ON s.connection_id = c.id
      WHERE c.app_key = ? ORDER BY c.id DESC, s.id`, [config().key || '']);
    res.json({ configured: configured(config()), shops: rows.map(row => ({ ...row, selected: Boolean(row.selected) })) });
  });

  app.post('/api/admin/integrations/tiktok/authorize', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const c = config();
    if (!configured(c)) return fail(res, 503, 'TIKTOK_NOT_CONFIGURED', 'Máy chủ chưa có đủ cấu hình TikTok.');
    const state = crypto.randomBytes(32).toString('base64url');
    await pool.execute(`INSERT INTO tiktok_authorization_flows (state_hash, admin_user_id, app_key, expires_at)
      VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))`, [digest(state), req.admin.id, c.key]);
    const url = new URL('https://services.tiktokshop.com/open/authorize');
    url.searchParams.set('service_id', c.service);
    url.searchParams.set('state', state);
    res.set('Cache-Control', 'no-store').json({ authorizationUrl: url.toString() });
  });

  app.post('/api/admin/integrations/tiktok/shops/:id/select', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, 'INVALID_SHOP', 'Shop không hợp lệ.');
    const [[shop]] = await pool.execute(`SELECT s.id, s.connection_id AS connectionId FROM tiktok_shop_bindings s
      JOIN tiktok_seller_connections c ON c.id = s.connection_id WHERE s.id = ? AND c.app_key = ?`, [id, config().key || '']);
    if (!shop) return fail(res, 404, 'SHOP_NOT_FOUND', 'Không tìm thấy shop đã cấp quyền.');
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      await db.execute('UPDATE tiktok_shop_bindings SET selected = FALSE WHERE connection_id = ?', [shop.connectionId]);
      await db.execute('UPDATE tiktok_shop_bindings SET selected = TRUE WHERE id = ?', [id]);
      await db.commit();
    } catch (error) { await db.rollback(); throw error; }
    finally { db.release(); }
    res.json({ selectedShopId: id });
  });

  app.post('/api/admin/integrations/tiktok/products/sync', checkOrigin, requireAdmin, requireEditor, async (req, res) => {
    const c = config();
    if (!configured(c)) return fail(res, 503, 'TIKTOK_NOT_CONFIGURED', 'Máy chủ chưa có đủ cấu hình TikTok.');
    const [[shop]] = await pool.execute(`SELECT s.id, s.shop_id AS shopId, s.shop_ciphertext AS cipher, s.connection_id AS connectionId
      FROM tiktok_shop_bindings s JOIN tiktok_seller_connections c ON c.id = s.connection_id
      WHERE s.selected = TRUE AND c.app_key = ? AND c.status = 'CONNECTED' ORDER BY s.id LIMIT 1`, [c.key]);
    if (!shop) return fail(res, 409, 'TIKTOK_SHOP_NOT_SELECTED', 'Hãy chọn shop TikTok trước khi đồng bộ.');
    try {
      const token = await accessFor(pool, shop.connectionId);
      const cipher = unseal(shop.cipher, c.encryption);
      let pageToken = '', imported = 0, pages = 0;
      do {
        const data = await openApi('/product/202502/products/search', token,
          { shop_cipher: cipher, page_size: '20', ...(pageToken ? { page_token: pageToken } : {}) }, { status: 'ACTIVATE' });
        for (const item of data?.products || []) {
          if (!/^\d{1,80}$/.test(String(item.id || ''))) continue;
          const detail = await openApi(`/product/202309/products/${item.id}`, token, { shop_cipher: cipher });
          const sku = detail?.skus?.find(x => x?.price?.currency === 'VND' && Number(x.price.sale_price) > 0);
          const price = Number(sku?.price?.sale_price);
          const name = String(detail?.title || '').trim().slice(0, 180);
          if (!name || !Number.isSafeInteger(price) || price < 1 || price > 999999999999) continue;
          const slug = `tiktok-${shop.shopId}-${item.id}`;
          const localSku = `TT-${crypto.createHash('sha256').update(`${shop.shopId}:${item.id}`).digest('hex').slice(0, 20).toUpperCase()}`;
          const photo = detail.main_images?.flatMap(x => x.urls || []).find(x => /^https:\/\//.test(x))?.slice(0, 1024) || null;
          const db = await pool.getConnection();
          try {
            await db.beginTransaction();
            const [[linked]] = await db.execute('SELECT product_id AS id FROM tiktok_product_links WHERE binding_id = ? AND external_product_id = ? FOR UPDATE', [shop.id, String(item.id)]);
            let productId = linked?.id;
            if (productId) {
              await db.execute('UPDATE products SET name = ? WHERE id = ?', [name, productId]);
              await db.execute('UPDATE product_variants SET price = ? WHERE product_id = ? AND is_default = TRUE', [price, productId]);
            } else {
              const [created] = await db.execute(`INSERT INTO products (name, slug, status) VALUES (?, ?, 'ACTIVE')`, [name, slug]);
              productId = created.insertId;
              // TikTok inventory is not shared with website checkout. Show the item with zero local stock until reviewed.
              await db.execute(`INSERT INTO product_variants (product_id, sku, variant_name, price, stock_quantity, is_default)
                VALUES (?, ?, 'Mặc định', ?, 0, TRUE)`, [productId, localSku, price]);
              await db.execute('INSERT INTO tiktok_product_links (binding_id, external_product_id, product_id) VALUES (?, ?, ?)', [shop.id, String(item.id), productId]);
            }
            if (photo) {
              await db.execute('DELETE FROM product_images WHERE product_id = ?', [productId]);
              await db.execute('INSERT INTO product_images (product_id, image_url, alt_text, is_primary) VALUES (?, ?, ?, TRUE)', [productId, photo, name]);
            }
            await db.execute('UPDATE tiktok_product_links SET synced_at = UTC_TIMESTAMP() WHERE binding_id = ? AND external_product_id = ?', [shop.id, String(item.id)]);
            await db.commit();
            imported++;
          } catch (error) { await db.rollback(); throw error; }
          finally { db.release(); }
        }
        pageToken = data?.next_page_token || '';
        pages++;
      } while (pageToken && pages < 10);
      res.json({ imported, hasMore: Boolean(pageToken) });
    } catch (error) {
      console.error('TikTok product sync failed:', error.message);
      return fail(res, 502, 'TIKTOK_SYNC_FAILED', 'Không thể đồng bộ sản phẩm. Kiểm tra quyền shop và thử lại.');
    }
  });

  app.get('/api/integrations/tiktok/callback', async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    const c = config();
    if (!configured(c)) return res.status(503).send('TikTok chưa được cấu hình.');
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(state)) return res.status(400).send('Phiên ủy quyền không hợp lệ.');
    const [claim] = await pool.execute(`UPDATE tiktok_authorization_flows SET claimed_at = UTC_TIMESTAMP()
      WHERE state_hash = ? AND app_key = ? AND claimed_at IS NULL AND expires_at > UTC_TIMESTAMP()`, [digest(state), c.key]);
    if (claim.affectedRows !== 1) return res.status(400).send('Phiên ủy quyền hết hạn hoặc đã sử dụng.');
    if (req.query.error) return res.status(400).send('Đã hủy cấp quyền TikTok.');
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code || code === 'null' || code.length > 2048 || (req.query.app_key && req.query.app_key !== c.key))
      return res.status(400).send('Mã ủy quyền hoặc ứng dụng không hợp lệ.');
    try {
      const data = await exchange(code);
      const scopes = Array.isArray(data?.granted_scopes) ? data.granted_scopes : [];
      if (Number(data?.user_type) !== 0 || !data.open_id || !data.access_token || !data.refresh_token ||
        !scopes.includes('seller.product.basic')) throw new Error('Seller identity or Product Basic scope missing');
      let shops = [];
      try { shops = (await openApi('/authorization/202309/shops', data.access_token))?.shops || []; }
      catch (error) { console.error('TikTok shop discovery pending:', error.message); }
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        await db.execute(`INSERT INTO tiktok_seller_connections (app_key, seller_open_id, seller_name, seller_region,
          granted_scopes, access_token_ciphertext, refresh_token_ciphertext, access_expires_at, refresh_expires_at, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE seller_name = VALUES(seller_name),
          seller_region = VALUES(seller_region), granted_scopes = VALUES(granted_scopes),
          access_token_ciphertext = VALUES(access_token_ciphertext), refresh_token_ciphertext = VALUES(refresh_token_ciphertext),
          access_expires_at = VALUES(access_expires_at), refresh_expires_at = VALUES(refresh_expires_at), status = VALUES(status)`,
          [c.key, data.open_id, data.seller_name || null, data.seller_base_region || null, JSON.stringify(scopes),
            seal(data.access_token, c.encryption), seal(data.refresh_token, c.encryption),
            expiresAt(data.access_token_expire_in), expiresAt(data.refresh_token_expire_in), shops.length ? 'CONNECTED' : 'PENDING_SHOP']);
        const [[saved]] = await db.execute('SELECT id FROM tiktok_seller_connections WHERE app_key = ? AND seller_open_id = ?', [c.key, data.open_id]);
        for (const shop of shops) {
          if (!shop.id || !shop.cipher) continue;
          await db.execute(`INSERT INTO tiktok_shop_bindings (connection_id, shop_id, shop_code, shop_name, region, shop_ciphertext)
            VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE shop_code = VALUES(shop_code),
            shop_name = VALUES(shop_name), region = VALUES(region), shop_ciphertext = VALUES(shop_ciphertext)`,
            [saved.id, shop.id, shop.code || null, shop.name || shop.id, shop.region || null, seal(shop.cipher, c.encryption)]);
        }
        await db.commit();
      } catch (error) { await db.rollback(); throw error; }
      finally { db.release(); }
      return res.type('text/plain; charset=utf-8').send(shops.length
        ? 'Đã kết nối TikTok Shop. Quay lại trang quản trị để chọn shop đồng bộ.'
        : 'Đã nhận quyền tài khoản Seller. Chưa đọc được danh sách shop; hãy kiểm tra quyền Shop Authorized Information trong Partner Center.');
    } catch (error) {
      // Never log the token URL, response or temporary authorization code.
      console.error('TikTok authorization failed:', error.message);
      return res.status(502).send('Kết nối TikTok chưa hoàn tất. Vui lòng thử lại từ trang quản trị.');
    }
  });
};

module.exports.openApi = openApi;
module.exports.unseal = unseal;
module.exports.configured = configured;
module.exports.config = config;
