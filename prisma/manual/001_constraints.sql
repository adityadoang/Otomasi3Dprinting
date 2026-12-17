CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE machine_schedules
ADD CONSTRAINT no_overlapping_printer_slots
EXCLUDE USING gist (
  printer_id WITH =,
  tsrange(starts_at, ends_at, '[)') WITH &&
)
WHERE (status <> 'CANCELLED');

CREATE UNIQUE INDEX one_active_quotation_per_order
ON quotations (order_id)
WHERE status IN ('PENDING_APPROVAL', 'APPROVED', 'SENT_READY');

ALTER TABLE filaments
ADD CONSTRAINT stock_not_negative CHECK (stock_grams >= 0),
ADD CONSTRAINT reserved_not_exceed_stock CHECK (reserved_grams <= stock_grams);
