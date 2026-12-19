const money = value => new Intl.NumberFormat("vi-VN").format(value) + "₫";
const form = document.querySelector("#guest-checkout");
const grid = document.querySelector("#checkout-grid");
const emptyState = document.querySelector("#checkout-empty-state");
const message = document.querySelector("#checkout-form-message");
let cart = [];
let quote = null;
let quoteTimer;
let orderCreated = false;
let quoteVersion = 0;
let signedInCustomer = false;

function showMessage(text) {
  message.textContent = text;
  message.hidden = !text;
}

function renderCart() {
  document.querySelector("#checkout-items").replaceChildren();
  for (const item of cart) {
    const row = document.createElement("div");
    row.className = "checkout-item";
    const image = document.createElement("img");
    image.src = item.image || "";
    image.alt = item.name || "";
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = item.name || "Sản phẩm YM";
    const meta = document.createElement("small");
    meta.textContent = `${item.meta || item.sku || "Trang sức YM"} · SL ${item.quantity}`;
    details.append(name, meta);
    const price = document.createElement("b");
    price.textContent = money(item.lineTotal);
    row.append(image, details, price);
    document.querySelector("#checkout-items").append(row);
  }
  document.querySelector("#checkout-subtotal").textContent = money(cart.reduce((sum, item) => sum + item.lineTotal, 0));
  updateQuote();
}

async function updateQuote() {
  if (!cart.length || orderCreated) return;
  const version = ++quoteVersion;
  try {
    const nextQuote = await window.YMCart.request(`/checkout/quote?shippingZone=${encodeURIComponent(form.elements.shippingZone.value)}`);
    if (version !== quoteVersion || orderCreated) return;
    quote = nextQuote;
    document.querySelector("#checkout-subtotal").textContent = money(quote.subtotal);
    document.querySelector("#checkout-shipping").textContent = quote.shipping === 0 ? "Miễn phí" : money(quote.shipping);
    document.querySelector("#checkout-total").textContent = money(quote.total);
  } catch (error) {
    showMessage(error.message);
  }
}

function showEmptyCheckout(errorText = "") {
  document.querySelector(".checkout-heading").hidden = true;
  grid.hidden = true;
  document.querySelector("#checkout-login-prompt")?.setAttribute("hidden", "");
  emptyState.hidden = false;
  const title = emptyState.querySelector("h2");
  const description = emptyState.querySelector("p");
  title.textContent = errorText ? "Chưa tải được giỏ hàng" : "Chưa có sản phẩm để thanh toán";
  description.textContent = errorText || "Hãy thêm sản phẩm vào giỏ hàng trước khi tiếp tục.";
}

form.elements.shippingZone.addEventListener("change", updateQuote);
form.querySelectorAll('input[name="payment"]').forEach(input => input.addEventListener("change", () => {
  document.querySelector("#checkout-submit").innerHTML = form.elements.payment.value === "bank"
    ? "Tạo đơn & hiển thị mã QR <span>↗</span>"
    : "Gửi yêu cầu đặt hàng <span>↗</span>";
}));
form.elements.province.addEventListener("input", () => {
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(() => {
    const province = form.elements.province.value.trim().toLocaleLowerCase("vi");
    if (province.includes("hồ chí minh") || province.includes("ho chi minh") || province.includes("tp.hcm")) {
      if (!form.elements.shippingZone.value.startsWith("HCM_")) form.elements.shippingZone.value = "HCM_INNER";
    } else if (form.elements.shippingZone.value.startsWith("HCM_")) form.elements.shippingZone.value = "PROVINCE_TOWN";
    updateQuote();
  }, 450);
});

async function prefillCustomer() {
  try {
    const { customer } = await window.YMCart.request("/auth/session");
    if (!customer) return;
    signedInCustomer = true;
    document.querySelector("#checkout-login-prompt")?.setAttribute("hidden", "");
    form.elements.name.value = customer.fullName || "";
    form.elements.email.value = customer.email || "";
    form.elements.phone.value = customer.phone || "";
    const addresses = await window.YMCart.request("/customers/me/addresses");
    const address = addresses.items?.find(item => item.isDefault) || addresses.items?.[0];
    if (address) {
      form.elements.name.value = address.recipientName || form.elements.name.value;
      form.elements.phone.value = address.phone || form.elements.phone.value;
      form.elements.address.value = address.address || "";
      form.elements.province.value = address.province || "";
    }
    if (form.elements.province.value) {
      const province = form.elements.province.value.toLocaleLowerCase("vi");
      form.elements.shippingZone.value = province.includes("hồ chí minh") || province.includes("ho chi minh") ? "HCM_INNER" : "PROVINCE_TOWN";
      await updateQuote();
    }
  } catch { /* Guest checkout remains available. */ }
}

function getIdempotencyKey() {
  let key = sessionStorage.getItem("ym-checkout-key");
  if (!key) {
    key = crypto.randomUUID();
    sessionStorage.setItem("ym-checkout-key", key);
  }
  return key;
}

