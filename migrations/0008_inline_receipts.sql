-- Inline receipt fallback for accounts without R2 enabled.
ALTER TABLE topup_requests ADD COLUMN receipt_blob BLOB;
ALTER TABLE topup_requests ADD COLUMN receipt_content_type TEXT;
