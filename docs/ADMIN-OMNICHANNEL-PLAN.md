# YM Jewelry — phương án Admin bán hàng đa kênh

**Cập nhật quyết định:** Dashboard được tách thành hai màn chuyển bằng nút: **Cửa hàng + Website** và **TikTok Shop**. Luồng QR tại quầy và điều kiện đối soát nằm trong [ADMIN-TWO-DASHBOARDS-OFFLINE-QR.md](ADMIN-TWO-DASHBOARDS-OFFLINE-QR.md). Tài liệu đó thay thế đề xuất Dashboard gộp tất cả kênh bên dưới; các nguyên tắc sổ đơn, tồn kho và dữ liệu tiền ở đây vẫn áp dụng.

## Mục tiêu

Một danh sách đơn hàng chung cho Web, cửa hàng, TikTok Shop (kết nối sau) và các nguồn phát sinh sau này. Mỗi đơn chỉ được ghi một lần, luôn biết nguồn, người tạo, trạng thái, tiền hàng, thanh toán, hoàn trả, phí và hóa đơn. Dashboard phải phân biệt **đơn đặt**, **hàng đã bán**, **tiền đã thu** và **tiền thực nhận sau phí**.

## Những giới hạn của schema hiện tại

`orders.source_channel` là ENUM WEB/ZALO/STORE, chưa có TikTok hay nguồn mở rộng. Đơn luôn cần địa chỉ giao hàng và payment method chỉ COD/BANK_TRANSFER nên không khớp bán tại quầy. Bảng chưa có external order ID, số tiền thuế, chứng từ hóa đơn, phí sàn, hoàn tiền, giá vốn và sự kiện thanh toán. `order_items` có tên/SKU snapshot nhưng chưa có snapshot danh mục; biểu đồ theo loại sản phẩm có thể đổi ngược lịch sử nếu danh mục hiện tại thay đổi. Vì vậy cần migration có backfill, giữ nguyên đơn cũ, trước khi làm Dashboard và form nhập đơn offline.

## Mô hình nghiệp vụ

### Nguồn đơn

Tạo bảng `sales_channels` (WEB, STORE, TIKTOK_SHOP, ZALO, OTHER) thay cho việc mở rộng ENUM liên tục. `orders` tham chiếu channel ID, có `external_order_id` (nullable), `origin` = API/MANUAL/IMPORT, `created_by_admin_id`, thời điểm đặt, thời điểm hoàn tất, thời điểm hủy. Unique `(channel_id, external_order_id)` khi mã ngoài có giá trị để đồng bộ lại không nhân đôi đơn. Đơn cũ được map WEB/ZALO/STORE sang channel tương ứng. Mỗi cửa hàng vật lý có thể là một địa điểm riêng trong bảng `locations` nếu YM mở thêm chi nhánh.

Web ghi đơn tự động qua checkout hiện tại. Cửa hàng: nhân viên **bắt buộc chọn SKU/biến thể trong catalog chung**, số lượng, giá bán, giảm giá, cách thanh toán, khách hàng tùy chọn; địa chỉ giao hàng chỉ yêu cầu khi cần giao. Đơn tại quầy trừ cùng tồn kho với Web trong một transaction. Nếu mặt hàng chưa có SKU, nhân viên tạo sản phẩm/biến thể trước khi bán. Zalo/nguồn khác có thể nhập tay với nhãn nguồn rõ ràng. TikTok: sau này một adapter lấy đơn/sự kiện qua API, lưu mã ngoài và trạng thái đồng bộ; không nhập tay cùng mã TikTok vào một đơn khác. Nếu cùng giao dịch xuất hiện ở hai nguồn, cần bước gắn cờ đối chiếu, không tự xóa theo số điện thoại.

### Giá, thanh toán, thuế và hóa đơn

Lưu **snapshot tại lúc bán** cho từng dòng: SKU, tên, danh mục, số lượng, đơn giá niêm yết, giá bán, giảm giá phân bổ, thành tiền, và thông tin thuế theo cấu hình được kế toán duyệt. Ở đơn lưu tiền hàng trước giảm, giảm giá, phí giao hàng khách trả, phần phí vận chuyển YM chịu, tổng khách phải trả, tổng hoàn. Tiền VND dùng DECIMAL hoặc đơn vị đồng nguyên; không dùng số thực dấu chấm động để tính tiền.

Thanh toán lưu thành các giao dịch riêng: số tiền, phương thức (tiền mặt, chuyển khoản, COD, thanh toán qua sàn…), thời điểm, người xác nhận, mã đối soát; cho phép thanh toán nhiều lần và hoàn một phần. Phí TikTok (hoa hồng, thanh toán, vận chuyển, quảng cáo nếu có) và số tiền sàn chuyển về được lưu riêng trong `channel_settlements`. **Không lấy tiền sàn chuyển về làm doanh thu bán hàng hay tự suy ra thuế từ tiền ròng.**

Hóa đơn điện tử là quy trình riêng: trạng thái, mã/số hóa đơn, ngày phát hành, nhà cung cấp, liên kết chứng từ và quan hệ với đơn/hoàn trả. Chưa tự tính mức thuế hoặc phát hành hóa đơn cho đến khi kế toán xác nhận phương pháp VAT, mức áp dụng cho từng loại hàng và nhà cung cấp hóa đơn. Dữ liệu quản trị cần đủ để đối chiếu với hệ thống hóa đơn, nhưng Dashboard không được gắn nhãn “báo cáo thuế” khi chưa đối soát.

