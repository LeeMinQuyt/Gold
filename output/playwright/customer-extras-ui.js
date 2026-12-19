async (page) => {
  const email = `ym-browser-${Date.now()}@ymjewelry.invalid`;
  await page.getByRole('textbox', { name: 'Họ và tên' }).fill('Khách hàng thử nghiệm');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Số điện thoại' }).fill('0912345678');
  await page.getByRole('textbox', { name: 'Mật khẩu Hiện mật khẩu' }).fill('TestPass!234');
  await page.getByRole('textbox', { name: 'Nhập lại mật khẩu' }).fill('TestPass!234');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Tạo tài khoản ↗' }).click();
  await page.waitForURL('**/customer-account.html');
  await page.goto('http://localhost:4173/product.html?id=1');
  await page.getByRole('button', { name: 'Lưu yêu thích' }).click();
  await page.goto('http://localhost:4173/customer-account.html#wishlist');
  await page.getByText('Vòng cổ Solenne').waitFor();
  const saved = await page.locator('#customer-wishlist-list').innerText();
  await page.getByRole('button', { name: 'Địa chỉ nhận hàng' }).click();
  await page.locator('#address-form [name="recipientName"]').fill('Người nhận thử');
  await page.locator('#address-form [name="phone"]').fill('0901234567');
  await page.locator('#address-form [name="address"]').fill('123 Đường Thử Nghiệm, Phường 1');
  await page.locator('#address-form [name="province"]').fill('Hà Nội');
  await page.getByRole('button', { name: 'Lưu địa chỉ ↗' }).click();
  await page.getByText('Người nhận thử').waitFor();
  return { email, saved, address: await page.locator('#customer-address-list').innerText(), url: page.url() };
}
