# Khả năng tích hợp TikTok Shop cho YM Jewelry

## 1. Kết luận

Các skill TikTok Shop đã cài có thể hỗ trợ đọc tài liệu API chính thức, lấy contract OpenAPI, kiểm tra permission, viết client API và tích hợp vào backend YM Jewelry.

Skill không tự động lấy được dữ liệu shop thật nếu chưa có OAuth và merchant authorization. Các thao tác đăng sản phẩm, đọc đơn hàng hoặc nhận webhook thật chỉ thực hiện được sau khi App TikTok Shop được cấp đúng quyền.

## 2. Những việc skill TikTok có thể hỗ trợ

- Tìm và đọc tài liệu API chính thức.
- Lấy schema OpenAPI của từng API.
- Xác định endpoint, HTTP method, tham số, kiểu dữ liệu và response.
- Kiểm tra phiên bản API hiện hành.
- Kiểm tra permission package cần thiết.
- Viết API client bằng Node.js.
- Xử lý merchant token, shop cipher và signing.
- Xử lý phân trang, timeout, retry và rate limit.
- Tích hợp Product API.
- Tích hợp Order API.
- Tích hợp Webhook.
- Đọc log API và log webhook để chẩn đoán lỗi.
- Chuẩn bị và kiểm thử trên TikTok Shop Sandbox.

## 3. Những việc cần TikTok cấp quyền

Các thao tác sau không thể thực hiện khi chỉ cài skill:

- Đọc dữ liệu shop thật.
- Đăng sản phẩm lên shop thật.
- Cập nhật giá, tồn kho hoặc nội dung sản phẩm trên shop thật.
- Đọc đơn hàng thật.
- Nhận trạng thái đơn hàng thật qua webhook.
- Xác định thông tin shop và merchant thật.
- Gọi API yêu cầu merchant token hoặc shop cipher.

Các thao tác này cần:

- TikTok Shop Partner App.
- App Key.
- App Secret được lưu trong cấu hình bảo mật.
- Merchant authorization.
- Shop ID hoặc shop cipher.
- Permission cho Product, Order và Webhook.

## 4. Trạng thái hiện tại

Toolkit đã được cài và hoạt động trên Codex.

Các skill đã cài bao gồm:

- `tts-open-toolkit`
- `tts-openapi-integration`
- `tts-webhook-integration`
- `tts-merchant-authorization`
- `tts-testing-tool`
- `tts-sandbox`
- `tts-log-diagnose`
- `tts-app-manage`
- `tts-app-create`
- `tts-app-release`

Trạng thái OAuth hiện tại:

```text
authenticated: false
```

Vì vậy hiện tại có thể chuẩn bị code, database, API client và Sandbox workflow. Chưa thể đọc dữ liệu TikTok Shop thật.

## 5. Các nhóm chức năng phù hợp với dự án

| Chức năng | Khả năng | Điều kiện |
|---|---|---|
| Đồng bộ sản phẩm | Có | Product API và permission sản phẩm |
| Đồng bộ đơn hàng | Có | Order API và permission đơn hàng |
| Nhận trạng thái đơn | Có | Webhook URL và event subscription |
| Cập nhật trạng thái giao hàng | Có thể | Phụ thuộc event TikTok cung cấp |
| Đồng bộ tồn kho | Có | API sản phẩm và quyền cập nhật tồn |
| Tạo nội dung tiếng Nhật bằng AI | Có | API AI riêng, không phụ thuộc TikTok |
| Đăng sản phẩm tự động | Có | Product API, merchant authorization |
| Voucher và freeship | Có thể | Phải kiểm tra permission và API khả dụng |
| Affiliate cho creator | Có thể | Phải kiểm tra API và quyền của App |
| Theo dõi vi phạm | Một phần | Phụ thuộc API, event và response mà TikTok cung cấp |

## 6. Kiến trúc đề xuất

```text
TikTok Shop
   │
   ├── Product API
   ├── Order API
   └── Webhook
          │
          ▼
TikTok Integration Module
          │
          ▼
YM Jewelry API
          │
          ├── MySQL
          ├── Admin Dashboard
          └── Website khách hàng
```

Module backend nên được tách riêng:

```text
apps/api/src/integrations/tiktok/
├── client.js
├── auth.js
├── signing.js
├── products.js
├── orders.js
├── webhooks.js
├── errors.js
└── index.js
```

## 7. Luồng merchant authorization

```text
Admin chọn kết nối TikTok Shop
→ Backend tạo authorization URL
→ Chủ shop xác nhận cấp quyền trên TikTok
→ TikTok gọi callback về YM Jewelry
→ Backend đổi authorization code lấy token
→ Lưu token trong vùng bảo mật
→ Lấy danh sách shop được cấp quyền
→ Lưu shop ID và shop cipher
→ Bắt đầu gọi API
```

Toolkit OAuth của Partner Center không thay thế merchant token của TikTok Shop. Hai loại authorization phải được lưu và quản lý riêng.

## 8. Luồng đồng bộ sản phẩm

```text
Admin tạo hoặc sửa sản phẩm trong YM Jewelry
→ Backend lưu sản phẩm nội bộ
→ Chọn “Chuẩn bị đăng TikTok”
→ Kiểm tra category và trường bắt buộc
→ Gửi Product API
→ Lưu TikTok product ID
→ Theo dõi trạng thái review
```

Database nên có bảng liên kết:

```text
marketplace_products
- id
- product_id
- marketplace
- marketplace_product_id
- shop_id
- status
- last_synced_at
- last_error
```

## 9. Luồng đồng bộ đơn hàng

