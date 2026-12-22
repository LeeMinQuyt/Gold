# YM Jewelry — hướng dẫn dùng bản thử nghiệm

Tài liệu này mô tả những gì khách hàng và nhân viên có thể thử trên hệ thống hiện tại. Đây là môi trường thử nghiệm với sản phẩm minh họa; không dùng để ghi nhận giao dịch hoặc doanh thu thực tế. Tài khoản và mật khẩu thử được gửi riêng, không nằm trong tài liệu này.

## 1. Địa chỉ và tài khoản

- Website khách hàng: địa chỉ bản thử nghiệm sẽ được cung cấp khi kết nối Cloudflare Named Tunnel. Khi chạy trên máy phát triển: `http://localhost:4173`.
- Trang quản trị: chỉ dành cho chủ cửa hàng và người được cấp quyền. Khi chạy trên máy phát triển: `http://localhost:4174`.
- Có ba tài khoản thử riêng: **khách hàng**, **nhân viên (STAFF)** và **quản trị (ADMIN)**. Chủ cửa hàng có tài khoản **OWNER** riêng, không dùng làm tài khoản thử.
- Sau khi dọn dữ liệu, hệ thống có **14 sản phẩm minh họa** từ bộ seed ban đầu (4 mẫu danh mục và 10 mẫu có mã `YM-TEST-*`), không còn đơn hàng cũ. Đơn tạo trong quá trình thử sẽ xuất hiện từ thời điểm bắt đầu test.

## 2. Chức năng dành cho khách hàng

**Khách chưa đăng nhập** có thể xem trang chủ, danh mục và chi tiết sản phẩm; tìm kiếm, lọc theo nhóm/giá; xem ảnh lớn; thêm sản phẩm vào giỏ; chỉnh số lượng; đi tới checkout; chọn COD hoặc xem thông tin/QR chuyển khoản; tra cứu đơn bằng mã đơn và số điện thoại nhận hàng; xác nhận đã nhận hàng qua luồng tra cứu. Khách có thể đọc các trang câu chuyện, dịch vụ, khuyến mãi, liên hệ, hướng dẫn đo size và chính sách.

**Khách đã đăng nhập** có thêm các chức năng đăng ký, đăng nhập, đăng xuất, yêu cầu đặt lại mật khẩu, cập nhật hồ sơ, quản lý địa chỉ nhận hàng, lưu sản phẩm yêu thích và xem đơn của mình. Thông tin nhận hàng được điền trước từ hồ sơ/địa chỉ đã lưu. Khách có thể hủy đơn đủ điều kiện và xác nhận đã nhận hàng trong trang tài khoản. Với đơn chuyển khoản của khách đăng nhập, tồn kho được giữ tối đa 30 phút trong lúc chờ thanh toán; khách vãng lai không có quyền giữ hàng theo cơ chế này.

**Luồng thử đề xuất:** mở sản phẩm → chọn sản phẩm còn hàng → thêm vào giỏ → kiểm tra giỏ → đặt đơn COD bằng thông tin thử → lưu mã đơn → xem trạng thái trong tài khoản hoặc trang tra cứu. Không chuyển tiền thật vào QR khi thử nghiệm.

## 3. Chức năng dành cho nhân viên (STAFF)

Nhân viên đăng nhập trang quản trị để xem Dashboard, danh sách đơn, chi tiết đơn, sản phẩm, tồn kho và khách hàng. Nhân viên có thể tiếp nhận hoặc hủy đơn đủ điều kiện, xác nhận bàn giao đơn website cho đơn vị vận chuyển, ghi nhận hàng đã giao, tạo đơn bán tại quầy và xác nhận đã nhận tiền mặt bằng cách nhập đúng mã đơn. Đơn tại quầy tạo nhầm nhưng chưa thanh toán có thể hủy kèm lý do; tồn kho hoặc lượng hàng giữ được khôi phục.

Mỗi hành động xử lý đơn được ghi trong **Lịch sử** với tên và vai trò tài khoản thực hiện. Tên tại thời điểm thao tác vẫn được giữ nếu sau này đổi tên tài khoản. Quyền STAFF hiện **không** cho thêm/sửa/xóa sản phẩm, điều chỉnh tồn kho, quản lý khuyến mãi, thay đổi trạng thái khách hàng hay quản lý tài khoản nhân viên.

**Luồng đơn website:** Chờ xác nhận → nhân viên tiếp nhận → nhân viên xác nhận bàn giao vận chuyển → ghi nhận đã giao → khách xác nhận đã nhận. Nếu khách không xác nhận, hệ thống tự hoàn tất sau 1 giờ kể từ lúc ghi nhận đã giao. Hệ thống hiện vẫn cần nhân viên bấm các bước vận chuyển thủ công.

**Luồng bán tại quầy:** chọn sản phẩm và số lượng → tạo đơn → nếu khách trả tiền mặt, nhập mã đơn để xác nhận đã thu tiền và hoàn tất. Nếu khách chọn chuyển khoản, hệ thống hiển thị số tiền và thông tin chuyển khoản, sau đó chờ đối soát thanh toán; việc quét QR không tự xác nhận đã thu tiền.

