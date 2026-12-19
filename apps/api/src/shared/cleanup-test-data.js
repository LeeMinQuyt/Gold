require("dotenv").config({ path: process.env.ENV_FILE || require("node:path").resolve(__dirname, "../../../.env") });
const { pool } = require("./db/pool");

async function cleanupTestData() {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [testOrders] = await connection.execute('SELECT COUNT(*) AS count FROM orders WHERE is_test = TRUE');
    await connection.execute('DELETE FROM orders WHERE is_test = TRUE');
    await connection.execute("DELETE FROM promotions WHERE code LIKE 'YMTEST%'");
    const [rows] = await connection.execute(
      `SELECT p.id AS productId, v.id AS variantId
       FROM products p
       LEFT JOIN product_variants v ON v.product_id = p.id
       WHERE p.slug LIKE 'test-ym-%' OR v.sku LIKE 'YM-TEST-%'`
    );
    const variantIds = [...new Set(rows.map(row => row.variantId).filter(Boolean))];
    const productIds = [...new Set(rows.map(row => row.productId))];
    if (variantIds.length) {
      const slots = variantIds.map(() => "?").join(", ");
      await connection.execute(`DELETE FROM cart_items WHERE variant_id IN (${slots})`, variantIds);
      await connection.execute(`DELETE FROM inventory_movements WHERE variant_id IN (${slots})`, variantIds);
    }
    if (productIds.length) {
      const slots = productIds.map(() => "?").join(", ");
      await connection.execute(`DELETE FROM product_category_map WHERE product_id IN (${slots})`, productIds);
      await connection.execute(`DELETE FROM product_images WHERE product_id IN (${slots})`, productIds);
      if (variantIds.length) {
        const variantSlots = variantIds.map(() => "?").join(", ");
        await connection.execute(`DELETE FROM product_variants WHERE id IN (${variantSlots})`, variantIds);
      }
      await connection.execute(`DELETE FROM products WHERE id IN (${slots})`, productIds);
    }
    await connection.commit();
    console.log(`Removed ${productIds.length} YM test products and ${testOrders[0].count} marked test orders. Other order item snapshots are preserved.`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

cleanupTestData().catch(error => {
  console.error("Test data cleanup failed:", error.message);
  process.exitCode = 1;
});
