# YM Jewelry — hướng dẫn chạy

Tài liệu gửi người tham gia thử nghiệm: [HUONG-DAN-TEST-HE-THONG-YM.md](HUONG-DAN-TEST-HE-THONG-YM.md). Mật khẩu tài khoản thử được gửi riêng, không lưu trong repository.

Trạng thái bàn giao luồng khách hàng và phương án trang quản trị: [PHASE-1-ADMIN-PLAN.md](PHASE-1-ADMIN-PLAN.md).
Thiết kế Admin đa kênh và định nghĩa báo cáo: [ADMIN-OMNICHANNEL-PLAN.md](ADMIN-OMNICHANNEL-PLAN.md).
Quyết định hai Dashboard và thanh toán QR tại quầy: [ADMIN-TWO-DASHBOARDS-OFFLINE-QR.md](ADMIN-TWO-DASHBOARDS-OFFLINE-QR.md).

Chạy các lệnh dưới đây từ `D:\Gold-FE`.

## Chạy cả FE, API và MySQL

```powershell
npm run docker:up
npm run docker:ps
```

Tương đương:

```powershell
docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml up --build -d
```

- Website: http://localhost:4173/
- API health: http://localhost:3000/api/health
- MySQL từ máy host: 127.0.0.1:3307

Compose phục vụ FE trên cả IPv4 và IPv6 localhost. Không mở HTML trực tiếp bằng file:// hoặc chạy Python HTTP server từ thư mục gốc vì các trang nằm trong apps/web/public.

## Chạy FE bằng Node khi không dùng service web

```powershell
docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml stop web
npm run dev
```

Lệnh cũ `node preview-server.js` vẫn dùng được. Chỉ chạy một server FE trên cổng 4173.

## Vị trí chỉnh sửa

- Trang HTML: apps/web/public/*.html
- JavaScript: apps/web/src/features (home, catalog, cart, checkout, auth, orders)
- Điều hướng dùng chung và lightbox: apps/web/src/shared
- CSS: apps/web/src/styles/styles.css
- URL API cho trình duyệt: apps/web/public/frontend-config.js
- Backend: apps/api/src; routes theo nghiệp vụ trong src/modules
- Migrations: apps/api/db/migrations
- Test checkout/concurrency: apps/api/tests/test-checkout-concurrency.js
- Test sản phẩm, yêu thích, địa chỉ, tra cứu đơn: apps/api/tests/test-customer-extras.js
- Docker Compose: infra/docker-compose.yml

Thay đổi HTML/CSS/JS được service web đọc trực tiếp từ workspace. Thay đổi API cần build lại bằng npm run docker:up.

## Các đường đi chính

- Guest: trang chủ/sản phẩm → product.html?id=... → thêm giỏ → cart.html → checkout.html → xác nhận COD hoặc QR chuyển khoản → order-lookup.html (mã đơn + số điện thoại).
- Giỏ rỗng: ẩn form và bước thanh toán, hiển thị thông báo cùng link trở lại giỏ/sản phẩm.
- Tài khoản: đăng ký/đăng nhập → customer-account.html → hồ sơ/địa chỉ/đơn hàng/sản phẩm yêu thích. Địa chỉ có thể sửa, xóa, đặt mặc định. Liên kết đăng nhập đưa khách trở lại trang trước.
- Customer: checkout điền sẵn hồ sơ và địa chỉ đã lưu; xem chi tiết/hủy đơn từ tab Đơn hàng.
- Chuyển khoản: hiện QR, số tiền và nội dung; chỉ khách đăng nhập được giữ tồn 30 phút. Xác nhận tiền ngân hàng do chủ cửa hàng tích hợp sau.
- Dịch vụ, khuyến mãi, hướng dẫn, câu chuyện, liên hệ và chính sách đều giữ URL *.html ban đầu.

## Kiểm tra

```powershell
docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml exec -T api npm run test:checkout
node apps/api/tests/test-customer-extras.js
```

Script kiểm tra trình duyệt thủ công có thể chạy lại với Playwright CLI: output/playwright/pages-audit.js và output/playwright/customer-flows.js. Flow tạo tài khoản và đơn thử nghiệm; chỉ dùng ở môi trường local có dữ liệu test.

Email quên mật khẩu cần SMTP; môi trường phát triển có thể hiện link đặt lại nếu RESET_SHOW_DEV_LINK=true. Form liên hệ và newsletter hiện chưa có API lưu/gửi, cần tích hợp trước khi nhận yêu cầu thật.

Chi tiết sản phẩm lấy mô tả, chất liệu, mã SKU, ảnh, phiên bản/kích cỡ và thông số từ database. Migration `006_product_specifications.sql` tạo bảng thông số theo từng sản phẩm. Dữ liệu mẫu chưa có số đo thật; cần nhập các số đo và mô tả đã xác minh trước khi bán thật.

Trang `product.html` trình bày mô tả, thông số, hướng dẫn bảo quản và thông tin đơn vị chịu trách nhiệm. `npm run db:seed` trong container API nạp nội dung minh họa cho sản phẩm thử `test-ym-nhan-nam-bac` theo mẫu bạc 925 xi bạch kim; thông tin CZ và xuất xứ chỉ gắn với mẫu này. Các sản phẩm khác chỉ hiển thị dữ liệu riêng đang có trong MySQL.

FE gọi API qua /api cùng origin để giữ cookie đăng nhập/giỏ trên cả localhost và 127.0.0.1. Server Node dùng API_UPSTREAM (mặc định http://127.0.0.1:3000); Compose đặt http://api:3000. Sau khi thay preview-server.js cần restart service web.
