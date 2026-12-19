ALTER TABLE orders
  ADD COLUMN inventory_deducted BOOLEAN NOT NULL DEFAULT FALSE AFTER inventory_reserved;

UPDATE orders SET inventory_deducted = TRUE
WHERE payment_method IN ('COD', 'CASH')
   OR (payment_method = 'BANK_TRANSFER' AND status IN ('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED'));
