require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../.env') });
const { pool } = require('../src/db/pool');

async function main() {
  const sku = process.env.TEST_SKU || '';
  const email = process.env.TEST_ADMIN_EMAIL || '';
  if (!sku.startsWith('YM-BROWSER-TEST-') || !email.startsWith('browser-test-') || !email.endsWith('@example.test')) {
    throw new Error('Only browser test SKU and browser test admin email may be cleaned.');
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[product]] = await connection.execute(
      'SELECT p.id, v.id AS variantId FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.sku = ? FOR UPDATE',
      [sku]
    );
    if (product) {
      const [[refs]] = await connection.execute(
        `SELECT (SELECT COUNT(*) FROM order_items WHERE variant_id = ?) AS orders,
          (SELECT COUNT(*) FROM cart_items WHERE variant_id = ?) AS carts`,
        [product.variantId, product.variantId]
      );
      if (Number(refs.orders) || Number(refs.carts)) throw new Error('Test product has cart/order references; cleanup stopped.');
      await connection.execute('DELETE FROM product_variants WHERE id = ?', [product.variantId]);
      await connection.execute('DELETE FROM products WHERE id = ?', [product.id]);
    }
    await connection.execute('DELETE FROM admin_users WHERE email = ?', [email]);
    await connection.commit();
    console.log('Browser test product and admin account removed.');
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
