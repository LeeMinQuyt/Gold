ALTER TABLE orders
  ADD COLUMN inventory_reserved BOOLEAN NOT NULL DEFAULT FALSE AFTER payment_expires_at,
  ADD KEY idx_orders_inventory_reservation_expiry (inventory_reserved, payment_expires_at);
