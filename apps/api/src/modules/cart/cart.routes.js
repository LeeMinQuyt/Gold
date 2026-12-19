module.exports = function registerCartRoutes(ctx) {
  const { app, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, cookieHeader, part, setSessionCookie, secure, maxAge, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, token, tlv, length, crc16Ccitt, crc, asciiName, makeTransferContent, code, name, makeVietQrPayload, beneficiary, merchant, payload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, durationDays, expiresAt, requireCustomer, getOrCreateCart, guestToken, connection, customerCartId, guestCartId, cartId, quantity, readCart, normalized, shippingFees, createOrderCode, datePart, checkoutOrderResponse, payment, expirePendingBankTransfers, pool } = ctx;

  app.use("/api", attachCustomer);
  
  app.get("/api/health", async (req, res) => {
    await pool.query("SELECT 1");
    res.json({ status: "ok", service: "ymjewelry-api", database: "connected" });
  });
  
  app.get("/api/cart", async (req, res) => {
    const cartId = await getOrCreateCart(req, res);
    res.json(await readCart(cartId));
  });
  
  app.post("/api/cart/items", async (req, res) => {
    const variantId = Number(req.body.variantId);
    const quantity = Number(req.body.quantity ?? 1);
    if (!Number.isSafeInteger(variantId) || variantId < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
      return fail(res, 400, "INVALID_CART_ITEM", "Sản phẩm hoặc số lượng chưa hợp lệ.");
    }
    const cartId = await getOrCreateCart(req, res);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("SELECT id FROM carts WHERE id = ? AND status = 'ACTIVE' FOR UPDATE", [cartId]);
      const [[variant]] = await connection.execute(
        `SELECT v.id, v.stock_quantity - v.reserved_quantity AS available, v.status AS variantStatus, p.status AS productStatus
         FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? FOR UPDATE`,
        [variantId]
      );
      if (!variant || variant.productStatus !== "ACTIVE" || variant.variantStatus !== "ACTIVE") {
        await connection.rollback();
        return fail(res, 404, "PRODUCT_UNAVAILABLE", "Sản phẩm hiện không còn kinh doanh.");
      }
      if (Number(variant.available) < 1) {
        await connection.rollback();
        return fail(res, 409, "OUT_OF_STOCK", "Sản phẩm hiện đã hết hàng.");
      }
      const [existingRows] = await connection.execute(
        "SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ? FOR UPDATE",
        [cartId, variantId]
      );
      const nextQuantity = Number(existingRows[0]?.quantity || 0) + quantity;
      if (nextQuantity > Number(variant.available)) {
        await connection.rollback();
        return fail(res, 409, "INSUFFICIENT_STOCK", `Chỉ còn ${variant.available} sản phẩm trong kho.`);
      }
      if (existingRows[0]) {
        await connection.execute("UPDATE cart_items SET quantity = ? WHERE id = ?", [nextQuantity, existingRows[0].id]);
      } else {
        await connection.execute("INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (?, ?, ?)", [cartId, variantId, quantity]);
      }
      await connection.commit();
      res.status(201).json(await readCart(cartId));
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });
  
  app.patch("/api/cart/items/:id", async (req, res) => {
    const id = Number(req.params.id);
    const quantity = Number(req.body.quantity);
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
      return fail(res, 400, "INVALID_CART_ITEM", "Sản phẩm hoặc số lượng chưa hợp lệ.");
    }
    const cartId = await getOrCreateCart(req, res);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[item]] = await connection.execute(
        `SELECT ci.id, v.stock_quantity - v.reserved_quantity AS available, v.status AS variantStatus, p.status AS productStatus
         FROM cart_items ci JOIN product_variants v ON v.id = ci.variant_id JOIN products p ON p.id = v.product_id
         WHERE ci.id = ? AND ci.cart_id = ? FOR UPDATE`,
        [id, cartId]
      );
      if (!item) {
        await connection.rollback();
        return fail(res, 404, "CART_ITEM_NOT_FOUND", "Không tìm thấy sản phẩm trong giỏ hàng.");
      }
      if (item.productStatus !== "ACTIVE" || item.variantStatus !== "ACTIVE" || quantity > Number(item.available)) {
        await connection.rollback();
        return fail(res, 409, "INSUFFICIENT_STOCK", `Số lượng hiện có tối đa là ${item.available}.`);
      }
      await connection.execute("UPDATE cart_items SET quantity = ? WHERE id = ?", [quantity, id]);
      await connection.commit();
      res.json(await readCart(cartId));
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });
  
  app.delete("/api/cart/items/:id", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_CART_ITEM", "Sản phẩm trong giỏ không hợp lệ.");
    const cartId = await getOrCreateCart(req, res);
    await pool.execute("DELETE FROM cart_items WHERE id = ? AND cart_id = ?", [id, cartId]);
    res.json(await readCart(cartId));
  });
  
  app.delete("/api/cart", async (req, res) => {
    const cartId = await getOrCreateCart(req, res);
    await pool.execute("DELETE FROM cart_items WHERE cart_id = ?", [cartId]);
    res.json(await readCart(cartId));
  });
};
