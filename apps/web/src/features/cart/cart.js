let cart = [];
const money = value => new Intl.NumberFormat("vi-VN").format(value) + "₫";
const itemHost = document.querySelector("#cart-page-items");
const message = document.querySelector("#cart-page-message");

function renderCartPage() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cart.reduce((sum, item) => sum + item.lineTotal, 0);
  const empty = cart.length === 0;
  document.querySelector("#cart-step-label").hidden = empty;
  document.querySelector("#cart-page-title").hidden = empty;
  document.querySelector("#cart-page-empty").hidden = !empty;
  document.querySelector("#cart-page-summary").hidden = empty;
  itemHost.hidden = empty;
  document.querySelector("#cart-page-count").textContent = count;
  document.querySelector("#cart-page-total").textContent = money(total);
  itemHost.replaceChildren();

  cart.forEach(item => {
    const row = document.createElement("article");
    row.className = "cart-page-row";
    const image = document.createElement("img");
    image.src = item.image || "";
    image.alt = item.name || "Trang sức YM";
    const info = document.createElement("div");
    info.className = "cart-page-info";
    const title = document.createElement("h2");
    title.textContent = item.name || "Sản phẩm YM";
    const meta = document.createElement("p");
    meta.textContent = item.meta || item.sku || "Trang sức YM Jewelry";
    const controls = document.createElement("div");
    controls.className = "cart-page-quantity";
    const decrease = document.createElement("button");
    decrease.type = "button";
    decrease.textContent = "−";
    decrease.setAttribute("aria-label", "Giảm số lượng");
    decrease.addEventListener("click", () => changeQuantity(item, -1));
    const quantity = document.createElement("span");
    quantity.textContent = item.quantity;
    const increase = document.createElement("button");
    increase.type = "button";
    increase.textContent = "+";
    increase.setAttribute("aria-label", "Tăng số lượng");
    increase.disabled = item.quantity >= item.stockQuantity;
    increase.addEventListener("click", () => changeQuantity(item, 1));
    controls.append(decrease, quantity, increase);
    info.append(title, meta, controls);
    const price = document.createElement("strong");
    price.className = "cart-page-row-price";
    price.textContent = money(item.lineTotal);
    const remove = document.createElement("button");
    remove.className = "cart-page-remove";
    remove.type = "button";
    remove.textContent = "Xóa";
    remove.addEventListener("click", () => mutate(() => window.YMCart.remove(item.id)));
    row.append(image, info, price, remove);
    itemHost.append(row);
  });
}

async function mutate(operation) {
  message.hidden = true;
  try {
    const result = await operation();
    cart = result.items;
    renderCartPage();
  } catch (error) {
    message.textContent = error.message;
    message.hidden = false;
  }
}

function changeQuantity(item, step) {
  const quantity = item.quantity + step;
  mutate(() => quantity < 1 ? window.YMCart.remove(item.id) : window.YMCart.update(item.id, quantity));
}

document.querySelector("#cart-page-checkout").addEventListener("click", event => {
  if (!cart.length) {
    event.preventDefault();
    message.textContent = "Giỏ hàng đang trống. Hãy chọn sản phẩm trước khi thanh toán.";
    message.hidden = false;
  }
});

window.YMCart.load().then(data => {
  cart = data.items;
  renderCartPage();
}).catch(error => {
  renderCartPage();
  message.textContent = error.message;
  message.hidden = false;
});