### Tồn kho

Web và quầy dùng chung SKU và một sổ biến động tồn (`inventory_movements`): nhập hàng, bán, giữ hàng, nhả giữ, hoàn trả đủ điều kiện, điều chỉnh. Đơn offline trừ tồn bằng transaction và khóa cùng bản ghi biến thể như checkout web. Không cho bán quá số khả dụng nếu chưa có quyền ghi nhận bán vượt tồn. Đơn TikTok khi đồng bộ phải xác định thời điểm trừ tồn và chống trừ lặp theo sự kiện; cần đối chiếu với tồn tại sàn.

### Hoàn/hủy

Không sửa trực tiếp đơn đã hoàn tất để “xóa” doanh thu. Ghi sự kiện hủy/hoàn theo dòng hàng, số tiền và số lượng; tạo giao dịch hoàn tiền và điều chỉnh tồn nếu hàng nhập lại được. Giữ lịch sử người thao tác và thời điểm để đối chiếu hóa đơn, tiền và kho.

## Dashboard theo quyết định mới

Admin có hai Dashboard chuyển bằng nút: **Cửa hàng + Website** và **TikTok Shop**. Dashboard đầu có bộ lọc con Cửa hàng/Website; Dashboard TikTok hiển thị Chưa kết nối dữ liệu cho tới khi tích hợp API. Công thức tiền và luồng QR tại quầy được chốt trong [ADMIN-TWO-DASHBOARDS-OFFLINE-QR.md](ADMIN-TWO-DASHBOARDS-OFFLINE-QR.md). Không cộng hai màn thành một tổng mặc định.

## Luồng Admin và thứ tự triển khai

1. **Chốt định nghĩa số liệu với YM/kế toán:** chọn ngày báo cáo mặc định, phương pháp thuế/hóa đơn, khoản nào là phí khách trả/chi phí YM, cách xử lý đơn hoàn. Lập bộ ví dụ đối chiếu 1 đơn Web COD, 1 Web chuyển khoản, 1 offline tiền mặt, 1 đơn TikTok giả lập, 1 hoàn một phần.
2. **Migration và dịch vụ đơn chung:** channel mở rộng, snapshot dòng hàng/danh mục, giao dịch tiền, phí, hoàn trả, hóa đơn tham chiếu, sổ tồn; backfill đơn cũ và đối chiếu tổng trước/sau migration.
3. **Màn hình đơn chung:** danh sách và bộ lọc theo nguồn, trạng thái, thời gian; chi tiết tiền hàng, thanh toán, hoàn trả, lịch sử. Đơn Web tự xuất hiện. Kiểm thử các phép cộng, lọc và quyền xem.
4. **Bán tại quầy:** form nhập đơn bằng SKU, thanh toán tiền mặt/chuyển khoản, trừ tồn nguyên tử, in/xuất phiếu bán nội bộ. Kiểm thử hai nhân viên bán cùng SKU còn một món.
5. **Dashboard:** triển khai trên định nghĩa đã chốt và kiểm tra tổng biểu đồ khớp danh sách đơn và sổ giao dịch; xuất CSV cho kế toán với cột và kỳ rõ ràng.
6. **TikTok sau:** adapter đồng bộ tăng dần, idempotency, mapping SKU, đối soát số tiền/phí/trạng thái và cảnh báo lệch. Dùng dữ liệu giả lập và kiểm thử đồng bộ lặp trước khi kết nối thật.

Admin FE vẫn là `apps/admin` riêng, dùng chung `apps/api` và MySQL. Phân quyền tối thiểu: OWNER xem tài chính/cấu hình/phân quyền; ADMIN xử lý đơn/sản phẩm; STAFF nhập đơn quầy và xem phần cần thiết. Mỗi thay đổi tiền, trạng thái và tồn phải có lịch sử thao tác.

## Quyết định cần YM xác nhận

- Đã chốt: hai Dashboard riêng (**Cửa hàng + Website**, **TikTok Shop**); trong màn Cửa hàng + Website đặt **Đơn/Doanh số đã hoàn tất** cạnh **Đơn/Giá trị chờ hoàn tất**, tiền đã thu và tiền ròng đã về tách riêng.
- Đã chốt: đơn tại quầy bắt buộc chọn SKU và trừ tồn chung với website.
- Nhà cung cấp hóa đơn điện tử, phương pháp VAT và quy trình kế toán hiện tại của CÔNG TY TNHH YM JEWELRY.
- TikTok Shop là một tài khoản/sàn duy nhất hay có nhiều shop; khi kết nối sau cần ID shop và dữ liệu settlement/phí.

Tham chiếu pháp lý để thiết kế trường dữ liệu hóa đơn: [Nghị định 254/2026/NĐ-CP trên Công báo](https://congbao.chinhphu.vn/van-ban/nghi-dinh-so-254-2026-nd-cp-469957.htm), [nội dung và yêu cầu hóa đơn điện tử](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-dinh-so-254-2026-nd-cp-ve-hoa-don-dien-tu-chung-tu-dien-tu-119260713164251972.htm). Cấu hình thuế cụ thể cần kế toán của YM xác nhận trước khi lập trình tính thuế/phát hành hóa đơn.
