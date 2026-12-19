ALTER TABLE orders
  ADD COLUMN is_test BOOLEAN NOT NULL DEFAULT FALSE AFTER source_channel,
  ADD KEY idx_orders_test_created (is_test, created_at);

ALTER TABLE promotions
  ADD COLUMN description TEXT NULL AFTER name,
  ADD COLUMN channel ENUM('WEB', 'STORE', 'BOTH') NOT NULL DEFAULT 'BOTH' AFTER discount_value,
  ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

CREATE TABLE IF NOT EXISTS inventory_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  variant_id BIGINT UNSIGNED NOT NULL,
  changed_by_admin_id BIGINT UNSIGNED NULL,
  quantity_delta INT NOT NULL,
  reason VARCHAR(255) NOT NULL,
  stock_after INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inventory_movements_variant_created (variant_id, created_at),
  CONSTRAINT fk_inventory_movements_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT,
  CONSTRAINT fk_inventory_movements_admin FOREIGN KEY (changed_by_admin_id) REFERENCES admin_users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