async function copyText(value, button) {
  const original = button.textContent;
  try { await navigator.clipboard.writeText(value); }
  catch {
    const helper = document.createElement("textarea");
    helper.value = value;
    document.body.append(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
  button.textContent = "Đã chép";
  setTimeout(() => { button.textContent = original; }, 1400);
}

function showOrderSuccess(result) {
  orderCreated = true;
  clearTimeout(quoteTimer);
  ++quoteVersion;
  const { order, payment } = result;
  document.querySelector("#order-reference").textContent = order.orderCode;
  const lookupLink = document.querySelector("#guest-order-lookup-link");
  if (lookupLink) {
    lookupLink.hidden = signedInCustomer;
    lookupLink.href = `order-lookup.html?code=${encodeURIComponent(order.orderCode)}`;
  }
  const qr = document.querySelector("#success-payment-qr");
  const total = document.querySelector("#success-payment-total");
  const desc = document.querySelector("#success-description");
  qr.hidden = !payment?.qrImageDataUrl;
  if (payment?.qrImageDataUrl) qr.src = payment.qrImageDataUrl;
  total.hidden = !payment?.qrImageDataUrl;
  total.textContent = payment?.qrImageDataUrl ? `Số tiền: ${money(order.total)}` : "";
  desc.textContent = payment?.qrImageDataUrl
    ? `Quét mã QR bằng ứng dụng ngân hàng, kiểm tra đúng số tiền và nội dung chuyển khoản dưới đây. ${order.inventoryReserved ? "YM giữ tồn kho cho đơn trong 30 phút." : "Đơn khách vãng lai không được giữ tồn kho; vui lòng hoàn tất thanh toán sớm, tình trạng hàng sẽ được kiểm tra khi đối soát."} YM sẽ xác nhận sau khi đối soát.`
    : "YM đã ghi nhận đơn hàng và sẽ liên hệ bạn để xác nhận.";

  if (payment?.qrImageDataUrl) {
    const details = document.createElement("dl");
    details.className = "bank-details success-bank-details";
    const rows = [
      ["Ngân hàng", payment.bankName],
      ["Chủ tài khoản", payment.accountName],
      ["Số tài khoản", payment.accountNumber],
      ["Nội dung chuyển khoản", payment.transferContent]
    ];
    rows.forEach(([label, value]) => {
      const wrapper = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      const span = document.createElement("span");
      span.textContent = value || "";
      dd.append(span);
      if (label === "Số tài khoản" || label === "Nội dung chuyển khoản") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "copy-bank-value";
        button.textContent = "Sao chép";
        button.addEventListener("click", () => copyText(value || "", button));
        dd.append(button);
      }
      wrapper.append(dt, dd);
      details.append(wrapper);
    });
    document.querySelector("#checkout-success").insertBefore(details, document.querySelector("#checkout-success .button"));
  }

  form.hidden = true;
  document.querySelector(".checkout-summary").hidden = true;
  document.querySelector(".checkout-heading").hidden = true;
  document.querySelector("#checkout-success").hidden = false;
  document.querySelector("#checkout-login-prompt")?.setAttribute("hidden", "");
  document.querySelector(".checkout-success-close").focus();
  document.querySelector("#success-title").textContent = payment?.qrImageDataUrl ? "Đơn hàng đã được tạo" : "Cảm ơn bạn đã chọn YM.";
  sessionStorage.removeItem("ym-checkout-key");
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  clearTimeout(quoteTimer);
  showMessage("");
  if (!cart.length) {
    showEmptyCheckout();
    return;
  }
  if (!form.reportValidity()) return;
  const button = document.querySelector("#checkout-submit");
  button.disabled = true;
  button.textContent = "Đang tạo đơn hàng…";
  try {
    const result = await window.YMCart.request("/checkout/orders", {
      method: "POST",
      body: JSON.stringify({
        recipientName: form.elements.name.value.trim(),
        phone: form.elements.phone.value.trim(),
        email: form.elements.email.value.trim(),
        address: form.elements.address.value.trim(),
        province: form.elements.province.value.trim(),
        note: form.elements.note.value.trim(),
        shippingZone: form.elements.shippingZone.value,
        paymentMethod: form.elements.payment.value === "bank" ? "BANK_TRANSFER" : "COD",
        idempotencyKey: getIdempotencyKey()
      })
    });
    showOrderSuccess(result);
  } catch (error) {
    showMessage(error.message);
    button.disabled = false;
    button.innerHTML = form.elements.payment.value === "bank"
      ? "Tạo đơn & hiển thị mã QR <span>↗</span>"
      : "Gửi yêu cầu đặt hàng <span>↗</span>";
  }
});

window.YMCart.load().then(async data => {
  cart = data.items;
  if (!cart.length) {
    showEmptyCheckout();
    return;
  }
  emptyState.hidden = true;
  renderCart();
  await prefillCustomer();
}).catch(error => {
  showEmptyCheckout(error.message);
});
