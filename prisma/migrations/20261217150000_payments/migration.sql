-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('DOWN_PAYMENT', 'FULL', 'BALANCE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('AWAITING_BUYER', 'APPROVED', 'SENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_PAYMENT';
ALTER TYPE "OrderStatus" ADD VALUE 'PRINTING';
ALTER TYPE "OrderStatus" ADD VALUE 'READY';

-- AlterTable
ALTER TABLE "machine_schedules" ADD COLUMN     "actual_end" TIMESTAMP(3),
ADD COLUMN     "actual_start" TIMESTAMP(3),
ADD COLUMN     "filament_id" UUID,
ADD COLUMN     "reserved_grams" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "completed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "quotations" ADD COLUMN     "final_filament_grams" DECIMAL(10,2),
ADD COLUMN     "final_price_idr" INTEGER,
ADD COLUMN     "final_print_minutes" INTEGER,
ADD COLUMN     "max_filament_grams" DECIMAL(10,2),
ADD COLUMN     "max_price_idr" INTEGER,
ADD COLUMN     "max_print_minutes" INTEGER,
ADD COLUMN     "price_ceiling_idr" INTEGER;

-- Penawaran lama mendapat cadangan 15% yang sama dengan hitungan server.
UPDATE "quotations" SET
  "max_filament_grams" = ROUND("filament_grams_total" * 1.15, 2),
  "max_print_minutes" = CEIL("print_minutes_total" * 1.15),
  "price_ceiling_idr" = CEIL("rounded_price_idr" * 1.15 / 500) * 500,
  "max_price_idr" = CEIL("rounded_price_idr" * 1.15 / 500) * 500;

ALTER TABLE "quotations"
  ALTER COLUMN "max_filament_grams" SET NOT NULL,
  ALTER COLUMN "max_print_minutes" SET NOT NULL,
  ALTER COLUMN "price_ceiling_idr" SET NOT NULL,
  ALTER COLUMN "max_price_idr" SET NOT NULL;

-- Harga hanya boleh turun dari batas yang dihitung server.
ALTER TABLE "quotations"
  ADD CONSTRAINT "price_never_above_ceiling"
  CHECK ("max_price_idr" <= "price_ceiling_idr" AND ("final_price_idr" IS NULL OR "final_price_idr" <= "max_price_idr"));

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount_idr" INTEGER NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "provider_order_id" VARCHAR(50) NOT NULL,
    "redirect_url" VARCHAR(500),
    "method" VARCHAR(50),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_idr" INTEGER NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'AWAITING_BUYER',
    "bank_name" VARCHAR(50),
    "account_no" VARCHAR(50),
    "holder_name" VARCHAR(100),
    "approved_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_order_id_key" ON "payments"("provider_order_id");

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_order_id_key" ON "refunds"("order_id");

-- AddForeignKey
ALTER TABLE "machine_schedules" ADD CONSTRAINT "machine_schedules_filament_id_fkey" FOREIGN KEY ("filament_id") REFERENCES "filaments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Satu tagihan terbuka per pesanan.
CREATE UNIQUE INDEX "one_open_payment_per_order" ON "payments" ("order_id") WHERE "status" = 'PENDING';
