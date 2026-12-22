ALTER TABLE order_status_history
  ADD COLUMN actor_name_snapshot VARCHAR(160) NULL AFTER changed_by_admin_id,
  ADD COLUMN actor_role_snapshot ENUM('OWNER', 'ADMIN', 'STAFF') NULL AFTER actor_name_snapshot;

UPDATE order_status_history h
JOIN admin_users a ON a.id = h.changed_by_admin_id
SET h.actor_name_snapshot = a.full_name,
    h.actor_role_snapshot = a.role
WHERE h.actor_name_snapshot IS NULL;
