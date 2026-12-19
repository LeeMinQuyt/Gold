(() => {
  const header = document.querySelector('.site-header');
  if (!header) return;
  const actions = header.querySelector('.header-actions');
  if (actions && !actions.querySelector('.order-lookup-shortcut') && !location.pathname.endsWith('/order-lookup.html')) {
    const shortcut = document.createElement('a');
    shortcut.className = 'order-lookup-shortcut';
    shortcut.href = 'order-lookup.html';
    shortcut.innerHTML = '<span class="lookup-shortcut-long">Tra cứu đơn hàng</span><span class="lookup-shortcut-short">Tra cứu đơn</span>';
    actions.prepend(shortcut);
    header.classList.add('has-order-lookup-shortcut');
  }
  const links = [...document.querySelectorAll('.main-nav a')];
  links.forEach(link => { if (new URL(link.href).pathname === location.pathname) link.setAttribute('aria-current', 'page'); });
  let panel = document.querySelector('.mobile-nav-panel');
  if (!panel && links.length) {
    panel = document.createElement('nav'); panel.className = 'mobile-nav-panel'; panel.id = 'mobile-navigation'; panel.setAttribute('aria-label', 'Điều hướng di động');
    links.forEach(link => panel.append(link.cloneNode(true)));
    header.after(panel);
    const button = document.createElement('button'); button.type = 'button'; button.className = 'icon-button mobile-menu'; button.textContent = '☰'; button.setAttribute('aria-label', 'Mở menu'); button.setAttribute('aria-controls', panel.id); button.setAttribute('aria-expanded', 'false');
    header.prepend(button);
    button.addEventListener('click', () => button.setAttribute('aria-expanded', String(panel.classList.toggle('open'))));
  }
  if (panel) {
    panel.querySelectorAll('a[href="login.html"]').forEach(link => { link.href = "customer-account.html"; });
    [['customer-account.html','Tài khoản'],['cart.html','Giỏ hàng']].forEach(([href,title]) => { if (!panel.querySelector('a[href="'+href+'"]')) { const a=document.createElement('a'); a.href=href; a.textContent=title; panel.append(a); } });
    panel.addEventListener('click', e => { if(e.target.closest('a')) { panel.classList.remove('open'); header.querySelector('.mobile-menu')?.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', e => { if(e.key==='Escape') { panel.classList.remove('open'); header.querySelector('.mobile-menu')?.setAttribute('aria-expanded', 'false'); } });
  }
  const updateCartBadge = cart => {
    const count = Number(cart.itemCount ?? cart.items?.reduce((sum, item) => sum + Number(item.quantity), 0) ?? 0);
    document.querySelectorAll('[data-header-cart-count]').forEach(badge => { badge.textContent = count > 99 ? '99+' : String(count); badge.hidden = count === 0; });
    header.querySelectorAll('.cart-button').forEach(button => button.setAttribute('aria-label', count ? 'Giỏ hàng (' + count + ' sản phẩm)' : 'Giỏ hàng'));
  };
  window.addEventListener('ym:cartchange', event => updateCartBadge(event.detail));
  const refresh = () => window.YMCart?.load().catch(() => {});
  if (header.querySelector('[data-header-cart-count]') && !document.querySelector('.cart-overlay')) refresh();
  window.addEventListener('pageshow', event => { if(event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') refresh(); });
})();
