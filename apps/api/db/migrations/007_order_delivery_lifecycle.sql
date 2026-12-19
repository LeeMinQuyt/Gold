ALTER TABLE orders
  MODIFY status ENUM('PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN delivered_at DATETIME NULL AFTER inventory_reserved,
  ADD COLUMN completed_at DATETIME NULL AFTER delivered_at,
  ADD COLUMN completion_source ENUM('CUSTOMER', 'AUTO', 'STAFF') NULL AFTER completed_at,
  ADD KEY idx_orders_auto_completion (status, delivered_at);
