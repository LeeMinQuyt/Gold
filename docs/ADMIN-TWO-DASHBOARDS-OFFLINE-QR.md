# YM Jewelry — hai Dashboard và thanh toán tại quầy

## Quyết định đã chốt

Admin có hai nút chuyển ở đầu trang: **Cửa hàng + Website** và **TikTok Shop**. Mỗi nút mở một Dashboard riêng với bộ chỉ số và bộ lọc riêng; không cộng hai bên thành một con số mặc định. Cửa hàng và Web dùng cùng catalog, SKU và tồn kho. TikTok giữ nguồn đơn và đối soát riêng; kết nối API và Dashboard TikTok triển khai sau. Trong thời gian chưa kết nối, màn TikTok ghi rõ “Chưa kết nối dữ liệu”, không hiển thị 0 như thể đã thống kê đủ.

Trong Dashboard Cửa hàng + Website vẫn có bộ lọc con **Tất cả / Cửa hàng / Website** để chủ cửa hàng nhìn tổng chung hoặc so sánh hai nguồn. Các thẻ chính: đơn đã hoàn tất, giá trị đơn chờ hoàn tất, tiền đã thu, tiền ròng đã về và khoản cần đối soát. Biểu đồ theo ngày và top SKU/nhóm trang sức lấy từ đơn thật, tách hủy/hoàn.

## Tại quầy: nhân viên tạo **đơn bán**, không tạo sản phẩm mỗi lần bán

Sản phẩm/SKU được tạo trước trong catalog. Nhân viên tìm hoặc quét mã SKU, chọn số lượng, áp dụng giá/giảm giá được phép, chọn **Tiền mặt** hoặc **Chuyển khoản QR**, rồi bấm **Tạo đơn tại quầy**. Hệ thống kiểm tra tồn khả dụng và tạo một đơn nguồn STORE. Nếu món chưa có SKU thì cần tạo sản phẩm/biến thể trước, để kho và biểu đồ không mất dữ liệu.

### Chuyển khoản QR tại quầy

1. Hệ thống tạo **mã đơn nội bộ** cho quản trị và **mã đối soát thanh toán ngắn** riêng, ví dụ `YM7K3P9F2`. Mã ngắn là duy nhất trong database, không dùng lại kể cả đơn đã hủy. Không cần đưa tên khách vào nội dung chuyển khoản tại quầy.
2. Hệ thống sinh QR động cho chính đơn này, chứa tài khoản nhận, **đúng số tiền phải trả** và **mã đối soát ngắn** trong nội dung. Màn hình nhân viên/khách hiển thị QR lớn, tên chủ tài khoản, số tài khoản, số tiền và nội dung để khách kiểm tra. Khách mở ứng dụng ngân hàng, quét và xác nhận; họ không phải nhập mã dài. Ứng dụng ngân hàng có thể cho khách sửa thông tin sau khi quét, nên kết quả vẫn phải đối soát.
3. Đơn chuyển sang `CHỜ THANH TOÁN`, số lượng được **giữ tạm tại quầy** (đề xuất 10 phút, có đồng hồ đếm ngược), chưa ghi nhận đã thu. Nếu khách đổi ý hoặc hết giờ, nhả giữ và đánh dấu hết hạn. Nếu tiền đến sau khi hết hạn, đưa vào danh sách cần xử lý; không tự giao hàng khi tồn đã được nhả.
4. Dịch vụ đối soát do YM xây dựng gửi **giao dịch ngân hàng đã xác thực** cho backend. Backend đối chiếu tài khoản nhận, mã đối soát, số tiền, thời điểm và mã giao dịch ngân hàng. Chỉ khi khớp chính xác, trong một transaction mới đánh dấu `ĐÃ THANH TOÁN`, chuyển giữ hàng thành xuất kho và ghi bản ghi thu tiền. Nhân viên thấy trạng thái cập nhật, giao hàng tại quầy rồi bấm `HOÀN TẤT`.

**Giữ tách hai trạng thái:** thanh toán `CHỜ/ĐÃ NHẬN/CẦN ĐỐI SOÁT` và xử lý đơn `CHỜ/GIAO TẠI QUẦY/HOÀN TẤT/HỦY`. Việc khách quét QR, ảnh chụp màn hình hoặc lời báo “đã chuyển” không tự biến đơn thành đã thanh toán.

### Các trường hợp cần xử lý rõ