```text
TikTok phát sinh đơn
→ Webhook hoặc job đồng bộ nhận dữ liệu
→ Kiểm tra idempotency
→ Tạo hoặc cập nhật đơn trong YM Jewelry
→ Gắn source_channel = TIKTOK
→ Không gộp logic thanh toán TikTok với Website
→ Hiển thị trong Dashboard TikTok riêng
```

Đơn TikTok cần giữ thông tin nguồn riêng để không trộn với đơn Website và đơn Offline.

## 10. Luồng webhook

Backend webhook phải thực hiện:

1. Giữ nguyên raw request body để xác thực chữ ký.
2. Kiểm tra chữ ký và thông tin App.
3. Kiểm tra schema payload.
4. Lưu event vào `webhook_events`.
5. Dùng event ID để chống xử lý trùng.
6. Trả ACK nhanh cho TikTok.
7. Xử lý nghiệp vụ ở worker hoặc hàng đợi.
8. Xử lý event đến sai thứ tự.
9. Ghi log lỗi và cho phép retry an toàn.

Các bảng nên bổ sung:

```text
webhook_events
- id
- marketplace
- event_id
- event_type
- payload_json
- signature_valid
- processing_status
- received_at
- processed_at
- error_message
```

## 11. Tích hợp AI tạo nội dung sản phẩm

Luồng đề xuất:

```text
Admin nhập thông số tiếng Việt và ảnh thật
→ Backend gửi dữ liệu cho AI API
→ AI tạo tiêu đề tiếng Nhật
→ AI tạo mô tả tiếng Nhật
→ AI tạo điểm nổi bật, từ khóa và hashtag
→ Admin xem bản xem trước
→ Admin chỉnh sửa và duyệt
→ Lưu bản đã duyệt
→ Dùng bản đã duyệt để đăng TikTok
```

Thông số tiếng Việt do Admin nhập là nguồn dữ liệu chính. AI chỉ diễn đạt lại cho tự nhiên và có thể dùng ảnh để mô tả kiểu dáng. AI không được tự thêm chất liệu, loại đá, kích cỡ, xuất xứ, công dụng hoặc chứng nhận chưa có trong database.

Các trường AI nên lưu:

```text
ai_product_generations
- id
- product_id
- input_json
- image_reference
- output_title_ja
- output_description_ja
- output_keywords_ja
- model_name
- status
- approved_by
- approved_at
- created_at
```

## 12. Quy tắc an toàn nội dung AI

Nội dung AI cần bảo đảm:

- Sản phẩm trong ảnh khớp sản phẩm bán thật.
- Không làm sai màu, kích cỡ, chất liệu hoặc số lượng.
- Không tự bịa công dụng hoặc tính năng.
- Không dùng thương hiệu hoặc logo không được phép.
- Không dùng hình ảnh gây hiểu nhầm về chất lượng.
- Nội dung AI được tạo hoặc chỉnh sửa đáng kể phải được công bố theo quy định áp dụng của TikTok.

Tài liệu tham khảo chính thức:

- [TikTok Shop AI Content Policy](https://seller.tiktokglobalshop.com/university/essay?knowledge_id=491489038501663)
- [TikTok for Developers](https://partner.tiktokshop.com/docv2)
- [TikTok Shop Developer Center](https://partner.tiktokshop.com/docv2/page/developer)

## 13. Quy trình kỹ thuật bắt buộc trước khi code live API

```text
Chọn nghiệp vụ
→ Discover capability
→ Đọc OpenAPI contract
→ Kiểm tra permission
→ Kiểm tra App và merchant authorization
→ Viết client
→ Test bằng Sandbox
→ Kiểm thử dữ liệu và lỗi
→ Mới bật shop thật
```

Không được đoán endpoint hoặc tự suy ra field khi tài liệu chưa xác nhận.

## 14. Thứ tự triển khai đề xuất

### Giai đoạn 1: Chuẩn bị nền tảng

- Chọn TikTok Shop App.
- Xác định market và shop.
- Cấu hình permission.
- Làm merchant authorization.
- Tạo bảng marketplace và webhook.

### Giai đoạn 2: Webhook và đơn hàng

- Tạo webhook receiver.
- Xác thực chữ ký.
- Lưu event và chống trùng.
- Đồng bộ đơn TikTok.
- Hiển thị Dashboard TikTok riêng.

### Giai đoạn 3: Sản phẩm và AI

- Tạo màn AI trong Admin.
- Nhập thông số tiếng Việt và ảnh thật.
- Gọi AI API.
- Duyệt nội dung tiếng Nhật.
- Lưu bản đã duyệt.

### Giai đoạn 4: Đăng sản phẩm

- Kiểm tra category TikTok.
- Map SKU và variant.
- Gửi Product API.
- Lưu product ID TikTok.
- Đồng bộ giá và tồn kho.

### Giai đoạn 5: Khuyến mãi và affiliate

- Kiểm tra API và permission thực tế.
- Thiết kế voucher/freeship.
- Thiết kế affiliate creator.
- Ghi log kết quả và lỗi.

## 15. Trạng thái và bước tiếp theo

Đã hoàn thành:

- Cài TTS Open Toolkit CLI.
- Cài các skill TikTok Shop vào Codex.
- Kiểm tra capability danh mục.
- Xác định có module cho OpenAPI, merchant authorization, webhook, sandbox và log.
- Xác định kiến trúc phù hợp với dự án YM Jewelry.

Chưa thực hiện:

- Đăng nhập Partner Center.
- Chọn App TikTok Shop.
- Cấp merchant authorization.
- Kiểm tra permission thực tế của shop.
- Gọi API shop thật.

Bước kế tiếp khi tiếp tục phần TikTok là xác thực Partner Center, chọn App và đọc contract OpenAPI cụ thể cho Product API, Order API và Webhook trước khi viết code live.
