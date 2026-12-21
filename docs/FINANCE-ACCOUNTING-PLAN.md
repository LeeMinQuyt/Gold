# Phương án tài chính và kế toán YM Jewelry

## Mục tiêu và hiện trạng

Liên kết đơn hàng, tiền thực thu chi, công nợ, hóa đơn, kho, sổ kế toán và báo cáo kỳ. Hệ thống hiện có đơn hàng, chi tiết đơn, trạng thái thanh toán, lịch sử và tồn kho. Dashboard đang cộng giá trị đơn có trạng thái PAID, chưa có sổ giao dịch chứng minh tiền thực về.

## Luồng nghiệp vụ

```text
Đơn hàng → Bàn giao hàng → Xem xét ghi nhận doanh thu và giá vốn
        → Giao dịch tiền → Phân bổ → Đối soát → Sổ quỹ/ngân hàng
        → Nghĩa vụ hóa đơn → Phát hành → Theo dõi truyền dữ liệu
                                 ↓
               Chốt ngày → Chốt kỳ → Báo cáo kế toán, thuế
```

Lưu riêng ngày đặt, bàn giao, nhận tiền, lập hóa đơn và ghi sổ. COD giao thành công có thể còn chờ đơn vị vận chuyển trả tiền. Tiền đặt cọc và tiền chuyển nội bộ không tự tạo doanh thu.

## Backend

| Module | Chức năng |
|---|---|
| Money | Thu chi, quỹ tiền mặt, ngân hàng, chuyển nội bộ |
| Reconciliation | Ghép sao kê, COD, kiểm kê quỹ, xử lý chênh lệch |
| Receivables | Công nợ khách và đối tác, phân bổ thanh toán nhiều lần |
| Invoices | Theo dõi thời điểm lập, phát hành, truyền dữ liệu, điều chỉnh và thay thế |
| Accounting | Giá vốn, chi phí, chứng từ và bút toán Nợ/Có |
| Closing | Chốt ngày, khóa kỳ, mở lại có phê duyệt |
| Reports | Báo cáo theo kỳ, truy ngược chứng từ và xuất dữ liệu |

### Dữ liệu đề xuất

Giữ `orders`, `order_items`, `payments` và sổ kho hiện tại. Bổ sung `financial_accounts`, `money_transactions`, `payment_allocations`, `receivables`, `bank_imports`, `reconciliation_matches`, `cash_counts`, `expenses`, `cost_layers`, `invoice_obligations`, `einvoices`, `einvoice_events`, `journal_entries`, `journal_lines`, `daily_closings`, `accounting_periods` và `audit_events`.

Giao dịch lưu mã nguồn duy nhất, tài khoản, số tiền VND nguyên, thời điểm phát sinh, thời điểm nhận, chứng từ và người xác nhận. Phân bổ liên kết giao dịch với đơn hoặc công nợ. Chứng từ ghi sổ phải cân Nợ/Có. Khóa bản ghi khi phân bổ và ghi sổ, kiểm tra khóa kỳ và chống xử lý trùng trong transaction.

### Ngoại lệ

- Chuyển thiếu giữ phần phải thu. Chuyển thừa ghi khoản chờ hoàn hoặc phân bổ có xác nhận.
- Tiền không xác định đưa vào hàng chờ. Tiền đến sau hủy cần xử lý hoàn hoặc đối soát.
- Hoàn tiền tạo giao dịch chi và chứng từ điều chỉnh liên kết giao dịch gốc.
- Chuyển nội bộ tạo hai dòng liên kết, không phát sinh doanh thu.
- Webhook lặp trả kết quả cũ theo mã giao dịch duy nhất. Tiền sàn về tách phí và số tiền ròng.
- Dữ liệu đã chốt chỉ điều chỉnh qua chứng từ và nhật ký, có quyền mở lại và lý do.

### Trạng thái đề xuất

- Đối soát từ chưa ghép, đề xuất, xác nhận đến cần xử lý.
- Hóa đơn từ cần kiểm tra, sẵn sàng, gửi, phát hành đến giao khách. Lỗi, điều chỉnh và thay thế có lịch sử riêng.
- Chốt ngày từ mở, chuẩn bị, kiểm tra đến đóng. Mở lại cần người duyệt và lý do.

## Frontend Admin

