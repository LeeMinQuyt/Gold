(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const money = (value) => Number(value || 0).toLocaleString('vi-VN') + ' ₫';
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const products = [];
  let productListPage = 1;
  const productPageSize = 10;
  const categoryList = [];
  const detailCache = new Map();
  let admin = null;
  let catalogError = '';
  async function api(path, options={}) {
    let response;
    try { response = await fetch('/api/admin'+path,{...options,credentials:'same-origin',headers:{...(options.body?{'Content-Type':'application/json'}:{})}}); }
    catch { throw new Error('Không kết nối được máy chủ. Vui lòng thử lại.'); }
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error?.message||'Yêu cầu không thành công.');
    return data;
  }
  const statusFromApi=(status)=>status==='ACTIVE'?'published':status==='ARCHIVED'?'hidden':'draft';
  const statusToApi=(status)=>status==='published'?'ACTIVE':status==='hidden'?'ARCHIVED':'DRAFT';
  const categoryName=(id)=>categoryList.find(c=>Number(c.id)===Number(id))?.name||'Chưa phân loại';
  function mapProduct(p){
    const specs=Object.fromEntries((p.specifications||[]).map(s=>[s.label,s.value]));
    return {id:Number(p.id),variantId:Number(p.variantId),sku:p.sku,name:p.name,slug:p.slug,categoryId:Number(p.categoryId),category:categoryName(p.categoryId),price:Number(p.price),stock:Number(p.stockQuantity),held:Number(p.reservedQuantity),status:statusFromApi(p.status),material:p.material||'',plating:specs['Lớp xi']||'',stone:specs['Loại đá']||'',color:specs['Màu sắc']||'',sizes:specs['Kích cỡ']||'',description:p.description||'',images:p.images?.map(i=>i.url).join('\n')||p.image||'',icon:'◇'};
  }
  async function loadProducts(){
    const [list,categories]=await Promise.all([api('/products?limit=200'),fetch('/api/categories').then(r=>r.json())]);
    for(let page=2;page<=list.totalPages;page++){const next=await api('/products?limit=200&page='+page);list.items.push(...next.items);}
    categoryList.splice(0,categoryList.length,...(categories.items||[]));
    products.splice(0,products.length,...list.items.map(mapProduct));
    catalogError='';
    update();
  }
  async function loadDetail(p){
    const data=await api('/products/'+p.id);
    detailCache.set(p.id,data.product);
    Object.assign(p,mapProduct(data.product));
    update();
    return data.product;
  }
  function bodyFromProduct(p){
    const original=detailCache.get(p.id);
    const known=new Set(['Lớp xi','Loại đá','Màu sắc','Kích cỡ']);
    const other=(original?.specifications||[]).filter(s=>!known.has(s.label));
    return {name:p.name,slug:p.slug,sku:p.sku,categoryId:p.categoryId,price:p.price,stockQuantity:p.stock,status:statusToApi(p.status),material:p.material,description:p.description||'',variantName:original?.variantName||'Mặc định',images:(p.images||'').split('\n').map(s=>s.trim()).filter(Boolean).map(url=>({url,alt:p.name})),specifications:[...other,...[['Lớp xi',p.plating],['Loại đá',p.stone],['Màu sắc',p.color],['Kích cỡ',p.sizes]].filter(([,value])=>value).map(([label,value])=>({label,value}))]};
  }
  const promotions = [];
  const staff = [];
  const customers = [];
  const movements = [];
  const ui = {productSku:sessionStorage.getItem('ym-admin-selected-product'),productDraft:null,productQuery:'',productCategory:'all',productStatus:'all',inventoryQuery:'',promoId:null,promoQuery:'',customerId:null,customerQuery:'',staffId:null,staffForm:false,confirm:null,adjustSku:null,currentRole:null};
  const canOpen=(route)=>{if(route==='login')return true;if(!admin)return false;if(ui.currentRole==='OWNER')return true;if(ui.currentRole==='ADMIN')return ['orders','order','pos','checkout','products','product','product-form','japanese-products','inventory','promotions','promotion-form','customers'].includes(route);return ['orders','order','pos','checkout','products','product','japanese-products','inventory'].includes(route);};
  const date = value => value ? new Date(value).toISOString().slice(0,10) : '';
  async function loadOperations(){
    const calls=[api('/promotions'),api('/customers'),api('/inventory/movements')];
    if(ui.currentRole==='OWNER')calls.push(api('/staff'));
    const [promo,customer,movement,staffData]=await Promise.all(calls);
    promotions.splice(0,promotions.length,...promo.items.map(p=>({id:String(p.id),name:p.name,code:p.code,type:p.discountType==='PERCENT'?'percent':'fixed',value:Number(p.discountValue),start:date(p.startsAt),end:date(p.endsAt),channel:({WEB:'Website',STORE:'Cửa hàng',BOTH:'Website + Cửa hàng'})[p.channel],status:p.isActive?'active':'draft',description:p.description||''})));
    customers.splice(0,customers.length,...customer.items.map(c=>({id:String(c.id),name:c.fullName,email:c.email,phone:c.phone,orders:c.orderCount,spent:c.completedValue,status:c.status==='ACTIVE'?'active':'locked'})));
    movements.splice(0,movements.length,...movement.items.map(m=>({id:String(m.id),sku:m.sku,name:m.name,change:Number(m.quantityDelta),reason:m.reason,by:m.actorName||'Hệ thống',date:new Date(m.createdAt).toLocaleString('vi-VN')})));
    if(staffData)staff.splice(0,staff.length,...staffData.items.map(s=>({id:String(s.id),name:s.fullName,email:s.email,role:s.role,status:s.status==='ACTIVE'?'active':'locked',last:'—'})));
    update();
  }
  async function init(){
    try { const data=await api('/me');admin=data.admin;ui.currentRole=admin.role; }
    catch { admin=null;ui.currentRole=null;return; }
    try { await Promise.all([loadProducts(),loadOperations()]);if(ui.productSku){const selected=products.find(p=>p.sku===ui.productSku);if(selected)await loadDetail(selected);else {ui.productSku=null;sessionStorage.removeItem('ym-admin-selected-product');}} } catch(error){catalogError=error.message;}
  }
  const notify = (text) => { const el=$('#toast'); if(!el)return; el.textContent=text; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),3300); };
  const go = (route) => { const same=location.hash==='#'+route; if(!same)location.hash=route; else window.YMAdminRender?.(); };
  const head = (over,title,desc,action='') => `<div class="page-head"><div><div class="eyebrow">${over}</div><h1>${title}</h1><p>${desc}</p></div>${action?`<div class="head-actions">${action}</div>`:''}</div>`;
  const badge = (text,tone='gray') => `<span class="badge ${tone}">${esc(text)}</span>`;
  const productStatus = (p) => p.status==='published'?badge('Đang bán','green'):p.status==='hidden'?badge('Đã ẩn','gray'):badge('Bản nháp','amber');
  const image = (p,large=false) => p.images?.trim() ? `<img src="${esc(p.images.split('\n')[0].trim())}" alt="Ảnh sản phẩm ${esc(p.name)}" class="${large?'item-image large':'item-image'}" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><span class="item-image-fallback" style="display:none">${esc(p.icon||'◇')}</span>` : `<span class="item-image-fallback ${large?'large':''}">${esc(p.icon||'◇')}</span>`;
  function productsPage(){
    const categoryOptions=['all',...new Set(products.map(p=>p.category))];
    const filtered=products.filter(p=>(ui.productCategory==='all'||p.category===ui.productCategory)&&(ui.productStatus==='all'||p.status===ui.productStatus)&&`${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(ui.productQuery.toLowerCase()));
    const pages=Math.max(1,Math.ceil(filtered.length/productPageSize));
    productListPage=Math.min(productListPage,pages);
    const visible=filtered.slice((productListPage-1)*productPageSize,productListPage*productPageSize);
    const rows=visible.map(p=>`<tr><td><div class="table-product">${image(p)}<div><button class="link-btn" data-xaction="open-product" data-sku="${esc(p.sku)}">${esc(p.name)}</button><small>${esc(p.sku)}</small></div></div></td><td>${esc(p.category)}</td><td>${money(p.price)}</td><td>${p.stock-p.held} / ${p.stock}</td><td>${productStatus(p)}</td><td><button class="btn btn-sm" data-xaction="edit-product" data-sku="${esc(p.sku)}">Sửa</button></td></tr>`).join('');
    return head('Danh mục sản phẩm','Quản lý sản phẩm','Sản phẩm lưu tại MySQL và xuất hiện trên website khi ở trạng thái Đang bán.',ui.currentRole==='STAFF'?'':`<button class="btn btn-primary" data-xaction="new-product">＋ Thêm sản phẩm</button>`)+`${catalogError?`<div class="demo-banner">${esc(catalogError)} <button class="link-btn" data-xaction="reload-products">Thử lại</button></div>`:''}<section class="panel"><div class="toolbar"><input class="search" id="products-search" aria-label="Tìm sản phẩm" placeholder="Tìm tên hoặc SKU" value="${esc(ui.productQuery)}"><select class="select" id="products-category" aria-label="Lọc danh mục">${categoryOptions.map(c=>`<option value="${esc(c)}" ${ui.productCategory===c?'selected':''}>${c==='all'?'Tất cả danh mục':esc(c)}</option>`).join('')}</select><select class="select" id="products-status" aria-label="Lọc trạng thái"><option value="all">Mọi trạng thái</option><option value="published" ${ui.productStatus==='published'?'selected':''}>Đang bán</option><option value="hidden" ${ui.productStatus==='hidden'?'selected':''}>Đã ẩn</option><option value="draft" ${ui.productStatus==='draft'?'selected':''}>Bản nháp</option></select><span class="table-meta">${visible.length} sản phẩm</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Sản phẩm</th><th>Danh mục</th><th>Giá bán</th><th>Khả dụng / tổng</th><th>Trạng thái</th><th></th></tr></thead><tbody>${rows}</tbody></table>${visible.length?'':'<div class="empty-state">Không có sản phẩm phù hợp bộ lọc.</div>'}</div></section>`;
  }
  const detail=(label,value)=>`<div class="detail-line"><span>${label}</span><strong>${esc(value||'—')}</strong></div>`;
  function productPage(){
    const p=products.find(p=>p.sku===ui.productSku);
    if(!p)return head('Sản phẩm','Không tìm thấy sản phẩm','Hãy tải lại danh sách sản phẩm.',`<button class="btn" data-xaction="back-products">Về danh sách</button>`);
    return head('Chi tiết sản phẩm',esc(p.name),`${esc(p.sku)} · ${esc(p.category)}`,`<button class="btn" data-xaction="back-products">Về danh sách</button><button class="btn btn-primary" data-xaction="edit-product" data-sku="${esc(p.sku)}">Chỉnh sửa</button>`)+`<div class="product-detail-grid"><section class="panel"><div class="product-hero">${image(p,true)}</div><div class="image-caption">${p.images?.trim()?'Ảnh chính từ đường dẫn đã nhập':'Chưa có ảnh sản phẩm · hình minh họa'}</div><div class="thumb-row">${p.images?.trim()?p.images.trim().split('\n').slice(0,4).map((url,i)=>`<img src="${esc(url.trim())}" alt="Ảnh ${i+1} của ${esc(p.name)}">`).join(''):'<span>Thêm ảnh khi chỉnh sửa sản phẩm</span>'}</div></section><section class="panel"><div class="panel-head"><div><h2>Thông tin bán hàng</h2><small>Thông số áp dụng cho bản mẫu</small></div>${productStatus(p)}</div><div class="product-price-big">${money(p.price)}</div><div class="detail-list">${detail('SKU',p.sku)}${detail('Danh mục',p.category)}${detail('Chất liệu',p.material)}${detail('Lớp xi',p.plating)}${detail('Loại đá',p.stone)}${detail('Màu sắc',p.color)}${detail('Kích cỡ / biến thể',p.sizes)}${detail('Tồn khả dụng',`${p.stock-p.held} / ${p.stock}`)}</div><h3 class="subhead">Mô tả sản phẩm</h3><p class="muted">${esc(p.description)}</p><div class="flow-actions"><button class="btn" data-xaction="toggle-product" data-sku="${esc(p.sku)}">${p.status==='published'?'Ẩn sản phẩm':'Đưa lên bán'}</button><button class="btn danger-outline" data-xaction="ask-delete-product" data-sku="${esc(p.sku)}">Xóa sản phẩm</button></div></section></div>${confirmDialog()}`;
  }
  const categories=['Nhẫn bạc','Nhẫn nam bạc','Dây chuyền bạc','Mặt dây chuyền bạc','Lắc tay bạc','Vòng tay bạc','Bông tai bạc','Lắc chân','Moissanite'];
  function productForm(){
    const editing=!!ui.productSku;
    const p=editing?products.find(x=>x.sku===ui.productSku):ui.productDraft||{};
    if(!p)return productsPage();
    const field=(label,id,value='',type='text',required=false,help='')=>`<div class="field"><label for="${id}">${label}${required?' *':''}</label><input id="${id}" name="${id}" type="${type}" value="${esc(value)}" ${required?'required':''} ${editing&&['f-sku','f-stock'].includes(id)?'readonly':''}>${help?`<small>${help}</small>`:''}</div>`;
    return head('Thông tin sản phẩm',editing?'Chỉnh sửa sản phẩm':'Thêm sản phẩm mới','Các trường có dấu * cần điền trước khi đưa sản phẩm lên bán.',`<button class="btn" data-xaction="back-products">Hủy</button>`)+`<form id="product-form" class="form-stack"><section class="panel"><div class="panel-head"><div><h2>Thông tin cơ bản</h2><small>Tên, mã và cách sản phẩm xuất hiện trong danh mục</small></div></div><div class="form-grid">${field('Tên sản phẩm','f-name',p.name,'text',true)}${field('SKU','f-sku',p.sku,'text',true,editing?'Mã SKU không đổi sau khi tạo.':'Mã duy nhất để bán tại quầy và quản lý tồn.')}</div><div class="form-grid"><div class="field"><label for="f-category">Danh mục *</label><select id="f-category" required><option value="">Chọn danh mục</option>${[...new Set([...categories,p.category].filter(Boolean))].map(c=>`<option ${p.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>${field('Giá bán (₫)','f-price',p.price||'','number',true)}</div><div class="form-grid"><div class="field"><label for="f-status">Trạng thái</label><select id="f-status"><option value="draft" ${p.status==='draft'?'selected':''}>Bản nháp</option><option value="published" ${p.status==='published'?'selected':''}>Đang bán</option><option value="hidden" ${p.status==='hidden'?'selected':''}>Đã ẩn</option></select></div>${field('Số lượng đầu kỳ','f-stock',p.stock??0,'number',true,editing?'Muốn điều chỉnh tồn sau khi bán, dùng trang Tồn kho.':'Tồn mẫu để xem luồng tạo sản phẩm.')}</div></section><section class="panel"><div class="panel-head"><div><h2>Thông số & mô tả</h2><small>Thông tin khách sẽ tham khảo trên trang chi tiết</small></div></div><div class="form-grid">${field('Chất liệu','f-material',p.material||'Bạc 925')}${field('Lớp xi','f-plating',p.plating||'Xi bạch kim')}${field('Loại đá','f-stone',p.stone||'Không gắn đá')}${field('Màu sắc','f-color',p.color||'Trắng ánh kim')}${field('Kích cỡ / biến thể','f-sizes',p.sizes||'','text',false,'Ngăn cách bằng dấu phẩy, ví dụ: 7, 8, 9.')}</div><div class="field"><label for="f-description">Mô tả chi tiết</label><textarea id="f-description" rows="4" placeholder="Mô tả thiết kế, công dụng và hướng dẫn bảo quản">${esc(p.description)}</textarea></div></section><section class="panel"><div class="panel-head"><div><h2>Ảnh sản phẩm</h2><small>Bản FE dùng đường dẫn ảnh để xem trước bố cục</small></div></div><div class="field"><label for="f-images">Đường dẫn ảnh</label><textarea id="f-images" rows="3" placeholder="Mỗi dòng một đường dẫn ảnh">${esc(p.images)}</textarea><small>Ảnh tải lên máy chủ sẽ được bổ sung cùng backend.</small></div></section><div class="form-actions"><button class="btn" type="button" data-xaction="back-products">Hủy</button><button class="btn btn-primary" type="submit">${editing?'Lưu thay đổi':'Tạo sản phẩm'}</button></div></form>`;
  }
  function liveProductForm(){
    const editing=!!ui.productSku;
    const p=editing?products.find(x=>x.sku===ui.productSku):ui.productDraft||{};
    if(!p)return productsPage();
    const field=(label,id,value='',type='text',required=false,extra='')=>`<div class="field"><label for="${id}">${label}${required?' *':''}</label><input id="${id}" type="${type}" value="${esc(value)}" ${required?'required':''} ${extra}></div>`;
    const options=categoryList.filter(c=>c.parentId).map(c=>`<option value="${c.id}" ${Number(p.categoryId)===Number(c.id)?'selected':''}>${esc(c.name)}</option>`).join('');
    return head('Thông tin sản phẩm',editing?'Chỉnh sửa sản phẩm':'Thêm sản phẩm mới','Lưu tại MySQL. Chọn “Đang bán” để sản phẩm hiện trên website.',`<button class="btn" data-xaction="back-products">Về danh sách</button>`)+`<form id="product-form" class="form-stack"><section class="panel"><div class="panel-head"><div><h2>Thông tin bán hàng</h2><small>Tên, SKU, danh mục, giá và số lượng</small></div></div><div class="form-grid">${field('Tên sản phẩm','f-name',p.name,'text',true,'maxlength="180"')}${field('SKU','f-sku',p.sku,'text',true,editing?'readonly':'maxlength="80"')}</div><div class="form-grid">${field('Đường dẫn sản phẩm','f-slug',p.slug,'text',true,'maxlength="200" pattern="[a-z0-9]+(-[a-z0-9]+)*"')}<div class="field"><label for="f-category">Danh mục *</label><select id="f-category" required><option value="">Chọn danh mục</option>${options}</select></div></div><div class="form-grid">${field('Giá bán (₫)','f-price',p.price??'','number',true,'min="0" step="1"')}${field('Tồn thực tế','f-stock',p.stock??0,'number',true,'min="0" step="1"')}</div><div class="field"><label for="f-status">Trạng thái</label><select id="f-status"><option value="published" ${(!p.status||p.status==='published')?'selected':''}>Đang bán · hiện trên website</option><option value="draft" ${p.status==='draft'?'selected':''}>Bản nháp</option><option value="hidden" ${p.status==='hidden'?'selected':''}>Đã ẩn</option></select></div></section><section class="panel"><div class="panel-head"><div><h2>Thông số & mô tả</h2><small>Hiển thị trên trang chi tiết sản phẩm của khách</small></div></div><div class="form-grid">${field('Chất liệu','f-material',p.material||'Bạc 925')}${field('Lớp xi','f-plating',p.plating||'')}${field('Loại đá','f-stone',p.stone||'')}${field('Màu sắc','f-color',p.color||'')}${field('Kích cỡ','f-sizes',p.sizes||'')}</div><div class="field"><label for="f-description">Mô tả chi tiết</label><textarea id="f-description" rows="5" maxlength="20000">${esc(p.description||'')}</textarea></div></section><section class="panel"><div class="panel-head"><div><h2>Ảnh sản phẩm</h2><small>Mỗi dòng một URL ảnh HTTPS hoặc HTTP</small></div></div><div class="field"><label for="f-images">Đường dẫn ảnh</label><textarea id="f-images" rows="3" placeholder="https://...">${esc(p.images||'')}</textarea><small>Tối đa 10 ảnh. Ảnh đầu tiên là ảnh đại diện trên website.</small></div></section><div class="form-actions"><button class="btn" type="button" data-xaction="back-products">Hủy</button><button class="btn btn-primary" type="submit">${editing?'Lưu thay đổi':'Tạo sản phẩm'}</button></div></form>`;
  }
  function liveProductPage(){
    const p=products.find(p=>p.sku===ui.productSku);
    if(!p)return head('Sản phẩm','Không tìm thấy sản phẩm','Hãy quay lại danh sách và thử lại.',`<button class="btn" data-xaction="back-products">Về danh sách</button>`);
    const webUrl=`http://${location.hostname}:4173/product.html?id=${p.id}`;
    const actions=ui.currentRole==='STAFF'?'':`<button class="btn btn-primary" data-xaction="edit-product" data-sku="${esc(p.sku)}">Chỉnh sửa</button>`;
    return head('Chi tiết sản phẩm',esc(p.name),`${esc(p.sku)} · ${esc(p.category)}`,`<button class="btn" data-xaction="back-products">Về danh sách</button>${actions}`)+`<div class="product-detail-grid"><section class="panel"><div class="product-hero">${image(p,true)}</div><div class="image-caption">${p.images?.trim()?'Ảnh sản phẩm':'Chưa có ảnh sản phẩm'}</div><div class="thumb-row">${p.images?.trim()?p.images.trim().split('\n').slice(0,4).map((url,i)=>`<img src="${esc(url.trim())}" alt="Ảnh ${i+1} của ${esc(p.name)}">`).join(''):'<span>Thêm URL ảnh khi chỉnh sửa sản phẩm</span>'}</div></section><section class="panel"><div class="panel-head"><div><h2>Thông tin bán hàng</h2><small>Dữ liệu đang lưu trong MySQL</small></div>${productStatus(p)}</div><div class="product-price-big">${money(p.price)}</div><div class="detail-list">${detail('SKU',p.sku)}${detail('Danh mục',p.category)}${detail('Chất liệu',p.material)}${detail('Lớp xi',p.plating)}${detail('Loại đá',p.stone)}${detail('Màu sắc',p.color)}${detail('Kích cỡ',p.sizes)}${detail('Tồn khả dụng',`${p.stock-p.held} / ${p.stock}`)}</div><h3 class="subhead">Mô tả sản phẩm</h3><p class="muted">${esc(p.description||'Chưa có mô tả.')}</p><div class="flow-actions">${p.status==='published'?`<a class="btn" href="${esc(webUrl)}" target="_blank" rel="noopener">Xem trên website ↗</a><a class="btn" href="#japanese-products">Nội dung tiếng Nhật</a>`:''}${ui.currentRole==='STAFF'?'':`<button class="btn" data-xaction="toggle-product" data-sku="${esc(p.sku)}">${p.status==='published'?'Ẩn sản phẩm':'Đưa lên bán'}</button><button class="btn danger-outline" data-xaction="ask-delete-product" data-sku="${esc(p.sku)}">Lưu trữ sản phẩm</button>`}</div></section></div>${confirmDialog()}`;
  }
  function inventoryPage(){
    const visible=products.filter(p=>`${p.name} ${p.sku}`.toLowerCase().includes(ui.inventoryQuery.toLowerCase()));
    const low=products.filter(p=>p.stock-p.held<=3).length;
    const rows=visible.map(p=>`<tr><td><button class="link-btn" data-xaction="open-product" data-sku="${esc(p.sku)}">${esc(p.name)}</button><small class="row-sub">${esc(p.sku)}</small></td><td>${p.stock}</td><td>${p.held}</td><td><strong>${p.stock-p.held}</strong></td><td>${p.stock-p.held<=3?badge('Sắp hết','amber'):badge('Ổn định','green')}</td><td><button class="btn btn-sm" data-xaction="adjust-stock" data-sku="${esc(p.sku)}">Điều chỉnh</button></td></tr>`).join('');
    return head('Kho hàng','Tồn kho dùng chung','Tồn khả dụng = tồn thực tế trừ số đang giữ. Cửa hàng và Website dùng cùng SKU.')+`<div class="demo-banner">Điều chỉnh được ghi vào MySQL cùng lý do và người thao tác.</div><div class="mini-metrics"><div class="panel"><small>Tổng SKU</small><strong>${products.length}</strong></div><div class="panel"><small>Sắp hết (≤ 3)</small><strong>${low}</strong></div><div class="panel"><small>Đang giữ</small><strong>${products.reduce((n,p)=>n+p.held,0)}</strong></div></div><section class="panel section-gap"><div class="panel-head"><div><h2>Tồn theo SKU</h2><small>Kiểm tra tồn khả dụng trước khi tạo đơn</small></div></div><div class="toolbar"><input class="search" id="inventory-search" placeholder="Tìm sản phẩm, SKU" aria-label="Tìm trong tồn kho" value="${esc(ui.inventoryQuery)}"></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Sản phẩm</th><th>Tồn thực</th><th>Đang giữ</th><th>Khả dụng</th><th>Cảnh báo</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section><section class="panel section-gap"><div class="panel-head"><div><h2>Lịch sử điều chỉnh</h2><small>Không chỉnh trực tiếp số đang giữ</small></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Thời gian</th><th>Sản phẩm</th><th>Thay đổi</th><th>Lý do</th><th>Người thao tác</th></tr></thead><tbody>${movements.slice(0,8).map(m=>`<tr><td>${esc(m.date)}</td><td>${esc(m.name)}</td><td class="${m.change>=0?'positive':'negative'}">${m.change>=0?'+':''}${m.change}</td><td>${esc(m.reason)}</td><td>${esc(m.by)}</td></tr>`).join('')}</tbody></table></div></section>${adjustDialog()}`;
  }
  function adjustDialog(){
    const p=products.find(p=>p.sku===ui.adjustSku);if(!p)return '';
    return `<div class="modal-backdrop" data-xaction="close-adjust"><div class="modal" role="dialog" aria-modal="true" aria-label="Điều chỉnh tồn kho"><div class="modal-head"><div><div class="eyebrow">Điều chỉnh tồn kho</div><h2>${esc(p.name)}</h2></div><button data-xaction="close-adjust" aria-label="Đóng">×</button></div><p class="muted">Tồn thực ${p.stock} · Đang giữ ${p.held} · Khả dụng ${p.stock-p.held}</p><form id="adjust-form"><div class="field"><label for="adjust-change">Thay đổi số lượng *</label><input type="number" id="adjust-change" placeholder="Ví dụ: +5 hoặc -2" required></div><div class="field"><label for="adjust-reason">Lý do *</label><input id="adjust-reason" placeholder="Nhập hàng, kiểm kê, hàng hỏng..." required></div><div class="flow-actions"><button class="btn" type="button" data-xaction="close-adjust">Hủy</button><button class="btn btn-primary" type="submit">Lưu điều chỉnh</button></div></form></div></div>`;
  }
  function promotionsPage(){
    const visible=promotions.filter(p=>`${p.name} ${p.code}`.toLowerCase().includes(ui.promoQuery.toLowerCase()));
    const rows=visible.map(p=>`<tr><td><button class="link-btn" data-xaction="edit-promo" data-id="${esc(p.id)}">${esc(p.name)}</button><small class="row-sub">${esc(p.code)}</small></td><td>${p.type==='percent'?`${p.value}%`:money(p.value)}</td><td>${esc(p.channel)}</td><td>${esc(p.start)} → ${esc(p.end)}</td><td>${p.status==='active'?badge('Đang áp dụng','green'):badge('Bản nháp','amber')}</td><td><button class="btn btn-sm" data-xaction="edit-promo" data-id="${esc(p.id)}">Sửa</button></td></tr>`).join('');
    return head('Chương trình bán hàng','Khuyến mãi','Chuẩn bị chương trình, thời gian áp dụng và kênh bán trước khi công khai.',`<button class="btn btn-primary" data-xaction="new-promo">＋ Thêm khuyến mãi</button>`)+`<div class="demo-banner">Chương trình lưu trong MySQL; giảm giá tại checkout sẽ được triển khai sau.</div><section class="panel"><div class="toolbar"><input class="search" id="promo-search" placeholder="Tìm chương trình hoặc mã" aria-label="Tìm khuyến mãi" value="${esc(ui.promoQuery)}"><span class="table-meta">${visible.length} chương trình</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Chương trình</th><th>Mức giảm</th><th>Kênh</th><th>Thời gian</th><th>Trạng thái</th><th></th></tr></thead><tbody>${rows}</tbody></table>${visible.length?'':'<div class="empty-state">Chưa có chương trình phù hợp.</div>'}</div></section>`;
  }
  function promotionForm(){
    const p=promotions.find(p=>p.id===ui.promoId)||{};
    return head('Chương trình khuyến mãi',p.id?'Chỉnh sửa khuyến mãi':'Tạo khuyến mãi','Thiết lập nội dung và điều kiện áp dụng.',`<button class="btn" data-xaction="back-promos">Về danh sách</button>`)+`<form id="promo-form" class="form-stack"><section class="panel"><div class="form-grid"><div class="field"><label for="promo-name">Tên chương trình *</label><input id="promo-name" required value="${esc(p.name)}"></div><div class="field"><label for="promo-code">Mã ưu đãi *</label><input id="promo-code" required value="${esc(p.code)}"></div><div class="field"><label for="promo-type">Hình thức giảm</label><select id="promo-type"><option value="percent" ${p.type==='percent'?'selected':''}>Theo phần trăm</option><option value="fixed" ${p.type==='fixed'?'selected':''}>Số tiền cố định</option></select></div><div class="field"><label for="promo-value">Giá trị giảm *</label><input id="promo-value" type="number" min="1" required value="${esc(p.value)}"></div><div class="field"><label for="promo-start">Bắt đầu *</label><input id="promo-start" type="date" required value="${esc(p.start)}"></div><div class="field"><label for="promo-end">Kết thúc *</label><input id="promo-end" type="date" required value="${esc(p.end)}"></div><div class="field"><label for="promo-channel">Kênh áp dụng</label><select id="promo-channel"><option ${p.channel==='Website'?'selected':''}>Website</option><option ${p.channel==='Cửa hàng'?'selected':''}>Cửa hàng</option><option ${p.channel==='Website + Cửa hàng'?'selected':''}>Website + Cửa hàng</option></select></div><div class="field"><label for="promo-status">Trạng thái</label><select id="promo-status"><option value="draft" ${p.status==='draft'?'selected':''}>Bản nháp</option><option value="active" ${p.status==='active'?'selected':''}>Đang áp dụng</option></select></div></div><div class="field"><label for="promo-description">Nội dung hiển thị</label><textarea id="promo-description" rows="4">${esc(p.description)}</textarea></div></section><div class="form-actions"><button class="btn" type="button" data-xaction="back-promos">Hủy</button><button class="btn btn-primary" type="submit">Lưu chương trình</button></div></form>`;
  }
  function customersPage(){
    const visible=customers.filter(c=>`${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(ui.customerQuery.toLowerCase()));
    const rows=visible.map(c=>`<tr><td><button class="link-btn" data-xaction="open-customer" data-id="${esc(c.id)}">${esc(c.name)}</button><small class="row-sub">${esc(c.email)}</small></td><td>${esc(c.phone)}</td><td>${c.orders}</td><td>${money(c.spent)}</td><td>${c.status==='active'?badge('Hoạt động','green'):badge('Đã khóa','red')}</td><td><button class="btn btn-sm" data-xaction="open-customer" data-id="${esc(c.id)}">Chi tiết</button></td></tr>`).join('');
    return head('Khách hàng','Tài khoản khách hàng','Tra cứu thông tin và lịch sử mua sắm để hỗ trợ khách.')+`<div class="demo-banner">Tài khoản khách hàng được đọc từ MySQL.</div><section class="panel"><div class="toolbar"><input class="search" id="customer-search" aria-label="Tìm khách hàng" placeholder="Tìm tên, email, số điện thoại" value="${esc(ui.customerQuery)}"><span class="table-meta">${visible.length} khách hàng</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Khách hàng</th><th>Điện thoại</th><th>Số đơn</th><th>Tổng mua</th><th>Trạng thái</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>${customerDialog()}`;
  }
  function customerDialog(){
    const c=customers.find(c=>c.id===ui.customerId);if(!c)return '';
    return `<div class="modal-backdrop" data-xaction="close-customer"><div class="modal" role="dialog" aria-modal="true" aria-label="Chi tiết khách hàng"><div class="modal-head"><div><div class="eyebrow">Hồ sơ khách hàng</div><h2>${esc(c.name)}</h2></div><button data-xaction="close-customer" aria-label="Đóng">×</button></div><div class="detail-list" style="margin-top:20px">${detail('Mã khách',c.id)}${detail('Email',c.email)}${detail('Điện thoại',c.phone)}${detail('Số đơn',c.orders)}${detail('Tổng giá trị mua',money(c.spent))}${detail('Trạng thái',c.status==='active'?'Hoạt động':'Đã khóa')}</div><p class="inline-note">Tài khoản khách được quản lý riêng với tài khoản nhân viên Admin.</p><div class="flow-actions"><button class="btn" data-xaction="close-customer">Đóng</button><button class="btn ${c.status==='active'?'danger-outline':'btn-primary'}" data-xaction="toggle-customer" data-id="${esc(c.id)}">${c.status==='active'?'Khóa tài khoản':'Mở khóa tài khoản'}</button></div></div></div>`;
  }
  function staffPage(){
    const rows=staff.map(s=>`<tr><td><button class="link-btn" data-xaction="open-staff" data-id="${esc(s.id)}">${esc(s.name)}</button><small class="row-sub">${esc(s.email)}</small></td><td>${badge(s.role,s.role==='OWNER'?'amber':s.role==='ADMIN'?'green':'gray')}</td><td>${s.status==='active'?badge('Hoạt động','green'):badge('Đã khóa','red')}</td><td>${esc(s.last)}</td><td><button class="btn btn-sm" data-xaction="open-staff" data-id="${esc(s.id)}">Quản lý</button></td></tr>`).join('');
    return head('Quyền truy cập Admin','Nhân viên & phân quyền','OWNER quản lý tài khoản; ADMIN vận hành sản phẩm và đơn; STAFF xử lý đơn và bán tại quầy.',`<button class="btn btn-primary" data-xaction="new-staff">＋ Thêm nhân viên</button>`)+`<div class="demo-banner">Tài khoản nhân viên được xác thực và phân quyền tại API.</div><section class="panel"><div class="panel-head"><div><h2>Danh sách nhân viên</h2><small>${staff.length} tài khoản</small></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Nhân viên</th><th>Vai trò</th><th>Trạng thái</th><th>Hoạt động gần đây</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section><section class="panel section-gap"><div class="panel-head"><div><h2>Phạm vi quyền</h2><small>Quyền được kiểm tra tại API</small></div></div><div class="permission-grid"><div><strong>OWNER</strong><span>Tài chính, cấu hình, nhân viên, mọi nghiệp vụ</span></div><div><strong>ADMIN</strong><span>Sản phẩm, tồn kho, khuyến mãi và đơn hàng</span></div><div><strong>STAFF</strong><span>Bán tại quầy, xem đơn được phân công</span></div></div></section>${staffDialog()}`;
  }
  function staffDialog(){
    if(!ui.staffForm&&!ui.staffId)return '';
    const s=staff.find(s=>s.id===ui.staffId)||{};
    return `<div class="modal-backdrop" data-xaction="close-staff"><div class="modal" role="dialog" aria-modal="true" aria-label="${s.id?'Quản lý nhân viên':'Thêm nhân viên'}"><div class="modal-head"><div><div class="eyebrow">Tài khoản Admin</div><h2>${s.id?'Quản lý nhân viên':'Thêm nhân viên'}</h2></div><button data-xaction="close-staff" aria-label="Đóng">×</button></div><form id="staff-form"><div class="field"><label for="staff-name">Họ tên *</label><input id="staff-name" required value="${esc(s.name)}"></div><div class="field"><label for="staff-email">Email đăng nhập *</label><input id="staff-email" type="email" required value="${esc(s.email)}"></div>${s.id?' ':'<div class="field"><label for="staff-password">Mật khẩu *</label><input id="staff-password" type="password" minlength="12" required></div>'}<div class="field"><label for="staff-role">Vai trò</label><select id="staff-role"><option value="STAFF" ${s.role==='STAFF'?'selected':''}>STAFF</option><option value="ADMIN" ${s.role==='ADMIN'?'selected':''}>ADMIN</option><option value="OWNER" ${s.role==='OWNER'?'selected':''}>OWNER</option></select></div><div class="field"><label for="staff-status">Trạng thái</label><select id="staff-status"><option value="active" ${s.status==='active'?'selected':''}>Hoạt động</option><option value="locked" ${s.status==='locked'?'selected':''}>Đã khóa</option></select></div><p class="inline-note">Mật khẩu mới cần tối thiểu 12 ký tự.</p><div class="flow-actions"><button class="btn" type="button" data-xaction="close-staff">Hủy</button><button class="btn btn-primary" type="submit">Lưu tài khoản</button></div></form></div></div>`;
  }
  function loginPage(){
    return `<div class="login-layout"><div class="login-art"><div class="login-brand">YM <span>JEWELRY</span></div><div><h1>Quản lý cửa hàng,<br>rõ từng giao dịch.</h1><p>Không gian vận hành riêng dành cho đội ngũ YM Jewelry.</p></div></div><div class="login-card"><div class="eyebrow">Đăng nhập quản trị</div><h2>Chào mừng trở lại</h2><p class="muted">Đăng nhập để quản lý sản phẩm và xem các màn vận hành.</p><form id="login-form"><div class="field"><label for="login-email">Email</label><input id="login-email" type="email" autocomplete="username" required placeholder="Email quản trị"></div><div class="field"><label for="login-password">Mật khẩu</label><input id="login-password" type="password" autocomplete="current-password" required placeholder="Mật khẩu quản trị"></div><button class="btn btn-primary pos-submit" type="submit">Đăng nhập</button></form><p class="inline-note">Tài khoản quản trị được tạo bởi chủ cửa hàng. Mật khẩu không lưu trên trình duyệt.</p></div></div>`;
  }
  function confirmDialog(){
    const c=ui.confirm;if(!c)return '';
    return `<div class="modal-backdrop" data-xaction="cancel-confirm"><div class="modal" role="dialog" aria-modal="true" aria-label="Xác nhận lưu trữ sản phẩm"><div class="modal-head"><div><div class="eyebrow">Xác nhận lưu trữ</div><h2>Lưu trữ ${esc(c.name)}?</h2></div><button data-xaction="cancel-confirm" aria-label="Đóng">×</button></div><p class="muted" style="margin-top:18px">Sản phẩm sẽ không còn hiện trên website. Dữ liệu được giữ lại để bảo toàn giỏ hàng và lịch sử đơn. Bạn có thể đưa sản phẩm lên bán lại sau.</p><div class="flow-actions"><button class="btn" data-xaction="cancel-confirm">Giữ sản phẩm</button><button class="btn danger" data-xaction="confirm-delete-product" data-sku="${esc(c.sku)}">Lưu trữ sản phẩm</button></div></div></div>`;
  }
  function paginatedProducts(){
    const count=products.filter(p=>(ui.productCategory==='all'||p.category===ui.productCategory)&&(ui.productStatus==='all'||p.status===ui.productStatus)&&`${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(ui.productQuery.toLowerCase())).length;
    const pages=Math.max(1,Math.ceil(count/productPageSize));
    const content=productsPage().replace(/<span class="table-meta">\d+ sản phẩm<\/span>/,'');
    return content+(pages>1?`<nav class="number-pagination" aria-label="Phân trang sản phẩm">${window.YMPageButtons(productListPage,pages,'data-product-page')}</nav>`:'');
  }
  const renderPage=(route)=>({products:paginatedProducts,product:liveProductPage,'product-form':liveProductForm,inventory:inventoryPage,promotions:promotionsPage,'promotion-form':promotionForm,customers:customersPage,staff:staffPage,login:loginPage}[route]||paginatedProducts)();
  const update=()=>window.YMAdminRender?.();
  async function saveRemote(p,existing){
    const result=await api(existing?`/products/${existing.id}`:'/products',{method:existing?'PUT':'POST',body:JSON.stringify(bodyFromProduct(p))});
    await loadProducts();
    const saved=products.find(item=>item.id===result.product.id);
    if(saved)await loadDetail(saved);
    ui.productSku=saved?.sku||null;
    if(ui.productSku)sessionStorage.setItem('ym-admin-selected-product',ui.productSku);
    go('product');
    notify(existing?'Đã lưu sản phẩm vào database.':'Đã tạo sản phẩm. Sản phẩm đang bán đã hiện trên website.');
  }
  const reportError=(error)=>notify(error.message||'Không lưu được thay đổi. Vui lòng thử lại.');
  document.addEventListener('click',(event)=>{
    const pageButton=event.target.closest('[data-product-page]');
    if(pageButton){productListPage=Number(pageButton.dataset.productPage);return update();}
    const t=event.target.closest('[data-xaction]');if(!t)return;
    const a=t.dataset.xaction;
    if(t.classList.contains('modal-backdrop') && event.target!==t)return;
    if(a==='new-product'){ui.productSku=null;sessionStorage.removeItem('ym-admin-selected-product');ui.productDraft={status:'published',stock:0};return go('product-form');}
    if(a==='reload-products'){loadProducts().catch(error=>{catalogError=error.message;update();});return;}
    if(a==='open-product'||a==='edit-product'){
      const p=products.find(p=>p.sku===t.dataset.sku);if(!p)return;
      loadDetail(p).then(()=>{ui.productSku=p.sku;sessionStorage.setItem('ym-admin-selected-product',p.sku);go(a==='open-product'?'product':'product-form');}).catch(reportError);return;
    }
    if(a==='back-products')return go('products');
    if(a==='toggle-product'){const p=products.find(x=>x.sku===t.dataset.sku);if(!p)return;loadDetail(p).then(()=>saveRemote({...p,status:p.status==='published'?'hidden':'published'},p)).catch(reportError);return;}
    if(a==='ask-delete-product'){const p=products.find(p=>p.sku===t.dataset.sku);ui.confirm={sku:p.sku,name:p.name};return update();}
    if(a==='cancel-confirm'){ui.confirm=null;return update();}
    if(a==='confirm-delete-product'){const p=products.find(x=>x.sku===t.dataset.sku);if(!p)return;api(`/products/${p.id}`,{method:'DELETE'}).then(async()=>{ui.confirm=null;ui.productSku=null;sessionStorage.removeItem('ym-admin-selected-product');await Promise.all([loadProducts(),loadOperations()]);await window.YMAdminLoadCore?.();go('dashboard');notify('Đã lưu trữ sản phẩm.');}).catch(reportError);return;}
    if(a==='logout'){api('/logout',{method:'POST'}).catch(()=>{}).finally(()=>{admin=null;ui.currentRole=null;products.splice(0);detailCache.clear();ui.productSku=null;sessionStorage.removeItem('ym-admin-selected-product');go('login');update();});return;}
    if(a==='adjust-stock'){ui.adjustSku=t.dataset.sku;return update();}
    if(a==='close-adjust'){ui.adjustSku=null;return update();}
    if(a==='new-promo'){ui.promoId=null;return go('promotion-form');}
    if(a==='edit-promo'){ui.promoId=t.dataset.id;return go('promotion-form');}
    if(a==='back-promos')return go('promotions');
    if(a==='open-customer'){ui.customerId=t.dataset.id;return update();}
    if(a==='close-customer'){ui.customerId=null;return update();}
    if(a==='toggle-customer'){const c=customers.find(x=>x.id===t.dataset.id);if(!c)return;api(`/customers/${c.id}/status`,{method:'PATCH',body:JSON.stringify({status:c.status==='active'?'SUSPENDED':'ACTIVE'})}).then(async()=>{ui.customerId=null;await loadOperations();notify('Đã cập nhật tài khoản khách.');}).catch(reportError);return;}
    if(a==='new-staff'){ui.staffId=null;ui.staffForm=true;return update();}
    if(a==='open-staff'){ui.staffId=t.dataset.id;ui.staffForm=true;return update();}
    if(a==='close-staff'){ui.staffId=null;ui.staffForm=false;return update();}
    if(a==='back-dashboard')return go('dashboard');
  });
  document.addEventListener('input',(event)=>{
    const target=event.target;
    if(target.id==='f-name' && !ui.productSku){const slug=$('#f-slug');if(slug && (!slug.value||slug.dataset.auto==='true')){slug.value=target.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');slug.dataset.auto='true';}return;}
    if(target.id==='f-slug'){target.dataset.auto='false';return;}
    const lookup={'products-search':'productQuery','inventory-search':'inventoryQuery','promo-search':'promoQuery','customer-search':'customerQuery'};
    if(!lookup[target.id])return;
    if(target.id==='products-search')productListPage=1;
    ui[lookup[target.id]]=target.value;
    const pos=target.selectionStart;
    update();
    const field=$('#'+target.id);if(field){field.focus();field.setSelectionRange(pos,pos);}
  });
  document.addEventListener('change',(event)=>{
    if(['products-category','products-status'].includes(event.target.id))productListPage=1;
    if(event.target.id==='products-category'){ui.productCategory=event.target.value;update();}
    if(event.target.id==='products-status'){ui.productStatus=event.target.value;update();}
  });
  document.addEventListener('submit',(event)=>{
    const id=event.target.id;
    if(!['product-form','adjust-form','promo-form','staff-form','login-form'].includes(id))return;
    event.preventDefault();
    if(id==='product-form'){
      const sku=$('#f-sku').value.trim().toUpperCase();const name=$('#f-name').value.trim();const slug=$('#f-slug').value.trim();const price=Number($('#f-price').value);const stock=Number($('#f-stock').value);const categoryId=Number($('#f-category').value);
      if(!sku||!name||!slug||!categoryId||!Number.isInteger(price)||price<0||!Number.isInteger(stock)||stock<0)return notify('Kiểm tra tên, SKU, đường dẫn, danh mục, giá và tồn kho.');
      const existing=products.find(p=>p.sku===ui.productSku);
      if(!existing&&products.some(p=>p.sku===sku))return notify('SKU đã tồn tại. Hãy dùng một mã khác.');
      if(existing&&sku!==existing.sku)return notify('SKU không đổi sau khi tạo.');
      if(existing&&stock<existing.held)return notify('Tồn thực không thể nhỏ hơn số đang giữ.');
      const data={id:existing?.id,sku,name,slug,categoryId,price,stock,held:existing?.held||0,status:$('#f-status').value,material:$('#f-material').value.trim(),plating:$('#f-plating').value.trim(),stone:$('#f-stone').value.trim(),color:$('#f-color').value.trim(),sizes:$('#f-sizes').value.trim(),description:$('#f-description').value.trim(),images:$('#f-images').value.trim()};
      const submit=event.target.querySelector('[type="submit"]');submit.disabled=true;
      saveRemote(data,existing).catch(reportError).finally(()=>{if(submit.isConnected)submit.disabled=false;});return;
    }
    if(id==='adjust-form'){
      const p=products.find(p=>p.sku===ui.adjustSku);const change=Number($('#adjust-change').value);const reason=$('#adjust-reason').value.trim();
      if(!Number.isInteger(change)||change===0||!reason)return notify('Nhập số lượng thay đổi và lý do.');
      if(p.stock+change<p.held)return notify('Không thể giảm tồn thấp hơn số lượng đang giữ.');
      api(`/inventory/${p.variantId}/adjust`,{method:'POST',body:JSON.stringify({quantityDelta:change,reason})}).then(async()=>{ui.adjustSku=null;await Promise.all([loadProducts(),loadOperations()]);notify('Đã cập nhật tồn thực tế.');}).catch(reportError);return;
    }
    if(id==='promo-form'){
      const code=$('#promo-code').value.trim().toUpperCase();const start=$('#promo-start').value;const end=$('#promo-end').value;const value=Number($('#promo-value').value);const type=$('#promo-type').value;
      if(end<start)return notify('Ngày kết thúc phải sau ngày bắt đầu.');
      if(value<=0||(type==='percent'&&value>100))return notify('Giá trị giảm không hợp lệ.');
      const existing=promotions.find(p=>p.id===ui.promoId);
      if(promotions.some(p=>p.code===code&&p!==existing))return notify('Mã ưu đãi đã tồn tại.');
      const channel=({'Website':'WEB','Cửa hàng':'STORE','Website + Cửa hàng':'BOTH'})[$('#promo-channel').value];
      const data={name:$('#promo-name').value.trim(),code,discountType:type==='percent'?'PERCENT':'FIXED',discountValue:value,startsAt:start||null,endsAt:end||null,channel,isActive:$('#promo-status').value==='active',description:$('#promo-description').value.trim()};
      api(existing?`/promotions/${existing.id}`:'/promotions',{method:existing?'PUT':'POST',body:JSON.stringify(data)}).then(async()=>{await loadOperations();go('promotions');notify('Đã lưu chương trình.');}).catch(reportError);return;
    }
    if(id==='staff-form'){
      const email=$('#staff-email').value.trim().toLowerCase();const existing=staff.find(s=>s.id===ui.staffId);
      if(staff.some(s=>s.email.toLowerCase()===email&&s!==existing))return notify('Email nhân viên đã tồn tại.');
      const data=existing?{role:$('#staff-role').value,status:$('#staff-status').value==='active'?'ACTIVE':'DISABLED'}:{fullName:$('#staff-name').value.trim(),email,password:$('#staff-password').value,role:$('#staff-role').value};
      api(existing?`/staff/${existing.id}`:'/staff',{method:existing?'PATCH':'POST',body:JSON.stringify(data)}).then(async()=>{ui.staffId=null;ui.staffForm=false;await loadOperations();notify('Đã lưu tài khoản nhân viên.');}).catch(reportError);return;
    }
    if(id==='login-form'){
      const email=$('#login-email').value.trim();const password=$('#login-password').value;const submit=event.target.querySelector('[type="submit"]');submit.disabled=true;
      api('/login',{method:'POST',body:JSON.stringify({email,password})}).then(async data=>{admin=data.admin;ui.currentRole=admin.role;await Promise.all([loadProducts(),loadOperations()]);await window.YMAdminLoadCore?.();go('dashboard');notify(`Đã đăng nhập với vai trò ${admin.role}.`);}).catch(reportError).finally(()=>{if(submit.isConnected)submit.disabled=false;});return;
    }
  });
  window.YMAdminExtras={products,renderPage,canOpen,currentRole:()=>ui.currentRole,isAuthenticated:()=>Boolean(admin),init,loadProducts,loadOperations};
})();







