require("dotenv").config({ path: process.env.ENV_FILE || require("node:path").resolve(__dirname, "../../../.env") });
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const crypto = require("node:crypto");
const nodemailer = require("nodemailer");
const QRCode = require("qrcode");
const { pool } = require("./db/pool");

const app = express();
const port = Number(process.env.PORT || 3000);
const cookieName = "ym_session";
const guestCartCookieName = "ym_guest_cart";
const sessionDays = 7;
const frontendOrigins = new Set(`${process.env.FRONTEND_ORIGINS || "http://localhost:4173"},${process.env.ADMIN_FRONTEND_ORIGINS || "http://localhost:4174,http://127.0.0.1:4174"}`.split(",").map(value => value.trim()).filter(Boolean));
const tokenTtlMinutes = Math.max(5, Number(process.env.RESET_TOKEN_TTL_MINUTES || 30));
const resetMailer = process.env.SMTP_HOST ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: String(process.env.SMTP_SECURE).toLowerCase() === "true",
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined
}) : null;

if (process.env.NODE_ENV === "production" && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error("SESSION_SECRET must be at least 32 characters in production.");
}

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || frontendOrigins.has(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed."));
  },
  credentials: true
}));
app.use(express.json({ limit: "32kb" }));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });

function digest(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie || "";
  const part = cookieHeader.split(";").map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return part ? part.slice(name.length + 1) : "";
}

function setSessionCookie(res, token, maxAgeSeconds) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const maxAge = Number.isFinite(maxAgeSeconds) ? `; Max-Age=${maxAgeSeconds}` : "";
  res.append("Set-Cookie", `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax${maxAge}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.append("Set-Cookie", `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function setGuestCartCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.append("Set-Cookie", `${guestCartCookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=7776000${secure}`);
}

function clearGuestCartCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.append("Set-Cookie", `${guestCartCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function readGuestCartToken(req) {
  const token = readCookie(req, guestCartCookieName);
  return /^[A-Za-z0-9_-]{40,60}$/.test(token) ? token : "";
}

function tlv(tag, value) {
  const length = Buffer.byteLength(value, "ascii");
  if (length > 99) throw new Error(`VietQR field ${tag} exceeds 99 bytes.`);
  return `${tag}${String(length).padStart(2, "0")}${value}`;
}

function crc16Ccitt(value) {
  let crc = 0xffff;
  for (const byte of Buffer.from(value, "ascii")) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function asciiName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function makeTransferContent(orderCode, customerName) {
  const code = asciiName(orderCode).replace(/ /g, "");
  const name = asciiName(customerName);
  return `${code} ${name.slice(0, Math.max(0, 25 - code.length - 1))}`.trim().slice(0, 25);
}

function makeVietQrPayload(account, amount, transferContent) {
  const beneficiary = tlv("00", account.bank_bin) + tlv("01", account.account_number);
  const merchant = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  let payload = tlv("00", "01") + tlv("01", "12") + tlv("38", merchant) + tlv("53", "704");
  payload += tlv("54", String(Math.round(amount)));
  payload += tlv("58", "VN");
  payload += tlv("59", asciiName(account.account_name).slice(0, 25));
  payload += tlv("60", "HO CHI MINH");
  payload += tlv("62", tlv("08", asciiName(transferContent).slice(0, 25)));
  payload += "6304";
  return payload + crc16Ccitt(payload);
}

function cleanCustomer(customer) {
  return { id: customer.id, fullName: customer.full_name, email: customer.email, phone: customer.phone };
}

function validEmail(email) {
  return typeof email === "string" && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function validPhone(phone) {
  return typeof phone === "string" && /^[0-9+ ]{9,15}$/.test(phone.trim());
}

function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

async function attachCustomer(req, res, next) {
  const token = readCookie(req, cookieName);
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return next();
  try {
    const [rows] = await pool.execute(
      `SELECT c.id, c.full_name, c.email, c.phone, c.status
       FROM customer_sessions s
       JOIN customers c ON c.id = s.customer_id
       WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() LIMIT 1`,
      [digest(token)]
    );
    if (rows[0] && rows[0].status === "ACTIVE") req.customer = cleanCustomer(rows[0]);
    else await pool.execute("DELETE FROM customer_sessions WHERE token_hash = ?", [digest(token)]);
    next();
  } catch (error) {
    next(error);
  }
}

async function createSession(customerId, res, rememberMe = false) {
  const token = crypto.randomBytes(32).toString("base64url");
  const durationDays = rememberMe ? 30 : sessionDays;
  const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
  await pool.execute(
    "INSERT INTO customer_sessions (token_hash, customer_id, expires_at) VALUES (?, ?, ?)",
    [digest(token), customerId, expiresAt]
  );
  setSessionCookie(res, token, rememberMe ? durationDays * 24 * 60 * 60 : null);
}

function requireCustomer(req, res, next) {
  if (!req.customer) return fail(res, 401, "AUTH_REQUIRED", "Vui lòng đăng nhập để tiếp tục.");
  next();
}

async function getOrCreateCartOnce(req, res) {
  let guestToken = readGuestCartToken(req);
  if (!req.customer && !guestToken) {
    guestToken = crypto.randomBytes(32).toString("base64url");
    setGuestCartCookie(res, guestToken);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let customerCartId = null;
    if (req.customer) {
      await connection.execute("SELECT id FROM customers WHERE id = ? FOR UPDATE", [req.customer.id]);
      const [rows] = await connection.execute(
        "SELECT id FROM carts WHERE customer_id = ? AND status = 'ACTIVE' ORDER BY id DESC LIMIT 1 FOR UPDATE",
        [req.customer.id]
      );
      customerCartId = rows[0]?.id || null;
    }

    let guestCartId = null;
    if (guestToken) {
      const [rows] = await connection.execute(
        "SELECT id FROM carts WHERE guest_token_hash = ? AND status = 'ACTIVE' LIMIT 1 FOR UPDATE",
        [digest(guestToken)]
      );
      guestCartId = rows[0]?.id || null;
    }

    let cartId = customerCartId || guestCartId;
    if (req.customer && guestCartId && guestCartId !== customerCartId) {
      if (!customerCartId) {
        await connection.execute(
          "UPDATE carts SET customer_id = ?, guest_token_hash = NULL WHERE id = ?",
          [req.customer.id, guestCartId]
        );
        cartId = guestCartId;
      } else {
        const [guestItems] = await connection.execute("SELECT variant_id, quantity FROM cart_items WHERE cart_id = ? FOR UPDATE", [guestCartId]);
        for (const item of guestItems) {
          const [[variant]] = await connection.execute(
            `SELECT v.stock_quantity - v.reserved_quantity AS available
             FROM product_variants v JOIN products p ON p.id = v.product_id
             WHERE v.id = ? AND v.status = 'ACTIVE' AND p.status = 'ACTIVE'`,
            [item.variant_id]
          );
          if (!variant || variant.available < 1) continue;
          const [existingRows] = await connection.execute(
            "SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ? FOR UPDATE",
            [customerCartId, item.variant_id]
          );
          const quantity = Math.min(Number(variant.available), Number(item.quantity) + Number(existingRows[0]?.quantity || 0));
          if (existingRows[0]) {
            await connection.execute("UPDATE cart_items SET quantity = ? WHERE id = ?", [quantity, existingRows[0].id]);
          } else {
            await connection.execute("INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (?, ?, ?)", [customerCartId, item.variant_id, quantity]);
          }
        }
        await connection.execute("UPDATE carts SET status = 'ABANDONED', guest_token_hash = NULL WHERE id = ?", [guestCartId]);
        cartId = customerCartId;
      }
      clearGuestCartCookie(res);
    }

    if (!cartId) {
      const [result] = await connection.execute(
        "INSERT INTO carts (customer_id, guest_token_hash, status) VALUES (?, ?, 'ACTIVE')",
        [req.customer?.id || null, req.customer ? null : digest(guestToken)]
      );
      cartId = result.insertId;
    }
    await connection.commit();
    return Number(cartId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getOrCreateCart(req, res) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try { return await getOrCreateCartOnce(req, res); }
    catch (error) {
      if (!['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error.code) || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}

async function readCart(cartId, connection = pool) {
  const [items] = await connection.execute(
    `SELECT ci.id, p.id AS productId, v.id AS variantId, v.sku, p.name, p.material AS meta,
      v.price, ci.quantity, GREATEST(v.stock_quantity - v.reserved_quantity, 0) AS stockQuantity,
      (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id
       ORDER BY pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS image,
      p.status AS productStatus, v.status AS variantStatus
     FROM cart_items ci
     JOIN product_variants v ON v.id = ci.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE ci.cart_id = ? ORDER BY ci.created_at, ci.id`,
    [cartId]
  );
  const normalized = items.map(item => ({
    ...item,
    id: Number(item.id),
    productId: Number(item.productId),
    variantId: Number(item.variantId),
    price: Number(item.price),
    quantity: Number(item.quantity),
    stockQuantity: Number(item.stockQuantity),
    lineTotal: Number(item.price) * Number(item.quantity),
    available: item.productStatus === "ACTIVE" && item.variantStatus === "ACTIVE" && Number(item.stockQuantity) > 0
  }));
  return {
    items: normalized,
    itemCount: normalized.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: normalized.reduce((sum, item) => sum + item.lineTotal, 0)
  };
}

const shippingFees = {
  HCM_INNER: 20000,
  HCM_OUTER: 25000,
  PROVINCE_TOWN: 25000,
  PROVINCE_DISTRICT: 30000,
  REMOTE_ISLAND: 35000
};

function createOrderCode() {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return `YM${datePart}${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

async function checkoutOrderResponse(orderId) {
  const [[row]] = await pool.execute(
    `SELECT o.id, o.order_code AS orderCode, o.status, o.payment_status AS paymentStatus,
      o.payment_method AS paymentMethod, o.subtotal_amount AS subtotal, o.shipping_amount AS shipping,
      o.total_amount AS total, o.payment_expires_at AS paymentExpiresAt, o.inventory_reserved AS inventoryReserved,
      p.transfer_content AS transferContent, p.qr_payload AS qrPayload,
      b.bank_name AS bankName, b.bank_bin AS bankBin, b.account_number AS accountNumber, b.account_name AS accountName
     FROM orders o
     LEFT JOIN payments p ON p.order_id = o.id
     LEFT JOIN store_bank_accounts b ON b.id = p.store_bank_account_id
     WHERE o.id = ? ORDER BY p.id DESC LIMIT 1`,
    [orderId]
  );
  if (!row) return null;
  const payment = {
    method: row.paymentMethod,
    bankName: row.bankName || null,
    bankBin: row.bankBin || null,
    accountNumber: row.accountNumber || null,
    accountName: row.accountName || null,
    transferContent: row.transferContent || null,
    qrPayload: row.qrPayload || null,
    qrImageDataUrl: row.qrPayload ? await QRCode.toDataURL(row.qrPayload, { errorCorrectionLevel: "M", margin: 2, width: 360 }) : null
  };
  return {
    order: {
      id: Number(row.id),
      orderCode: row.orderCode,
      status: row.status,
      paymentStatus: row.paymentStatus,
      paymentMethod: row.paymentMethod,
      subtotal: Number(row.subtotal),
      shipping: Number(row.shipping),
      total: Number(row.total),
      paymentExpiresAt: row.paymentExpiresAt,
      inventoryReserved: Boolean(row.inventoryReserved)
    },
    payment
  };
}

async function expirePendingBankTransfers() {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT id, status FROM orders WHERE payment_method = 'BANK_TRANSFER' AND inventory_reserved = TRUE AND status IN ('PENDING', 'CONFIRMED')
       AND payment_status = 'PENDING' AND payment_expires_at <= UTC_TIMESTAMP()
       ORDER BY payment_expires_at LIMIT 50 FOR UPDATE SKIP LOCKED`
    );
    for (const order of orders) {
      const [items] = await connection.execute("SELECT variant_id, quantity FROM order_items WHERE order_id = ? FOR UPDATE", [order.id]);
      for (const item of items) {
        if (item.variant_id) {
          await connection.execute(
            "UPDATE product_variants SET reserved_quantity = GREATEST(reserved_quantity - ?, 0) WHERE id = ?",
            [item.quantity, item.variant_id]
          );
        }
      }
      await connection.execute("UPDATE orders SET status = 'CANCELLED', payment_status = 'FAILED', inventory_reserved = FALSE WHERE id = ?", [order.id]);
      await connection.execute("UPDATE payments SET status = 'FAILED' WHERE order_id = ? AND status = 'PENDING'", [order.id]);
      await connection.execute(
        "INSERT INTO order_status_history (order_id, previous_status, new_status, note) VALUES (?, ?, 'CANCELLED', 'Hết hạn giữ hàng chờ thanh toán')",
        [order.id, order.status]
      );
    }
    await connection.commit();
    return orders.length;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

const ctx = { app, pool, express, cors, helmet, bcrypt, rateLimit, crypto, nodemailer, QRCode, port, cookieName, guestCartCookieName, sessionDays, frontendOrigins, tokenTtlMinutes, resetMailer, loginLimiter, resetLimiter, digest, readCookie, setSessionCookie, clearSessionCookie, setGuestCartCookie, clearGuestCartCookie, readGuestCartToken, tlv, crc16Ccitt, asciiName, makeTransferContent, makeVietQrPayload, cleanCustomer, validEmail, validPhone, fail, attachCustomer, createSession, requireCustomer, getOrCreateCart, readCart, shippingFees, createOrderCode, checkoutOrderResponse, expirePendingBankTransfers };
require("./modules/cart/cart.routes")(ctx);
require("./modules/checkout/checkout.routes")(ctx);
require("./modules/orders/orders.routes")(ctx);
require("./modules/catalog/catalog.routes")(ctx);
require("./modules/auth/auth.routes")(ctx);
require("./modules/customers/customers.routes")(ctx);
require("./modules/wishlist/wishlist.routes")(ctx);
require("./modules/orders/guest-tracking.routes")(ctx);
const adminAccess = require("./modules/admin/admin.routes")(ctx);
const japaneseContent = require("./modules/admin/product-japanese");
japaneseContent.registerJapaneseRoutes({ ...ctx, ...adminAccess });
require("./integrations/tiktok/authorization.routes")({ ...ctx, ...adminAccess });
const { completeDeliveredOrders } = require("./modules/orders/delivery-lifecycle");
require("./modules/admin/admin-orders.routes")({ ...ctx, ...adminAccess });
require("./modules/admin/admin-data.routes")({ ...ctx, ...adminAccess });

app.use((req, res) => fail(res, 404, "NOT_FOUND", "Không tìm thấy API này."));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.message === "Origin is not allowed.") return fail(res, 403, "ORIGIN_NOT_ALLOWED", "Nguồn truy cập không được phép.");
  console.error("API error:", error.stack || error.message);
  return fail(res, 500, "INTERNAL_ERROR", "Có lỗi xảy ra. Vui lòng thử lại sau.");
});

async function start() {
  await pool.query("SELECT 1");
  japaneseContent.startJapaneseWorker(pool);
  app.listen(port, "0.0.0.0", () => console.log(`YM Jewelry API listening on port ${port}`));
  expirePendingBankTransfers().catch(error => console.error("Could not expire pending bank transfer orders:", error.message));
  completeDeliveredOrders(pool).catch(error => console.error("Could not complete delivered orders:", error.message));
  const expiryTimer = setInterval(() => {
    expirePendingBankTransfers().catch(error => console.error("Could not expire pending bank transfer orders:", error.message));
    completeDeliveredOrders(pool).catch(error => console.error("Could not complete delivered orders:", error.message));
  }, 60 * 1000);
  expiryTimer.unref();
}

start().catch(error => {
  console.error("API startup failed:", error.message);
  process.exit(1);
});
