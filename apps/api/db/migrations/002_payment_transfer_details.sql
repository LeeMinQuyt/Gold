ALTER TABLE payments
  MODIFY transfer_content VARCHAR(160) NULL;

ALTER TABLE store_bank_accounts
  ADD UNIQUE KEY uq_store_bank_accounts_identity (bank_bin, account_number);
