module.exports = function registerCustomersRoutes(ctx) {
  const { app, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, cookieHeader, part, setSessionCookie, secure, maxAge, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, token, tlv, length, crc16Ccitt, crc, asciiName, makeTransferContent, code, name, makeVietQrPayload, beneficiary, merchant, payload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, durationDays, expiresAt, requireCustomer, getOrCreateCart, guestToken, connection, customerCartId, guestCartId, cartId, quantity, readCart, normalized, shippingFees, createOrderCode, datePart, checkoutOrderResponse, payment, expirePendingBankTransfers, pool } = ctx;

  app.patch("/api/customers/me", requireCustomer, async (req, res) => {
    const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    if (fullName.length < 2 || fullName.length > 160 || !validEmail(email) || !validPhone(phone)) {
      return fail(res, 400, "INVALID_PROFILE", "Vui lòng kiểm tra lại họ tên, email và số điện thoại.");
    }
    try {
      await pool.execute(
        `UPDATE customers SET email_verified_at = IF(email = ?, email_verified_at, NULL),
         full_name = ?, email = ?, phone = ? WHERE id = ?`,
        [email, fullName, email, phone, req.customer.id]
      );
      res.json({ customer: { ...req.customer, fullName, email, phone } });
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return fail(res, 409, "EMAIL_EXISTS", "Email này đã được dùng cho một tài khoản khác.");
      throw error;
    }
  });
  
  app.get("/api/customers/me/addresses", requireCustomer, async (req, res) => {
    const [items] = await pool.execute(
      `SELECT id, recipient_name AS recipientName, phone, address_line AS address,
        ward, district, province, is_default AS isDefault
       FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC`,
      [req.customer.id]
    );
    res.json({ items });
  });
  
  app.post("/api/customers/me/addresses", requireCustomer, async (req, res) => {
    const recipientName = typeof req.body.recipientName === "string" ? req.body.recipientName.trim() : req.customer.fullName;
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : req.customer.phone;
    const address = typeof req.body.address === "string" ? req.body.address.trim() : "";
    const province = typeof req.body.province === "string" ? req.body.province.trim() : "";
    if (recipientName.length < 2 || recipientName.length > 160 || !validPhone(phone) || address.length < 8 || address.length > 255 || province.length < 2 || province.length > 120) return fail(res, 400, "INVALID_ADDRESS", "Vui lòng nhập đầy đủ người nhận, số điện thoại và địa chỉ.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("SELECT id FROM customers WHERE id = ? FOR UPDATE", [req.customer.id]);
      const [[existing]] = await connection.execute("SELECT COUNT(*) AS count FROM customer_addresses WHERE customer_id = ?", [req.customer.id]);
      const isDefault = Number(req.body.isDefault) === 1 || Number(existing.count) === 0;
      if (isDefault) await connection.execute("UPDATE customer_addresses SET is_default = FALSE WHERE customer_id = ?", [req.customer.id]);
      const [result] = await connection.execute(
        `INSERT INTO customer_addresses (customer_id, recipient_name, phone, address_line, province, is_default)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.customer.id, recipientName, phone, address, province, isDefault]
      );
      await connection.commit();
      res.status(201).json({ id: result.insertId, recipientName, phone, address, province, isDefault });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  app.patch("/api/customers/me/addresses/:id", requireCustomer, async (req, res) => {
    const id = Number(req.params.id);
    const recipientName = typeof req.body.recipientName === "string" ? req.body.recipientName.trim() : "";
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const address = typeof req.body.address === "string" ? req.body.address.trim() : "";
    const province = typeof req.body.province === "string" ? req.body.province.trim() : "";
    if (!Number.isSafeInteger(id) || id < 1 || recipientName.length < 2 || recipientName.length > 160 || !validPhone(phone) || address.length < 8 || address.length > 255 || province.length < 2 || province.length > 120) {
      return fail(res, 400, "INVALID_ADDRESS", "Vui lòng kiểm tra lại địa chỉ và tỉnh/thành phố.");
    }
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("SELECT id FROM customers WHERE id = ? FOR UPDATE", [req.customer.id]);
      const [[existing]] = await connection.execute("SELECT id FROM customer_addresses WHERE id = ? AND customer_id = ? FOR UPDATE", [id, req.customer.id]);
      if (!existing) { await connection.rollback(); return fail(res, 404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ này."); }
      await connection.execute("UPDATE customer_addresses SET recipient_name = ?, phone = ?, address_line = ?, province = ? WHERE id = ? AND customer_id = ?", [recipientName, phone, address, province, id, req.customer.id]);
      await connection.commit();
      res.json({ ok: true });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });

  app.post("/api/customers/me/addresses/:id/default", requireCustomer, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_ADDRESS", "Địa chỉ không hợp lệ.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("SELECT id FROM customers WHERE id = ? FOR UPDATE", [req.customer.id]);
      const [[existing]] = await connection.execute("SELECT id FROM customer_addresses WHERE id = ? AND customer_id = ? FOR UPDATE", [id, req.customer.id]);
      if (!existing) { await connection.rollback(); return fail(res, 404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ này."); }
      await connection.execute("UPDATE customer_addresses SET is_default = FALSE WHERE customer_id = ?", [req.customer.id]);
      await connection.execute("UPDATE customer_addresses SET is_default = TRUE WHERE id = ? AND customer_id = ?", [id, req.customer.id]);
      await connection.commit();
      res.json({ ok: true });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
  
  app.delete("/api/customers/me/addresses/:id", requireCustomer, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, "INVALID_ADDRESS", "Địa chỉ không hợp lệ.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("SELECT id FROM customers WHERE id = ? FOR UPDATE", [req.customer.id]);
      const [rows] = await connection.execute("SELECT is_default FROM customer_addresses WHERE id = ? AND customer_id = ? FOR UPDATE", [id, req.customer.id]);
      if (!rows[0]) {
        await connection.rollback();
        return fail(res, 404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ này.");
      }
      await connection.execute("DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?", [id, req.customer.id]);
      if (rows[0].is_default) {
        await connection.execute("UPDATE customer_addresses SET is_default = TRUE WHERE customer_id = ? ORDER BY id DESC LIMIT 1", [req.customer.id]);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    res.json({ ok: true });
  });
  
  app.get("/api/orders/mine", requireCustomer, async (req, res) => {
    const [items] = await pool.execute(
      `SELECT id, order_code AS orderCode, status, payment_status AS paymentStatus,
        total_amount AS totalAmount, created_at AS createdAt, delivered_at AS deliveredAt,
        completed_at AS completedAt, completion_source AS completionSource
       FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100`,
      [req.customer.id]
    );
    res.json({ items });
  });
};
