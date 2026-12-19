// Destructive only to the temporary YM-ITEST-* fixture created below.
// Run explicitly: docker compose exec -T api npm run test:checkout
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { pool } = require("../src/db/pool");

const api = process.env.CHECKOUT_TEST_API || "http://127.0.0.1:3000/api";
const sku = `YM-ITEST-${Date.now()}`;
const emails = [];
const cartIds = new Set();
const guestHashes = new Set();
const idempotencyKeys = new Set();

function jar() { return { cookies: new Map() }; }

async function waitForApi() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${api}/health`);
      if (response.ok) return;
    } catch { /* The API container may still be starting after Compose recreates it. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Checkout test API did not become ready: ${api}`);
}

async function request(client, path, { method = "GET", body } = {}) {
  const headers = {};
  if (client?.cookies.size) headers.Cookie = [...client.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(`${api}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  for (const line of response.headers.getSetCookie?.() || []) {
    const match = line.match(/^([^=;]+)=([^;]*)/);
    if (match) {
      if (line.includes("Max-Age=0")) client?.cookies.delete(match[1]);
      else client?.cookies.set(match[1], match[2]);
    }
  }
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function expectStatus(result, status, label) {
  assert.equal(result.status, status, `${label}: expected HTTP ${status}, got ${result.status}: ${JSON.stringify(result.data)}`);
}

async function makeGuest() {
  const client = jar();
  await expectStatus(await request(client, "/cart"), 200, "create guest cart");
  const token = client.cookies.get("ym_guest_cart");
  assert.ok(token, "guest cart cookie is issued");
  await expectStatus(await request(client, "/cart"), 200, "reuse guest cart");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  guestHashes.add(hash);
  const [rows] = await pool.execute("SELECT id FROM carts WHERE guest_token_hash = ?", [hash]);
  assert.ok(rows[0], "guest token resolves to the cart created by GET /cart");
  cartIds.add(Number(rows[0].id));
  return client;
}

async function makeCustomer(index) {
  const client = jar();
  const email = `checkout-itest-${Date.now()}-${index}@ymjewelry.invalid`;
  emails.push(email);
  const registered = await request(client, "/auth/register", {
    method: "POST",
    body: { fullName: `Checkout Test ${index}`, email, phone: `09123456${String(index).padStart(2, "0")}`, password: "TestPass!234" }
  });
  await expectStatus(registered, 201, `register customer ${index}`);
  const customerId = Number(registered.data.customer.id);
  const cart = await request(client, "/cart");
  await expectStatus(cart, 200, `create customer cart ${index}`);
  const [rows] = await pool.execute("SELECT id FROM carts WHERE customer_id = ? ORDER BY id DESC LIMIT 1", [customerId]);
  if (rows[0]) cartIds.add(Number(rows[0].id));
  const session = await request(client, "/auth/session");
  await expectStatus(session, 200, `customer session ${index}`);
  assert.equal(session.data.customer.id, customerId, "registered customer's session is active for checkout prefill");
  const savedAddress = await request(client, "/customers/me/addresses", {
    method: "POST",
    body: { address: "399/35 Nguyen Dinh Chieu, Ward 1", province: "TP. Hồ Chí Minh" }
  });
  await expectStatus(savedAddress, 201, `save customer address ${index}`);
  assert.equal(savedAddress.data.province, "TP. Hồ Chí Minh", "saved delivery address includes its province for checkout prefill");
  const addresses = await request(client, "/customers/me/addresses");
  assert.equal(addresses.data.items[0].province, "TP. Hồ Chí Minh", "address list returns province for checkout prefill");
  return client;
}

function checkoutBody(paymentMethod, key = crypto.randomUUID()) {
  idempotencyKeys.add(key);
  return {
    recipientName: "YM Checkout Test",
    phone: "0912345678",
    email: "checkout-test@ymjewelry.invalid",
    address: "123 Test Street, Ward 1",
    province: "TP. Hồ Chí Minh",
    shippingZone: "HCM_INNER",
    paymentMethod,
    idempotencyKey: key
  };
}

async function addFixture(client) {
  const result = await request(client, "/cart/items", { method: "POST", body: { variantId: fixtureVariantId, quantity: 1 } });
  await expectStatus(result, 201, "add checkout fixture to cart");
}

async function placeOrder(client, paymentMethod, key) {
  return request(client, "/checkout/orders", { method: "POST", body: checkoutBody(paymentMethod, key) });
}

function parseTlv(payload) {
  const fields = {};
  for (let offset = 0; offset < payload.length;) {
    const tag = payload.slice(offset, offset + 2);
    const length = Number(payload.slice(offset + 2, offset + 4));
    const valueStart = offset + 4;
    fields[tag] = payload.slice(valueStart, valueStart + length);
    offset = valueStart + length;
    if (tag === "63") break;
  }
  return fields;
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

async function readInventory() {
  const [[row]] = await pool.execute("SELECT stock_quantity AS stock, reserved_quantity AS reserved FROM product_variants WHERE id = ?", [fixtureVariantId]);
  return { stock: Number(row.stock), reserved: Number(row.reserved) };
}

async function cleanup() {
  try {
    if (idempotencyKeys.size) {
      const keys = [...idempotencyKeys];
      await pool.execute(`DELETE FROM orders WHERE idempotency_key IN (${keys.map(() => "?").join(",")})`, keys);
    }
    if (cartIds.size) {
      const ids = [...cartIds];
      await pool.execute(`DELETE FROM carts WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
    }
    if (guestHashes.size) {
      const hashes = [...guestHashes];
      await pool.execute(`DELETE FROM carts WHERE guest_token_hash IN (${hashes.map(() => "?").join(",")})`, hashes);
    }
    if (emails.length) {
      await pool.execute(`DELETE FROM customers WHERE email IN (${emails.map(() => "?").join(",")})`, emails);
    }
    if (fixtureVariantId) await pool.execute("DELETE FROM product_variants WHERE id = ?", [fixtureVariantId]);
  } catch (error) {
    console.error("Test fixture cleanup failed:", error.message);
    throw error;
  }
}

