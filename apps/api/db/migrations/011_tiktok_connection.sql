CREATE TABLE IF NOT EXISTS tiktok_authorization_flows (
  state_hash CHAR(64) NOT NULL PRIMARY KEY,
  admin_user_id BIGINT UNSIGNED NOT NULL,
  app_key VARCHAR(80) NOT NULL,
  expires_at DATETIME NOT NULL,
  claimed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tiktok_flow_admin FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE,
  KEY idx_tiktok_flow_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tiktok_seller_connections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  app_key VARCHAR(80) NOT NULL,
  seller_open_id VARCHAR(160) NOT NULL,
  seller_name VARCHAR(200) NULL,
  seller_region VARCHAR(12) NULL,
  granted_scopes TEXT NULL,
  access_token_ciphertext TEXT NOT NULL,
  refresh_token_ciphertext TEXT NOT NULL,
  access_expires_at DATETIME NOT NULL,
  refresh_expires_at DATETIME NOT NULL,
  status ENUM('CONNECTED', 'PENDING_SHOP', 'NEEDS_REAUTH') NOT NULL DEFAULT 'PENDING_SHOP',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tiktok_seller_app_open (app_key, seller_open_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tiktok_shop_bindings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  connection_id BIGINT UNSIGNED NOT NULL,
  shop_id VARCHAR(80) NOT NULL,
  shop_code VARCHAR(80) NULL,
  shop_name VARCHAR(200) NOT NULL,
  region VARCHAR(12) NULL,
  shop_ciphertext TEXT NOT NULL,
  selected BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tiktok_shop_connection (connection_id, shop_id),
  CONSTRAINT fk_tiktok_shop_connection FOREIGN KEY (connection_id) REFERENCES tiktok_seller_connections(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tiktok_product_links (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  binding_id BIGINT UNSIGNED NOT NULL,
  external_product_id VARCHAR(80) NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  synced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tiktok_product_source (binding_id, external_product_id),
  UNIQUE KEY uq_tiktok_product_local (product_id),
  CONSTRAINT fk_tiktok_product_binding FOREIGN KEY (binding_id) REFERENCES tiktok_shop_bindings(id) ON DELETE CASCADE,
  CONSTRAINT fk_tiktok_product_local FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
