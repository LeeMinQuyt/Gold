CREATE TABLE IF NOT EXISTS product_japanese_content (
  product_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  source_hash CHAR(64) NOT NULL,
  status ENUM('PENDING','PROCESSING','READY','ERROR') NOT NULL DEFAULT 'PENDING',
  title_ja VARCHAR(180) NULL,
  description_ja TEXT NULL,
  specifications_ja JSON NULL,
  error_message VARCHAR(500) NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_japanese_content_queue (status, requested_at),
  CONSTRAINT fk_japanese_content_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO product_japanese_content (product_id, source_hash, status)
SELECT id, SHA2(CONCAT(id, ':initial-japanese-content'), 256), 'PENDING'
FROM products WHERE status = 'ACTIVE';
