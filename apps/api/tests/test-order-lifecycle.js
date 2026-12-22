require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../.env') });
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db/pool');
const { completeDeliveredOrders } = require('../src/modules/orders/delivery-lifecycle');

const base = process.env.TEST_API_URL || 'http://127.0.0.1:3000';
const unique = crypto.randomBytes(5).toString('hex').toUpperCase();
const email = `order-test-${unique.toLowerCase()}@example.test`;
const password = `Test-${crypto.randomBytes(16).toString('hex')}`;
const phone = '0901234567';
const orderIds = [];
let adminId, staffId, customerId, storeVariantId, storeStockDebited = false, storeBankReserved = false, storeBankStockDebited = false;
const check = (condition, text) => { if (!condition) throw new Error(text); };
async function api(path, options = {}, cookie = '') {
  const response = await fetch(base + path, { ...options, headers: { origin: 'http://localhost:4174', ...(options.body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) } });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
}
async function fixture(suffix, status = 'PENDING', method = 'COD', customer = customerId) {
  const code = `YM${unique}${suffix}`;
  const [result] = await pool.execute(
    `INSERT INTO orders (order_code, customer_id, source_channel, status, payment_method, payment_status,
     recipient_name, recipient_phone, shipping_address_line, shipping_province, subtotal_amount, total_amount, delivered_at)
     VALUES (?, ?, 'WEB', ?, ?, ?, 'Khách thử', ?, '1 Đường kiểm thử', 'TP. Hồ Chí Minh', 100000, 100000, ?)`,
    [code, customer, status, method, method === 'COD' ? 'UNPAID' : 'PENDING', phone, status === 'DELIVERED' ? new Date() : null]
  );
  orderIds.push(result.insertId);
  await pool.execute(
    `INSERT INTO order_items (order_id, variant_id, sku_snapshot, product_name_snapshot, variant_name_snapshot, unit_price, quantity, line_total)
     VALUES (?, NULL, 'YM-TEST-ORDER', 'Sản phẩm kiểm thử', 'Mặc định', 100000, 1, 100000)`, [result.insertId]
  );
  return { id: result.insertId, code };
}
async function run() {
  const hash = await bcrypt.hash(password, 12);
  const [admin] = await pool.execute("INSERT INTO admin_users (full_name, email, password_hash, role) VALUES ('Order Test', ?, ?, 'OWNER')", [email, hash]);
  adminId = admin.insertId;
  const [staff] = await pool.execute("INSERT INTO admin_users (full_name, email, password_hash, role) VALUES ('Linh Kiểm Thử', ?, ?, 'STAFF')", [`staff-${email}`, hash]);
  staffId = staff.insertId;
  const [customer] = await pool.execute("INSERT INTO customers (full_name, email, phone, password_hash) VALUES ('Khách thử', ?, ?, ?)", [email, phone, hash]);
  customerId = customer.insertId;
  const customerToken = crypto.randomBytes(32).toString('base64url');
  await pool.execute('INSERT INTO customer_sessions (token_hash, customer_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))', [crypto.createHash('sha256').update(customerToken).digest('hex'), customerId]);
  const customerCookie = `ym_session=${customerToken}`;
  const login = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  check(login.status === 200 && login.cookie, 'Admin login failed');
  const adminCookie = login.cookie;
  const staffLogin = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: `staff-${email}`, password }) });
  check(staffLogin.status === 200 && staffLogin.cookie, 'Staff login failed');
  const staffCookie = staffLogin.cookie;

  const cancelCandidate = await fixture('CANCEL', 'CONFIRMED');
  const cancelBody = JSON.stringify({ reason: 'Khách yêu cầu hủy đơn', confirmed: true });
  let cancelled = await api('/api/admin/orders/' + cancelCandidate.id + '/cancel', { method: 'POST', body: JSON.stringify({ reason: 'Khách yêu cầu hủy đơn' }) }, adminCookie);
  check(cancelled.status === 400, 'Cancellation must require explicit confirmation');
  const attempts = await Promise.all([1,2].map(() => api('/api/admin/orders/' + cancelCandidate.id + '/cancel', { method: 'POST', body: cancelBody }, staffCookie)));
  check(attempts.map(x => x.status).sort().join(',') === '200,409', 'Concurrent cancellation must succeed exactly once');
  const cancelEvent = attempts.find(x => x.status === 200).body.order.history.find(h => h.newStatus === 'CANCELLED');
  check(cancelEvent.actorName === 'Linh Kiểm Thử' && cancelEvent.actorRole === 'STAFF', 'Cancellation must identify staff member');
  const [[cancelHistory]] = await pool.execute("SELECT COUNT(*) AS n FROM order_status_history WHERE order_id = ? AND new_status = 'CANCELLED'", [cancelCandidate.id]);
  check(Number(cancelHistory.n) === 1, 'Cancellation must create one history entry');
  for (const state of ['SHIPPED', 'DELIVERED', 'COMPLETED']) {
    const protectedOrder = await fixture('NO' + state, state);
    const response = await api('/api/admin/orders/' + protectedOrder.id + '/cancel', { method: 'POST', body: cancelBody }, adminCookie);
    check(response.status === 409, 'Cannot cancel ' + state);
  }
  const paidCandidate = await fixture('PAIDCANCEL', 'CONFIRMED');
  await pool.execute("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", [paidCandidate.id]);
  cancelled = await api('/api/admin/orders/' + paidCandidate.id + '/cancel', { method: 'POST', body: cancelBody }, adminCookie);
  check(cancelled.status === 409, 'Paid order needs refund handling');
  console.log('PASS admin cancellation confirmation, concurrency and protected states');

  const web = await fixture('A');
  let result = await api(`/api/admin/orders/${web.id}/ship`, { method: 'POST' }, adminCookie);
  check(result.status === 409, 'Cannot ship before confirmation');
  result = await api(`/api/admin/orders/${web.id}/confirm`, { method: 'POST' }, staffCookie);
  check(result.status === 200 && result.body.order.status === 'CONFIRMED', 'Confirm failed');
  check(result.body.order.history.some(h => h.newStatus === 'CONFIRMED' && h.actorName === 'Linh Kiểm Thử' && h.actorRole === 'STAFF'), 'Confirmation must identify staff member');
  result = await api(`/api/admin/orders/${web.id}/ship`, { method: 'POST' }, staffCookie);
  check(result.status === 200 && result.body.order.status === 'SHIPPED', 'Ship failed');
  check(result.body.order.history.some(h => h.newStatus === 'SHIPPED' && h.actorName === 'Linh Kiểm Thử' && h.actorRole === 'STAFF'), 'Shipping handoff must identify staff member');
  result = await api(`/api/admin/orders/${web.id}/deliver`, { method: 'POST' }, adminCookie);
  check(result.status === 200 && result.body.order.status === 'DELIVERED' && result.body.order.deliveredAt, 'Deliver failed');
  check(result.body.order.history.some(h => h.newStatus === 'DELIVERED' && h.actorName === 'Order Test' && h.actorRole === 'OWNER'), 'Delivery must identify correct owner account');
  const [[staffSnapshot]] = await pool.execute("SELECT actor_name_snapshot AS actorName, actor_role_snapshot AS actorRole FROM order_status_history WHERE order_id = ? AND new_status = 'SHIPPED'", [web.id]);
  check(staffSnapshot.actorName === 'Linh Kiểm Thử' && staffSnapshot.actorRole === 'STAFF', 'Staff identity snapshot missing');
  result = await api(`/api/orders/mine/${web.id}/confirm-received`, { method: 'POST' }, customerCookie);
  check(result.status === 200 && result.body.status === 'COMPLETED', 'Customer confirmation failed');
  const [[completed]] = await pool.execute('SELECT completion_source AS source FROM orders WHERE id = ?', [web.id]);
  check(completed.source === 'CUSTOMER', 'Customer completion source missing');
  console.log('PASS web order: confirm -> ship -> deliver -> customer complete');

  const guest = await fixture('B', 'DELIVERED', 'COD', null);
  result = await api('/api/orders/lookup/confirm-received', { method: 'POST', body: JSON.stringify({ orderCode: guest.code, phone: 'wrong' }) });
  check(result.status === 400, 'Invalid guest phone should fail');
  result = await api('/api/orders/lookup/confirm-received', { method: 'POST', body: JSON.stringify({ orderCode: guest.code, phone }) });
  check(result.status === 200, 'Guest confirmation failed');
  console.log('PASS guest confirmation');

  const auto = await fixture('C', 'DELIVERED');
  await pool.execute('UPDATE orders SET delivered_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 61 MINUTE) WHERE id = ?', [auto.id]);
  await completeDeliveredOrders(pool);
  const [[autoOrder]] = await pool.execute('SELECT status, completion_source AS source FROM orders WHERE id = ?', [auto.id]);
  check(autoOrder.status === 'COMPLETED' && autoOrder.source === 'AUTO', 'One-hour auto completion failed');
  await completeDeliveredOrders(pool);
  const [[hist]] = await pool.execute("SELECT COUNT(id) AS n FROM order_status_history WHERE order_id = ? AND new_status = 'COMPLETED'", [auto.id]);
  check(Number(hist.n) === 1, 'Auto completion must be idempotent');
  console.log('PASS one-hour auto completion');

  const unpaidBank = await fixture('D', 'PENDING', 'BANK_TRANSFER');
  result = await api(`/api/admin/orders/${unpaidBank.id}/confirm`, { method: 'POST' }, adminCookie);
  check(result.status === 200 && result.body.order.status === 'CONFIRMED', 'Admin must be able to acknowledge unpaid bank order');
  result = await api(`/api/admin/orders/${unpaidBank.id}/ship`, { method: 'POST' }, adminCookie);
  check(result.status === 409 && result.body.error.code === 'PAYMENT_PENDING', 'Unpaid bank order must not ship');
  console.log('PASS admin acknowledgement separate from bank reconciliation');

  const [[variant]] = await pool.execute("SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.status = 'ACTIVE' AND v.status = 'ACTIVE' AND v.stock_quantity - v.reserved_quantity > 0 LIMIT 1");
  check(variant, 'No product stock for POS test');
  storeVariantId = variant.id;
  for (const reserved of [false, true]) {
    const stockOrder = await fixture(reserved ? 'CANCELHOLD' : 'CANCELSTOCK', 'CONFIRMED', reserved ? 'BANK_TRANSFER' : 'COD');
    const [[before]] = await pool.execute('SELECT stock_quantity AS stock, reserved_quantity AS held FROM product_variants WHERE id = ?', [variant.id]);
    await pool.execute('UPDATE order_items SET variant_id = ? WHERE order_id = ?', [variant.id, stockOrder.id]);
    await pool.execute('UPDATE orders SET inventory_reserved = ?, inventory_deducted = ? WHERE id = ?', [reserved, !reserved, stockOrder.id]);
    if (reserved) {
      await pool.execute('UPDATE product_variants SET reserved_quantity = reserved_quantity + 1 WHERE id = ?', [variant.id]);
      storeBankReserved = true;
    } else {
      await pool.execute('UPDATE product_variants SET stock_quantity = stock_quantity - 1 WHERE id = ?', [variant.id]);
      storeStockDebited = true;
    }
    const response = await api('/api/admin/orders/' + stockOrder.id + '/cancel', { method: 'POST', body: cancelBody }, adminCookie);
    check(response.status === 200, 'Stock cancellation failed');
    if (reserved) storeBankReserved = false; else storeStockDebited = false;
    const [[after]] = await pool.execute('SELECT stock_quantity AS stock, reserved_quantity AS held FROM product_variants WHERE id = ?', [variant.id]);
    check(Number(after.stock) === Number(before.stock) && Number(after.held) === Number(before.held), 'Cancellation must restore stock and reservations exactly');
  }
  console.log('PASS cancelled COD stock restoration and bank reservation release');
  for (const method of ['CASH', 'BANK_TRANSFER']) {
    const [[beforeMistake]] = await pool.execute('SELECT stock_quantity AS stock, reserved_quantity AS held FROM product_variants WHERE id = ?', [variant.id]);
    const mistaken = await api('/api/admin/orders/store', { method: 'POST', body: JSON.stringify({ recipientName: 'Đơn tạo nhầm', paymentMethod: method, items: [{ variantId: Number(variant.id), quantity: 1 }] }) }, staffCookie);
    check(mistaken.status === 201, 'Cannot create mistaken store order fixture');
    orderIds.push(mistaken.body.order.id);
    if (method === 'CASH') storeStockDebited = true; else storeBankReserved = true;
    const badCancel = await api(`/api/admin/orders/${mistaken.body.order.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Nhập nhầm sản phẩm' }) }, staffCookie);
    check(badCancel.status === 400, 'Mistaken store order cancellation must require confirmation');
    const cancelledStore = await api(`/api/admin/orders/${mistaken.body.order.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Nhập nhầm sản phẩm', confirmed: true }) }, staffCookie);
    check(cancelledStore.status === 200 && cancelledStore.body.order.status === 'CANCELLED', 'Cannot cancel unpaid store order');
    if (method === 'CASH') storeStockDebited = false; else storeBankReserved = false;
    check(cancelledStore.body.order.history.some(h => h.newStatus === 'CANCELLED' && h.actorName === 'Linh Kiểm Thử' && h.note.includes('Nhập nhầm sản phẩm')), 'Mistaken order cancellation must retain staff and reason');
    const [[afterMistake]] = await pool.execute('SELECT stock_quantity AS stock, reserved_quantity AS held FROM product_variants WHERE id = ?', [variant.id]);
    check(Number(afterMistake.stock) === Number(beforeMistake.stock) && Number(afterMistake.held) === Number(beforeMistake.held), 'Mistaken store order must restore inventory');
    const repeatedCancel = await api(`/api/admin/orders/${mistaken.body.order.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Nhập nhầm sản phẩm', confirmed: true }) }, staffCookie);
    check(repeatedCancel.status === 409, 'Repeated mistaken order cancellation must be rejected');
  }
  console.log('PASS mistaken store orders: cash stock and bank reservation restored');
  result = await api('/api/admin/orders/store', { method: 'POST', body: JSON.stringify({ recipientName: 'Khách tại quầy', paymentMethod: 'CASH', items: [{ variantId: Number(variant.id), quantity: 1 }] }) }, adminCookie);
  check(result.status === 201, 'Store order creation failed: ' + JSON.stringify(result.body));
  const storeId = result.body.order.id;
  const storeCode = result.body.order.orderCode;
  orderIds.push(storeId);
  storeStockDebited = true;
  result = await api(`/api/admin/orders/${storeId}/confirm`, { method: 'POST' }, adminCookie);
  check(result.status === 200, 'Store confirm failed');
  result = await api(`/api/admin/orders/${storeId}/complete-store`, { method: 'POST' }, adminCookie);
  check(result.status === 409, 'Unpaid cash order must not complete');
  result = await api(`/api/admin/orders/${storeId}/cash-paid`, { method: 'POST', body: JSON.stringify({orderCode:'WRONG'}) }, adminCookie);
  check(result.status === 400, 'Incorrect order code must be rejected');
  result = await api(`/api/admin/orders/${storeId}/cash-paid`, { method: 'POST', body: JSON.stringify({orderCode:storeCode}) }, staffCookie);
  check(result.status === 200 && result.body.order.paymentStatus === 'PAID' && result.body.order.status === 'COMPLETED', 'Cash payment and completion failed');
  check(result.body.order.history.some(h => h.newStatus === 'COMPLETED' && h.actorName === 'Linh Kiểm Thử' && h.actorRole === 'STAFF' && h.note.includes('tiền mặt')), 'Cash receipt must identify staff member');
  const paidStoreCancel = await api(`/api/admin/orders/${storeId}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Nhập nhầm sản phẩm', confirmed: true }) }, staffCookie);
  check(paidStoreCancel.status === 409, 'Paid store order must not be cancelled as a mistaken draft');
  await pool.execute("UPDATE admin_users SET full_name = 'Linh Đã Đổi Tên' WHERE id = ?", [staffId]);
  const retainedHistory = await api(`/api/admin/orders/${web.id}`, {}, adminCookie);
  check(retainedHistory.status === 200 && retainedHistory.body.order.history.some(h => h.newStatus === 'SHIPPED' && h.actorName === 'Linh Kiểm Thử'), 'Historical staff name must remain stable after account rename');
  console.log('PASS store cash order');

  result = await api('/api/admin/orders/store', { method: 'POST', body: JSON.stringify({ recipientName: 'Khách chuyển khoản', paymentMethod: 'BANK_TRANSFER', items: [{ variantId: Number(variant.id), quantity: 1 }] }) }, adminCookie);
  check(result.status === 201 && result.body.order.qrPayload && result.body.order.qrImageDataUrl, 'Store bank QR missing');
  const bankId = result.body.order.id;
  orderIds.push(bankId);
  storeBankReserved = true;
  check(result.body.order.paymentStatus === 'PENDING' && result.body.order.transferContent.includes(result.body.order.orderCode), 'Store bank order not pending with order reference');
  result = await api(`/api/admin/orders/${bankId}/confirm`, { method: 'POST' }, adminCookie);
  check(result.status === 200 && result.body.order.status === 'CONFIRMED', 'Store bank order acknowledgement failed');
  const [[beforePaid]] = await pool.execute('SELECT inventory_reserved AS reserved, inventory_deducted AS deducted FROM orders WHERE id = ?', [bankId]);
  check(beforePaid.reserved && !beforePaid.deducted, 'Unpaid confirmed bank order must keep its temporary stock hold');
  result = await api(`/api/admin/orders/${bankId}/complete-store`, { method: 'POST' }, adminCookie);
  check(result.status === 409, 'Store bank order cannot complete before reconciliation');
  await pool.execute("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", [bankId]);
  await pool.execute("UPDATE payments SET status = 'PAID', paid_at = UTC_TIMESTAMP() WHERE order_id = ?", [bankId]);
  result = await api(`/api/admin/orders/${bankId}/complete-store`, { method: 'POST' }, adminCookie);
  check(result.status === 200 && result.body.order.status === 'COMPLETED', 'Reconciled store bank order did not complete');
  storeBankReserved = false;
  storeBankStockDebited = true;
  const [[afterPaid]] = await pool.execute('SELECT inventory_reserved AS reserved, inventory_deducted AS deducted FROM orders WHERE id = ?', [bankId]);
  check(!afterPaid.reserved && afterPaid.deducted, 'Reconciled bank order must consume held stock exactly once');
  console.log('PASS store bank acknowledgement, reconciliation boundary, stock consumption');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  try {
    for (const id of orderIds) await pool.execute('DELETE FROM orders WHERE id = ?', [id]);
    if (storeStockDebited) await pool.execute('UPDATE product_variants SET stock_quantity = stock_quantity + 1 WHERE id = ?', [storeVariantId]);
    if (storeBankStockDebited) await pool.execute('UPDATE product_variants SET stock_quantity = stock_quantity + 1 WHERE id = ?', [storeVariantId]);
    if (storeBankReserved) await pool.execute('UPDATE product_variants SET reserved_quantity = reserved_quantity - 1 WHERE id = ? AND reserved_quantity >= 1', [storeVariantId]);
    if (customerId) await pool.execute('DELETE FROM customers WHERE id = ?', [customerId]);
    if (staffId) await pool.execute('DELETE FROM admin_users WHERE id = ?', [staffId]);
    if (adminId) await pool.execute('DELETE FROM admin_users WHERE id = ?', [adminId]);
  } catch (error) { console.error('Cleanup failed:', error); process.exitCode = 1; }
  await pool.end();
});
