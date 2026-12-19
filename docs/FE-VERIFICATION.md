# Kết quả kiểm tra FE — 19/12/2026

Môi trường: http://localhost:4173, API localhost:3000; Docker project gold-fe. FE, API, MySQL đều healthy sau kiểm tra.

## Đã sửa

- Đưa FE vào Compose, bind cả 127.0.0.1 và ::1. Trước đó localhost đang nhận server Python cũ còn IPv4 nhận FE mới, dẫn tới trang mất CSS/404.
- Đổi đường dẫn CSS/JavaScript sang /src/... trên toàn bộ HTML; bổ sung npm scripts và entry point preview-server.js tương thích lệnh cũ.
- Bổ sung menu mobile cho các trang nội dung; có sản phẩm, câu chuyện, dịch vụ, hướng dẫn, chính sách, khuyến mãi, liên hệ, tài khoản, giỏ hàng.
- Đăng nhập/đăng ký từ checkout quay lại checkout bằng next có danh sách đích hợp lệ.
- Giữ tab tài khoản bằng URL hash; thông báo lỗi đơn hiển thị trong tab đơn, cập nhật đơn gần nhất ở tổng quan.
- Kết quả tìm kiếm trang chủ mang tên sản phẩm sang bộ lọc trang sản phẩm. Xử lý thay đổi hash danh mục trên trang sản phẩm.
- Giới hạn chiều cao modal QR và cho cuộn để nút tiếp tục mua sắm luôn tiếp cận được; chặn cập nhật báo giá trễ sau khi tạo đơn.
- Hiện lại QR chuyển khoản trong chi tiết đơn pending; hướng dẫn khách đăng nhập trước checkout.
- Liên kết Zalo trỏ tới số cửa hàng; form liên hệ tạo liên kết email chứa lời nhắn. Newsletter hiển thị đúng trạng thái chưa kết nối dịch vụ nhận tin.

## Kiểm tra trên Chromium qua Playwright CLI

- 15 trang HTML: tải được; CSS nạp; không có lỗi JavaScript, tài nguyên nội bộ 4xx hoặc link nội bộ hỏng trong lượt rà soát cuối.
- Font Manrope và Cormorant Garamond: document.fonts xác nhận đã tải.
- Guest: checkout rỗng ẩn bước/form; thêm hàng từ danh sách, giỏ → checkout → QR; thông báo không giữ tồn; nút tiếp tục đưa về sản phẩm.
- Sản phẩm: tab Moissanite ẩn danh mục bạc; ảnh mở lightbox và đóng bằng Escape.
- Customer: đăng ký từ checkout trở lại checkout; lưu địa chỉ; tự điền tên/điện thoại/email/địa chỉ; tạo đơn COD; xem chi tiết; hủy; giữ tab orders; đăng xuất/đăng nhập.
- Cập nhật hồ sơ, quên mật khẩu, link reset local, đặt mật khẩu mới và đăng nhập lại; tăng/giảm/xóa hàng và giỏ rỗng.
- Customer chuyển khoản: có QR và thông báo giữ tồn 30 phút; nút tiếp tục truy cập được ở viewport 1280x720; xem lại QR trong đơn; hủy đơn test để nhả tồn.
- Mobile 390x844: menu sản phẩm → dịch vụ, khuyến mãi → hướng dẫn; ảnh hướng dẫn đã chụp và xem lại.

## Ảnh và script kiểm tra

Trong output/playwright/: home.png, services-mobile.png, ring-guide-mobile.png, bank-qr-desktop.png và các script kiểm tra. Script flow tạo tài khoản/đơn thử nghiệm, chỉ chạy ở môi trường dữ liệu test. Trình duyệt có thể tạm trả quyền điều khiển khi có hộp xác nhận; đợi flow chạy xong trước khi dùng lệnh kế tiếp.

## Giới hạn hiện tại

SMTP thực chưa được kiểm tra gửi email tới hộp thư bên ngoài; flow reset dùng link môi trường local. Newsletter chưa có API lưu đăng ký. Form liên hệ mở email của khách, không tự gửi qua server. Xác nhận giao dịch ngân hàng vẫn để chủ cửa hàng triển khai theo phạm vi đã thống nhất. Kết quả trên xác minh các đường đi chính, không phải bảo đảm cho mọi tình huống mạng/thiết bị.

