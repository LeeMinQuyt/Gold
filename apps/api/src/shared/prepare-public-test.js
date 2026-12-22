require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../../.env') });
const crypto = require('node:crypto');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bcrypt = require('bcryptjs');
const { pool } = require('../db/pool');

const accounts = [
  { table: 'customers', name: 'Khách hàng thử', email: 'khach.test@ymjewelry.test', role: 'CUSTOMER', phone: '0900000011' },
  { table: 'admin_users', name: 'Nhân viên thử', email: 'nhanvien.test@ymjewelry.test', role: 'STAFF' },
  { table: 'admin_users', name: 'Quản trị thử', email: 'admin.test@ymjewelry.test', role: 'ADMIN' }
];

async function count(connection, table) {
  const [[row]] = await connection.query(`SELECT COUNT(*) AS total FROM ${table}`);
  return Number(row.total);
}

async function main() {
  const connection = await pool.getConnection();
  try {
    const before = {
      orders: await count(connection, 'orders'),
      products: await count(connection, 'products'),
      customers: await count(connection, 'customers'),
      adminUsers: await count(connection, 'admin_users')
    };
    if (!process.argv.includes('--apply')) {
      console.log('DRY RUN — no rows changed:', before);
      console.log('Run with --apply only after reviewing these counts.');
      return;
    }
    const [[owner]] = await connection.execute("SELECT COUNT(*) AS total FROM admin_users WHERE role = 'OWNER' AND status = 'ACTIVE'");
    if (!owner.total) throw new Error('No active OWNER account; refusing to reset test data.');
    const credentials = accounts.map(account => ({ ...account, password: crypto.randomBytes(18).toString('base64url') }));
    for (const account of credentials) account.hash = await bcrypt.hash(account.password, 12);

    await connection.beginTransaction();
    try {
      await connection.execute('DELETE FROM orders');
      await connection.execute('DELETE FROM carts');
      await connection.execute('DELETE FROM inventory_movements');
      await connection.execute('DELETE FROM tiktok_product_links');
      await connection.execute('DELETE FROM product_variants');
      await connection.execute('DELETE FROM products');
      for (const account of credentials) {
        if (account.table === 'customers') {
          await connection.execute(
            "INSERT INTO customers (full_name, email, phone, password_hash, status) VALUES (?, ?, ?, ?, 'ACTIVE') ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), phone = VALUES(phone), password_hash = VALUES(password_hash), status = 'ACTIVE'",
            [account.name, account.email, account.phone, account.hash]
          );
        } else {
          await connection.execute(
            "INSERT INTO admin_users (full_name, email, password_hash, role, status) VALUES (?, ?, ?, ?, 'ACTIVE') ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), password_hash = VALUES(password_hash), role = VALUES(role), status = 'ACTIVE'",
            [account.name, account.email, account.hash, account.role]
          );
        }
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }

    const seeded = spawnSync(process.execPath, [path.resolve(__dirname, '../seed.js')], { stdio: 'inherit', env: { ...process.env, SEED_TEST_PRODUCTS: 'true' } });
    if (seeded.status !== 0) throw new Error('Catalog seed failed; rerun npm run db:seed before sharing the test site.');
    const [[seedCount]] = await connection.execute("SELECT COUNT(*) AS total FROM product_variants WHERE sku IN ('YM-SIL-001', 'YM-MOI-001', 'YM-SIL-002', 'YM-SIL-003', 'YM-TEST-MOI-001', 'YM-TEST-MOI-002', 'YM-TEST-MOI-003', 'YM-TEST-MOI-004', 'YM-TEST-SIL-001', 'YM-TEST-SIL-002', 'YM-TEST-SIL-003', 'YM-TEST-SIL-004', 'YM-TEST-SIL-005', 'YM-TEST-SIL-006')");
    const after = { orders: await count(connection, 'orders'), products: await count(connection, 'products'), seededVariants: Number(seedCount.total) };
    if (after.orders !== 0 || after.products !== 14 || after.seededVariants !== 14) throw new Error('Unexpected final counts: ' + JSON.stringify(after));
    for (const account of credentials) {
      const [[saved]] = await connection.execute(`SELECT password_hash AS hash, ${account.table === 'customers' ? "status" : "role, status"} FROM ${account.table} WHERE email = ?`, [account.email]);
      if (!saved || saved.status !== 'ACTIVE' || (saved.role && saved.role !== account.role) || !(await bcrypt.compare(account.password, saved.hash))) {
        throw new Error('Account verification failed: ' + account.email);
      }
    }
    console.log('Reset complete:', { before, after });
    console.log('TEST CREDENTIALS — save privately; passwords are not stored in the repository:');
    console.log(JSON.stringify(credentials.map(({ email, role, password }) => ({ email, role, password })), null, 2));
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
