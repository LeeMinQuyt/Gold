/* Progressive presentation enhancements. Existing purchase events stay in place. */
(() => {
  'use strict';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      if (!reduced.matches) entry.target.classList.add('luxury-reveal');
      observer.unobserve(entry.target);
    });
  }, { threshold: .08 }) : null;
  function enhance(root = document) {
    root.querySelectorAll('.product-card').forEach(card => {
      if (card.dataset.luxuryReady) return;
      card.dataset.luxuryReady = 'true';
      observer?.observe(card);
      const image = card.querySelector('.product-image');
      // Load additional photography only when a shopper explores a card.
      card.addEventListener('pointerenter', async () => {
        if (!window.matchMedia('(hover: hover)').matches) return;
        const link = card.querySelector('a.product-name');
        const id = link && new URL(link.href).searchParams.get('id');
        if (!id || !window.YMApi) return;
        try {
          const data = await window.YMApi.request('/products/' + encodeURIComponent(id));
          const extra = data.images?.find(item => item.url && item.url !== image?.getAttribute('src'));
          if (!extra) return;
          const secondary = document.createElement('img');
          secondary.className = 'product-image-secondary';
          secondary.alt = '';
          secondary.setAttribute('aria-hidden', 'true');
          secondary.addEventListener('error', () => secondary.remove(), { once: true });
          secondary.src = extra.url;
          card.querySelector('.zoom-product')?.append(secondary);
        } catch { /* Keep the main photograph available when extra images fail. */ }
      }, { once: true });
      if (image) {
        const placeholder = () => {
          image.classList.add('image-placeholder');
          if (!image.src.endsWith('/favicon.svg')) image.src = '/favicon.svg';
        };
        image.addEventListener('error', placeholder);
        if (image.complete && !image.naturalWidth) placeholder();
      }
    });
  }
  enhance();
  window.addEventListener('ym:productsrendered', () => enhance());
  new MutationObserver(records => {
    if (records.some(record => record.addedNodes.length)) enhance();
  }).observe(document.body, { childList: true, subtree: true });
})();