let fixtureVariantId;

async function main() {
  await waitForApi();
  const [[product]] = await pool.execute(
    `SELECT p.id FROM products p JOIN product_variants v ON v.product_id = p.id
     WHERE v.sku = 'YM-TEST-MOI-001' AND p.status = 'ACTIVE' LIMIT 1`
  );
  assert.ok(product, "YM test catalog product exists");
  const [variant] = await pool.execute(
    `INSERT INTO product_variants (product_id, sku, variant_name, price, stock_quantity, reserved_quantity, is_default, status)
     VALUES (?, ?, 'Temporary checkout test', 150000, 1, 0, FALSE, 'ACTIVE')`,
    [product.id, sku]
  );
  fixtureVariantId = Number(variant.insertId);

  console.log("1/5 Empty cart cannot create an order");
  const emptyGuest = await makeGuest();
  const empty = await placeOrder(emptyGuest, "COD");
  await expectStatus(empty, 409, "empty checkout");
  assert.equal(empty.data.error.code, "CART_EMPTY");

  console.log("2/5 Guest bank-transfer QR has no stock hold or 30-minute expiry");
  const bankGuest = await makeGuest();
  await addFixture(bankGuest);
  const guestBankBody = checkoutBody("BANK_TRANSFER");
  const guestBank = await request(bankGuest, "/checkout/orders", { method: "POST", body: guestBankBody });
  await expectStatus(guestBank, 201, "guest bank transfer order");
  assert.equal(guestBank.data.order.inventoryReserved, false);
  assert.equal(guestBank.data.order.paymentExpiresAt, null);
  assert.equal(guestBank.data.order.paymentStatus, "PENDING", "QR creation does not mark payment as successful");
  assert.match(guestBank.data.payment.qrImageDataUrl, /^data:image\/png;base64,/);
  const qrFields = parseTlv(guestBank.data.payment.qrPayload);
  assert.equal(qrFields["54"], "170000", "TLV QR contains the exact checkout total (150,000 + 20,000 shipping)");
  assert.equal(qrFields["63"], crc16Ccitt(guestBank.data.payment.qrPayload.slice(0, -4)), "TLV QR CRC is valid");
  const transferFields = parseTlv(qrFields["62"]);
  assert.ok(transferFields["08"].startsWith(guestBank.data.order.orderCode), "transfer note starts with the order code");
  let inventory = await readInventory();
  assert.deepEqual(inventory, { stock: 1, reserved: 0 }, "guest transfer order does not reserve stock");

  console.log("3/5 Two simultaneous COD orders cannot sell one unit twice");
  const guestA = await makeGuest();
  const guestB = await makeGuest();
  await Promise.all([addFixture(guestA), addFixture(guestB)]);
  const codResults = await Promise.all([
    placeOrder(guestA, "COD"),
    placeOrder(guestB, "COD")
  ]);
  assert.equal(codResults.filter(result => result.status === 201).length, 1, "exactly one concurrent COD order succeeds");
  assert.equal(codResults.filter(result => result.status === 409).length, 1, `the competing COD order gets a stock conflict: ${JSON.stringify(codResults)}`);
  inventory = await readInventory();
  assert.deepEqual(inventory, { stock: 0, reserved: 0 }, "inventory never becomes negative or oversold");

  console.log("4/5 Customer transfer checkout reserves stock atomically and idempotently");
  await pool.execute("UPDATE product_variants SET stock_quantity = 1, reserved_quantity = 0 WHERE id = ?", [fixtureVariantId]);
  const [customerA, customerB] = await Promise.all([makeCustomer(1), makeCustomer(2)]);
  await Promise.all([addFixture(customerA), addFixture(customerB)]);
  const customerBankKeys = [crypto.randomUUID(), crypto.randomUUID()];
  const bankResults = await Promise.all([
    placeOrder(customerA, "BANK_TRANSFER", customerBankKeys[0]),
    placeOrder(customerB, "BANK_TRANSFER", customerBankKeys[1])
  ]);
  assert.equal(bankResults.filter(result => result.status === 201).length, 1, "only one customer reserves the last unit");
  assert.equal(bankResults.filter(result => result.status === 409).length, 1, "competing customer is told stock is unavailable");
  const successfulBank = bankResults.find(result => result.status === 201);
  const winningClient = bankResults[0].status === 201 ? customerA : customerB;
  assert.equal(successfulBank.data.order.inventoryReserved, true);
  assert.ok(successfulBank.data.order.paymentExpiresAt, "customer reservation has a deadline");
  inventory = await readInventory();
  assert.deepEqual(inventory, { stock: 1, reserved: 1 }, "reservation is tracked separately from physical stock");
  const duplicate = await placeOrder(winningClient, "BANK_TRANSFER", successfulBank === bankResults[0] ? customerBankKeys[0] : customerBankKeys[1]);
  await expectStatus(duplicate, 200, "idempotent checkout retry");
  assert.equal(duplicate.data.order.id, successfulBank.data.order.id, "retry returns the original order without reserving twice");

  console.log("5/5 Customer cancellation and 30-minute expiry release the reservation");
  const cancelled = await request(winningClient, `/orders/mine/${successfulBank.data.order.id}/cancel`, { method: "POST" });
  await expectStatus(cancelled, 200, "cancel customer transfer order");
  inventory = await readInventory();
  assert.deepEqual(inventory, { stock: 1, reserved: 0 }, "cancel returns reserved stock once");

  const expiryClient = winningClient;
  const expiryCart = await request(expiryClient, "/cart");
  await expectStatus(expiryCart, 200, "create cart after cancelled order");
  const [rows] = await pool.execute("SELECT id FROM carts WHERE customer_id = (SELECT id FROM customers WHERE email = ?)", [emails[winningClient === customerA ? 0 : 1]]);
  if (rows[0]) cartIds.add(Number(rows[0].id));
  await addFixture(expiryClient);
  const expiryKey = crypto.randomUUID();
  const [expiringOrder, concurrentRetry] = await Promise.all([
    placeOrder(expiryClient, "BANK_TRANSFER", expiryKey),
    placeOrder(expiryClient, "BANK_TRANSFER", expiryKey)
  ]);
  assert.ok([201, 200].includes(expiringOrder.status), `first same-cart request succeeds: ${JSON.stringify(expiringOrder.data)}`);
  assert.ok([201, 200].includes(concurrentRetry.status), `concurrent retry is idempotent: ${JSON.stringify(concurrentRetry.data)}`);
  assert.equal(expiringOrder.data.order.id, concurrentRetry.data.order.id, "simultaneous retries resolve to the same order");
  assert.deepEqual([expiringOrder.status, concurrentRetry.status].sort(), [200, 201], "one request creates the order, the retry reuses it");
  // Confirmation of receipt must not extend a registered customer's 30-minute hold.
  await pool.execute("UPDATE orders SET status = 'CONFIRMED', payment_expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE id = ?", [expiringOrder.data.order.id]);
  const deadline = Date.now() + 70_000;
  let expired = false;
  while (Date.now() < deadline) {
    const [[order]] = await pool.execute("SELECT status, payment_status AS paymentStatus, inventory_reserved AS inventoryReserved FROM orders WHERE id = ?", [expiringOrder.data.order.id]);
    if (order.status === "CANCELLED" && order.paymentStatus === "FAILED" && !order.inventoryReserved) { expired = true; break; }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  assert.ok(expired, "the scheduled expiration worker cancels an acknowledged unpaid order within 70 seconds of an expired deadline");
  inventory = await readInventory();
  assert.deepEqual(inventory, { stock: 1, reserved: 0 }, "expired payment releases its reserved unit");
  console.log("PASS: empty cart, guest QR/no hold, COD concurrency, customer reservation, same-cart idempotency, cancellation, and expiry release.");
}

main()
  .catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => {
    try { await cleanup(); }
    finally { await pool.end(); }
  });
