const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const base = process.env.TEST_API || 'http://localhost:4173/api';
const cookies = new Map();
async function call(path, method = 'GET', body, useCookies = true) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (useCookies && cookies.size) headers.Cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
  const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  for (const line of response.headers.getSetCookie?.() || []) {
    const match = line.match(/^([^=;]+)=([^;]*)/);
    if (match) cookies.set(match[1], match[2]);
  }
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}
function expect(result, status, label) {
  assert.equal(result.status, status, `${label}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}

(async () => {
  const products = expect(await call('/products'), 200, 'products').items;
  assert.ok(products.length, 'seeded products');
  const product = expect(await call(`/products/${products[0].id}`), 200, 'product detail');
  assert.ok(product.product.name && product.variants.length && product.images.length);
  assert.ok('material' in product.product && 'description' in product.product);
  assert.ok(Array.isArray(product.specifications));

  const email = `customer-extra-${Date.now()}@ymjewelry.invalid`;
  expect(await call('/auth/register', 'POST', { fullName: 'YM Test Customer', email, phone: '0912345678', password: 'TestPass!234' }), 201, 'register');
  expect(await call(`/customers/me/wishlist/${products[0].id}`, 'POST'), 201, 'save wishlist');
  assert.ok(expect(await call('/customers/me/wishlist'), 200, 'list wishlist').items.some(item => item.id === products[0].id));
  expect(await call(`/customers/me/wishlist/${products[0].id}`, 'DELETE'), 200, 'remove wishlist');
  assert.ok(!expect(await call('/customers/me/wishlist'), 200, 'list removed wishlist').items.some(item => item.id === products[0].id));

  const first = expect(await call('/customers/me/addresses', 'POST', { recipientName: 'Nguyen A', phone: '0912345678', address: '123 Nguyen Dinh Chieu', province: 'TP Ho Chi Minh' }), 201, 'create address');
  const second = expect(await call('/customers/me/addresses', 'POST', { recipientName: 'Nguyen B', phone: '0912345679', address: '456 Nguyen Dinh Chieu', province: 'TP Ho Chi Minh' }), 201, 'create second address');
  expect(await call(`/customers/me/addresses/${second.id}/default`, 'POST'), 200, 'set default');
  expect(await call(`/customers/me/addresses/${second.id}`, 'PATCH', { recipientName: 'Nguyen C', phone: '0912345677', address: '789 Nguyen Dinh Chieu', province: 'TP Ha Noi' }), 200, 'edit address');
  const addresses = expect(await call('/customers/me/addresses'), 200, 'list addresses').items;
  assert.equal(addresses.find(item => item.id === second.id).isDefault, 1);
  assert.equal(addresses.find(item => item.id === first.id).isDefault, 0);
  assert.equal(addresses.find(item => item.id === second.id).recipientName, 'Nguyen C');
  expect(await call(`/customers/me/addresses/${second.id}`, 'DELETE'), 200, 'delete address');
  assert.equal(expect(await call('/customers/me/addresses'), 200, 'default reassigned').items[0].isDefault, 1);

  const guest = new Map();
  async function guestCall(path, method = 'GET', body) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (guest.size) headers.Cookie = [...guest].map(([key, value]) => `${key}=${value}`).join('; ');
    const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
    for (const line of response.headers.getSetCookie?.() || []) {
      const match = line.match(/^([^=;]+)=([^;]*)/);
      if (match) guest.set(match[1], match[2]);
    }
    return { status: response.status, data: await response.json().catch(() => ({})) };
  }
  expect(await guestCall('/cart/items', 'POST', { variantId: products[0].variantId, quantity: 1 }), 201, 'guest add to cart');
  const order = expect(await guestCall('/checkout/orders', 'POST', {
    recipientName: 'Guest Tester', phone: '0901234567', email: 'guest-test@ymjewelry.invalid',
    address: '123 Test Street, Ward 1', province: 'TP Ho Chi Minh', shippingZone: 'HCM_INNER',
    paymentMethod: 'COD', idempotencyKey: crypto.randomUUID()
  }), 201, 'guest checkout').order;
  const lookup = expect(await call('/orders/lookup', 'POST', { orderCode: order.orderCode, phone: '0901234567' }, false), 200, 'guest lookup');
  assert.equal(lookup.order.orderCode, order.orderCode);
  assert.ok(lookup.items.length);
  expect(await call('/orders/lookup', 'POST', { orderCode: order.orderCode, phone: '0901234568' }, false), 404, 'wrong phone is rejected');
  console.log(`PASS: product detail, wishlist, addresses, guest lookup (${order.orderCode})`);
})().catch(error => { console.error(error); process.exitCode = 1; });
