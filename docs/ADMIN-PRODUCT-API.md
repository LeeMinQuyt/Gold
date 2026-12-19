# Backend quản lý sản phẩm

Backend và trang Admin đã nối API cho đăng nhập và CRUD sản phẩm. Các màn đơn hàng, khuyến mãi, khách hàng và nhân viên trên Admin vẫn là bản xem trước FE.

## Tài khoản quản trị

Tạo tài khoản OWNER một lần sau khi database đã migrate. Không lưu mật khẩu trong repository hoặc `.env` dùng chung:

```powershell
$env:ADMIN_EMAIL='owner@example.com'
$env:ADMIN_NAME='Chủ cửa hàng'
$env:ADMIN_PASSWORD='mật-khẩu-riêng-tối-thiểu-12-ký-tự'
docker compose --env-file .env -f infra/docker-compose.yml exec -T -e ADMIN_EMAIL -e ADMIN_NAME -e ADMIN_PASSWORD api npm run admin:create
```

API đặt cookie `HttpOnly` cho phiên quản trị 12 giờ. Chỉ `OWNER` và `ADMIN` được thay đổi sản phẩm; `STAFF` chỉ được xem. Các yêu cầu thay đổi phải có `Origin` thuộc `ADMIN_FRONTEND_ORIGINS`.

## Endpoint

| Method | Đường dẫn | Chức năng |
| --- | --- | --- |
| POST | `/api/admin/login` | Đăng nhập bằng `email`, `password` |
| GET | `/api/admin/me` | Lấy phiên quản trị |
| POST | `/api/admin/logout` | Đăng xuất |
| GET | `/api/admin/products?q=&status=` | Danh sách, tìm theo tên/SKU, lọc trạng thái; tối đa 200 sản phẩm |
| GET | `/api/admin/products/:id` | Chi tiết gồm biến thể mặc định, ảnh, thông số và danh mục |
| POST | `/api/admin/products` | Tạo sản phẩm |
| PUT | `/api/admin/products/:id` | Cập nhật sản phẩm |
| DELETE | `/api/admin/products/:id` | Lưu trữ sản phẩm (xóa mềm) |

Mẫu body cho POST/PUT:

```json
{
  "name": "Nhẫn bạc Aurora",
  "slug": "nhan-bac-aurora",
  "sku": "YM-NHAN-001",
  "categoryId": 3,
  "price": 890000,
  "stockQuantity": 8,
  "status": "ACTIVE",
  "material": "Bạc 925",
  "description": "Mô tả sản phẩm",
  "variantName": "Mặc định",
  "images": [{ "url": "https://example.com/nhan.jpg", "alt": "Nhẫn bạc Aurora" }],
  "specifications": [{ "label": "Kích cỡ", "value": "6, 7, 8, 9" }]
}
```

`status` nhận `DRAFT`, `ACTIVE`, `ARCHIVED`. Chỉ `ACTIVE` xuất hiện trong catalog khách. SKU không đổi sau khi tạo. `stockQuantity` không được thấp hơn lượng đang giữ. DELETE chuyển sang `ARCHIVED` để giữ quan hệ với giỏ và đơn; có thể khôi phục bằng PUT với `status: "ACTIVE"`. Phiên bản này quản lý một biến thể mặc định mỗi sản phẩm và nhận URL ảnh; tải ảnh lên máy chủ và thao tác nhiều biến thể sẽ làm sau.

## Kiểm thử

```powershell
docker compose --env-file .env -f infra/docker-compose.yml exec -T api npm run test:admin-products
```

Bài test tạo dữ liệu tạm, kiểm tra lần lượt đăng nhập, thêm, xem danh sách/chi tiết, sửa, lưu trữ, quyền truy cập, dữ liệu trùng/sai, tồn đang giữ và xóa dữ liệu tạm sau khi chạy.
