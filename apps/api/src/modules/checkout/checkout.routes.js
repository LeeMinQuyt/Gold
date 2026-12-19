module.exports = function registerCheckoutRoutes(ctx) {
  const { app, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, cookieHeader, part, setSessionCookie, secure, maxAge, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, token, tlv, length, crc16Ccitt, crc, asciiName, makeTransferContent, code, name, makeVietQrPayload, beneficiary, merchant, payload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, durationDays, expiresAt, requireCustomer, getOrCreateCart, guestToken, connection, customerCartId, guestCartId, cartId, quantity, readCart, normalized, shippingFees, createOrderCode, datePart, checkoutOrderResponse, payment, expirePendingBankTransfers, pool } = ctx;

  app.get("/api/checkout/quote", async (req, res) => {
    const zone = typeof req.query.shippingZone === "string" ? req.query.shippingZone : "HCM_INNER";
    if (!Object.hasOwn(shippingFees, zone)) return fail(res, 400, "INVALID_SHIPPING_ZONE", "Khu vực giao hàng chưa hợp lệ.");
    const cartId = await getOrCreateCart(req, res);
    const cart = await readCart(cartId);
    if (!cart.items.length) return fail(res, 409, "CART_EMPTY", "Giỏ hàng đang trống.");
    const shipping = cart.subtotal >= 1000000 ? 0 : shippingFees[zone];
    res.json({ subtotal: cart.subtotal, shipping, total: cart.subtotal + shipping, shippingFree: shipping === 0 });
  });
  
  app.post("/api/checkout/orders", async (req, res) => {
    const recipientName = typeof req.body.recipientName === "string" ? req.body.recipientName.trim() : "";
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const address = typeof req.body.address === "string" ? req.body.address.trim() : "";
    const province = typeof req.body.province === "string" ? req.body.province.trim() : "";
    const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    const paymentMethod = req.body.paymentMethod === "BANK_TRANSFER" ? "BANK_TRANSFER" : req.body.paymentMethod === "COD" ? "COD" : "";
    const shippingZone = typeof req.body.shippingZone === "string" ? req.body.shippingZone : "";
    const idempotencyKey = typeof req.body.idempotencyKey === "string" ? req.body.idempotencyKey : "";
    if (recipientName.length < 2 || recipientName.length > 160 || !validPhone(phone) || (email && !validEmail(email)) ||
        address.length < 8 || address.length > 255 || province.length < 2 || province.length > 120 ||
        !paymentMethod || !Object.hasOwn(shippingFees, shippingZone) || !/^[0-9a-f-]{8}-[0-9a-f-]{4}-[0-9a-f-]{4}-[0-9a-f-]{4}-[0-9a-f-]{12}$/i.test(idempotencyKey)) {
      return fail(res, 400, "INVALID_CHECKOUT", "Vui lòng kiểm tra lại thông tin nhận hàng và thanh toán.");
    }
  
    const [existingOrders] = await pool.execute(
      "SELECT id, customer_id AS customerId FROM orders WHERE idempotency_key = ? LIMIT 1",
      [idempotencyKey]
    );
    if (existingOrders[0]) {
      const sameOwner = Number(existingOrders[0].customerId || 0) === Number(req.customer?.id || 0);
      if (!sameOwner) return fail(res, 409, "IDEMPOTENCY_KEY_USED", "Yêu cầu đặt hàng đã được sử dụng.");
      return res.json(await checkoutOrderResponse(existingOrders[0].id));
    }
  
    const cartId = await getOrCreateCart(req, res);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [cartRows] = await connection.execute("SELECT id FROM carts WHERE id = ? AND status = 'ACTIVE' FOR UPDATE", [cartId]);
      const [retryRows] = await connection.execute(
        "SELECT id, customer_id AS customerId FROM orders WHERE idempotency_key = ? LIMIT 1 FOR UPDATE",
        [idempotencyKey]
      );
      if (retryRows[0]) {
        const sameOwner = Number(retryRows[0].customerId || 0) === Number(req.customer?.id || 0);
        await connection.commit();
        if (!sameOwner) return fail(res, 409, "IDEMPOTENCY_KEY_USED", "Yêu cầu đặt hàng đã được sử dụng.");
        return res.json(await checkoutOrderResponse(retryRows[0].id));
      }
      if (!cartRows[0]) {
        await connection.rollback();
        return fail(res, 409, "CART_EMPTY", "Giỏ hàng không còn sản phẩm để đặt.");
      }
      const [cartLines] = await connection.execute(
        "SELECT id AS cartItemId, variant_id AS variantId, quantity FROM cart_items WHERE cart_id = ? ORDER BY variant_id FOR UPDATE",
        [cartId]
      );
      if (!cartLines.length) {
        await connection.rollback();
        return fail(res, 409, "CART_EMPTY", "Giỏ hàng đang trống. Hãy thêm sản phẩm trước khi đặt hàng.");
      }
      for (const cartLine of cartLines) {
        await connection.execute("SELECT id FROM product_variants WHERE id = ? FOR UPDATE", [cartLine.variantId]);
      }
      const [variants] = await connection.execute(
        `SELECT v.id AS variantId, v.sku, v.variant_name AS variantName, v.price,
          v.stock_quantity, v.reserved_quantity, v.status AS variantStatus,
          p.name AS productName, p.status AS productStatus
         FROM product_variants v JOIN products p ON p.id = v.product_id
         WHERE v.id IN (${cartLines.map(() => "?").join(",")}) ORDER BY v.id`,
        cartLines.map(line => line.variantId)
      );
      const variantsById = new Map(variants.map(variant => [Number(variant.variantId), variant]));
      const lines = cartLines.map(line => ({ ...line, ...variantsById.get(Number(line.variantId)) }));
      for (const line of lines) {
        const available = Number(line.stock_quantity) - Number(line.reserved_quantity);
        if (line.productStatus !== "ACTIVE" || line.variantStatus !== "ACTIVE") {
          await connection.rollback();
          return fail(res, 409, "PRODUCT_UNAVAILABLE", `Sản phẩm “${line.productName}” hiện không còn kinh doanh.`);
        }
        if (available < Number(line.quantity)) {
          await connection.rollback();
          return fail(res, 409, "INSUFFICIENT_STOCK", `Sản phẩm “${line.productName}” hiện chỉ còn ${Math.max(available, 0)} sản phẩm.`);
        }
      }
  
      const subtotal = lines.reduce((sum, line) => sum + Number(line.price) * Number(line.quantity), 0);
      const shipping = subtotal >= 1000000 ? 0 : shippingFees[shippingZone];
      const total = subtotal + shipping;
      const inventoryReserved = paymentMethod === "BANK_TRANSFER" && Boolean(req.customer);
      const paymentExpiresAt = inventoryReserved ? new Date(Date.now() + 30 * 60 * 1000) : null;
      let bankAccount = null;
      let transferContent = null;
      let qrPayload = null;
      if (paymentMethod === "BANK_TRANSFER") {
        const [bankRows] = await connection.execute(
          "SELECT id, bank_name, bank_bin, account_number, account_name FROM store_bank_accounts WHERE is_active = TRUE ORDER BY id LIMIT 1 FOR UPDATE"
        );
        bankAccount = bankRows[0];
        if (!bankAccount) {
          await connection.rollback();
          return fail(res, 503, "BANK_ACCOUNT_UNAVAILABLE", "Chưa cấu hình tài khoản nhận chuyển khoản.");
        }
      }
  
      const orderCode = createOrderCode();
      if (bankAccount) {
        transferContent = makeTransferContent(orderCode, recipientName);
        qrPayload = makeVietQrPayload(bankAccount, total, transferContent);
      }
      const [orderResult] = await connection.execute(
        `INSERT INTO orders (order_code, idempotency_key, customer_id, source_channel, status, payment_method,
          payment_status, payment_expires_at, inventory_reserved, inventory_deducted, recipient_name, recipient_phone, recipient_email,
          shipping_address_line, shipping_province, customer_note, subtotal_amount, discount_amount,
          shipping_amount, total_amount)
         VALUES (?, ?, ?, 'WEB', 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)` ,
        [orderCode, idempotencyKey, req.customer?.id || null, paymentMethod,
          paymentMethod === "BANK_TRANSFER" ? "PENDING" : "UNPAID", paymentExpiresAt, inventoryReserved, paymentMethod === "COD",
          recipientName, phone, email || null, address, province, note || null, subtotal, shipping, total]
      );
      const orderId = orderResult.insertId;
  
      for (const line of lines) {
        if (inventoryReserved) {
          const [reserveResult] = await connection.execute(
            `UPDATE product_variants SET reserved_quantity = reserved_quantity + ?
             WHERE id = ? AND stock_quantity - reserved_quantity >= ?`,
            [line.quantity, line.variantId, line.quantity]
          );
          if (!reserveResult.affectedRows) throw Object.assign(new Error("Tồn kho vừa thay đổi. Vui lòng kiểm tra giỏ hàng."), { code: "INSUFFICIENT_STOCK" });
        } else if (paymentMethod === "COD") {
          const [stockResult] = await connection.execute(
            `UPDATE product_variants SET stock_quantity = stock_quantity - ?
             WHERE id = ? AND stock_quantity - reserved_quantity >= ?`,
            [line.quantity, line.variantId, line.quantity]
          );
          if (!stockResult.affectedRows) throw Object.assign(new Error("Tồn kho vừa thay đổi. Vui lòng kiểm tra giỏ hàng."), { code: "INSUFFICIENT_STOCK" });
        }
        await connection.execute(
          `INSERT INTO order_items (order_id, variant_id, sku_snapshot, product_name_snapshot,
            variant_name_snapshot, unit_price, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [orderId, line.variantId, line.sku, line.productName, line.variantName,
            line.price, line.quantity, Number(line.price) * Number(line.quantity)]
        );
      }
  
      await connection.execute(
        `INSERT INTO payments (order_id, store_bank_account_id, method, status, amount, transfer_content, qr_payload)
         VALUES (?, ?, ?, 'PENDING', ?, ?, ?)`,
        [orderId, bankAccount?.id || null, paymentMethod, total, transferContent, qrPayload]
      );
      await connection.execute(
        "INSERT INTO order_status_history (order_id, previous_status, new_status, note) VALUES (?, NULL, 'PENDING', 'Đơn hàng được tạo từ website')",
        [orderId]
      );
      await connection.execute("DELETE FROM cart_items WHERE cart_id = ?", [cartId]);
      await connection.execute("UPDATE carts SET status = 'CONVERTED', guest_token_hash = NULL WHERE id = ?", [cartId]);
      await connection.commit();
      if (!req.customer) clearGuestCartCookie(res);
      const response = await checkoutOrderResponse(orderId);
      res.status(201).json(response);
    } catch (error) {
      await connection.rollback();
      if (error.code === "ER_DUP_ENTRY") {
        const [rows] = await pool.execute("SELECT id, customer_id AS customerId FROM orders WHERE idempotency_key = ? LIMIT 1", [idempotencyKey]);
        if (rows[0] && Number(rows[0].customerId || 0) === Number(req.customer?.id || 0)) {
          return res.json(await checkoutOrderResponse(rows[0].id));
        }
        return fail(res, 409, "IDEMPOTENCY_KEY_USED", "Yêu cầu đặt hàng đã được sử dụng.");
      }
      if (error.code === "ER_LOCK_DEADLOCK" || error.code === "ER_LOCK_WAIT_TIMEOUT") {
        const [retryRows] = await pool.execute(
          "SELECT id, customer_id AS customerId FROM orders WHERE idempotency_key = ? LIMIT 1",
          [idempotencyKey]
        );
        if (retryRows[0] && Number(retryRows[0].customerId || 0) === Number(req.customer?.id || 0)) {
          return res.json(await checkoutOrderResponse(retryRows[0].id));
        }
        const latestCart = await readCart(cartId);
        const unavailable = latestCart.items.find(item => !item.available || item.quantity > item.stockQuantity);
        if (unavailable) return fail(res, 409, "INSUFFICIENT_STOCK", `Sản phẩm “${unavailable.name}” vừa được khách khác đặt hết.`);
        return fail(res, 409, "CHECKOUT_CONFLICT", "Đơn hàng đang được cập nhật cùng lúc. Vui lòng kiểm tra lại giỏ hàng và thử lại.");
      }
      if (error.code === "INSUFFICIENT_STOCK") return fail(res, 409, "INSUFFICIENT_STOCK", error.message);
      throw error;
    } finally {
      connection.release();
    }
  });
};
