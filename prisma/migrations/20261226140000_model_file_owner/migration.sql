ALTER TABLE "model_files" ADD COLUMN "uploaded_by_id" UUID;

-- File lama dimiliki akun pembeli yang memakainya di pesanan.
UPDATE "model_files" AS f SET "uploaded_by_id" = owner."user_id"
FROM (
  SELECT DISTINCT ON (o."model_file_id") o."model_file_id", u."id" AS "user_id"
  FROM "orders" o
  JOIN "users" u ON u."customer_id" = o."customer_id"
  WHERE o."model_file_id" IS NOT NULL
  ORDER BY o."model_file_id", o."created_at"
) AS owner
WHERE f."id" = owner."model_file_id";

CREATE INDEX "model_files_uploaded_by_id_idx" ON "model_files"("uploaded_by_id");
CREATE INDEX "model_files_storage_path_idx" ON "model_files"("storage_path");

ALTER TABLE "model_files" ADD CONSTRAINT "model_files_uploaded_by_id_fkey"
  FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
