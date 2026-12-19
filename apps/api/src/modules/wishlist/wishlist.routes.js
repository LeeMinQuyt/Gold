module.exports = function registerWishlistRoutes({ app, pool, requireCustomer, fail }) {
  app.get("/api/customers/me/wishlist", requireCustomer, async (req, res) => {
    const [items] = await pool.execute(
      `SELECT p.id, p.name, p.material AS meta, v.price, v.id AS variantId,
       GREATEST(v.stock_quantity - v.reserved_quantity, 0) AS stockQuantity,
       (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY is_primary DESC, sort_order, id LIMIT 1) AS image
       FROM wishlists w JOIN wishlist_items wi ON wi.wishlist_id = w.id
       JOIN products p ON p.id = wi.product_id
       LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_default = TRUE AND v.status = 'ACTIVE'
       WHERE w.customer_id = ? AND p.status = 'ACTIVE' ORDER BY wi.created_at DESC, p.id DESC`, [req.customer.id]
    );
    res.json({ items: items.map(item => ({ ...item, price: item.price === null ? null : Number(item.price), stockQuantity: Number(item.stockQuantity || 0) })) });
  });

  app.post("/api/customers/me/wishlist/:productId", requireCustomer, async (req, res) => {
    const id = Number(req.params.productId);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_PRODUCT", "Sản phẩm không hợp lệ.");
    const [[product]] = await pool.execute("SELECT id FROM products WHERE id = ? AND status = 'ACTIVE'", [id]);
    if (!product) return fail(res, 404, "PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("INSERT IGNORE INTO wishlists (customer_id) VALUES (?)", [req.customer.id]);
      const [[list]] = await connection.execute("SELECT id FROM wishlists WHERE customer_id = ?", [req.customer.id]);
      await connection.execute("INSERT IGNORE INTO wishlist_items (wishlist_id, product_id) VALUES (?, ?)", [list.id, id]);
      await connection.commit();
      res.status(201).json({ saved: true });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });

  app.delete("/api/customers/me/wishlist/:productId", requireCustomer, async (req, res) => {
    const id = Number(req.params.productId);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_PRODUCT", "Sản phẩm không hợp lệ.");
    await pool.execute(
      "DELETE wi FROM wishlist_items wi JOIN wishlists w ON w.id = wi.wishlist_id WHERE w.customer_id = ? AND wi.product_id = ?",
      [req.customer.id, id]
    );
    res.json({ saved: false });
  });
};
