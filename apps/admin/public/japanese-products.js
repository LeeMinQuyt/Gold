(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const currency = value => Number(value || 0).toLocaleString('vi-VN') + ' ₫';
  let page = 1, totalPages = 1, items = [], selectedId = null, loaded = false, loading = false, aiConfigured = false, provider = 'gemini', error = '';
  async function api(path, options = {}) {
    const response = await fetch('/api/admin/japanese-products' + path, { ...options, credentials: 'same-origin', headers: options.body ? { 'Content-Type': 'application/json' } : {} });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || 'Không tải được nội dung tiếng Nhật.');
    return data;
  }
  function refresh(nextPage = page) {
    if (loading) return;
    loading = true; error = '';
    api('?page=' + nextPage).then(data => {
      page = data.page; totalPages = Math.max(1, data.totalPages); items = data.items; aiConfigured = data.aiConfigured; provider = data.provider; loaded = true;
      if (!items.some(item => item.id === selectedId)) selectedId = items[0]?.id || null;
    }).catch(e => { error = e.message; loaded = true; }).finally(() => { loading = false; window.YMAdminRender?.(); });
  }
  const statuses = { READY: ['Đã tạo', 'green'], ERROR: ['Cần thử lại', 'red'], PROCESSING: ['Đang tạo', 'amber'], PENDING: ['Đang chờ AI', 'amber'] };
  function render() {
    if (!loaded && !loading) refresh();
    const selected = items.find(item => item.id === selectedId);
    const rows = items.map(item => {
      const [label, tone] = statuses[item.translationStatus] || ['Chờ đăng lại', 'gray'];
      return `<button class="jp-product ${item.id === selectedId ? 'selected' : ''}" type="button" data-jp-select="${item.id}">
        ${item.image ? `<img src="${escape(item.image)}" alt="" loading="lazy">` : '<span class="jp-placeholder">◇</span>'}
        <span class="jp-product-copy"><strong>${escape(item.nameVi)}</strong><small>${escape(item.sku)} · ${currency(item.price)}</small><span class="badge ${tone}">${label}</span></span>
      </button>`;
    }).join('');
    const [statusLabel, statusTone] = statuses[selected?.translationStatus] || ['Chưa tạo', 'gray'];
    const detail = selected ? `<section class="panel jp-detail"><div class="panel-head"><div><div class="eyebrow">Bản dịch gắn với sản phẩm gốc</div><h2>${escape(selected.nameVi)}</h2><small>${escape(selected.sku)} · ${currency(selected.price)}</small></div><span class="badge ${statusTone}">${statusLabel}</span></div>
      ${selected.image ? `<img class="jp-hero" src="${escape(selected.image)}" alt="Ảnh sản phẩm">` : ''}
      <div class="jp-comparison"><div><h3>Tiếng Việt · bản gốc</h3><p><strong>${escape(selected.nameVi)}</strong></p><p>${escape(selected.descriptionVi || 'Chưa có mô tả.')}</p></div>
      <form id="jp-form"><h3>日本語 · nội dung tiếng Nhật</h3>${selected.translationStatus === 'ERROR' ? `<p class="alert">${escape(selected.errorMessage || 'Không tạo được nội dung.')} Bạn có thể thử lại.</p>` : ''}
      ${selected.translationStatus === 'PENDING' ? `<p class="inline-note">${aiConfigured ? 'Đã xếp hàng tạo nội dung. Trang sẽ cập nhật khi hoàn tất.' : `Đang chờ cấu hình ${provider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'} trên máy chủ. Sau khi thêm key và khởi động lại API, nội dung sẽ được tạo.`}</p>` : ''}
      <div class="field"><label for="jp-title">Tên tiếng Nhật</label><input id="jp-title" maxlength="180" required value="${escape(selected.translationStatus === 'READY' ? selected.titleJa : '')}" placeholder="Đang chờ tạo tự động"></div>
      <div class="field"><label for="jp-description">Mô tả tiếng Nhật</label><textarea id="jp-description" maxlength="20000" rows="10" required placeholder="Đang chờ tạo tự động">${escape(selected.translationStatus === 'READY' ? selected.descriptionJa : '')}</textarea></div>
      ${selected.translationStatus === 'READY' && selected.specificationsJa?.length ? `<div class="jp-specs">${selected.specificationsJa.map(spec => `<div><span>${escape(spec.label)}</span><strong>${escape(spec.value)}</strong></div>`).join('')}</div>` : ''}
      <div class="flow-actions">${window.YMAdminExtras.currentRole() === 'STAFF' ? '' : `<button type="submit" class="btn btn-primary">Lưu chỉnh sửa</button><button type="button" class="btn" data-jp-regenerate="${selected.id}">Tạo lại bằng AI</button>`}</div></form></div>
      <p class="inline-note">Đây là bản nội dung riêng trong Admin; chưa tự đăng lên TikTok Shop. Ảnh, SKU và giá lấy từ sản phẩm tiếng Việt.</p></section>` : '<section class="panel empty-state">Chưa có sản phẩm đang bán.</section>';
    return `<div class="page-head"><div><div class="eyebrow">NỘI DUNG ĐA NGÔN NGỮ</div><h1>Nội dung tiếng Nhật</h1><p>Xem và chỉnh sửa nội dung tiếng Nhật được tạo khi đăng sản phẩm tiếng Việt.</p></div><div class="head-actions"><button type="button" class="btn" data-jp-refresh>Làm mới</button>${window.YMAdminExtras.currentRole() === 'STAFF' ? '' : `<button type="button" class="btn" data-jp-retry-all ${!aiConfigured ? 'disabled' : ''}>Thử lại các mục lỗi</button>`}</div></div>
      ${error ? `<div class="alert">${escape(error)}</div>` : ''}<div class="jp-layout"><section class="panel jp-list"><div class="panel-head"><h2>Sản phẩm đang bán</h2><small>Trang ${page} / ${totalPages}</small></div>${loading && !loaded ? '<p>Đang tải…</p>' : rows || '<p>Chưa có sản phẩm.</p>'}<nav class="jp-pages" aria-label="Phân trang"><button type="button" class="btn btn-sm" data-jp-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹</button><span>${page} / ${totalPages}</span><button type="button" class="btn btn-sm" data-jp-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>›</button></nav></section>${detail}</div>`;
  }
  document.addEventListener('click', event => {
    const select = event.target.closest('[data-jp-select]');
    if (select) { selectedId = Number(select.dataset.jpSelect); window.YMAdminRender?.(); return; }
    if (event.target.closest('[data-jp-refresh]')) { refresh(); return; }
    const retryAll = event.target.closest('[data-jp-retry-all]');
    if (retryAll) { retryAll.disabled = true; api('/retry-failed', { method: 'POST' }).then(() => refresh()).catch(e => { error = e.message; window.YMAdminRender?.(); }); return; }
    const pageButton = event.target.closest('[data-jp-page]');
    if (pageButton) { refresh(Number(pageButton.dataset.jpPage)); return; }
    const regenerate = event.target.closest('[data-jp-regenerate]');
    if (regenerate) { regenerate.disabled = true; api('/' + regenerate.dataset.jpRegenerate + '/regenerate', { method: 'POST' }).then(() => refresh()).catch(e => { error = e.message; window.YMAdminRender?.(); }); }
  });
  document.addEventListener('submit', event => {
    if (event.target.id !== 'jp-form') return;
    event.preventDefault();
    const button = event.target.querySelector('[type=submit]'); button.disabled = true;
    api('/' + selectedId, { method: 'PUT', body: JSON.stringify({ titleJa: document.querySelector('#jp-title').value, descriptionJa: document.querySelector('#jp-description').value }) })
      .then(() => refresh()).catch(e => { error = e.message; window.YMAdminRender?.(); });
  });
  window.addEventListener('hashchange', () => { if (location.hash === '#japanese-products') refresh(); });
  setInterval(() => {
    if (location.hash === '#japanese-products' && !document.hidden && items.some(item => ['PENDING', 'PROCESSING'].includes(item.translationStatus))) refresh();
  }, 10000);
  window.YMJapaneseProducts = { render, refresh };
})();
