# Cloudflare Named Tunnel

1. Trong Cloudflare, thêm tên miền vào tài khoản nếu chưa có. Vào Networking → Tunnels → Create tunnel, đặt tên `ym-jewelry-test` và chọn Docker.
2. Lấy token của tunnel từ lệnh cài connector. Thêm `CLOUDFLARE_TUNNEL_TOKEN` vào `.env` ở thư mục gốc. Giữ token riêng tư.
3. Trong tunnel, thêm Published application với hostname ví dụ `test.ymjewelry.vn`, Service URL `http://web:4173`. Connector chạy trong cùng mạng Docker Compose.
4. Thêm `PUBLIC_WEB_ORIGIN=https://test.ymjewelry.vn` vào `.env`. Thêm địa chỉ này vào danh sách `FRONTEND_ORIGINS` và đặt `FRONTEND_URL` bằng địa chỉ này. Dùng hostname thực tế của bạn.
5. Từ thư mục gốc chạy lệnh dưới đây.

```powershell
docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml -f infra/docker-compose.tunnel.yml up -d
```

Kiểm tra trạng thái bằng cùng lệnh Compose với `ps`. Mở hostname HTTPS để thử đăng nhập và giỏ hàng. Máy, Docker và kết nối Internet phải hoạt động. Trang quản trị và MySQL không có route công khai. Dừng connector bằng `docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml -f infra/docker-compose.tunnel.yml stop cloudflared`.
