(() => {
  const form = document.querySelector('#order-lookup-form');
  const message = document.querySelector('#order-lookup-message');
  const result = document.querySelector('#order-lookup-result');
  const statuses = { PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', PROCESSING: 'Đang chuẩn bị', SHIPPED: 'Đang giao', DELIVERED: 'Đã giao · chờ bạn xác nhận', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy', REFUNDED: 'Đã hoàn tiền' };
  const payments = { UNPAID: 'Chưa thanh toán', PENDING: 'Chờ đối soát thanh toán', PAID: 'Đã thanh toán', FAILED: 'Thanh toán không hoàn tất', REFUNDED: 'Đã hoàn tiền' };
  const money = n => new Intl.NumberFormat('vi-VN').format(n) + '₫';
  const params = new URLSearchParams(location.search);
  if (params.get('code')) form.elements.orderCode.value = params.get('code');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.hidden = true; result.hidden = true;
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const data = await window.YMApi.request('/orders/lookup', { method: 'POST', body: JSON.stringify({ orderCode: form.elements.orderCode.value, phone: form.elements.phone.value }) });
      document.querySelector('#lookup-code').textContent = data.order.orderCode;
      document.querySelector('#lookup-status').textContent = `Trạng thái: ${statuses[data.order.status] || data.order.status} · ${payments[data.order.paymentStatus] || data.order.paymentStatus}`;
      document.querySelector('#lookup-date').textContent = `Ngày đặt: ${new Date(data.order.createdAt).toLocaleDateString('vi-VN')}`;
      const list = document.querySelector('#lookup-items'); list.replaceChildren();
      data.items.forEach(item => {
        const li = document.createElement('li'); li.className = 'lookup-item';
        const image = document.createElement('span'); image.className = 'lookup-item-image';
        if (item.image) { const img = document.createElement('img'); img.src = item.image; img.alt = item.name; img.loading = 'lazy'; image.append(img); }
        else image.textContent = 'YM';
        const details = document.createElement('span'); details.className = 'lookup-item-details';
        const name = document.createElement('strong'); name.textContent = item.name;
        const variant = document.createElement('small'); variant.textContent = `${item.variantName && item.variantName !== 'Mặc định' ? item.variantName + ' · ' : ''}Số lượng: ${item.quantity}`;
        details.append(name, variant);
        const price = document.createElement('b'); price.textContent = money(item.lineTotal);
        li.append(image, details, price); list.append(li);
      });
      document.querySelector('#lookup-total').textContent = `Tổng tiền: ${money(data.order.total)}`;
      result.querySelector('#lookup-received-action')?.remove();
      if (data.order.status === 'DELIVERED') {
        const wrap = document.createElement('div'); wrap.id = 'lookup-received-action';
        const note = document.createElement('p'); note.textContent = 'Nếu bạn không xác nhận, đơn tự hoàn tất sau 1 giờ kể từ lúc ghi nhận đã giao.';
        const confirm = document.createElement('button'); confirm.type = 'button'; confirm.className = 'button button-dark'; confirm.textContent = 'Xác nhận đã nhận hàng';
        confirm.addEventListener('click', async () => { confirm.disabled = true; try { await window.YMApi.request('/orders/lookup/confirm-received', { method:'POST', body: JSON.stringify({ orderCode: form.elements.orderCode.value, phone: form.elements.phone.value }) }); form.requestSubmit(); } catch (error) { message.textContent = error.message; message.hidden = false; confirm.disabled = false; } });
        wrap.append(note, confirm); result.append(wrap);
      }
      result.hidden = false;
    } catch (error) { message.textContent = error.message; message.hidden = false; }
    finally { button.disabled = false; }
  });
})();
