require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../.env') });
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db/pool');

const base = process.env.TEST_API_URL || 'http://127.0.0.1:3000';
const origin = 'http://localhost:4174';
const unique = crypto.randomBytes(5).toString('hex');
const email = `crud-${unique}@example.test`;
const password = `Test-${crypto.randomBytes(16).toString('hex')}`;
const sku = `YM-CRUD-${unique.toUpperCase()}`;
const slug = `test-admin-crud-${unique}`;
let adminId;
let staffId;
let productId;

async function call(path, options = {}, cookie = '') {
  const response = await fetch(base + path, { ...options, headers: { origin, ...(options.body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) } });
  const body = await response.json();
  return { status: response.status, body, cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
}
function expect(value, message) { if (!value) throw new Error(message); }
async function run() {
  const [[category]] = await pool.execute('SELECT id FROM categories WHERE is_active = TRUE AND parent_id IS NOT NULL LIMIT 1');
  expect(category, 'Cần có danh mục dữ liệu mẫu để test.');
  const passwordHash = await bcrypt.hash(password, 12);
  const [admin] = await pool.execute("INSERT INTO admin_users (full_name, email, password_hash, role) VALUES ('CRUD Test', ?, ?, 'OWNER')", [email, passwordHash]);
  adminId = admin.insertId;
  const payload = { name: `Sản phẩm CRUD ${unique}`, slug, sku, categoryId: Number(category.id), price: 560000, stockQuantity: 4, status: 'ACTIVE', description: 'Sản phẩm kiểm thử CRUD', material: 'Bạc 925', images: [{ url: 'https://example.test/ring.jpg', alt: 'Nhẫn bạc' }], specifications: [{ label: 'Chất liệu', value: 'Bạc 925' }] };

  let result = await call('/api/admin/products');
  expect(result.status === 401, 'Danh sách phải yêu cầu phiên quản trị.');
  result = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password: 'wrong' }) });
  expect(result.status === 401, 'Sai mật khẩu phải bị từ chối.');
  result = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  expect(result.status === 200 && result.cookie, 'Đăng nhập quản trị thất bại.');
  const cookie = result.cookie;
  const [staff] = await pool.execute("INSERT INTO admin_users (full_name, email, password_hash, role) VALUES ('CRUD Staff Test', ?, ?, 'STAFF')", [`staff-${email}`, passwordHash]);
  staffId = staff.insertId;
  result = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: `staff-${email}`, password }) });
  expect(result.status === 200, 'Nhân viên không đăng nhập được.');
  const staffCookie = result.cookie;
  result = await call('/api/admin/products', {}, staffCookie);
  expect(result.status === 200, 'Nhân viên phải xem được danh sách.');
  result = await call('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) }, staffCookie);
  expect(result.status === 403, 'Nhân viên không được tạo sản phẩm.');

  result = await call('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) }, cookie);
  expect(result.status === 201, 'Tạo sản phẩm thất bại.');
  productId = result.body.product.id;
  expect(result.body.product.sku === sku && result.body.product.images.length === 1, 'Dữ liệu tạo chưa đầy đủ.');
  console.log('PASS create');

  const [[japaneseQueued]] = await pool.execute('SELECT source_hash AS sourceHash, status FROM product_japanese_content WHERE product_id = ?', [productId]);
  expect(japaneseQueued?.status === 'PENDING', 'Sản phẩm đang bán phải được xếp hàng tạo nội dung tiếng Nhật.');
  result = await call('/api/admin/japanese-products', {}, cookie);
  expect(result.status === 200 && result.body.items.some(item => item.id === productId), 'Danh sách tiếng Nhật không hiển thị sản phẩm mới.');
  result = await call(`/api/admin/japanese-products/${productId}`, { method: 'PUT', body: JSON.stringify({ titleJa: '銀のリング', descriptionJa: 'シルバー925のリングです。' }) }, cookie);
  expect(result.status === 200, 'Không lưu được bản tiếng Nhật chỉnh tay.');
  result = await call(`/api/admin/japanese-products/${productId}/regenerate`, { method: 'POST' }, cookie);
  expect(result.status === 200, 'Không xếp lại được việc tạo nội dung tiếng Nhật.');
  console.log('PASS Japanese content queue/list/edit/regenerate');

  result = await call(`/api/admin/products/${productId}`, {}, cookie);
  expect(result.status === 200 && result.body.product.specifications[0].value === 'Bạc 925', 'Chi tiết sản phẩm thất bại.');
  result = await call(`/api/admin/products?q=${encodeURIComponent(sku)}`, {}, cookie);
  expect(result.status === 200 && result.body.items.some(item => item.id === productId), 'Danh sách/tìm kiếm sản phẩm thất bại.');
  result = await call(`/api/products/${productId}`);
  expect(result.status === 200, 'Sản phẩm đang bán chưa hiện trên website.');
  console.log('PASS detail/list/customer catalog');

  result = await call('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) }, cookie);
  expect(result.status === 409, 'SKU/slug trùng phải bị từ chối.');
  result = await call('/api/admin/products', { method: 'POST', body: JSON.stringify({ ...payload, slug: `${slug}-bad`, sku: `${sku}-BAD`, stockQuantity: -1 }) }, cookie);
  expect(result.status === 400, 'Tồn âm phải bị từ chối.');
  const csrf = await fetch(base + `/api/admin/products/${productId}`, { method: 'DELETE', headers: { origin: 'https://evil.example', cookie } });
  expect(csrf.status === 403, 'Origin lạ phải bị từ chối.');
  console.log('PASS validation/security');

  result = await call(`/api/admin/products/${productId}`, { method: 'PUT', body: JSON.stringify({ ...payload, name: 'Nhẫn CRUD đã sửa', price: 780000, stockQuantity: 6, images: [] }) }, cookie);
  expect(result.status === 200 && result.body.product.price === 780000 && result.body.product.images.length === 0, 'Cập nhật sản phẩm thất bại.');
  const [[japaneseUpdated]] = await pool.execute('SELECT source_hash AS sourceHash, status FROM product_japanese_content WHERE product_id = ?', [productId]);
  expect(japaneseUpdated.sourceHash !== japaneseQueued.sourceHash && japaneseUpdated.status === 'PENDING', 'Sửa tên sản phẩm phải xếp việc dịch mới.');
  result = await call(`/api/admin/products/${productId}`, { method: 'PUT', body: JSON.stringify({ ...payload, sku: `${sku}-X` }) }, cookie);
  expect(result.status === 409, 'Đổi SKU phải bị từ chối.');
  await pool.execute('UPDATE product_variants SET reserved_quantity = 2 WHERE product_id = ?', [productId]);
  result = await call(`/api/admin/products/${productId}`, { method: 'PUT', body: JSON.stringify({ ...payload, stockQuantity: 1 }) }, cookie);
  expect(result.status === 409 && result.body.error.code === 'STOCK_RESERVED', 'Không được giảm tồn dưới số hàng đã giữ.');
  await pool.execute('UPDATE product_variants SET reserved_quantity = 0 WHERE product_id = ?', [productId]);
  console.log('PASS update');

  result = await call(`/api/admin/products/${productId}`, { method: 'DELETE' }, cookie);
  expect(result.status === 200 && result.body.product.status === 'ARCHIVED', 'Lưu trữ sản phẩm thất bại.');
  result = await call(`/api/products/${productId}`);
  expect(result.status === 404, 'Sản phẩm lưu trữ còn xuất hiện trên website.');
  result = await call(`/api/admin/products/${productId}`, {}, cookie);
  expect(result.status === 200, 'Sản phẩm lưu trữ cần còn chi tiết trong Admin.');
  console.log('PASS archive');

  result = await call('/api/admin/logout', { method: 'POST' }, cookie);
  expect(result.status === 200, 'Đăng xuất thất bại.');
  result = await call('/api/admin/products', {}, cookie);
  expect(result.status === 401, 'Phiên đăng xuất còn truy cập được.');
  console.log('PASS logout');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  try {
    if (productId) {
      await pool.execute('DELETE FROM product_variants WHERE product_id = ?', [productId]);
      await pool.execute('DELETE FROM products WHERE id = ?', [productId]);
    }
    if (adminId) await pool.execute('DELETE FROM admin_users WHERE id = ?', [adminId]);
    if (staffId) await pool.execute('DELETE FROM admin_users WHERE id = ?', [staffId]);
  } catch (error) { console.error('Test cleanup failed:', error); process.exitCode = 1; }
  await pool.end();
});
