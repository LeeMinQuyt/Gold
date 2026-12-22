# Kết nối TikTok Shop

## Trạng thái

- App Key và Service ID của YM Jewelry Management đã có trong `.env.example`.
- Product Basic đã được bật ở Partner Center, nhưng chủ shop vẫn phải cấp quyền cho app bằng tài khoản Seller Center sở hữu shop.
- Redirect URL hiện được cấu hình là `http://localhost:3000/api/integrations/tiktok/callback`.
- API nhận callback, đổi token, lưu token có mã hóa, đọc shop được cấp quyền và đồng bộ sản phẩm đã được viết. Chưa có xác nhận bằng shop thật.
- Nếu tài khoản Seller Center đang đăng nhập không có shop, hãy đăng xuất tài khoản đó rồi đăng nhập tài khoản sở hữu shop. Email Partner Center và Seller Center có thể khác nhau.

## Cấu hình riêng trên máy chủ

`TTS_APP_SECRET` phải được nhập vào `.env` riêng tư hoặc secret manager. Không gửi secret qua chat, không commit lên Git. `TTS_TOKEN_ENCRYPTION_KEY` là 32 byte mã hóa dạng 64 ký tự hex; giữ khóa này ổn định và sao lưu, vì mất khóa sẽ không giải mã được token đã lưu.

CLI `tts_open_toolkit app detail --service-id 7721682810830767924 --env-file .env --yes` có thể xuất App Secret vào `.env` mà không in secret cho agent khi phiên Toolkit được xác thực. Lần chạy hiện tại thất bại vì CLI không lấy được Secret; cần kết nối lại phiên Toolkit hoặc cấu hình secret qua phương thức an toàn khác.

## Luồng sử dụng

1. Mở Dashboard TikTok trong trang quản trị, chọn **Kết nối TikTok Shop**.
2. Chủ shop đăng nhập đúng tài khoản Seller Center và tự xác nhận cấp quyền.
3. Quay lại Dashboard TikTok, chọn shop cần đồng bộ, rồi nhấn **Đồng bộ sản phẩm**.
4. Sản phẩm hiện trên website với tồn kho website bằng 0. Quản trị viên kiểm tra ảnh, giá, danh mục và nhập tồn kho website trước khi cho đặt mua.

Nếu danh sách shop không đọc được sau khi cấp quyền, kiểm tra quyền **Shop Authorized Information** trong Partner Center và cấp quyền lại. Quyền Product Basic cho phép đọc sản phẩm nhưng không thay thế quyền đọc danh sách shop.

Việc đồng bộ hiện đọc tối đa 10 trang, mỗi trang 20 sản phẩm một lần. Chưa có đồng bộ đơn hàng hoặc tồn kho hai chiều với TikTok.
