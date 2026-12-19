module.exports = function registerAuthRoutes(ctx) {
  const { app, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, cookieHeader, part, setSessionCookie, secure, maxAge, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, token, tlv, length, crc16Ccitt, crc, asciiName, makeTransferContent, code, name, makeVietQrPayload, beneficiary, merchant, payload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, durationDays, expiresAt, requireCustomer, getOrCreateCart, guestToken, connection, customerCartId, guestCartId, cartId, quantity, readCart, normalized, shippingFees, createOrderCode, datePart, checkoutOrderResponse, payment, expirePendingBankTransfers, pool } = ctx;

  app.post("/api/auth/register", loginLimiter, async (req, res) => {
    const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (fullName.length < 2 || fullName.length > 160) return fail(res, 400, "INVALID_NAME", "Vui lòng nhập họ tên hợp lệ.");
    if (!validEmail(email)) return fail(res, 400, "INVALID_EMAIL", "Vui lòng nhập email hợp lệ.");
    if (!validPhone(phone)) return fail(res, 400, "INVALID_PHONE", "Vui lòng nhập số điện thoại hợp lệ.");
    if (password.length < 8 || password.length > 72) return fail(res, 400, "INVALID_PASSWORD", "Mật khẩu cần có từ 8 đến 72 ký tự.");
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const [result] = await pool.execute(
        "INSERT INTO customers (full_name, email, phone, password_hash) VALUES (?, ?, ?, ?)",
        [fullName, email, phone, passwordHash]
      );
      await createSession(result.insertId, res);
      res.status(201).json({ customer: { id: result.insertId, fullName, email, phone } });
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return fail(res, 409, "EMAIL_EXISTS", "Email này đã được dùng để tạo tài khoản.");
      throw error;
    }
  });
  
  app.post("/api/auth/login", loginLimiter, async (req, res) => {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (!validEmail(email) || !password || password.length > 72) return fail(res, 400, "INVALID_CREDENTIALS", "Email hoặc mật khẩu chưa hợp lệ.");
    const [rows] = await pool.execute(
      "SELECT id, full_name, email, phone, password_hash, status FROM customers WHERE email = ? LIMIT 1",
      [email]
    );
    const customer = rows[0];
    if (!customer || customer.status !== "ACTIVE" || !(await bcrypt.compare(password, customer.password_hash))) {
      return fail(res, 401, "LOGIN_FAILED", "Email hoặc mật khẩu không chính xác.");
    }
    await createSession(customer.id, res, req.body.rememberMe === true);
    res.json({ customer: cleanCustomer(customer) });
  });
  
  app.post("/api/auth/logout", async (req, res) => {
    const token = readCookie(req, cookieName);
    if (token) await pool.execute("DELETE FROM customer_sessions WHERE token_hash = ?", [digest(token)]);
    clearSessionCookie(res);
    res.json({ ok: true });
  });
  
  app.get("/api/auth/session", (req, res) => res.json({ customer: req.customer || null }));
  app.get("/api/auth/me", requireCustomer, (req, res) => res.json({ customer: req.customer }));
  
  app.post("/api/auth/password/forgot", resetLimiter, async (req, res) => {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const generic = { message: "Nếu email đã đăng ký, YM sẽ gửi hướng dẫn đặt lại mật khẩu." };
    if (!validEmail(email)) return res.json(generic);
    const [rows] = await pool.execute("SELECT id, email FROM customers WHERE email = ? AND status = 'ACTIVE' LIMIT 1", [email]);
    let debugResetUrl;
    if (rows[0]) {
      const token = crypto.randomBytes(32).toString("base64url");
      const tokenHash = digest(token);
      const expiresAt = new Date(Date.now() + tokenTtlMinutes * 60 * 1000);
      await pool.execute(
        "UPDATE customer_auth_tokens SET used_at = UTC_TIMESTAMP() WHERE customer_id = ? AND token_type = 'PASSWORD_RESET' AND used_at IS NULL",
        [rows[0].id]
      );
      await pool.execute(
        "INSERT INTO customer_auth_tokens (customer_id, token_type, token_hash, expires_at) VALUES (?, 'PASSWORD_RESET', ?, ?)",
        [rows[0].id, tokenHash, expiresAt]
      );
      const url = new URL("/reset-password.html", process.env.FRONTEND_URL || "http://localhost:4173");
      url.searchParams.set("email", email);
      url.searchParams.set("token", token);
      if (resetMailer) {
        try {
          await resetMailer.sendMail({
            from: process.env.SMTP_FROM || "YM Jewelry <no-reply@localhost>",
            to: email,
            subject: "Đặt lại mật khẩu tài khoản YM Jewelry",
            text: `Mở liên kết sau trong ${tokenTtlMinutes} phút để đặt mật khẩu mới: ${url.toString()}`,
            html: `<p>Liên kết đặt lại mật khẩu chỉ dùng một lần và có hiệu lực ${tokenTtlMinutes} phút.</p><p><a href="${url.toString()}">Đặt mật khẩu mới</a></p>`
          });
        } catch (error) {
          console.error("Password reset email could not be sent:", error.message);
        }
      } else if (process.env.NODE_ENV !== "production" && process.env.RESET_SHOW_DEV_LINK === "true") {
        debugResetUrl = url.toString();
      }
    }
    res.json(debugResetUrl ? { ...generic, debugResetUrl } : generic);
  });
  
  app.post("/api/auth/password/reset", resetLimiter, async (req, res) => {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const token = typeof req.body.token === "string" ? req.body.token : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (!validEmail(email) || !/^[A-Za-z0-9_-]{40,60}$/.test(token) || password.length < 8 || password.length > 72) {
      return fail(res, 400, "INVALID_RESET", "Liên kết hoặc mật khẩu mới chưa hợp lệ.");
    }
    const [rows] = await pool.execute(
      `SELECT t.id, t.customer_id FROM customer_auth_tokens t
       JOIN customers c ON c.id = t.customer_id
       WHERE c.email = ? AND t.token_type = 'PASSWORD_RESET' AND t.token_hash = ?
         AND t.used_at IS NULL AND t.expires_at > UTC_TIMESTAMP() LIMIT 1`,
      [email, digest(token)]
    );
    if (!rows[0]) return fail(res, 400, "RESET_LINK_INVALID", "Liên kết đã hết hạn hoặc không hợp lệ. Hãy yêu cầu liên kết mới.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const hash = await bcrypt.hash(password, 12);
      await connection.execute("UPDATE customers SET password_hash = ? WHERE id = ?", [hash, rows[0].customer_id]);
      await connection.execute("UPDATE customer_auth_tokens SET used_at = UTC_TIMESTAMP() WHERE id = ?", [rows[0].id]);
      await connection.execute("DELETE FROM customer_sessions WHERE customer_id = ?", [rows[0].customer_id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    clearSessionCookie(res);
    res.json({ message: "Mật khẩu đã được cập nhật. Bạn có thể đăng nhập bằng mật khẩu mới." });
  });
};
