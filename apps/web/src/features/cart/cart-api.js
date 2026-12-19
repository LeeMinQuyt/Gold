(function () {
  const request = (path, options) => window.YMApi.request(path, options);

  function announce(cart) {
    window.dispatchEvent(new CustomEvent("ym:cartchange", { detail: cart }));
    return cart;
  }

  async function migrateLegacyCart(cart) {
    if (localStorage.getItem("ym-cart-migrated") === "1") return cart;
    let legacy = [];
    try {
      legacy = JSON.parse(localStorage.getItem("ym-cart") || "[]");
      if (!Array.isArray(legacy)) legacy = [];
    } catch { legacy = []; }

    if (cart.items.length === 0 && legacy.length) {
      const catalog = await request("/products");
      for (const oldItem of legacy) {
        const product = catalog.items.find(item => item.id === Number(oldItem.productId ?? oldItem.id));
        const variantId = Number(oldItem.variantId || product?.variantId);
        if (!Number.isSafeInteger(variantId) || variantId < 1) continue;
        try {
          await request("/cart/items", {
            method: "POST",
            body: JSON.stringify({ variantId, quantity: Math.min(99, Math.max(1, Number(oldItem.quantity || 1))) })
          });
        } catch { /* Ignore old items that are no longer active or in stock. */ }
      }
      cart = await request("/cart");
    }
    localStorage.removeItem("ym-cart");
    localStorage.setItem("ym-cart-migrated", "1");
    return cart;
  }

  async function load() {
    let cart = await request("/cart");
    cart = await migrateLegacyCart(cart);
    return announce(cart);
  }

  async function add(variantId, quantity = 1) {
    return announce(await request("/cart/items", {
      method: "POST",
      body: JSON.stringify({ variantId, quantity })
    }));
  }

  async function update(itemId, quantity) {
    return announce(await request(`/cart/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity })
    }));
  }

  async function remove(itemId) {
    return announce(await request(`/cart/items/${itemId}`, { method: "DELETE" }));
  }

  async function clear() {
    return announce(await request("/cart", { method: "DELETE" }));
  }

  // Finish creating the guest cart before any subsequent mutation uses its cookie.
  let pending = Promise.resolve();
  const serial = operation => (...args) => {
    const result = pending.then(() => operation(...args));
    pending = result.catch(() => {});
    return result;
  };
  window.YMCart = { request, load: serial(load), add: serial(add), update: serial(update), remove: serial(remove), clear: serial(clear) };
})();