## 4. Chức năng dành cho quản trị (ADMIN) và chủ cửa hàng (OWNER)

ADMIN có các quyền xử lý đơn như STAFF, đồng thời có thể thêm/sửa/ẩn sản phẩm, quản lý mô tả, ảnh và thông số; điều chỉnh tồn kho có ghi lịch sử; tạo/sửa/ẩn chương trình khuyến mãi; xem và khóa/mở tài khoản khách; xem Dashboard và báo cáo vận hành theo ngày hoặc tháng. Trang **Sản phẩm tiếng Nhật** có chức năng tạo nội dung tiếng Nhật từ dữ liệu sản phẩm tiếng Việt khi nhà cung cấp AI được cấu hình; quản trị có thể xem, sửa và tạo lại nội dung. Nội dung AI vẫn cần người kiểm tra trước khi sử dụng để bán hàng.

OWNER có thêm quyền tạo tài khoản ADMIN/STAFF, thay đổi quyền và vô hiệu hóa tài khoản. Tài khoản ADMIN thử **không** được cấp quyền quản lý nhân viên, để có thể kiểm tra rõ ranh giới giữa ADMIN và OWNER.

Dashboard Cửa hàng + Website hiển thị đơn và giá trị theo dữ liệu hiện có. Trang TikTok đang để trạng thái chưa kết nối. Báo cáo doanh thu hiện là **báo cáo vận hành**, lọc theo ngày/tháng và nguồn Website/Cửa hàng; không phải báo cáo kế toán hoặc số tiền đã đối soát ngân hàng.

## 5. Những phần đã có giao diện hoặc dữ liệu nhưng chưa tự động hoàn chỉnh

- Website có tính phí giao hàng theo khu vực và miễn phí giao hàng theo ngưỡng đơn hiện cấu hình. Chưa lấy phí thực tế, mã vận đơn hoặc thời gian giao dự kiến trực tiếp từ hãng vận chuyển.
- Checkout hiển thị QR/nội dung chuyển khoản; chưa có dịch vụ xác nhận tiền về tài khoản. Không coi việc tạo QR hoặc khách bấm xác nhận là bằng chứng đã thanh toán.
- Trang khuyến mãi đọc chương trình đang hoạt động từ database; mã giảm giá chưa được trừ tự động vào tiền checkout.
- Trang liên hệ và biểu mẫu nhận tin có giao diện, nhưng chưa có quy trình tiếp nhận/gửi dữ liệu hoàn chỉnh ở backend.
- Quên mật khẩu cần cấu hình dịch vụ email để gửi liên kết đặt lại cho người dùng ngoài môi trường phát triển.
- Ảnh và thông số của bộ sản phẩm seed là nội dung minh họa, không phải thông tin kiểm định của hàng bán thật.

## 6. Hướng phát triển tiếp theo

1. **Thanh toán và đối soát:** nhận thông báo giao dịch từ nhà cung cấp thứ ba, đối chiếu mã đơn, số tiền và trạng thái, xử lý giao dịch trùng/sai/hoàn tiền trước khi cập nhật đơn. Chủ cửa hàng sẽ triển khai phần kết nối này.
2. **Vận chuyển:** kết nối API Viettel Post để tạo vận đơn, lấy phí và theo dõi hành trình; nhận webhook có xác thực để tự chuyển trạng thái đang giao/đã giao. Nhân viên vẫn cần có cách xử lý khi webhook đến chậm hoặc sai dữ liệu.
3. **Báo cáo tài chính:** bổ sung phí sàn, phí vận chuyển thực tế, giá vốn, thuế, hoàn tiền và dữ liệu đối soát để có báo cáo kế toán chính xác hơn Dashboard hiện tại.
4. **Chăm sóc khách hàng qua Zalo:** kết nối kênh Zalo phù hợp để hỗ trợ khách, gửi thông báo đơn và xây dựng chatbot trả lời các câu hỏi thường gặp. Cần xác định kênh, quyền truy cập và phạm vi dữ liệu trước khi triển khai.
5. **TikTok Shop:** phần Dashboard TikTok và đồng bộ sản phẩm/đơn hàng hiện chưa hoạt động với shop thật. Việc kết nối API vẫn đang vướng thủ tục/xét duyệt tư cách của tài khoản ứng dụng với TikTok Partner Center. Sau khi được chấp thuận và shop ủy quyền, mới tiếp tục đồng bộ qua Product API, Order API và webhook.
6. **Nội dung tiếng Nhật:** tiếp tục hoàn thiện quy trình duyệt bản dịch AI, ảnh bìa, thuộc tính và nội dung trước khi đăng lên kênh bán phù hợp. Việc tự đăng sản phẩm TikTok phụ thuộc vào quyền API được cấp ở mục trên.

## 7. Góp ý khi thử nghiệm

Khi gặp lỗi, vui lòng ghi lại **trang đang xem, thao tác đã thực hiện, mã đơn nếu có, thời điểm và ảnh chụp màn hình**. Không gửi mật khẩu, mã xác thực hoặc thông tin ngân hàng trong báo cáo lỗi.