Menu Tài chính gồm Tổng quan, Thu chi, Đối soát, Công nợ, Sổ quỹ, Ngân hàng, Hóa đơn, Giá vốn và chi phí, Chốt ngày, Báo cáo.

Tổng quan hiển thị tiền thực thu, thực chi, còn phải thu, tiền chưa xác định và doanh thu đã ghi nhận. Mỗi chỉ số mở danh sách chứng từ tạo số liệu. Giữ hai màn Cửa hàng + Website và TikTok Shop riêng. Dữ liệu TEST được lọc khỏi báo cáo chính thức.

Màn đối soát hiển thị sao kê cạnh đơn cần ghép, số chênh lệch và lịch sử. Màn chốt ngày hiển thị tổng thu chi, kiểm kê quỹ, công nợ, hóa đơn còn thiếu và các ngoại lệ. Màn báo cáo có bộ lọc ngày, tuần, tháng, quý, năm và trạng thái chốt.

## Phân quyền và kiểm soát

Nhân viên ghi nhận bán hàng và kiểm kê theo phạm vi được cấp. Kế toán đối soát, lập chứng từ và chuẩn bị chốt. Quản lý duyệt chốt và hoàn tiền. Chủ cửa hàng quản lý quyền và phê duyệt mở kỳ. Tách quyền theo hành động, lưu người thực hiện và thời điểm. Hạn chế người lập tự duyệt chứng từ quan trọng.

## Nhịp vận hành

| Kỳ | Công việc |
|---|---|
| Ngày | Đối soát, kiểm quỹ, kiểm tra hóa đơn, chốt ngày nội bộ |
| Tuần | Xử lý công nợ và khoản treo |
| Tháng | Đối chiếu ngân hàng, kho, chi phí, giá vốn và khóa kỳ |
| Quý, năm | Chuẩn bị báo cáo và kê khai theo nghĩa vụ thực tế |

## Căn cứ và quyết định cần xác nhận

- [Luật Kế toán 2015](https://vanban.chinhphu.vn/?docid=183198&lang=vi&pageid=27160)
- [Nghị định 254/2026/NĐ-CP về hóa đơn điện tử](https://congbao.chinhphu.vn/van-ban/nghi-dinh-so-254-2026-nd-cp-469957/66826.htm), hiệu lực 01/07/2026.
- [Bộ Tài chính giới thiệu Thông tư 99/2025/TT-BTC](https://www.mof.gov.vn/tin-tuc-tai-chinh/tin-chinh-sach-tai-chinh/quy-dinh-moi-ve-che-do-ke-toan-doanh-nghiep), hiệu lực từ 01/01/2026 cho năm tài chính bắt đầu từ thời điểm này.

Kế toán YM xác nhận chế độ kế toán áp dụng, phương pháp GTGT, đặc điểm hàng bạc và đá, thuế suất từng mặt hàng, phương pháp giá vốn, nhà cung cấp hóa đơn và thời điểm lập theo từng nghiệp vụ. Đối chiếu Điều 9 Nghị định 254 và văn bản hướng dẫn trước khi bật phát hành tự động. Chốt ngày là quy trình quản trị nội bộ. Kỳ kê khai theo hồ sơ nghĩa vụ thuế thực tế.

## Lộ trình

1. Giao dịch tiền, phân bổ, công nợ và đối soát. Đổi chỉ số Dashboard sang dữ liệu có chứng từ.
2. Kiểm kê quỹ và chốt ngày, lưu bản tổng hợp và lịch sử mở lại.
3. Hóa đơn điện tử qua nhà cung cấp đã chọn, theo dõi lỗi và điều chỉnh.
4. Giá vốn, chi phí, bút toán và khóa kỳ kế toán.
5. Báo cáo kỳ, đối chiếu số đầu kỳ và kiểm tra số liệu trước khi sử dụng cho kê khai.
6. Kết nối ngân hàng, Viettel Post và TikTok theo từng nguồn, kiểm thử gửi lặp và giao dịch đến muộn.

Kiểm thử chuyển thiếu/thừa, nhiều lần thanh toán, hoàn một phần, COD chưa về, chuyển nội bộ, trùng webhook và sửa sau chốt. Đối chiếu tổng tiền, công nợ, kho và bút toán trước khi triển khai thực tế.
