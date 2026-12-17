-- CreateEnum
CREATE TYPE "PrinterStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'OFFLINE');

-- CreateEnum
CREATE TYPE "MaterialCode" AS ENUM ('PLA', 'PETG', 'ABS', 'RESIN_STD');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'PROCESSING', 'AWAITING_APPROVAL', 'CONFIRMED', 'COMPLETED', 'NEEDS_REVISION', 'CANCELLED');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'SENT_READY', 'REJECTED');

-- CreateEnum
CREATE TYPE "AgentRunStatus" AS ENUM ('RUNNING', 'AWAITING_APPROVAL', 'COMPLETED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "LogStepType" AS ENUM ('THOUGHT', 'TOOL_CALL', 'TOOL_RESULT', 'ERROR', 'CHECKPOINT');

-- CreateEnum
CREATE TYPE "ScheduleStatus" AS ENUM ('RESERVED', 'PRINTING', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PostProcessing" AS ENUM ('NONE', 'BASIC_SANDING', 'PAINTING', 'ASSEMBLY');

-- CreateTable
CREATE TABLE "printers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "brand" VARCHAR(50) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "status" "PrinterStatus" NOT NULL DEFAULT 'ACTIVE',
    "supported_materials" "MaterialCode"[],
    "power_watt" INTEGER NOT NULL DEFAULT 150,
    "build_volume_mm" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "printers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "filaments" (
    "id" UUID NOT NULL,
    "material_code" "MaterialCode" NOT NULL,
    "brand" VARCHAR(50) NOT NULL,
    "color_name" VARCHAR(50) NOT NULL,
    "color_hex" VARCHAR(7) NOT NULL,
    "stock_grams" DECIMAL(10,2) NOT NULL,
    "reserved_grams" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "price_per_spool_idr" INTEGER NOT NULL,
    "spool_weight_grams" INTEGER NOT NULL DEFAULT 1000,
    "density_g_cm3" DECIMAL(5,3) NOT NULL,
    "time_factor_min_per_gram" DECIMAL(6,3) NOT NULL,
    "setup_overhead_min" INTEGER NOT NULL DEFAULT 10,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "filaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" VARCHAR(100) NOT NULL,
    "value" VARCHAR(255) NOT NULL,
    "description" VARCHAR(255),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "contact" VARCHAR(100) NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_files" (
    "id" UUID NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "storage_path" VARCHAR(500) NOT NULL,
    "file_format" VARCHAR(20) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "geometry_metadata" JSONB,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "model_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_code" VARCHAR(20) NOT NULL,
    "customer_id" UUID NOT NULL,
    "model_file_id" UUID,
    "material_code" "MaterialCode" NOT NULL,
    "color_name" VARCHAR(50) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "post_processing" "PostProcessing" NOT NULL DEFAULT 'NONE',
    "deadline" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "status" "OrderStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "AgentRunStatus" NOT NULL DEFAULT 'RUNNING',
    "checkpoint_state" JSONB,
    "failure_reason" VARCHAR(255),
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "model_name" VARCHAR(50) NOT NULL,
    "total_tokens" INTEGER,

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotations" (
    "id" UUID NOT NULL,
    "quotation_code" VARCHAR(20) NOT NULL,
    "order_id" UUID NOT NULL,
    "agent_run_id" UUID NOT NULL,
    "printer_id" UUID,
    "status" "QuotationStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "material_code" "MaterialCode" NOT NULL,
    "color_name" VARCHAR(50) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "filament_grams_total" DECIMAL(10,2) NOT NULL,
    "print_minutes_total" INTEGER NOT NULL,
    "proposed_start" TIMESTAMP(3),
    "proposed_end" TIMESTAMP(3),
    "hpp_idr" INTEGER NOT NULL,
    "rounded_price_idr" INTEGER NOT NULL,
    "margin_percent" DECIMAL(5,2) NOT NULL,
    "reasoning_summary" TEXT NOT NULL,
    "reject_reason" VARCHAR(500),
    "approved_by" VARCHAR(100),
    "approved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "machine_schedules" (
    "id" UUID NOT NULL,
    "printer_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "status" "ScheduleStatus" NOT NULL DEFAULT 'RESERVED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "machine_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_execution_logs" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "step_index" INTEGER NOT NULL,
    "step_type" "LogStepType" NOT NULL,
    "content" TEXT NOT NULL,
    "tool_name" VARCHAR(100),
    "tool_input" JSONB,
    "tool_output" JSONB,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_execution_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "filaments_material_code_color_name_brand_key" ON "filaments"("material_code", "color_name", "brand");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_code_key" ON "orders"("order_code");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE INDEX "agent_runs_order_id_idx" ON "agent_runs"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_quotation_code_key" ON "quotations"("quotation_code");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_agent_run_id_key" ON "quotations"("agent_run_id");

-- CreateIndex
CREATE INDEX "quotations_status_idx" ON "quotations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "machine_schedules_quotation_id_key" ON "machine_schedules"("quotation_id");

-- CreateIndex
CREATE INDEX "machine_schedules_printer_id_starts_at_idx" ON "machine_schedules"("printer_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_execution_logs_run_id_step_index_key" ON "agent_execution_logs"("run_id", "step_index");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_model_file_id_fkey" FOREIGN KEY ("model_file_id") REFERENCES "model_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_agent_run_id_fkey" FOREIGN KEY ("agent_run_id") REFERENCES "agent_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_printer_id_fkey" FOREIGN KEY ("printer_id") REFERENCES "printers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_schedules" ADD CONSTRAINT "machine_schedules_printer_id_fkey" FOREIGN KEY ("printer_id") REFERENCES "printers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_schedules" ADD CONSTRAINT "machine_schedules_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_schedules" ADD CONSTRAINT "machine_schedules_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_execution_logs" ADD CONSTRAINT "agent_execution_logs_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "agent_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
