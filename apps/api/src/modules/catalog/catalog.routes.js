module.exports = function registerCatalogRoutes(ctx) {
  const { app, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, cookieHeader, part, setSessionCookie, secure, maxAge, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, token, tlv, length, crc16Ccitt, crc, asciiName, makeTransferContent, code, name, makeVietQrPayload, beneficiary, merchant, payload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, durationDays, expiresAt, requireCustomer, getOrCreateCart, guestToken, connection, customerCartId, guestCartId, cartId, quantity, readCart, normalized, shippingFees, createOrderCode, datePart, checkoutOrderResponse, payment, expirePendingBankTransfers, pool } = ctx;

  app.get("/api/categories", async (req, res) => {
    const [rows] = await pool.execute(
      "SELECT id, parent_id AS parentId, name, slug, description FROM categories WHERE is_active = TRUE ORDER BY sort_order, name"
    );
    res.json({ items: rows });
  });
  
  const typeToSlug = {
    necklace: "day-chuyen-bac",
    bracelet: "lac-tay-bac",
    ring: "nhan-bac",
    "mens-ring": "nhan-nam-bac",
    earring: "khuyen-tai-bac",
    wristlet: "vong-tay-bac",
    pendant: "mat-day-chuyen-bac",
    anklet: "lac-chan-bac"
  };
  const typeToSlugs = { ...Object.fromEntries(Object.entries(typeToSlug).map(([type, slug]) => [type, [slug]])) };
  typeToSlugs.necklace.push("day-chuyen-moissanite");
  typeToSlugs.bracelet.push("lac-tay-moissanite");
  typeToSlugs.ring.push("nhan-moissanite");
  typeToSlugs.earring = ["khuyen-tai-bac", "khuyen-tai-moissanite"];
  typeToSlugs.pendant.push("mat-day-chuyen-moissanite");
  const slugToType = Object.fromEntries(Object.entries(typeToSlug).map(([type, slug]) => [slug, type]));
  slugToType["khuyen-tai-moissanite"] = "earring";
  slugToType["day-chuyen-moissanite"] = "necklace";
  slugToType["lac-tay-moissanite"] = "bracelet";
  slugToType["nhan-moissanite"] = "ring";
  slugToType["mat-day-chuyen-moissanite"] = "pendant";
  
  app.get("/api/products", async (req, res) => {
    const conditions = ["p.status = 'ACTIVE'", "v.status = 'ACTIVE'", "v.is_default = TRUE"];
    const parameters = [];
    const group = typeof req.query.group === "string" ? req.query.group : "";
    const type = typeof req.query.type === "string" ? req.query.type : "";
    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (group) {
      const groupSlug = group === "silver" ? "bac-xi-kim" : group;
      conditions.push(`EXISTS (SELECT 1 FROM product_category_map gm
        JOIN categories gc ON gc.id = gm.category_id
        LEFT JOIN categories gp ON gp.id = gc.parent_id
        WHERE gm.product_id = p.id AND (gc.slug = ? OR gp.slug = ?))`);
      parameters.push(groupSlug, groupSlug);
    }
    if (type && typeToSlugs[type]) {
      const slugs = typeToSlugs[type];
      conditions.push(`EXISTS (SELECT 1 FROM product_category_map tm JOIN categories tc ON tc.id = tm.category_id
        WHERE tm.product_id = p.id AND tc.slug IN (${slugs.map(() => "?").join(", ")}))`);
      parameters.push(...slugs);
    }
    if (search) {
      conditions.push("(p.name LIKE ? OR p.material LIKE ? OR p.description LIKE ?)");
      const query = `%${search}%`;
      parameters.push(query, query, query);
    }
    const minPrice = Number(req.query.minPrice);
    const maxPrice = Number(req.query.maxPrice);
    if (req.query.minPrice !== undefined && Number.isFinite(minPrice) && minPrice >= 0) {
      conditions.push("v.price >= ?");
      parameters.push(minPrice);
    }
    if (req.query.maxPrice !== undefined && Number.isFinite(maxPrice) && maxPrice >= 0) {
      conditions.push("v.price <= ?");
      parameters.push(maxPrice);
    }
    const sort = {
      "price-asc": "v.price ASC, p.name ASC",
      "price-desc": "v.price DESC, p.name ASC",
      name: "p.name ASC"
    }[req.query.sort] || "p.created_at DESC, p.id ASC";
    const [rows] = await pool.execute(
      `SELECT p.id, v.id AS variantId, p.name, p.slug, p.material AS meta, v.sku, v.price,
        GREATEST(v.stock_quantity - v.reserved_quantity, 0) AS stockQuantity,
        (SELECT c.slug FROM product_category_map pcm JOIN categories c ON c.id = pcm.category_id
         WHERE pcm.product_id = p.id ORDER BY c.parent_id IS NULL, c.sort_order LIMIT 1) AS typeSlug,
        (SELECT parent.slug FROM product_category_map pcm JOIN categories c ON c.id = pcm.category_id
         JOIN categories parent ON parent.id = c.parent_id
         WHERE pcm.product_id = p.id ORDER BY c.sort_order LIMIT 1) AS groupSlug,
        (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id
         ORDER BY pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS image
       FROM products p
       JOIN product_variants v ON v.product_id = p.id
       WHERE ${conditions.join(" AND ")}
       ORDER BY ${sort}`,
      parameters
    );
    const items = rows.map(row => ({
      ...row,
      type: slugToType[row.typeSlug] || row.typeSlug || "other",
      group: row.groupSlug === "bac-xi-kim" ? "silver" : row.groupSlug,
      price: Number(row.price),
      stockQuantity: Number(row.stockQuantity)
    }));
    res.json({ items });
  });

  app.get("/api/products/:id", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_PRODUCT", "Sản phẩm không hợp lệ.");
    const [[product]] = await pool.execute(
      `SELECT id, name, slug, description, material FROM products WHERE id = ? AND status = 'ACTIVE' LIMIT 1`, [id]
    );
    if (!product) return fail(res, 404, "PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm.");
    const [variants] = await pool.execute(
      `SELECT id, sku, variant_name AS variantName, price,
       GREATEST(stock_quantity - reserved_quantity, 0) AS stockQuantity, is_default AS isDefault
       FROM product_variants WHERE product_id = ? AND status = 'ACTIVE' ORDER BY is_default DESC, id`, [id]
    );
    const [images] = await pool.execute(
      `SELECT image_url AS url, alt_text AS alt FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order, id`, [id]
    );
    const [categories] = await pool.execute(
      `SELECT c.name, c.slug FROM product_category_map pcm JOIN categories c ON c.id = pcm.category_id
       WHERE pcm.product_id = ? ORDER BY c.sort_order, c.id`, [id]
    );
    const [specifications] = await pool.execute(
      `SELECT label, value FROM product_specifications WHERE product_id = ? ORDER BY sort_order, id`, [id]
    );
    res.json({ product, variants: variants.map(v => ({ ...v, price: Number(v.price), stockQuantity: Number(v.stockQuantity) })), images, categories, specifications });
  });
};