## Sửa lỗi phiên và giỏ hàng (lượt kiểm tra tiếp theo)

Đã tái hiện trên 127.0.0.1: thêm trả itemCount=1 nhưng tải lại trả 0 vì FE gọi API localhost, làm cookie khác site. FE nay gọi /api qua proxy cùng origin; Docker chuyển tiếp tới api:3000, Node local tới 127.0.0.1:3000. Các thao tác giỏ được xếp tuần tự để không tạo hai giỏ guest khi load và thêm xảy ra cùng lúc.

Script output/playwright/session-cart-regression.js đã PASS trên cả localhost và 127.0.0.1: thêm guest và reload, đăng ký sang tài khoản, hợp nhất giỏ, đăng xuất/đăng nhập và reload, thêm từ trang chủ/xem drawer/giỏ. FE/API/MySQL healthy. Các lần test xác thực trước đó chạm rate limit; đã restart API và giữ nguyên giới hạn bảo vệ, bổ sung thông báo 429 rõ ràng.

## Rà soát toàn bộ điểm gọi API

Tất cả fetch của FE đã gom vào window.YMApi.request trong apps/web/public/frontend-config.js, cố định /api và credentials same-origin. Trang chủ, catalog, auth, giỏ, checkout, hồ sơ, địa chỉ, đơn hàng, quên/đặt lại mật khẩu dùng helper này. Không có URL localhost:3000 trong mã chạy trên trình duyệt.

Đã ghi nhận request mạng bằng output/playwright/api-origin-regression.js trên cả localhost và 127.0.0.1: toàn bộ request thực tế qua cổng 4173/api, wrongOrigin=[], failures=[]. Các flow đăng nhập/đăng ký, giữ phiên, giỏ guest, hợp nhất giỏ, trang chủ/drawer/giỏ đều PASS. Script config nạp trước feature script trên tất cả trang có gọi API. API_UPSTREAM phía server vẫn là 127.0.0.1:3000 khi Node local hoặc api:3000 trong Docker, là địa chỉ chuyển tiếp nội bộ.

## Yêu thích, địa chỉ, chi tiết sản phẩm và tra cứu đơn

- API test `apps/api/tests/test-customer-extras.js` PASS: chi tiết sản phẩm, lưu/xóa yêu thích, thêm/sửa/đổi mặc định/xóa địa chỉ, tra cứu đơn guest và từ chối số điện thoại sai.
- Chromium: từ catalog mở trang chi tiết, thêm giỏ làm badge tăng; click ảnh mở lightbox; đăng ký tài khoản, lưu sản phẩm, xem tab yêu thích, thêm địa chỉ; checkout tự điền người nhận và địa chỉ mặc định.
- Chromium: nhập mã và số điện thoại đơn guest trên `order-lookup.html`, trạng thái, mặt hàng và tổng tiền hiển thị đúng. Ảnh kiểm tra trang chi tiết: `output/playwright/product-detail.png`.
- Migration `006_product_specifications.sql` đã áp dụng. Bộ checkout/concurrency vẫn PASS sau thay đổi.
- Dữ liệu mẫu chưa có kích thước thực tế cho từng sản phẩm; giao diện báo rõ chưa công bố thay vì hiển thị số đo giả. Trường thông số đã sẵn sàng để nhập dữ liệu thật.

## Thiết kế lại trang chi tiết sản phẩm theo mẫu nội dung YM

- Mẫu thử bạc 925 xi bạch kim có mô tả và các trường hàm lượng bạc, bề mặt, màu sắc, đá CZ, màu đá, công dụng, xuất xứ. Thông số chỉ áp dụng cho mẫu này; API sản phẩm khác không nhận nhầm dữ liệu CZ.
- Trang hiển thị ảnh và thao tác mua hàng trước, tiếp theo là mô tả, bảng thông tin, hướng dẫn bảo quản và thông tin CÔNG TY TNHH YM JEWELRY.
- Chromium desktop/mobile đã kiểm tra: không có lỗi console; viewport 390px có pageWidth 390px. Ảnh: `output/playwright/product-detail-redesign-desktop.png` và `output/playwright/product-detail-redesign-mobile.png`.
