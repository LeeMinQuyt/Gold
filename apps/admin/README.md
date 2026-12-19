# YM Jewelry Admin

Chạy `npm run docker:up` ở thư mục gốc, mở http://localhost:4174 và đăng nhập tài khoản quản trị đã tạo. Website khách ở http://localhost:4173.

- Dashboard Cửa hàng + Website, danh sách đơn, sản phẩm, tồn kho, khuyến mãi, khách hàng và nhân viên đều đọc từ MySQL. Dashboard TikTok để trống đến khi kết nối API.
- Đơn Website: `PENDING → CONFIRMED → SHIPPED → DELIVERED → COMPLETED`. Admin xác nhận đã tiếp nhận đơn độc lập với trạng thái thanh toán, sau đó bàn giao vận chuyển và ghi nhận đã giao. Khách đăng nhập hoặc vãng lai xác nhận đã nhận; nếu không, backend tự hoàn tất sau 1 giờ từ `delivered_at` (tác vụ kiểm tra mỗi phút).
- Đơn tại quầy dùng chung SKU và tồn kho. Tiền mặt do nhân viên xác nhận đã thu; chuyển khoản hiển thị QR TLV, số tiền và nội dung đơn, sau đó chờ dịch vụ đối soát trước khi giao hoặc hoàn tất. Quét QR không tự đổi trạng thái thanh toán.
- Khuyến mãi được lưu trong MySQL và chương trình Web đang hoạt động hiện trên trang khuyến mãi. Giảm giá tại checkout chưa được áp dụng.
- Số tiền Dashboard là giá trị đơn/tiền đã ghi nhận, chưa tính phí và thuế. Dữ liệu được đánh dấu `TEST` vẫn nằm trong số liệu khi kiểm thử.

Nạp đơn và khuyến mãi thử vào MySQL sau khi đã nạp sản phẩm:

```powershell
docker compose -p gold-fe --env-file .env -f infra/docker-compose.yml exec -T api npm run db:seed-admin-test
```

Lệnh nạp thử chạy lại không tạo trùng. Sau này dùng `npm run db:clean-test-data` trong container API để xóa sản phẩm/đơn đã đánh dấu thử. Kiểm thử: `npm run test:admin-products`, `npm run test:admin-data`, `npm run test:order-lifecycle`, `npm run test:checkout` trong container API.

