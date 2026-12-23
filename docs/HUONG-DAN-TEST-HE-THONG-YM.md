# Hướng dẫn trải nghiệm website YM Jewelry

## Chào mừng bạn

Đây là bản dùng thử website YM Jewelry. Bạn có thể xem sản phẩm, tạo tài khoản, đặt thử đơn hàng và trải nghiệm phần quản lý cửa hàng. Sản phẩm và đơn hàng trong bản này chỉ phục vụ trải nghiệm, chưa dùng để mua bán thật.

## Link truy cập

Website khách hàng hiện mở tại <https://harvard-played-hey-clicking.trycloudflare.com>

Trang nhân viên và quản trị viên mở tại <https://connections-gzip-attending-chief.trycloudflare.com>

Nếu link không mở được, bản thử có thể đang tạm dừng.

## Tài khoản dùng thử

| Mục đích | Email đăng nhập | Mật khẩu |
| --- | --- | --- |
| Khách hàng | `khach.test@ymjewelry.test` | `m7i7m0xYZzCfDsmcMRRYTFav` |
| Nhân viên | `nhanvien.test@ymjewelry.test` | `Tl0PVQ9P_YKGi3OUBToGUmO-` |
| Quản trị viên | `admin.test@ymjewelry.test` | `QwZC-bZ19iN9JZ8Ey1b5Apv3` |

Tài khoản khách hàng dùng trên website mua sắm. Tài khoản nhân viên và quản trị viên dùng trên trang quản lý cửa hàng ở link riêng bên trên.

Để vào trang quản lý khi chạy trên máy phát triển, mở `http://localhost:4174` rồi chọn mục Đăng nhập. Trong trang đăng nhập khách hàng cũng có liên kết Mở trang quản trị. Bản link công khai hiện chỉ mở website khách hàng, vì vậy nhân viên và quản trị viên cần được cấp một địa chỉ quản trị riêng trước khi đưa ra ngoài.

## Bạn có thể thử trên website mua sắm

- Xem sản phẩm, hình ảnh, giá và chất liệu.
- Tìm kiếm, chọn nhóm trang sức và xem ảnh lớn.
- Thêm sản phẩm vào giỏ, đổi số lượng hoặc bỏ sản phẩm.
- Đăng ký, đăng nhập và cập nhật thông tin cá nhân.
- Quản lý địa chỉ nhận hàng và lưu sản phẩm yêu thích.
- Đặt thử đơn hàng bằng hình thức thanh toán khi nhận hàng.
- Chọn chuyển khoản để xem số tiền, số tài khoản và mã QR.
- Theo dõi đơn hàng và xác nhận đã nhận hàng.
- Xem dịch vụ, câu chuyện YM, khuyến mãi, hướng dẫn đo size, liên hệ và chính sách.

### Cách thử một đơn hàng

1. Mở một sản phẩm còn hàng.
2. Bấm thêm vào giỏ hàng.
3. Mở giỏ hàng và bấm tiến hành đặt hàng.
4. Điền thông tin nhận hàng hoặc đăng nhập bằng tài khoản khách hàng mẫu.
5. Chọn thanh toán khi nhận hàng để thử nhanh.
6. Ghi lại mã đơn sau khi đặt.
7. Vào tài khoản hoặc trang tra cứu để xem trạng thái.

Mã QR trong bản dùng thử chỉ để kiểm tra giao diện và thông tin. Vui lòng không chuyển tiền thật.

## Nhân viên có thể làm gì

Nhân viên có thể xem đơn hàng, mở chi tiết đơn, tiếp nhận đơn mới, xác nhận bàn giao cho đơn vị giao hàng, ghi nhận đã giao, tạo đơn cho khách mua tại cửa hàng và xác nhận đã nhận tiền mặt bằng mã đơn.

Đơn tạo nhầm nhưng chưa thanh toán có thể hủy kèm lý do. Hàng sẽ được trả lại số lượng ban đầu. Mỗi thao tác đều lưu tên người thực hiện trong lịch sử đơn.

Trình tự đơn website là đơn mới, tiếp nhận, bàn giao giao hàng, đã giao, khách xác nhận đã nhận và hoàn tất. Nếu khách không xác nhận, đơn tự hoàn tất sau một giờ kể từ lúc ghi nhận đã giao.

## Quản trị viên có thể làm gì

Quản trị viên có thể xử lý đơn như nhân viên, thêm sửa ẩn sản phẩm, cập nhật ảnh, giá, chất liệu và kích cỡ, điều chỉnh số lượng hàng, quản lý khuyến mãi, xem khách hàng, khóa hoặc mở tài khoản khách hàng và xem báo cáo theo ngày hoặc tháng.

Trang sản phẩm tiếng Nhật có thể tạo nội dung từ thông tin tiếng Việt khi dịch vụ AI đã được cấu hình. Người phụ trách vẫn cần kiểm tra nội dung trước khi sử dụng.

## Cách hiểu các con số

- Đơn đang xử lý là những đơn chưa hoàn tất.
- Tiền đã ghi nhận là tiền của đơn đã được đánh dấu đã thanh toán.
- Tiền chờ thanh toán là tiền của đơn chưa được ghi nhận thanh toán.
- Báo cáo hiện dùng để theo dõi hoạt động. Báo cáo chưa tính đầy đủ phí giao hàng, phí sàn, giá vốn, thuế và tiền hoàn.

## Những phần sẽ hoàn thiện sau

- Tự kiểm tra tiền chuyển khoản qua ngân hàng hoặc bên thứ ba.
- Tự lấy phí, tạo mã và theo dõi giao hàng qua Viettel Post.
- Tự trừ mã giảm giá vào đơn hàng.
- Kết nối Zalo để gửi thông báo và hỗ trợ khách hàng bằng chatbot.
- Đồng bộ sản phẩm và đơn hàng TikTok Shop. Phần này đang chờ hoàn tất thủ tục và quyền sử dụng API với TikTok Partner Center.
- Tạo nội dung tiếng Nhật bằng AI và duyệt trước khi đăng.

## Cách báo lỗi

Hãy gửi trang đang xem, nút vừa bấm, mã đơn nếu có, ảnh chụp màn hình và thời điểm xảy ra lỗi. Không gửi mật khẩu, mã xác nhận hoặc thông tin chuyển khoản vào phần báo lỗi.
