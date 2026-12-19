require("dotenv").config({ path: process.env.ENV_FILE || require("node:path").resolve(__dirname, "../../../.env") });
const { pool } = require("./db/pool");

async function ensureCategory(parentId, name, slug, sortOrder) {
  await pool.execute(
    `INSERT INTO categories (parent_id, name, slug, sort_order, is_active)
     VALUES (?, ?, ?, ?, TRUE)
     ON DUPLICATE KEY UPDATE parent_id = VALUES(parent_id), name = VALUES(name), sort_order = VALUES(sort_order), is_active = TRUE`,
    [parentId, name, slug, sortOrder]
  );
  const [rows] = await pool.execute("SELECT id FROM categories WHERE slug = ?", [slug]);
  return rows[0].id;
}

async function seedProduct(product, categoryId) {
  // SKU identifies a seeded product even if an admin later changes its slug or archives it.
  const [[existingVariant]] = await pool.execute('SELECT product_id AS productId FROM product_variants WHERE sku = ? LIMIT 1', [product.sku]);
  if (existingVariant) return;
  await pool.execute(
    `INSERT INTO products (name, slug, description, material, status)
     VALUES (?, ?, ?, ?, 'ACTIVE')
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [product.name, product.slug, product.description, product.material]
  );
  const [[savedProduct]] = await pool.execute("SELECT id FROM products WHERE slug = ?", [product.slug]);
  await pool.execute(
    `INSERT INTO product_variants (product_id, sku, variant_name, price, stock_quantity, is_default, status)
     VALUES (?, ?, 'Mặc định', ?, 10, TRUE, 'ACTIVE')
     ON DUPLICATE KEY UPDATE sku = VALUES(sku)`,
    [savedProduct.id, product.sku, product.price]
  );
  await pool.execute("INSERT IGNORE INTO product_category_map (product_id, category_id) VALUES (?, ?)", [savedProduct.id, categoryId]);
  const [images] = await pool.execute("SELECT id FROM product_images WHERE product_id = ? LIMIT 1", [savedProduct.id]);
  if (!images.length) {
    await pool.execute(
      "INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, 0, TRUE)",
      [savedProduct.id, product.image, product.name]
    );
  }
  if (product.specifications?.length) {
    await pool.execute(
      "UPDATE products SET description = ? WHERE id = ? AND description LIKE 'Sản phẩm dữ liệu thử%'",
      [product.description, savedProduct.id]
    );
    for (const [index, [label, value]] of product.specifications.entries()) {
      await pool.execute(
        "INSERT IGNORE INTO product_specifications (product_id, label, value, sort_order) VALUES (?, ?, ?, ?)",
        [savedProduct.id, label, value, index]
      );
    }
  }
}

async function seedBankAccount() {
  await pool.execute(
    `INSERT INTO store_bank_accounts (bank_name, bank_bin, account_number, account_name, is_active)
     VALUES ('TPBank', '970423', '04251956901', 'Lê Bình Cương Quyết', TRUE)
     ON DUPLICATE KEY UPDATE bank_name = VALUES(bank_name), account_name = VALUES(account_name), is_active = TRUE`,
    []
  );
}

async function seed() {
  const moissaniteId = await ensureCategory(null, "Trang sức Moissanite", "moissanite", 1);
  const silverId = await ensureCategory(null, "Trang sức bạc xi kim", "bac-xi-kim", 2);
  const moissaniteEarring = await ensureCategory(moissaniteId, "Bông tai Moissanite", "khuyen-tai-moissanite", 1);
  const moissaniteNecklace = await ensureCategory(moissaniteId, "Dây chuyền Moissanite", "day-chuyen-moissanite", 2);
  const moissaniteRing = await ensureCategory(moissaniteId, "Nhẫn Moissanite", "nhan-moissanite", 3);
  const moissaniteBracelet = await ensureCategory(moissaniteId, "Lắc tay Moissanite", "lac-tay-moissanite", 4);
  const moissanitePendant = await ensureCategory(moissaniteId, "Mặt dây Moissanite", "mat-day-chuyen-moissanite", 5);
  const silverNecklace = await ensureCategory(silverId, "Dây chuyền bạc", "day-chuyen-bac", 1);
  const silverBracelet = await ensureCategory(silverId, "Lắc tay bạc", "lac-tay-bac", 2);
  const silverRing = await ensureCategory(silverId, "Nhẫn bạc", "nhan-bac", 3);
  const silverMensRing = await ensureCategory(silverId, "Nhẫn nam bạc", "nhan-nam-bac", 4);
  const silverEarring = await ensureCategory(silverId, "Bông tai bạc / Khuyên tai bạc", "khuyen-tai-bac", 5);
  const silverWristlet = await ensureCategory(silverId, "Vòng tay bạc", "vong-tay-bac", 6);
  const silverPendant = await ensureCategory(silverId, "Mặt dây chuyền bạc", "mat-day-chuyen-bac", 7);
  const silverAnklet = await ensureCategory(silverId, "Lắc chân bạc", "lac-chan-bac", 8);

  const products = [
    { sku: "YM-SIL-001", slug: "vong-co-solenne", name: "Vòng cổ Solenne", material: "Bạc 925 mạ vàng 18K", description: "Vòng cổ bạc 925 mạ vàng 18K.", price: 1290000, image: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=82", categoryId: silverNecklace },
    { sku: "YM-MOI-001", slug: "khuyen-tai-lumiere", name: "Khuyên tai Lumière", material: "Bạc 925 · Đá Moissanite", description: "Khuyên tai bạc 925 đính đá Moissanite.", price: 890000, image: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=82", categoryId: moissaniteEarring },
    { sku: "YM-SIL-002", slug: "nhan-etoile", name: "Nhẫn Étoile", material: "Bạc 925 mạ vàng 18K", description: "Nhẫn bạc 925 mạ vàng 18K.", price: 1150000, image: "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=82", categoryId: silverRing },
    { sku: "YM-SIL-003", slug: "vong-tay-celeste", name: "Vòng tay Céleste", material: "Bạc 925 · Chế tác thủ công", description: "Vòng tay bạc 925 chế tác thủ công.", price: 1490000, image: "https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=82", categoryId: silverBracelet },
    { sku: "YM-TEST-MOI-001", slug: "test-ym-nhan-lumiere", name: "Mẫu thử YM · Nhẫn Lumière", material: "Bạc 925 · Đá Moissanite", description: "Sản phẩm dữ liệu thử, dùng kiểm tra danh mục và lọc giá.", price: 2490000, image: "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=82", categoryId: moissaniteRing },
    { sku: "YM-TEST-MOI-002", slug: "test-ym-day-chuyen-etoile", name: "Mẫu thử YM · Dây chuyền Étoile", material: "Bạc 925 · Đá Moissanite", description: "Sản phẩm dữ liệu thử thuộc bộ sưu tập Moissanite.", price: 1890000, image: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=82", categoryId: moissaniteNecklace },
    { sku: "YM-TEST-MOI-003", slug: "test-ym-lac-tay-celeste", name: "Mẫu thử YM · Lắc tay Céleste", material: "Bạc 925 · Đá Moissanite", description: "Sản phẩm dữ liệu thử thuộc bộ sưu tập Moissanite.", price: 3290000, image: "https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=82", categoryId: moissaniteBracelet },
    { sku: "YM-TEST-MOI-004", slug: "test-ym-mat-day-aurora", name: "Mẫu thử YM · Mặt dây Aurora", material: "Bạc 925 · Đá Moissanite", description: "Sản phẩm dữ liệu thử thuộc bộ sưu tập Moissanite.", price: 790000, image: "https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=800&q=82", categoryId: moissanitePendant },
    { sku: "YM-TEST-SIL-001", slug: "test-ym-nhan-nam-bac", name: "Mẫu thử YM · Nhẫn nam bạc", material: "Bạc 925 xi bạch kim", description: "Mẫu nhẫn bạc 925 hoàn thiện với bề mặt xi bạch kim, mang sắc trắng ánh kim. Đá CZ màu trắng trong tạo điểm nhấn thanh lịch, dễ kết hợp với trang phục hằng ngày hoặc trong những dịp đặc biệt. Hãy bảo quản riêng và hạn chế tiếp xúc với hóa chất để giữ bề mặt sáng đẹp.", price: 990000, image: "https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=82", categoryId: silverMensRing, specifications: [["Hàm lượng bạc", "Tối thiểu 92,5%"], ["Bề mặt", "Xi bạch kim"], ["Màu sắc", "Trắng ánh kim"], ["Đá đính", "CZ (Cubic Zirconia – đá nhân tạo)"], ["Màu đá", "Trắng trong"], ["Công dụng", "Trang sức đeo làm đẹp, phụ kiện thời trang hằng ngày"], ["Xuất xứ", "Việt Nam"]] },
    { sku: "YM-TEST-SIL-002", slug: "test-ym-bong-tai-bac", name: "Mẫu thử YM · Bông tai bạc", material: "Bạc 925", description: "Sản phẩm dữ liệu thử cho danh mục bông tai bạc.", price: 450000, image: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=82", categoryId: silverEarring },
    { sku: "YM-TEST-SIL-003", slug: "test-ym-vong-tay-bac", name: "Mẫu thử YM · Vòng tay bạc", material: "Bạc 925 xi vàng hồng", description: "Sản phẩm dữ liệu thử cho danh mục vòng tay bạc.", price: 2200000, image: "https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=82", categoryId: silverWristlet },
    { sku: "YM-TEST-SIL-004", slug: "test-ym-mat-day-bac", name: "Mẫu thử YM · Mặt dây bạc", material: "Bạc 925", description: "Sản phẩm dữ liệu thử cho danh mục mặt dây chuyền bạc.", price: 650000, image: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=82", categoryId: silverPendant },
    { sku: "YM-TEST-SIL-005", slug: "test-ym-lac-chan-bac", name: "Mẫu thử YM · Lắc chân bạc", material: "Bạc 925", description: "Sản phẩm dữ liệu thử cho danh mục lắc chân bạc.", price: 550000, image: "https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=800&q=82", categoryId: silverAnklet },
    { sku: "YM-TEST-SIL-006", slug: "test-ym-day-chuyen-bac", name: "Mẫu thử YM · Dây chuyền bạc", material: "Bạc 925 mạ vàng 18K", description: "Sản phẩm dữ liệu thử để kiểm tra tìm kiếm và sắp xếp.", price: 1150000, image: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=82", categoryId: silverNecklace }
  ];
  const includeTestProducts = String(process.env.SEED_TEST_PRODUCTS || "true").toLowerCase() === "true";
  const catalogProducts = products.filter(product => includeTestProducts || !product.sku.startsWith("YM-TEST-"));
  for (const product of catalogProducts) await seedProduct(product, product.categoryId);
  await seedBankAccount();
  console.log(`Seeded ${catalogProducts.length} YM catalog products (${products.length - catalogProducts.length} test products skipped).`);
}

seed().catch(error => {
  console.error("Catalog seed failed:", error.message);
  process.exitCode = 1;
}).finally(async () => pool.end());
