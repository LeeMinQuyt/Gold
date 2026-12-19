# Ưu tiên triển khai — quy trình Customer

Theo quyết định mới nhất, hoàn thiện quy trình khách hàng trước. Khu vực quản trị sẽ làm sau khi có giao diện admin riêng; chưa đưa chức năng admin vào giai đoạn hiện tại.

## Phạm vi Customer

1. Tài khoản: đăng ký, đăng nhập, đăng xuất, quên/đặt lại mật khẩu, hồ sơ và địa chỉ nhận hàng.
2. Giỏ hàng: khách vãng lai và khách đã đăng nhập; lưu bằng API, hợp nhất giỏ khách khi đăng nhập; kiểm tra tồn kho và giá từ database.
3. Checkout: trang giỏ và trang thanh toán tách riêng; lấy báo giá giao hàng từ server; chặn tạo đơn với giỏ trống, sản phẩm ngừng bán hoặc thiếu tồn kho.
4. Đơn hàng: tạo đơn trong transaction, lưu snapshot sản phẩm/giá, idempotency khi gửi lại, lịch sử đơn hàng cho tài khoản Customer.
5. Thanh toán: COD và chuyển khoản; tạo QR VietQR phía backend với mã đơn, tên khách, số tiền; giữ tồn kho chuyển khoản tối đa 30 phút và tự giải phóng khi hết hạn. Thanh toán chỉ được xác nhận sau khi đối soát, chưa tích hợp webhook ngân hàng.

## Trạng thái hiện tại

- Auth Customer và profile/address API đã có từ bước trước.
- Đã bổ sung migration giữ tồn tạm, mã idempotency và hạn thanh toán.
- Đã nối API giỏ hàng và API checkout vào trang chủ, danh sách sản phẩm, trang giỏ, trang thanh toán.
- Đơn hàng có snapshot, phí giao hàng được tính ở backend, tồn kho được kiểm tra tại lúc đặt.
- Docker đã build lại, migration đã áp dụng và API đang healthy; các file JavaScript đã qua kiểm tra cú pháp.
- Đã kiểm tra trên trình duyệt: hồ sơ/địa chỉ tự điền; COD tạo đơn, chi tiết đơn và hủy; chuyển khoản hiện QR với số tiền/nội dung và trạng thái chờ.
- Suite checkout chạy trên Docker pass: giỏ trống, QR TLV/CRC, guest không giữ tồn, hai đơn COD cạnh tranh một món, hai khách đăng nhập tranh tồn cuối, retry idempotent, hủy đơn và worker hết hạn nhả tồn.

## Tiêu chí hoàn tất Customer

- Guest thêm/sửa/xóa sản phẩm; đăng nhập thì hợp nhất giỏ.
- Checkout rỗng không tạo đơn; đơn hợp lệ tính đúng tiền và trừ/giữ tồn kho đúng phương thức.
- VietQR có số tiền và nội dung chuyển khoản chính xác; đơn chuyển khoản hết hạn thì nhả tồn.
- Customer xem lịch sử/chi tiết đơn và hủy đơn còn chờ theo điều kiện.
- Các đường đi chính đã được kiểm tra trên Docker và trình duyệt. Đối soát/xác nhận thanh toán ngân hàng chưa tích hợp theo yêu cầu; QR chỉ tạo hướng dẫn chuyển khoản và trạng thái `PENDING`.

## Sau Customer

Thiết kế giao diện admin riêng trước; sau đó lập phạm vi API quản lý đơn, sản phẩm, tồn kho, khuyến mãi và nội dung phù hợp với giao diện đó.
