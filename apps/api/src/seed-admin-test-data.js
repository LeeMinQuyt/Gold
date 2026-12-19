require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../.env') });
const { pool } = require('./db/pool');

const fixtures = [
  { code: 'YMTESTWEBPENDING01', source: 'WEB', status: 'PENDING', method: 'COD', payment: 'UNPAID', name: 'Khách thử Web 01', phone: '0900000001', days: 0 },
  { code: 'YMTESTWEBCONFIRM02', source: 'WEB', status: 'CONFIRMED', method: 'COD', payment: 'UNPAID', name: 'Khách thử Web 02', phone: '0900000002', days: 1 },
  { code: 'YMTESTWEBSHIPPED03', source: 'WEB', status: 'SHIPPED', method: 'COD', payment: 'UNPAID', name: 'Khách thử Web 03', phone: '0900000003', days: 2 },
  { code: 'YMTESTSTOREPAID04', source: 'STORE', status: 'COMPLETED', method: 'CASH', payment: 'PAID', name: 'Khách thử tại quầy', phone: '0900000004', days: 3 },
  { code: 'YMTESTWEBFINISH05', source: 'WEB', status: 'COMPLETED', method: 'COD', payment: 'PAID', name: 'Khách thử Web 05', phone: '0900000005', days: 4 }
];

async function main() {
  const [[variant]] = await pool.execute("SELECT v.id, v.sku, v.variant_name AS variantName, v.price, p.name FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.status = 'ACTIVE' AND v.status = 'ACTIVE' ORDER BY v.id LIMIT 1");
  if (!variant) throw new Error('Cần nạp sản phẩm trước khi nạp đơn thử.');
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    for (const f of fixtures) {
      const [[exists]] = await db.execute('SELECT id FROM orders WHERE order_code = ?', [f.code]);
      if (exists) continue;
      const [created] = await db.execute(
        `INSERT INTO orders (order_code, source_channel, is_test, status, payment_method, payment_status,
         recipient_name, recipient_phone, shipping_address_line, shipping_province,
         subtotal_amount, total_amount, created_at, delivered_at, completed_at, completion_source)
         VALUES (?, ?, TRUE, ?, ?, ?, ?, ?, ?, 'TP. Hồ Chí Minh', ?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY),
         NULL, IF(? = 'COMPLETED', DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY), NULL), IF(? = 'COMPLETED', 'STAFF', NULL))`,
        [f.code, f.source, f.status, f.method, f.payment, f.name, f.phone,
          f.source === 'STORE' ? 'Nhận tại cửa hàng' : 'Địa chỉ thử, không giao', variant.price, variant.price,
          f.days, f.status, f.days, f.status]
      );
      await db.execute(`INSERT INTO order_items (order_id, variant_id, sku_snapshot, product_name_snapshot, variant_name_snapshot,
        unit_price, quantity, line_total) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        [created.insertId, variant.id, variant.sku, variant.name, variant.variantName, variant.price, variant.price]);
      await db.execute(`INSERT INTO payments (order_id, method, status, amount, paid_at) VALUES (?, ?, ?, ?, IF(? = 'PAID', UTC_TIMESTAMP(), NULL))`,
        [created.insertId, f.method, f.payment === 'PAID' ? 'PAID' : 'PENDING', variant.price, f.payment]);
      await db.execute('INSERT INTO order_status_history (order_id, new_status, note) VALUES (?, ?, ?)',
        [created.insertId, f.status, 'Dữ liệu thử; không phát sinh giao dịch thật']);
    }
    await db.execute(`INSERT INTO promotions (code, name, description, discount_type, discount_value, channel, is_active)
      VALUES ('YMTESTWELCOME', 'Ưu đãi dùng để thử giao diện', 'Dữ liệu thử, chưa áp dụng vào checkout.', 'PERCENT', 10, 'WEB', FALSE)
      ON DUPLICATE KEY UPDATE code = code`);
    await db.commit();
    console.log('Seeded test orders and promotion in MySQL (idempotent).');
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); await pool.end(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; pool.end(); });
