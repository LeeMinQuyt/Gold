(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => Number(n || 0).toLocaleString('vi-VN') + ' ₫';
  const fmt = d => d ? new Date(d).toLocaleString('vi-VN') : '—';
  const statusText = { PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', PROCESSING: 'Đang chuẩn bị', SHIPPED: 'Đang giao', DELIVERED: 'Đã giao · chờ khách', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy', REFUNDED: 'Đã hoàn tiền' };
  const orderFilterStatuses = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED'];
  const displayOrderStatus = status => status === 'PROCESSING' ? 'CONFIRMED' : status;
  const paymentText = { COD: 'COD', CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản' };
  const state = { route: 'dashboard', dashboard: 'combined', tiktok: null, channel: 'all', orderChannel: 'all', orderStatus: 'not-cancelled', query: '', posQuery: '', cart: [], customerName: '', payment: 'CASH', orders: [], dashboardData: null, revenueData: null, revenuePeriod: 'day', revenueDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), revenueChannel: 'all', revenueIncludeTest: false, revenueCalendarOpen: false, revenueCalendarView: '', revenueDetailPage: 1, detail: null, detailId: sessionStorage.getItem('ym-admin-selected-order-id'), loading: false, error: '' };
  const products = window.YMAdminExtras.products;
  let toastTimer;
  const remindedOrders = new Set();
  function updateOrderReminder() {
    let reminder = $('#order-reminder');
    if (!reminder) {
      reminder = document.createElement('div');
      reminder.id = 'order-reminder';
      reminder.className = 'demo-banner';
      reminder.setAttribute('role', 'status');
      $('.main-shell').insertBefore(reminder, $('#app'));
    }
    const overdue = state.orders.filter(o => o.sourceChannel === 'WEB' && o.status === 'PENDING' && Date.now() - new Date(o.createdAt).getTime() >= 30 * 60 * 1000);
    reminder.hidden = !overdue.length || !window.YMAdminExtras.isAuthenticated();
    reminder.innerHTML = overdue.length ? `<strong>${overdue.length} đơn website đã chờ tiếp nhận trên 30 phút.</strong> <button class="link-btn" data-action="overdue-orders">Xem đơn cần tiếp nhận</button>` : '';
    const fresh = overdue.filter(o => !remindedOrders.has(o.id));
    if (fresh.length && !reminder.hidden) toast('Có đơn website chờ quá 30 phút. Vui lòng tiếp nhận.');
    overdue.forEach(o => remindedOrders.add(o.id));
  }
  async function api(path, options = {}) {
    let response;
    try { response = await fetch('/api/admin' + path, { ...options, credentials: 'same-origin', headers: options.body ? { 'Content-Type': 'application/json' } : {} }); }
    catch { throw new Error('Không kết nối được API quản trị.'); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || 'Yêu cầu không thành công.');
    return data;
  }
  function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 4000); }
  const head = (eyebrow, title, subtitle, action = '') => `<div class="page-head"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div>${action ? `<div class="head-actions">${action}</div>` : ''}</div>`;
  const badge = (label, tone = 'gray') => `<span class="badge ${tone}">${esc(label)}</span>`;
  const source = o => o.sourceChannel === 'STORE' ? 'Cửa hàng' : o.sourceChannel === 'WEB' ? 'Website' : o.sourceChannel;
  const orderBadge = o => badge(statusText[displayOrderStatus(o.status)] || o.status, o.status === 'COMPLETED' ? 'green' : o.status === 'CANCELLED' ? 'red' : 'amber');
  const current = o => o || state.detail;
  async function loadOrders() { const data = await api('/orders'); state.orders = data.items; render(); }
  async function loadDashboard() { state.dashboardData = await api('/dashboard'); render(); }
  async function loadRevenue() {
    const query = new URLSearchParams({ period: state.revenuePeriod, date: state.revenueDate, channel: state.revenueChannel, includeTest: String(state.revenueIncludeTest) });
    state.revenueData = await api('/revenue-report?' + query);
    render();
  }
  async function loadDetail(id) { state.detail = (await api('/orders/' + id)).order; state.detailId = String(id); render(); }
  async function refreshAll() { await Promise.all([loadOrders(), loadDashboard(), window.YMAdminExtras.loadProducts()]); if (state.detailId) await loadDetail(state.detailId); }
  function orderTable(rows) {
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Nguồn</th><th>Giá trị</th><th>Trạng thái</th><th>Ngày tạo</th></tr></thead><tbody>${rows.map(o => `<tr><td><button class="link-btn" data-action="detail" data-id="${o.id}">${esc(o.orderCode)}${o.isTest ? ' · TEST' : ''}</button></td><td>${esc(o.recipientName)}</td><td>${esc(source(o))}</td><td>${money(o.total)}</td><td>${orderBadge(o)}</td><td>${fmt(o.createdAt)}</td></tr>`).join('')}</tbody></table>${rows.length ? '' : '<div class="empty-state">Không có đơn phù hợp.</div>'}</div>`;
  }
  function dashboard() {
    const heading = head('Tổng quan vận hành', 'Cửa hàng và Website', 'Số liệu tổng hợp toàn thời gian, gồm dữ liệu TEST. Xem Báo cáo doanh thu để lọc theo ngày, tuần hoặc tháng.', `<button class="btn" data-action="go-revenue">Báo cáo doanh thu</button><button class="btn btn-primary" data-action="go-pos">＋ Bán tại quầy</button>`);
    const switcher = `<div class="context-row"><div class="segment"><button data-action="dashboard-combined" class="${state.dashboard === 'combined' ? 'active' : ''}">Cửa hàng + Website</button><button data-action="dashboard-tiktok" class="${state.dashboard === 'tiktok' ? 'active' : ''}">TikTok Shop</button></div></div>`;
    if (state.dashboard === 'tiktok') {
      const connections = state.tiktok?.shops || [];
      const shops = connections.filter(shop => shop.bindingId);
      const content = shops.length
        ? `<h2>Shop đã cấp quyền</h2><p>Chọn đúng shop trước khi đồng bộ sản phẩm. Sản phẩm đồng bộ sẽ có tồn kho website bằng 0 cho tới khi bạn kiểm tra và cập nhật.</p><div class="rank-list">${shops.map(shop => `<div class="rank-row"><strong>${esc(shop.shopName)}</strong><span>${esc(shop.region || '')} · ${esc(shop.status)} ${shop.selected ? '· Đang chọn' : ''}</span>${shop.bindingId ? `<button class="btn btn-sm" data-action="tiktok-select" data-id="${shop.bindingId}" ${shop.selected ? 'disabled' : ''}>Chọn shop</button>` : ''}</div>`).join('')}</div>${shops.some(shop => shop.selected) ? '<button class="btn btn-primary" data-action="tiktok-sync">Đồng bộ sản phẩm</button>' : ''}`
        : `<div class="icon">♪</div><h2>${connections.length ? 'Chưa đọc được shop' : 'TikTok Shop chưa kết nối'}</h2><p>${state.tiktok?.configured === false ? 'Máy chủ cần cấu hình khóa ứng dụng trước khi cấp quyền.' : connections.length ? 'Tài khoản đã cấp quyền nhưng chưa lấy được danh sách shop. Hãy kiểm tra quyền Shop Authorized Information trên Partner Center.' : 'Đăng nhập bằng tài khoản Seller Center sở hữu shop và cấp quyền cho YM Jewelry.'}</p>`;
      return heading + switcher + `<div class="tiktok-empty"><div>${content}<button class="btn btn-primary" data-action="tiktok-authorize" ${state.tiktok?.configured === false ? 'disabled' : ''}>${shops.length ? 'Kết nối lại shop' : 'Kết nối TikTok Shop'}</button></div></div>`;
    }
    const groups = (state.dashboardData?.summary || []).filter(x => state.channel === 'all' || x.sourceChannel === state.channel);
    const count = groups.filter(x => x.status !== 'CANCELLED').reduce((n, x) => n + x.orderCount, 0);
    const complete = groups.filter(x => x.status === 'COMPLETED').reduce((n, x) => n + x.orderCount, 0);
    const processing = groups.filter(x => !['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(x.status)).reduce((n, x) => n + x.total, 0);
    const collected = groups.filter(x => x.paymentStatus === 'PAID').reduce((n, x) => n + x.total, 0);
    const unpaid = groups.filter(x => x.paymentStatus !== 'PAID' && !['CANCELLED', 'REFUNDED'].includes(x.status)).reduce((n, x) => n + x.total, 0);
    const metrics = `<div class="metric-grid"><div class="metric emphasis"><div class="label">Đơn không bị hủy · toàn thời gian</div><div class="value">${count}</div></div><div class="metric"><div class="label">Đơn hoàn tất · toàn thời gian</div><div class="value">${complete}</div></div><div class="metric"><div class="label">Giá trị đơn đang xử lý</div><div class="value">${money(processing)}</div></div><div class="metric"><div class="label">Tiền đã ghi nhận</div><div class="value">${money(collected)}</div></div><div class="metric"><div class="label">Giá trị chờ thanh toán/đối soát</div><div class="value">${money(unpaid)}</div></div></div>`;
    const trends = (state.dashboardData?.trend || []).filter(x => state.channel === 'all' || x.sourceChannel === state.channel);
    const days = [...new Set(trends.map(x => String(x.day).slice(0, 10)))];
    const max = Math.max(1, ...days.map(d => trends.filter(x => String(x.day).slice(0, 10) === d).reduce((n, x) => n + x.total, 0)));
    const chart = `<div class="chart" aria-label="Giá trị đơn trong 7 ngày">${days.map(d => { const total = trends.filter(x => String(x.day).slice(0, 10) === d).reduce((n, x) => n + x.total, 0); return `<div class="chart-col" title="${money(total)}"><span class="bar" style="height:${Math.max(2, total / max * 100)}%"></span><span class="chart-day">${d.slice(5)}</span></div>`; }).join('')}</div>`;
    const top = (state.dashboardData?.topProducts || []).map((p, i) => `<div class="rank-row"><span class="rank-num">0${i + 1}</span><strong>${esc(p.name)}</strong><span>${p.quantity} sản phẩm</span></div>`).join('') || '<p class="muted">Chưa có dữ liệu.</p>';
    const recent = state.orders.filter(o => o.status !== 'CANCELLED' && (state.channel === 'all' || o.sourceChannel === state.channel)).slice(0, 6);
    return heading + switcher + `<div class="toolbar"><div class="segment"><button data-action="channel-all" class="${state.channel === 'all' ? 'active' : ''}">Tất cả</button><button data-action="channel-STORE" class="${state.channel === 'STORE' ? 'active' : ''}">Cửa hàng</button><button data-action="channel-WEB" class="${state.channel === 'WEB' ? 'active' : ''}">Website</button></div></div>` + metrics + `<div class="dashboard-grid"><section class="panel"><h2>Giá trị đơn 7 ngày</h2>${chart}</section><section class="panel"><h2>Sản phẩm bán chạy</h2><div class="rank-list">${top}</div></section></div><section class="panel section-gap"><div class="panel-head"><h2>Đơn gần đây</h2><button class="btn btn-sm" data-action="go-orders">Xem tất cả</button></div>${orderTable(recent)}</section>`;
  }
  function revenuePage() {
    const report = state.revenueData;
    const periodNames = { day: 'Theo ngày', month: 'Theo tháng' };
    const dateText = value => new Date(`${value}T12:00:00Z`).toLocaleDateString('vi-VN', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
    const selectedPeriod = report?.period === 'month' ? new Date(`${report.start}T12:00:00Z`).toLocaleDateString('vi-VN', { timeZone: 'UTC', month: 'long', year: 'numeric' }) : dateText(report?.start || state.revenueDate);
    const completed = report?.completed || [];
    const completedUnpaid = report?.completedUnpaid || [];
    const pending = report?.pending || [];
    const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
    const total = sum(completed, 'total');
    const count = sum(completed, 'orderCount');
    const waiting = sum(pending, 'total');
    const waitingCount = sum(pending, 'orderCount');
    const unpaidCompleted = sum(completedUnpaid, 'total');
    const unpaidCompletedCount = sum(completedUnpaid, 'orderCount');
    const buckets = [];
    if (report) {
      if (report.period === 'day') for (let h = 0; h < 24; h++) buckets.push(String(h).padStart(2, '0'));
      else for (let day = new Date(`${report.start}T00:00:00Z`), end = new Date(`${report.endExclusive}T00:00:00Z`); day < end; day.setUTCDate(day.getUTCDate() + 1)) buckets.push(day.toISOString().slice(0, 10));
    }
    const rows = buckets.map(bucket => ({ bucket, store: sum(completed.filter(x => x.bucket === bucket && x.sourceChannel === 'STORE'), 'total'), web: sum(completed.filter(x => x.bucket === bucket && x.sourceChannel === 'WEB'), 'total'), count: sum(completed.filter(x => x.bucket === bucket), 'orderCount') }));
    const chartRows = report?.period === 'day' ? Array.from({ length: 6 }, (_, index) => {
      const slice = rows.slice(index * 4, index * 4 + 4);
      return { label: String(index * 4).padStart(2, '0') + ':00', store: slice.reduce((n, row) => n + row.store, 0), web: slice.reduce((n, row) => n + row.web, 0) };
    }) : rows.map(row => ({ ...row, label: row.bucket.slice(8) }));
    const max = Math.max(1, ...chartRows.map(row => row.store + row.web));
    const chart = chartRows.map(row => `<div class="rev-chart-col" title="${esc(row.label)}: ${money(row.store + row.web)}"><div class="rev-chart-bars"><i class="store" style="height:${row.store ? Math.max(4, row.store / max * 100) : 0}%"></i><i class="web" style="height:${row.web ? Math.max(4, row.web / max * 100) : 0}%"></i></div><span>${esc(row.label)}</span></div>`).join('');
    const sourceTabs = [['all', 'Tất cả'], ['STORE', 'Cửa hàng'], ['WEB', 'Website']].map(([key, name]) => `<button type="button" data-action="revenue-source-${key}" class="${state.revenueChannel === key ? 'selected' : ''}" aria-pressed="${state.revenueChannel === key}">${name}</button>`).join('');
    const viewDate = new Date(`${state.revenueCalendarView || state.revenueDate.slice(0, 7)}-01T00:00:00Z`);
    const viewYear = viewDate.getUTCFullYear();
    const viewMonth = viewDate.getUTCMonth();
    const viewTitle = viewDate.toLocaleDateString('vi-VN', { timeZone: 'UTC', month: 'long', year: 'numeric' });
    const dayOffset = (viewDate.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const dayButtons = Array.from({ length: dayOffset }, () => '<span></span>').join('') + Array.from({ length: daysInMonth }, (_, i) => {
      const day = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
      return `<button type="button" data-action="revenue-pick-day-${day}" class="${state.revenueDate === day ? 'selected' : ''}" aria-label="${dateText(day)}">${i + 1}</button>`;
    }).join('');
    const monthButtons = Array.from({ length: 12 }, (_, i) => {
      const month = `${viewYear}-${String(i + 1).padStart(2, '0')}`;
      return `<button type="button" data-action="revenue-pick-month-${month}" class="${state.revenueDate.startsWith(month) ? 'selected' : ''}">Tháng ${i + 1}</button>`;
    }).join('');
    const picker = state.revenueCalendarOpen ? `<div class="rev-calendar" role="dialog" aria-label="Chọn ${state.revenuePeriod === 'day' ? 'ngày' : 'tháng'} báo cáo"><div class="rev-calendar-head"><button type="button" data-action="revenue-calendar-prev" aria-label="Lịch trước">‹</button><strong>${state.revenuePeriod === 'day' ? viewTitle : viewYear}</strong><button type="button" data-action="revenue-calendar-next" aria-label="Lịch sau">›</button></div>${state.revenuePeriod === 'day' ? `<div class="rev-calendar-grid">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(day => `<span>${day}</span>`).join('')}${dayButtons}</div>` : `<div class="rev-calendar-months">${monthButtons}</div>`}</div>` : '';
    const calendar = `<div class="rev-date-nav"><button type="button" data-action="revenue-prev" aria-label="Kỳ trước">‹</button><span class="rev-date-wrap"><button type="button" class="rev-date-pick" data-action="revenue-open-calendar" aria-label="Chọn ${state.revenuePeriod === 'month' ? 'tháng' : 'ngày'} báo cáo" aria-expanded="${state.revenueCalendarOpen}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg><strong>${esc(selectedPeriod)}</strong></button>${picker}</span><button type="button" data-action="revenue-next" aria-label="Kỳ sau">›</button></div>`;
    const details = report?.details || [];
    const pageCount = Math.max(1, Math.ceil(details.length / 20));
    const detailPage = Math.min(state.revenueDetailPage, pageCount);
    const dayRows = details.slice((detailPage - 1) * 20, detailPage * 20);
    const dayTable = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Giờ hoàn tất</th><th>Mã đơn</th><th>Nguồn</th><th>Giá trị</th></tr></thead><tbody>${dayRows.map(item => `<tr><td class="rev-exact-time">${esc(String(item.completedAtLocal).slice(11, 19))}</td><td><button class="link-btn" data-action="detail" data-id="${item.id}">${esc(item.orderCode)}</button></td><td>${item.sourceChannel === 'STORE' ? 'Cửa hàng' : 'Website'}</td><td><strong>${money(item.total)}</strong></td></tr>`).join('') || '<tr><td colspan="4">Chưa có đơn hoàn tất trong ngày này.</td></tr>'}</tbody></table></div>${pageCount > 1 ? `<div class="rev-pages"><button data-action="revenue-details-prev" ${detailPage === 1 ? 'disabled' : ''} aria-label="Trang trước">‹</button><span>${detailPage} / ${pageCount}</span><button data-action="revenue-details-next" ${detailPage === pageCount ? 'disabled' : ''} aria-label="Trang sau">›</button></div>` : ''}`;
    const monthTable = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Ngày</th><th>Số đơn</th><th>Cửa hàng</th><th>Website</th><th>Tổng</th></tr></thead><tbody>${rows.filter(row => row.count).map(row => `<tr><td>${esc(dateText(row.bucket))}</td><td>${row.count}</td><td>${money(row.store)}</td><td>${money(row.web)}</td><td><strong>${money(row.store + row.web)}</strong></td></tr>`).join('') || '<tr><td colspan="5">Chưa có đơn hoàn tất trong tháng này.</td></tr>'}</tbody></table></div>`;
    return `<div class="rev-heading"><div><h1>Báo cáo doanh thu</h1><p>Doanh số vận hành từ cửa hàng và website, tính theo giờ Việt Nam.</p></div><button class="rev-refresh" type="button" data-action="revenue-refresh" aria-label="Cập nhật báo cáo" title="Cập nhật báo cáo">↻</button></div>`
      + `<section class="rev-controls" aria-label="Bộ lọc báo cáo"><div class="rev-controls-main"><div class="rev-period" role="group" aria-label="Xem theo">${Object.entries(periodNames).map(([key, name]) => `<button type="button" data-action="revenue-period-${key}" class="${state.revenuePeriod === key ? 'selected' : ''}" aria-pressed="${state.revenuePeriod === key}">${name}</button>`).join('')}</div>${calendar}</div><div class="rev-controls-foot"><div class="rev-source" role="group" aria-label="Nguồn đơn">${sourceTabs}</div><label class="rev-test"><input id="revenue-test" type="checkbox" ${state.revenueIncludeTest ? 'checked' : ''}> Hiện đơn TEST</label></div></section>`
      + `<section class="rev-summary"><div class="rev-summary-lead"><span>Đơn hoàn tất, đã thanh toán</span><strong>${money(total)}</strong><small>${count} đơn trong ${esc(selectedPeriod.toLowerCase())}</small></div><div class="rev-summary-side"><div><span>Hoàn tất, chưa thu</span><strong>${money(unpaidCompleted)}</strong><small>${unpaidCompletedCount} đơn</small></div><div><span>Đang xử lý</span><strong>${money(waiting)}</strong><small>${waitingCount} đơn tạo trong kỳ</small></div></div></section>`
      + `<section class="rev-chart-panel"><div class="rev-section-title"><div><h2>${state.revenuePeriod === 'day' ? 'Theo khoảng giờ' : 'Theo từng ngày'}</h2><p>Giá trị đơn hoàn tất và đã thanh toán</p></div><div class="rev-legend"><span><i class="store"></i>Cửa hàng</span><span><i class="web"></i>Website</span></div></div><div class="rev-chart">${chart}</div></section>`
      + `<section class="rev-table-panel"><div class="rev-section-title"><div><h2>Chi tiết ${state.revenuePeriod === 'day' ? 'trong ngày' : 'trong tháng'}</h2><p>${state.revenuePeriod === 'day' ? 'Từng đơn, giờ hoàn tất theo giờ Việt Nam đến giây.' : 'Ngày tính theo thời điểm đơn hoàn tất.'}</p></div></div>${state.revenuePeriod === 'day' ? dayTable : monthTable}</section><p class="revenue-note">Số liệu dựa trên trạng thái đơn và thanh toán; chưa đối soát sao kê, hoàn tiền, phí, thuế hay giá vốn. Đây chưa phải doanh thu kế toán.</p>`;
  }
  function ordersPage() {
    const rows = state.orders.filter(o => (state.orderChannel === 'all' || o.sourceChannel === state.orderChannel) && (state.orderStatus === 'all' || (state.orderStatus === 'not-cancelled' ? o.status !== 'CANCELLED' : displayOrderStatus(o.status) === state.orderStatus)) && (`${o.orderCode} ${o.recipientName} ${o.itemNames || ''}`.toLowerCase().includes(state.query.toLowerCase())));
    return head('Quản lý đơn hàng', 'Đơn hàng', 'Xử lý đơn Website và đơn bán tại quầy trên cùng dữ liệu.', `<button class="btn btn-primary" data-action="go-pos">＋ Tạo đơn tại quầy</button>`) + `<section class="panel"><div class="toolbar"><input id="orders-search" class="search" placeholder="Mã đơn, khách, sản phẩm" value="${esc(state.query)}"><select id="orders-channel" class="select"><option value="all">Tất cả nguồn</option><option value="WEB" ${state.orderChannel === 'WEB' ? 'selected' : ''}>Website</option><option value="STORE" ${state.orderChannel === 'STORE' ? 'selected' : ''}>Cửa hàng</option></select><select id="orders-status" class="select" aria-label="Trạng thái đơn hàng"><option value="not-cancelled" ${state.orderStatus === 'not-cancelled' ? 'selected' : ''}>Không gồm đơn đã hủy</option><option value="all" ${state.orderStatus === 'all' ? 'selected' : ''}>Mọi trạng thái</option>${orderFilterStatuses.map(key => [key, statusText[key]]).map(([key, value]) => `<option value="${key}" ${state.orderStatus === key ? 'selected' : ''}>${value}</option>`).join('')}</select><span class="table-meta">${rows.length} đơn</span></div>${orderTable(rows)}</section>`;
  }
  function orderPage() {
    const o = state.detail;
    if (!o) return head('Chi tiết đơn', 'Đang tải đơn hàng', 'Vui lòng chờ.');
    const action = (label, code, disabled = false) => `<button class="btn btn-primary" data-action="order-${code}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    const pendingBank = o.paymentMethod === 'BANK_TRANSFER' && o.paymentStatus !== 'PAID' && !['CANCELLED', 'REFUNDED'].includes(o.status);
    let buttons = '';
    if (o.sourceChannel === 'WEB' && ['PENDING', 'CONFIRMED', 'PROCESSING'].includes(o.status) && !['PAID', 'REFUNDED'].includes(o.paymentStatus)) buttons += '<button class="btn" data-action="order-cancel">Hủy đơn hàng</button>';
    if (o.sourceChannel === 'STORE' && ['PENDING', 'CONFIRMED'].includes(o.status) && !['PAID', 'REFUNDED'].includes(o.paymentStatus)) buttons += '<button class="btn" data-action="order-cancel">Hủy đơn tạo nhầm</button>';
    if (o.status === 'PENDING' && !(o.sourceChannel === 'STORE' && o.paymentMethod === 'CASH')) buttons += action('Xác nhận tiếp nhận đơn', 'confirm');
    if (o.sourceChannel === 'WEB' && ['CONFIRMED', 'PROCESSING'].includes(o.status)) buttons += action('Xác nhận bàn giao vận chuyển', 'ship', pendingBank);
    if (o.sourceChannel === 'WEB' && o.status === 'SHIPPED') buttons += action('Hàng đã giao', 'deliver');
    if (o.sourceChannel === 'STORE' && o.paymentMethod === 'CASH' && o.paymentStatus !== 'PAID') buttons += action('Đã nhận tiền mặt', 'cash-paid');
    if (o.sourceChannel === 'STORE' && o.paymentMethod !== 'CASH' && o.status === 'CONFIRMED') buttons += action('Hoàn tất tại quầy', 'complete-store', o.paymentStatus !== 'PAID');
    const lines = o.items.map(i => `<div class="order-line">${i.image ? `<img class="item-image" src="${esc(i.image)}" alt="">` : '<span class="product-visual">◇</span>'}<div><strong>${esc(i.name)}</strong><small>${esc(i.sku)} · ${i.quantity} × ${money(i.unitPrice)}</small></div><strong>${money(i.lineTotal)}</strong></div>`).join('');
    const history = o.history.map(h => {
      const role = h.actorRole === 'STAFF' ? 'Nhân viên' : h.actorRole === 'OWNER' ? 'Chủ cửa hàng' : 'Quản trị';
      const actor = h.actorName ? `${role}: ${h.actorName}` : h.note?.includes('Khách') ? 'Khách hàng' : h.note?.includes('tự động') ? 'Hệ thống tự động' : 'Hệ thống';
      const time = h.createdAt ? new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric', hour12: false }).format(new Date(h.createdAt)) : '';
      return `<div class="order-history-item"><span class="history-dot"></span><div><strong>${esc(statusText[h.newStatus] || h.newStatus)}</strong><span class="history-actor">${esc(actor)}</span><small>${esc(time)}${h.note ? ` · ${esc(h.note)}` : ''}</small></div></div>`;
    }).join('');
    const bank = o.paymentMethod === 'BANK_TRANSFER' ? `<div class="detail-line"><span>Ngân hàng</span><strong>${esc(o.bankName)}</strong></div><div class="detail-line"><span>Số tài khoản</span><strong>${esc(o.accountNumber)}</strong></div><div class="detail-line"><span>Chủ tài khoản</span><strong>${esc(o.accountName)}</strong></div><div class="detail-line"><span>Nội dung</span><strong>${esc(o.transferContent)}</strong></div>` : '';
    return head('Chi tiết đơn hàng', esc(o.orderCode), `${source(o)} · ${fmt(o.createdAt)}`, `<button class="btn" data-action="go-orders">Về danh sách</button>`) + `<div class="order-detail-grid"><div class="order-detail-main"><section class="panel"><div class="panel-head"><h2>Sản phẩm</h2>${orderBadge(o)}</div>${lines}<div class="detail-line"><span>Tổng tiền</span><strong>${money(o.total)}</strong></div></section><section class="panel section-gap"><h2>Thông tin khách</h2><div class="detail-list"><div class="detail-line"><span>Họ tên</span><strong>${esc(o.recipientName)}</strong></div><div class="detail-line"><span>Số điện thoại</span><strong>${esc(o.recipientPhone)}</strong></div><div class="detail-line"><span>Địa chỉ</span><strong>${esc(o.address)}, ${esc(o.province)}</strong></div></div></section><section class="panel section-gap"><h2>Lịch sử</h2><div class="order-history">${history}</div></section></div><div class="order-detail-side"><section class="panel"><h2>Thanh toán</h2><div class="detail-list"><div class="detail-line"><span>Phương thức</span><strong>${esc(paymentText[o.paymentMethod] || o.paymentMethod)}</strong></div><div class="detail-line"><span>Trạng thái</span><strong>${o.paymentStatus === 'PAID' ? 'Đã ghi nhận' : 'Chưa ghi nhận'}</strong></div>${bank}<div class="detail-line payment-total"><span>Số tiền cần thanh toán</span><strong>${money(o.total)}</strong></div></div></section><section class="panel section-gap"><h2>Xử lý đơn</h2><div class="flow-actions">${buttons || badge('Không có thao tác tiếp theo', 'gray')}</div>${pendingBank ? '<p class="inline-note">Có thể xác nhận tiếp nhận đơn. Việc giao hoặc hoàn tất chờ hệ thống đối soát tiền; hàng đang giữ sẽ tự nhả sau 30 phút nếu chưa thanh toán.</p>' : ''}${o.status === 'DELIVERED' ? '<p class="inline-note">Đang chờ khách xác nhận nhận hàng. Sau 1 giờ, hệ thống tự hoàn tất.</p>' : ''}</section></div></div>`;
  }
  const cartTotal = () => state.cart.reduce((n, i) => n + i.price * i.quantity, 0);
  function posPage() {
    const visible = products.filter(p => p.status === 'published' && `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(state.posQuery.toLowerCase()));
    const catalog = visible.map(p => {
      const available = Math.max(0, p.stock - p.held), photo = p.images?.split('\n')[0]?.trim();
      return `<div class="product-row pos-product"><div class="pos-photo">${photo ? `<img src="${esc(photo)}" alt="${esc(p.name)}" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span hidden>◇</span>` : '<span>◇</span>'}</div><div class="product-info"><strong>${esc(p.name)}</strong><small>${esc(p.sku)} · <span class="${available ? '' : 'stock-empty'}">${available ? 'Còn ' + available : 'Hết hàng'}</span></small></div><div class="product-price"><strong>${money(p.price)}</strong>${available ? `<button class="link-btn" data-action="add-product" data-sku="${esc(p.sku)}">Thêm vào đơn</button>` : '<span class="stock-empty">Hết hàng</span>'}</div></div>`;
    }).join('') || '<div class="empty-state">Không có sản phẩm phù hợp.</div>';
    const cart = state.cart.map(i => `<div class="cart-line"><div><strong>${esc(i.name)}</strong><small>${esc(i.sku)}</small></div><div>${money(i.price * i.quantity)}<div class="qty-controls"><button data-action="qty-minus" data-sku="${esc(i.sku)}">−</button><span>${i.quantity}</span><button data-action="qty-plus" data-sku="${esc(i.sku)}">+</button></div></div></div>`).join('') || '<div class="empty-state">Chưa chọn sản phẩm.</div>';
    return head('Bán tại quầy', 'Tạo đơn tại cửa hàng', 'Giá và tồn kho được kiểm tra lại trên MySQL khi tạo đơn.') + `<div class="pos-layout"><section class="panel pos-catalog"><h2>Sản phẩm</h2><div class="toolbar"><input id="pos-search" class="search" placeholder="Tìm tên hoặc SKU" value="${esc(state.posQuery)}"></div><div class="product-list">${catalog}</div></section><section class="panel pos-cart"><h2>Đơn tại quầy</h2>${cart}<div class="field"><label for="customer-name">Tên khách</label><input id="customer-name" value="${esc(state.customerName)}" placeholder="Khách tại quầy"></div><div class="summary-row total"><span>Khách cần trả</span><strong>${money(cartTotal())}</strong></div><div class="payment-options"><label><input type="radio" name="payment" value="CASH" ${state.payment === 'CASH' ? 'checked' : ''}> Tiền mặt</label><label><input type="radio" name="payment" value="BANK_TRANSFER" ${state.payment === 'BANK_TRANSFER' ? 'checked' : ''}> Chuyển khoản QR</label></div><button class="btn btn-primary pos-submit" data-action="create-order" ${state.cart.length ? '' : 'disabled'}>Tạo đơn tại quầy</button></section></div>`;
  }
  function checkout() { return state.detail ? orderPage() : head('Thanh toán tại quầy', 'Chưa có đơn', 'Hãy tạo đơn tại quầy.', `<button class="btn" data-action="go-pos">Tạo đơn</button>`); }
  function render() {
    const route = (location.hash || '#dashboard').slice(1);
    const extra = ['products', 'product', 'product-form', 'inventory', 'promotions', 'promotion-form', 'customers', 'staff', 'login'];
    state.route = !window.YMAdminExtras.isAuthenticated() ? 'login' : route === 'login' ? 'dashboard' : ['dashboard', 'revenue', 'orders', 'order', 'pos', 'checkout', 'japanese-products', ...extra].includes(route) ? route : 'dashboard';
    const titles = { dashboard: 'Tổng quan', revenue: 'Báo cáo doanh thu', orders: 'Đơn hàng', order: 'Chi tiết đơn', pos: 'Bán tại quầy', checkout: 'Thanh toán tại quầy', products: 'Sản phẩm', product: 'Chi tiết sản phẩm', 'product-form': 'Thông tin sản phẩm', 'japanese-products': 'Nội dung tiếng Nhật', inventory: 'Tồn kho', promotions: 'Khuyến mãi', 'promotion-form': 'Chương trình khuyến mãi', customers: 'Khách hàng', staff: 'Nhân viên & quyền', login: 'Đăng nhập' };
    $('#topbar-title').textContent = titles[state.route];
    $('#nav-order-count').textContent = state.orders.length;
    const parent = ({ checkout: 'pos', order: 'orders', product: 'products', 'product-form': 'products', 'promotion-form': 'promotions' })[state.route] || state.route;
    document.querySelectorAll('[data-route]').forEach(el => { el.classList.toggle('active', el.dataset.route === parent); el.hidden = el.dataset.route === 'login' ? window.YMAdminExtras.isAuthenticated() : !window.YMAdminExtras.canOpen(el.dataset.route); });
    $('#admin-logout').hidden = !window.YMAdminExtras.isAuthenticated();
    $('#app').innerHTML = window.YMAdminExtras.canOpen(state.route) ? (state.route === 'japanese-products' ? window.YMJapaneseProducts.render() : extra.includes(state.route) ? window.YMAdminExtras.renderPage(state.route) : ({ dashboard, revenue: revenuePage, orders: ordersPage, order: orderPage, pos: posPage, checkout })[state.route]()) : head('Không có quyền', 'Không thể xem trang này', 'Vui lòng liên hệ chủ cửa hàng.');
    document.body.classList.toggle('login-mode', state.route === 'login');
    updateOrderReminder();
    $('#sidebar').classList.remove('open');
  }
  window.YMAdminRender = render;
  window.YMAdminLoadCore = refreshAll;
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) { if (state.revenueCalendarOpen && !e.target.closest('.rev-date-wrap')) { state.revenueCalendarOpen = false; render(); } return; }
    const action = el.dataset.action;
    try {
      if (action === 'overdue-orders') { state.orderChannel = 'WEB'; state.orderStatus = 'PENDING'; state.query = ''; location.hash = 'orders'; render(); return; }
      if (action === 'order-cancel') {
        const id = state.detailId;
        const reason = await confirmCancellation(state.detail.orderCode, state.detail.sourceChannel === 'STORE');
        if (reason === null) return;
        el.disabled = true;
        state.detail = (await api('/orders/' + id + '/cancel', { method: 'POST', body: JSON.stringify({ reason, confirmed: true }) })).order;
        await refreshAll(); toast('Đã hủy đơn và hoàn lại tồn kho.'); return;
      }
      if (action === 'go-pos') return location.hash = 'pos';
      if (action === 'go-revenue') return location.hash = 'revenue';
      if (action === 'revenue-refresh') { state.revenueCalendarOpen = false; return await loadRevenue(); }
      if (action === 'revenue-details-prev' || action === 'revenue-details-next') { state.revenueDetailPage += action === 'revenue-details-next' ? 1 : -1; return render(); }
      if (action === 'revenue-open-calendar') { state.revenueCalendarOpen = !state.revenueCalendarOpen; state.revenueCalendarView = state.revenueDate.slice(0, 7); return render(); }
      if (action === 'revenue-calendar-prev' || action === 'revenue-calendar-next') { const date = new Date(`${state.revenueCalendarView}-01T00:00:00Z`); const step = action === 'revenue-calendar-next' ? 1 : -1; if (state.revenuePeriod === 'day') date.setUTCMonth(date.getUTCMonth() + step); else date.setUTCFullYear(date.getUTCFullYear() + step); state.revenueCalendarView = date.toISOString().slice(0, 7); return render(); }
      if (action.startsWith('revenue-pick-day-') || action.startsWith('revenue-pick-month-')) { state.revenueDate = action.startsWith('revenue-pick-day-') ? action.slice(17) : action.slice(19) + '-01'; state.revenueCalendarOpen = false; state.revenueDetailPage = 1; return await loadRevenue(); }
      if (action.startsWith('revenue-period-')) { state.revenuePeriod = action.slice(15); state.revenueCalendarOpen = false; state.revenueDetailPage = 1; return await loadRevenue(); }
      if (action.startsWith('revenue-source-')) { state.revenueChannel = action.slice(15); state.revenueCalendarOpen = false; state.revenueDetailPage = 1; return await loadRevenue(); }
      if (action === 'revenue-prev' || action === 'revenue-next') { const step = action === 'revenue-next' ? 1 : -1; const date = new Date(`${state.revenueDate}T00:00:00Z`); if (state.revenuePeriod === 'month') { date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + step); } else date.setUTCDate(date.getUTCDate() + step); state.revenueDate = date.toISOString().slice(0, 10); state.revenueCalendarOpen = false; state.revenueDetailPage = 1; return await loadRevenue(); }
      if (action === 'go-orders') return location.hash = 'orders';
      if (action === 'detail') { state.detailId = el.dataset.id; sessionStorage.setItem('ym-admin-selected-order-id', state.detailId); location.hash = 'order'; await loadDetail(state.detailId); return; }
      if (action.startsWith('dashboard-')) { state.dashboard = action.slice(10); if (state.dashboard === 'tiktok') {
        state.tiktok = await api('/integrations/tiktok/status');
      } return render(); }
      if (action === 'tiktok-authorize') {
        const data = await api('/integrations/tiktok/authorize', { method: 'POST', body: '{}' });
        window.location.assign(data.authorizationUrl);
        return;
      }
      if (action === 'tiktok-select') {
        await api(`/integrations/tiktok/shops/${el.dataset.id}/select`, { method: 'POST', body: '{}' });
        state.tiktok = await api('/integrations/tiktok/status'); render(); toast('Đã chọn shop TikTok.'); return;
      }
      if (action === 'tiktok-sync') {
        el.disabled = true;
        const result = await api('/integrations/tiktok/products/sync', { method: 'POST', body: '{}' });
        await window.YMAdminExtras.loadProducts(); render();
        toast(`Đã đồng bộ ${result.imported} sản phẩm${result.hasMore ? ' (còn trang tiếp theo)' : ''}.`); return;
      }
      if (action.startsWith('channel-')) { state.channel = action.slice(8); return render(); }
      if (action === 'add-product') { const p = products.find(p => p.sku === el.dataset.sku); if (!p) return; const line = state.cart.find(x => x.sku === p.sku); if ((line?.quantity || 0) >= p.stock - p.held) return toast('Không đủ tồn kho.'); if (line) line.quantity++; else state.cart.push({ variantId: p.variantId, sku: p.sku, name: p.name, price: p.price, quantity: 1 }); return render(); }
      if (action === 'qty-plus' || action === 'qty-minus') { const line = state.cart.find(x => x.sku === el.dataset.sku); if (!line) return; const p = products.find(p => p.sku === line.sku); if (action === 'qty-plus') { if (line.quantity >= p.stock - p.held) return toast('Không đủ tồn kho.'); line.quantity++; } else { line.quantity--; if (!line.quantity) state.cart = state.cart.filter(x => x !== line); } return render(); }
      if (action === 'create-order') { if (!state.cart.length) return toast('Chưa có sản phẩm.'); el.disabled = true; const data = await api('/orders/store', { method: 'POST', body: JSON.stringify({ items: state.cart.map(x => ({ variantId: x.variantId, quantity: x.quantity })), recipientName: state.customerName, paymentMethod: state.payment }) }); state.cart = []; state.customerName = ''; state.detail = data.order; state.detailId = String(data.order.id); sessionStorage.setItem('ym-admin-selected-order-id', state.detailId); await refreshAll(); location.hash = 'order'; render(); toast('Đã tạo đơn tại quầy.'); return; }
      const endpoint = { 'order-confirm': 'confirm', 'order-ship': 'ship', 'order-deliver': 'deliver', 'order-cash-paid': 'cash-paid', 'order-complete-store': 'complete-store' }[action];
      if (action === 'order-cash-paid') {
        const code = await confirmCashCode(state.detail.orderCode);
        if (code === null) return;
        if (code.trim().toUpperCase() !== state.detail.orderCode.toUpperCase()) return toast('Mã đơn xác nhận không khớp.');
        el.disabled = true;
        const data = await api(`/orders/${state.detailId}/cash-paid`, { method: 'POST', body: JSON.stringify({ orderCode: code.trim() }) });
        state.detail = data.order; await refreshAll(); toast('Đã nhận tiền mặt và hoàn tất đơn.'); return;
      }
      if (endpoint) { el.disabled = true; const data = await api(`/orders/${state.detailId}/${endpoint}`, { method: 'POST' }); state.detail = data.order; await refreshAll(); toast('Đã cập nhật đơn hàng.'); return; }
    } catch (error) { toast(error.message); el.disabled = false; }
  });
  document.addEventListener('input', e => { if (e.target.id === 'orders-search') { state.query = e.target.value; const pos = e.target.selectionStart; render(); const field = $('#orders-search'); field.focus(); field.setSelectionRange(pos, pos); } if (e.target.id === 'pos-search') { state.posQuery = e.target.value; const pos = e.target.selectionStart; render(); const field = $('#pos-search'); field.focus(); field.setSelectionRange(pos, pos); } if (e.target.id === 'customer-name') state.customerName = e.target.value; });
  function confirmCashCode(orderCode) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog'); dialog.className = 'cash-dialog';
      dialog.innerHTML = `<form><h2>Xác nhận tiền mặt</h2><p>Nhập mã đơn <strong>${esc(orderCode)}</strong> để ghi nhận tiền và hoàn tất đơn.</p><label for="cash-code">Mã đơn hàng</label><input id="cash-code" autocomplete="off" required placeholder="Nhập mã đơn"><p class="cash-error" role="alert" hidden>Mã đơn không khớp.</p><div class="cash-actions"><button type="button" class="btn" data-cancel>Hủy</button><button class="btn btn-primary" type="submit">Xác nhận</button></div></form>`;
      document.body.append(dialog);
      let result = null;
      dialog.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const value = dialog.querySelector('input').value.trim(); if (value.toUpperCase() !== orderCode.toUpperCase()) { dialog.querySelector('.cash-error').hidden = false; return; } result = value; dialog.close(); });
      dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
      dialog.addEventListener('close', () => { dialog.remove(); resolve(result); }, { once: true });
      dialog.showModal(); dialog.querySelector('input').focus();
    });
  }
  function confirmCancellation(orderCode, isStore) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.className = 'cash-dialog';
      dialog.innerHTML = `<form><h2 id="cancel-title">${isStore ? 'Hủy đơn tạo nhầm?' : 'Hủy đơn hàng?'}</h2><p>Đơn <strong>${esc(orderCode)}</strong> sẽ ngừng xử lý và số lượng hàng được khôi phục. Lịch sử đơn vẫn được lưu để kiểm tra.</p><label for="cancel-reason">Lý do hủy</label><textarea id="cancel-reason" required minlength="5" maxlength="500" rows="3" placeholder="${isStore ? 'Ví dụ: Nhập nhầm sản phẩm tại quầy' : 'Ví dụ: Khách yêu cầu hủy đơn'}"></textarea><div class="cash-actions"><button type="button" class="btn" data-back>Giữ đơn hàng</button><button type="submit" class="btn btn-primary">Xác nhận hủy đơn</button></div></form>`;
      dialog.setAttribute('aria-labelledby', 'cancel-title');
      let result = null;
      dialog.querySelector('form').onsubmit = event => { event.preventDefault(); const value = dialog.querySelector('textarea').value.trim(); if(value.length < 5) { dialog.querySelector('textarea').focus(); return; } result = value; dialog.close(); };
      dialog.querySelector('[data-back]').onclick = () => dialog.close();
      dialog.addEventListener('close', () => { dialog.remove(); resolve(result); }, { once: true });
      document.body.append(dialog); dialog.showModal();
      dialog.querySelector('[data-back]').focus();
    });
  }
  let reminderLoading = false;
  setInterval(async () => {
    if (reminderLoading || document.hidden || !window.YMAdminExtras.isAuthenticated()) return;
    reminderLoading = true;
    try { state.orders = (await api('/orders')).items; updateOrderReminder(); }
    catch { /* Keep the last successful list and retry on the next interval. */ }
    finally { reminderLoading = false; }
  }, 60000);
  document.addEventListener('change', e => { if (e.target.id === 'orders-channel') { state.orderChannel = e.target.value; render(); } if (e.target.id === 'orders-status') { state.orderStatus = e.target.value; render(); } if (e.target.id === 'revenue-test') { state.revenueIncludeTest = e.target.checked; loadRevenue().catch(error => toast(error.message)); } if (e.target.name === 'payment') state.payment = e.target.value; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.revenueCalendarOpen) { state.revenueCalendarOpen = false; render(); } });
  $('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  window.addEventListener('hashchange', () => { render(); if (state.route === 'order' && state.detailId) loadDetail(state.detailId).catch(error => toast(error.message)); if (state.route === 'revenue') loadRevenue().catch(error => toast(error.message)); });
  window.YMAdminExtras.init().then(async () => { render(); if (window.YMAdminExtras.isAuthenticated()) { await refreshAll(); if (state.route === 'revenue') await loadRevenue(); } }).catch(error => toast(error.message));
})();