| Tình huống | Xử lý |
| --- | --- |
| Khách chuyển thiếu/thừa | Không tự đánh dấu thanh toán đủ; hiện chênh lệch và yêu cầu nhân viên/OWNER xử lý theo quy trình. |
| Nội dung bị sửa/không đọc được mã | Vào hàng chờ đối soát thủ công; giữ mã giao dịch và dữ liệu ngân hàng gốc. |
| Webhook gửi lại cùng một giao dịch | `bank_transaction_id` duy nhất; trả kết quả cũ, không cộng tiền hoặc trừ kho lần hai. |
| Một mã có hai giao dịch | Không tự hoàn tất lần hai; đưa giao dịch dư vào hàng chờ kiểm tra/hoàn. |
| Tiền đến sau khi đơn hết hạn/hủy | Ghi nhận tiền vào hàng chờ, không phục hồi đơn hoặc trừ tồn tự động. |
| Mất kết nối đối soát | Đơn tiếp tục chờ; nhân viên có thể xem chứng từ và chuyển cho người có quyền xác nhận thủ công, mọi thao tác có nhật ký. |

Tiền mặt: nhân viên xác nhận đã nhận tiền, hệ thống ghi giao dịch thu tiền và xuất kho trong cùng transaction; sau khi giao sản phẩm thì hoàn tất đơn. Quyền xác nhận thủ công và sửa tiền phải hạn chế, kèm lý do và lịch sử.

## Web và COD

Web chuyển khoản tiếp tục dùng QR theo đơn hiện có. Khi dịch vụ đối soát của YM xác nhận giao dịch, đơn Web chuyển `ĐÃ THANH TOÁN` rồi vào quy trình chuẩn bị/giao; chỉ đánh dấu hoàn tất sau khi giao thành công. COD: đơn có thể đã giao nhưng tiền từ shipper chưa về YM, nên `ĐÃ GIAO` và `ĐÃ THU/ĐÃ ĐỐI SOÁT COD` phải tách nhau. Dashboard không xem COD chưa đối soát là tiền đã về tài khoản.

## Phần dữ liệu và API cần bổ sung khi bắt đầu code Admin

- `payment_reference` ngắn, unique; không dùng `order_code` dài làm nội dung chuyển khoản tại quầy. QR TLV hiện có trong backend có thể tái sử dụng, nhưng cần hàm tạo nội dung riêng cho STORE.
- Cho phép đơn STORE không có địa chỉ giao hàng, hỗ trợ phương thức CASH, địa điểm/nhân viên tạo đơn, thời điểm giữ hàng/hết hạn.
- `payment_events` hoặc `bank_transactions`: ID giao dịch, tài khoản nhận, số tiền, nội dung gốc, thời điểm, trạng thái khớp, payload/hash, nguồn xác thực, unique ID; chỉ dịch vụ đối soát có quyền ghi. `payments` hiện có là yêu cầu thanh toán, chưa đủ làm sổ giao dịch nhận tiền.
- `inventory_movements`: ghi giữ, nhả giữ, xuất kho và hoàn; có liên kết đơn/SKU để kiểm toán. Khóa tồn cùng cách với checkout Web để hai nhân viên hoặc Web không bán trùng món cuối.
- Endpoints Admin cho tạo đơn quầy, xem QR/trạng thái, hủy/hết hạn, xác nhận tiền mặt, hoàn tất đơn; endpoint nội bộ cho dịch vụ đối soát có xác thực riêng, idempotency và audit log.

## Quy trình kiểm thử trước khi qua chức năng khác

Tạo đơn quầy có QR đúng tài khoản/số tiền/mã; hai nhân viên và Web tranh món tồn cuối; thanh toán đúng, thiếu, thừa, sai mã, trễ hạn; webhook lặp; hủy trước/sau khi tiền về; mất kết nối; COD giao xong nhưng chưa đối soát; tổng Dashboard khớp sổ đơn, thanh toán và kho. Chỉ khi các ca này đạt mới dùng số liệu Dashboard để điều hành.

## Tài khoản nhận tiền

Theo quyết định hiện tại, dùng **tạm** TPBank `04251956901` — `Lê Bình Cương Quyết` để thiết kế và thử luồng. Trước khi vận hành bán thật, kế toán của CÔNG TY TNHH YM JEWELRY xác nhận tài khoản nhận, cách ghi nhận/hóa đơn và quy trình đối soát. QR là công cụ điền thông tin chuyển khoản, không phải thông báo ngân hàng đã nhận tiền.

Nguồn tham khảo cho khả năng quét VietQR và điền thông tin: [NAPAS 247 bằng VietQR](https://www.napas.com.vn/dich-vu-chuyen-tien-nhanh-napas-247), [mẫu QR động gồm số tiền và nội dung](https://www.vietqr.io/qr-dong).
