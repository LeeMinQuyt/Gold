(() => {
  let customer = null;
  let saved = new Set();
  let ready = false;
  const message = text => {
    const status = document.querySelector('#catalog-api-status');
    if (status) { status.textContent = text; status.hidden = false; }
    else if (typeof showToast === 'function') showToast(text);
  };
  const paint = () => document.querySelectorAll('[data-favorite]').forEach(button => {
    const active = saved.has(Number(button.dataset.favorite));
    if (!button.dataset.favoriteName) button.dataset.favoriteName = button.getAttribute('aria-label')?.replace(/^Lưu /, '').replace(/ vào yêu thích$/, '') || 'sản phẩm';
    button.classList.toggle('liked', active);
    button.textContent = active ? '♥' : '♡';
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', `${active ? 'Bỏ' : 'Lưu'} ${button.dataset.favoriteName} ${active ? 'khỏi' : 'vào'} yêu thích`);
  });
  async function refresh() {
    try {
      const session = await window.YMApi.request('/auth/session');
      customer = session.customer;
      saved = customer ? new Set((await window.YMApi.request('/customers/me/wishlist')).items.map(item => Number(item.id))) : new Set();
    } catch { saved = new Set(); }
    ready = true;
    paint();
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-favorite]');
    if (!button) return;
    event.preventDefault();
    if (!ready) await refresh();
    if (!customer) {
      const current = location.pathname.split('/').pop() + location.search;
      location.href = `login.html?next=${encodeURIComponent(current)}`;
      return;
    }
    const id = Number(button.dataset.favorite);
    if (!Number.isSafeInteger(id) || id < 1) return;
    button.disabled = true;
    try {
      const active = saved.has(id);
      await window.YMApi.request(`/customers/me/wishlist/${id}`, { method: active ? 'DELETE' : 'POST' });
      if (active) saved.delete(id); else saved.add(id);
      paint();
    } catch (error) { message(error.message); }
    finally { button.disabled = false; }
  });
  window.addEventListener('ym:productsrendered', paint);
  refresh();
})();
