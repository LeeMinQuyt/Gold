(() => {
  const id = Number(new URLSearchParams(location.search).get('id'));
  const host = document.querySelector('#product-detail');
  const status = document.querySelector('#product-message');
  const variantSelect = document.querySelector('#product-variant');
  const factsList = document.querySelector('#product-facts-list');
  let variants = [];
  let declaredSize = '';
  const money = value => new Intl.NumberFormat('vi-VN').format(value) + '₫';
  const show = text => { status.textContent = text; status.hidden = !text; };
  const image = document.querySelector('#product-main-image');
  function addFact(labelText, valueText) {
    if (!valueText) return;
    const row = document.createElement('div');
    const label = document.createElement('dt');
    const value = document.createElement('dd');
    label.textContent = labelText;
    value.textContent = valueText;
    row.append(label, value);
    factsList.append(row);
  }
  function selectImage(item) { image.src = item.url; image.alt = item.alt || document.querySelector('#product-name').textContent; }
  function updateVariant() {
    const variant = variants.find(v => v.id === Number(variantSelect.value));
    if (!variant) return;
    document.querySelector('#product-price').textContent = money(variant.price);
    document.querySelector('#product-sku').textContent = variant.sku;
    document.querySelector('#product-fact-sku').textContent = variant.sku;
    document.querySelector('#product-stock').textContent = variant.stockQuantity ? `Còn ${variant.stockQuantity} sản phẩm` : 'Tạm hết hàng';
    document.querySelector('#product-add').disabled = !variant.stockQuantity;
    document.querySelector('#product-size-note').textContent = variant.variantName === 'Mặc định'
      ? (declaredSize ? `Kích cỡ: ${declaredSize}. Vui lòng liên hệ YM để xác nhận cỡ phù hợp trước khi đặt.` : 'Sản phẩm hiện có một phiên bản. Số đo cụ thể chưa được YM công bố; vui lòng hỏi YM trước khi đặt.')
      : variant.variantName;
    document.querySelector('#product-fact-size').textContent = variant.variantName === 'Mặc định' ? (declaredSize || 'Chưa công bố số đo cụ thể') : variant.variantName;
  }
  async function load() {
    if (!Number.isSafeInteger(id) || id < 1) { show('Sản phẩm không hợp lệ.'); return; }
    try {
      const data = await window.YMApi.request(`/products/${id}`);
      const { product, images, categories, specifications } = data;
      variants = data.variants;
      declaredSize = (specifications || []).find(spec => spec.label === 'Kích cỡ')?.value || '';
      document.title = product.name + ' — YM Jewelry';
      document.querySelector('#product-name').textContent = product.name;
      document.querySelector('#product-description').textContent = product.description || 'YM đang cập nhật mô tả chi tiết cho sản phẩm này.';
      document.querySelector('#product-material').textContent = product.material || 'YM đang cập nhật thông tin chất liệu.';
      const categoryNames = categories.map(c => c.name).join(', ') || 'Trang sức YM';
      document.querySelector('#product-categories').textContent = categoryNames;
      factsList.replaceChildren();
      addFact('Dòng sản phẩm', categoryNames);
      addFact('Chất liệu', product.material || 'Đang cập nhật');
      addFact('Mã sản phẩm', '—');
      factsList.lastElementChild?.querySelector('dd')?.setAttribute('id', 'product-fact-sku');
      addFact('Kích cỡ', 'Chưa công bố số đo cụ thể');
      factsList.lastElementChild?.querySelector('dd')?.setAttribute('id', 'product-fact-size');
      (specifications || []).filter(spec => spec.label !== 'Kích cỡ').forEach(spec => addFact(spec.label, spec.value));
      document.querySelector('#product-facts-note').hidden = Boolean(specifications?.length);
      document.querySelector('#product-favorite').dataset.favorite = id;
      document.querySelector('#product-favorite').dataset.favoriteName = product.name;
      variantSelect.replaceChildren();
      variants.forEach(v => { const option = document.createElement('option'); option.value = v.id; option.textContent = `${v.variantName} — ${money(v.price)}`; variantSelect.append(option); });
      variantSelect.disabled = variants.length < 2;
      if (variants.length) updateVariant(); else { document.querySelector('#product-add').disabled = true; show('Sản phẩm hiện chưa có phiên bản để đặt.'); }
      if (images.length) {
        selectImage(images[0]);
        const thumbs = document.querySelector('#product-thumbnails');
        images.forEach(item => { const button = document.createElement('button'); button.type = 'button'; const thumbnail = document.createElement('img'); thumbnail.src = item.url; thumbnail.alt = item.alt || product.name; button.append(thumbnail); button.addEventListener('click', () => selectImage(item)); thumbs.append(button); });
      }
      host.hidden = false;
      document.querySelector('#product-information').hidden = false;
      document.querySelector('#product-care').hidden = false;
      document.querySelector('#product-responsibility').hidden = false;
      window.dispatchEvent(new Event('ym:productsrendered'));
    } catch (error) { show(error.message); }
  }
  variantSelect.addEventListener('change', updateVariant);
  document.querySelector('#product-image-button').addEventListener('click', () => {
    if (!image.src) return;
    const popup = document.querySelector('.product-lightbox'); popup.querySelector('img').src = image.src;
    popup.querySelector('img').alt = image.alt; popup.querySelector('figcaption').textContent = image.alt;
    popup.classList.add('open'); popup.setAttribute('aria-hidden', 'false');
  });
  document.querySelector('#product-add').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try { await window.YMCart.add(Number(variantSelect.value), 1); show('Đã thêm sản phẩm vào giỏ hàng.'); }
    catch (error) { show(error.message); }
    finally { updateVariant(); }
  });
  load();
})();
