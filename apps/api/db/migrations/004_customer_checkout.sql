ALTER TABLE product_variants
  ADD COLUMN reserved_quantity INT UNSIGNED NOT NULL DEFAULT 0 AFTER stock_quantity,
  ADD CONSTRAINT chk_product_variant_reserved CHECK (reserved_quantity <= stock_quantity);

ALTER TABLE orders
  ADD COLUMN idempotency_key CHAR(36) NULL AFTER order_code,
  ADD COLUMN payment_expires_at DATETIME NULL AFTER payment_status,
  ADD UNIQUE KEY uq_orders_idempotency_key (idempotency_key),
  ADD KEY idx_orders_payment_expiry (payment_status, payment_expires_at);
