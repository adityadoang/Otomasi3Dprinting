-- Aman dijalankan pada database yang sudah memasang constraint ini secara manual.
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'no_overlapping_printer_slots') THEN
    ALTER TABLE "machine_schedules"
      ADD CONSTRAINT "no_overlapping_printer_slots"
      EXCLUDE USING gist (
        "printer_id" WITH =,
        tsrange("starts_at", "ends_at", '[)') WITH &&
      )
      WHERE ("status" <> 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_not_negative') THEN
    ALTER TABLE "filaments"
      ADD CONSTRAINT "stock_not_negative" CHECK ("stock_grams" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reserved_not_exceed_stock') THEN
    ALTER TABLE "filaments"
      ADD CONSTRAINT "reserved_not_exceed_stock" CHECK ("reserved_grams" <= "stock_grams");
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "one_active_quotation_per_order"
  ON "quotations" ("order_id")
  WHERE "status" IN ('PENDING_APPROVAL', 'APPROVED', 'SENT_READY');
