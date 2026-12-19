let items = [];

const catalog = document.querySelector("#catalog");
const silverCategories = document.querySelector("#silver-categories");
const familyLabel = document.querySelector("#catalog-family-label");
const resultCount = document.querySelector("#catalog-result-count");
const searchInput = document.querySelector("#catalog-search");
const priceFilter = document.querySelector("#catalog-price-filter");
const sortSelect = document.querySelector("#catalog-sort");
let family = "all";
let kind = "all";

function matchesPrice(price, range) {
  if (range === "under-500") return price < 500000;
  if (range === "500-1000") return price >= 500000 && price <= 1000000;
  if (range === "1000-2000") return price > 1000000 && price <= 2000000;
  if (range === "over-2000") return price > 2000000;
  return true;
}

function renderCatalog() {
  const search = searchInput.value.trim().toLocaleLowerCase("vi");
  let filtered = items.filter(item =>
    (family === "all" || item.group === family) &&
    (family !== "silver" || kind === "all" || item.type === kind) &&
    item.name.toLocaleLowerCase("vi").includes(search) &&
    matchesPrice(item.price, priceFilter.value)
  );

  if (sortSelect.value === "price-asc") filtered.sort((a, b) => a.price - b.price);
  if (sortSelect.value === "price-desc") filtered.sort((a, b) => b.price - a.price);
  if (sortSelect.value === "name") filtered.sort((a, b) => a.name.localeCompare(b.name, "vi"));

  const showSilverCategories = family === "silver";
  silverCategories.hidden = !showSilverCategories;
  familyLabel.hidden = family === "all";
  familyLabel.textContent = family === "moissanite" ? "Trang sức Moissanite" : "Danh mục bạc xi kim";
  resultCount.textContent = `Hiển thị ${filtered.length} sản phẩm`;
  catalog.innerHTML = filtered.length ? filtered.map(item =>
    `<article class="product-card"><div class="product-image-wrap"><button class="zoom-product" type="button" data-zoom-src="${item.image.replace("w=800", "w=1600")}" data-zoom-title="${item.name}" aria-label="Phóng to ảnh ${item.name}"><img class="product-image" src="${item.image}" alt="${item.name}" loading="lazy"></button><button class="favorite" type="button" data-favorite="${item.id}" aria-label="Lưu ${item.name} vào yêu thích" aria-pressed="false">♡</button><button class="quick-add catalog-add" data-catalog-add="${item.id}" ${item.stockQuantity < 1 ? "disabled" : ""}>${item.stockQuantity < 1 ? "TẠM HẾT HÀNG" : "THÊM VÀO GIỎ HÀNG　＋"}</button></div><div class="product-info"><a class="product-name" href="product.html?id=${item.id}">${item.name}</a><div class="product-meta">${item.meta}</div><div class="product-price">${new Intl.NumberFormat("vi-VN").format(item.price)}₫</div></div></article>`
  ).join("") : "<p class=\"catalog-empty\">Không tìm thấy sản phẩm phù hợp. Thử đổi từ khóa hoặc bộ lọc.</p>";
  window.dispatchEvent(new Event("ym:productsrendered"));
}

function clearKindSelection() {
  document.querySelectorAll("[data-kind]").forEach(button => button.classList.remove("active"));
}

document.querySelectorAll("[data-family]").forEach(button => button.addEventListener("click", () => {
  family = button.dataset.family;
  kind = "all";
  clearKindSelection();
  document.querySelectorAll("[data-family]").forEach(tab => tab.classList.toggle("active", tab === button));
  renderCatalog();
}));

document.querySelectorAll("[data-kind]").forEach(button => button.addEventListener("click", () => {
  family = "silver";
  kind = button.dataset.kind;
  document.querySelectorAll("[data-kind]").forEach(tab => tab.classList.toggle("active", tab === button));
  document.querySelectorAll("[data-family]").forEach(tab => tab.classList.toggle("active", tab.dataset.family === "silver"));
  renderCatalog();
}));

searchInput.addEventListener("input", renderCatalog);
priceFilter.addEventListener("change", renderCatalog);
sortSelect.addEventListener("change", renderCatalog);
document.querySelector("#catalog-reset").addEventListener("click", () => {
  searchInput.value = "";
  priceFilter.value = "all";
  sortSelect.value = "featured";
  family = "all";
  kind = "all";
  clearKindSelection();
  document.querySelectorAll("[data-family]").forEach(tab => tab.classList.toggle("active", tab.dataset.family === "all"));
  renderCatalog();
});

searchInput.value = new URLSearchParams(location.search).get("q") || "";
function applyCatalogHash() {
family = "all"; kind = "all";
const hash = location.hash.slice(1);
if (hash === "moissanite") family = "moissanite";
if (hash === "bac-xi-kim" || hash.includes("-bac") || hash === "lac-chan") {
  family = "silver";
  kind = hash.includes("day-chuyen") ? "necklace" : hash.includes("lac-tay") ? "bracelet" : hash.includes("nhan") ? "ring" : hash.includes("bong-tai") ? "earring" : "all";
}
document.querySelectorAll("[data-family]").forEach(tab => tab.classList.toggle("active", tab.dataset.family === family));

clearKindSelection();
renderCatalog();
}
window.addEventListener("hashchange", applyCatalogHash);
applyCatalogHash();

document.addEventListener("click", event => {
  const button = event.target.closest("[data-catalog-add]");
  if (!button) return;
  const product = items.find(item => item.id === Number(button.dataset.catalogAdd));
  if (!product?.variantId) {
    const status = document.querySelector("#catalog-api-status");
    status.textContent = "Chưa tải được sản phẩm. Vui lòng tải lại trang."; status.hidden = false; return;
  }
  button.disabled = true;
  window.YMCart.add(product.variantId, 1).then(() => {
    button.textContent = "ĐÃ THÊM ✓";
    setTimeout(() => { button.textContent = "THÊM VÀO GIỎ HÀNG　＋"; }, 1400);
  }).catch(error => {
    const status = document.querySelector("#catalog-api-status");
    status.textContent = error.message;
    status.hidden = false;
  }).finally(() => { button.disabled = false; });
});

renderCatalog();

async function loadCatalogFromApi() {
  const status = document.querySelector("#catalog-api-status");
  try {
    const data = await window.YMApi.request("/products");
    if (!Array.isArray(data.items)) throw new Error("Invalid catalog response");
    items = data.items.map(item => ({ ...item, image: item.image || '/favicon.svg' }));
    renderCatalog();
    status.hidden = true;
  } catch {
    items = [];
    renderCatalog();
    status.textContent = "Chưa kết nối được dữ liệu sản phẩm. Vui lòng thử lại sau.";
    status.hidden = false;
  }
}

loadCatalogFromApi();
