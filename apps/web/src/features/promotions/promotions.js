(() => {
  const list = document.querySelector('#promo-list');
  const money = n => Number(n).toLocaleString('vi-VN') + '₫';
  const date = value => value ? new Date(value).toLocaleDateString('vi-VN') : '';
  window.YMApi.request('/promotions').then(({ items }) => {
    list.replaceChildren();
    if (!items.length) {
      const title = document.createElement('h3'); title.textContent = 'Ưu đãi mới sẽ sớm xuất hiện';
      const note = document.createElement('p'); note.textContent = 'Hiện chưa có chương trình khuyến mãi đang áp dụng.';
      list.append(title, note); return;
    }
    list.classList.remove('promo-empty');
    for (const promo of items) {
      const article = document.createElement('article'); article.className = 'promo-card';
      const title = document.createElement('h3'); title.textContent = promo.name;
      const description = document.createElement('p'); description.textContent = promo.description || '';
      const discount = document.createElement('strong'); discount.textContent = promo.discountType === 'PERCENT' ? `Giảm ${promo.discountValue}%` : `Giảm ${money(promo.discountValue)}`;
      const code = document.createElement('p'); code.textContent = `Mã: ${promo.code}`;
      const term = document.createElement('small'); term.textContent = [date(promo.startsAt), date(promo.endsAt)].filter(Boolean).join(' – ');
      article.append(title, description, discount, code, term); list.append(article);
    }
  }).catch(() => { list.textContent = 'Chưa tải được khuyến mãi. Vui lòng thử lại sau.'; });
})();
