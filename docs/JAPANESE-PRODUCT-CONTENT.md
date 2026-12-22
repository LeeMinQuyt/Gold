# Nội dung sản phẩm tiếng Nhật

## Luồng vận hành

1. Nhân viên tạo hoặc chỉnh sửa sản phẩm tiếng Việt trong Admin và chọn **Đang bán**.
2. Backend lưu sản phẩm và tạo việc dịch trong `product_japanese_content`. Việc dịch chỉ được tạo lại khi tên, mô tả, chất liệu hoặc thông số thay đổi.
3. Worker đọc việc chờ, gửi dữ liệu sản phẩm tiếng Việt tới Gemini API (hoặc OpenAI nếu đổi nhà cung cấp), nhận tên, mô tả và thông số bằng tiếng Nhật rồi lưu vào MySQL.
4. Admin mở **Nội dung tiếng Nhật** để xem bản gốc và bản dịch cạnh nhau, sửa câu chữ hoặc bấm **Tạo lại bằng AI**. Ảnh, SKU và giá được lấy trực tiếp từ sản phẩm gốc.

Bản tiếng Nhật hiện chỉ nằm trong Admin, chưa tự đăng lên TikTok Shop hoặc thay đổi trang sản phẩm tiếng Việt. Nếu AI lỗi, sản phẩm tiếng Việt vẫn được lưu và bán bình thường; trang tiếng Nhật hiện trạng thái lỗi để thử lại.
Khi đã xử lý nguyên nhân lỗi, có thể dùng **Thử lại các mục lỗi** để xếp lại tất cả sản phẩm lỗi một lần.

## Cấu hình

Để thử miễn phí, tạo Gemini API key trong Google AI Studio rồi đặt vào `GEMINI_API_KEY` trong file `.env` tại gốc dự án. Nhà cung cấp mặc định là `JAPANESE_AI_PROVIDER=gemini`, model mặc định `gemini-3.5-flash-lite`. Không đưa key vào frontend hoặc Git.

Nếu sau này muốn quay lại OpenAI, đổi `JAPANESE_AI_PROVIDER=openai`, dùng `OPENAI_API_KEY` và `OPENAI_JAPANESE_MODEL`.

Sau đó chạy `docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml up -d --build api`. Migration `012_japanese_product_content.sql` sẽ tạo bảng và đưa sản phẩm đang bán hiện có vào hàng chờ. Khi chưa có key, worker tạm dừng. Các mục trước đây lỗi vì OpenAI hết credit có thể xếp lại bằng nút **Thử lại các mục lỗi** sau khi thêm Gemini key.

Nội dung gửi tới AI gồm tên, mô tả, chất liệu và thông số sản phẩm. Cần kiểm tra bản dịch trước khi sử dụng bên ngoài vì AI có thể diễn đạt chưa đúng thuật ngữ trang sức.
