# YM Jewelry — bàn giao Phase 1 và phương án Admin

## Trạng thái Phase 1 (luồng khách hàng)

Đã triển khai và kiểm tra trên Docker/Chromium: đăng ký, đăng nhập, quên/đặt lại mật khẩu; xem và cập nhật hồ sơ; quản lý địa chỉ; danh sách yêu thích; danh mục, tìm kiếm, lọc giá và trang chi tiết sản phẩm; giỏ hàng; checkout COD và hiển thị QR chuyển khoản; lịch sử/hủy đơn của tài khoản; tra cứu đơn bằng mã và số điện thoại (có ảnh sản phẩm). Checkout kiểm tra tồn kho đồng thời; đơn chuyển khoản của khách đăng nhập giữ hàng tối đa 30 phút, khách vãng lai không giữ hàng. Bộ kiểm thử checkout và các chức năng khách hàng đã chạy đạt.

Phase 1 hoàn thành theo phạm vi giao diện và quy trình khách hàng đã thống nhất. Đây vẫn là môi trường local với sản phẩm mẫu, chưa phải dữ liệu và vận hành bán hàng thật.

## Việc chủ cửa hàng cần chuẩn bị

1. **Dữ liệu sản phẩm thật:** tên, mã SKU, danh mục, giá, tồn kho, ảnh do YM có quyền sử dụng, chất liệu, lớp xi, đá, màu, xuất xứ, kích thước/size của từng biến thể và mô tả đã xác minh. Dữ liệu mẫu cần được thay trước khi bán thật. Không áp thông số của mẫu bạc xi bạch kim cho sản phẩm mạ vàng hoặc Moissanite.
2. **Thanh toán chuyển khoản:** YM sẽ tự triển khai đối soát/xác nhận tiền đã nhận. Website hiện chỉ tạo đơn và hiển thị QR; không tự đánh dấu đã thanh toán từ thao tác quét QR.
3. **Liên hệ và nhận tin:** YM sẽ tự triển khai xử lý thông tin từ form liên hệ/newsletter. Cần quyết định nơi nhận và lưu yêu cầu, cùng cơ chế đồng ý nhận tin.
4. **Email quên mật khẩu:** cung cấp/cấu hình SMTP để gửi liên kết đặt lại mật khẩu ngoài môi trường local.
5. **Vận hành:** chốt danh sách nhân viên dùng Admin, quyền từng người, quy trình xác nhận/hủy/giao đơn và quy tắc điều chỉnh tồn kho. Kiểm tra lại chính sách, phí giao hàng, hotline, tài khoản nhận tiền và thông tin pháp lý trước khi đưa website lên môi trường thật.

## Phương án Admin

Phương án chi tiết cho đơn hàng đa kênh, tiền/thuế và Dashboard đã được cập nhật tại [ADMIN-OMNICHANNEL-PLAN.md](ADMIN-OMNICHANNEL-PLAN.md); tài liệu đó là cơ sở triển khai mới cho phần đơn hàng và thống kê.

Admin là giao diện riêng tại `apps/admin`, dự kiến chạy local ở cổng `4174`. Admin dùng chung API và MySQL hiện có qua các route `/api/admin/*`; không tạo database thứ hai. Session Admin tách khỏi session khách hàng. Các bảng `admin_users`, `admin_sessions`, `orders`, `order_status_history`, `products`, `product_variants`, `product_images`, `promotions` đã có; chỉ thêm migration khi nghiệp vụ thực sự cần.

### Màn hình và chức năng đề xuất

| Màn hình | Chức năng đầu tiên |
| --- | --- |
| Đăng nhập Admin | Đăng nhập, đăng xuất, kiểm tra quyền OWNER / ADMIN / STAFF; chặn truy cập khi chưa đăng nhập. |
| Tổng quan | Số đơn theo trạng thái, đơn mới cần xử lý, sản phẩm sắp hết hàng; số liệu lấy từ API thật. |
| Đơn hàng | Danh sách, tìm kiếm/lọc, chi tiết đơn, sản phẩm/ảnh, thông tin giao hàng; xác nhận, chuẩn bị, giao, hoàn tất hoặc hủy với lịch sử thay đổi. |
| Sản phẩm | Tạo/sửa/ẩn sản phẩm; danh mục, mô tả, thông số, ảnh, biến thể/size, giá và tồn kho. |
| Tồn kho | Điều chỉnh tồn bằng thao tác có ghi lý do và lịch sử; không sửa trực tiếp số lượng đã giữ cho đơn. |
| Khuyến mãi | Tạo/sửa lịch áp dụng và trạng thái chương trình; nối với trang khuyến mãi hiện có. |
| Tài khoản quản trị | OWNER tạo/khóa tài khoản nhân viên và phân quyền. |

### Thứ tự triển khai

1. Dựng `apps/admin`, bố cục responsive, đăng nhập riêng và middleware phân quyền ở API. Kiểm thử đăng nhập, đăng xuất, session hết hạn và truy cập trái quyền trước khi đi tiếp.
2. Làm danh sách/chi tiết đơn và chuyển trạng thái với transaction, lịch sử thao tác, bảo vệ các trạng thái không hợp lệ. Kiểm thử đơn COD, đơn chuyển khoản chờ đối soát, hủy đơn và cạnh tranh tồn kho.
3. Làm quản lý sản phẩm, biến thể, thông số và ảnh; kiểm tra dữ liệu bắt buộc và giá/tồn trước khi công khai. Kiểm thử hiển thị tức thời ở website khách.
4. Làm điều chỉnh tồn kho có nhật ký và cảnh báo sắp hết hàng; kiểm thử song song với checkout.
5. Làm tổng quan, khuyến mãi và quản lý tài khoản quản trị. Chạy kiểm thử toàn luồng Admin → API → MySQL → website khách.

Mỗi chức năng phải qua kiểm thử trước khi triển khai chức năng kế tiếp, theo quy trình đã thống nhất. Phần xác nhận thanh toán tự động và xử lý form liên hệ giữ ngoài phạm vi Admin đầu tiên vì YM sẽ tự triển khai.
