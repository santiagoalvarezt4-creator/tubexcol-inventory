-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('BORRADOR', 'ENVIADA', 'APROBADA', 'RECHAZADA', 'CONVERTIDA');

-- CreateEnum
CREATE TYPE "QualityVerdict" AS ENUM ('APROBADO', 'CUARENTENA', 'RECHAZADO_SCRAP');

-- CreateEnum
CREATE TYPE "MaintenanceType" AS ENUM ('PREVENTIVO', 'CORRECTIVO', 'PARADA_TURNO');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('PROGRAMADO', 'COMPLETADO');

-- CreateEnum
CREATE TYPE "WorldOfficeDocType" AS ENUM ('COMPRA_MP', 'PRODUCCION', 'VENTA', 'DEVOLUCION');

-- CreateEnum
CREATE TYPE "WorldOfficeSyncStatus" AS ENUM ('PENDIENTE', 'SINCRONIZADO', 'ERROR');

-- CreateTable
CREATE TABLE "quotations" (
    "id" UUID NOT NULL,
    "quotation_code" VARCHAR(40) NOT NULL,
    "client_id" UUID NOT NULL,
    "valid_until" TIMESTAMPTZ(3),
    "status" "QuotationStatus" NOT NULL DEFAULT 'BORRADOR',
    "notes" TEXT,
    "converted_sale_order_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_items" (
    "id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_inspections" (
    "id" UUID NOT NULL,
    "inspection_code" VARCHAR(40) NOT NULL,
    "lot_id" UUID,
    "production_order_id" UUID,
    "outer_diameter_mm" DECIMAL(8,2) NOT NULL,
    "wall_thickness_mm" DECIMAL(8,2) NOT NULL,
    "weight_per_meter_kg" DECIMAL(8,3) NOT NULL,
    "pressure_test_passed" BOOLEAN NOT NULL,
    "verdict" "QualityVerdict" NOT NULL,
    "notes" TEXT,
    "inspector_id" UUID NOT NULL,
    "inspected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quality_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "machine_maintenance_logs" (
    "id" UUID NOT NULL,
    "machine_id" UUID NOT NULL,
    "type" "MaintenanceType" NOT NULL,
    "machine_hours" DECIMAL(10,1) NOT NULL,
    "description" TEXT NOT NULL,
    "technician_name" VARCHAR(120) NOT NULL,
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'PROGRAMADO',
    "scheduled_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "machine_maintenance_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "world_office_sync_records" (
    "id" UUID NOT NULL,
    "document_type" "WorldOfficeDocType" NOT NULL,
    "reference_code" VARCHAR(60) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WorldOfficeSyncStatus" NOT NULL DEFAULT 'PENDIENTE',
    "external_doc_number" VARCHAR(60),
    "error_message" TEXT,
    "synced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "world_office_sync_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quotations_quotation_code_key" ON "quotations"("quotation_code");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_converted_sale_order_id_key" ON "quotations"("converted_sale_order_id");

-- CreateIndex
CREATE INDEX "quotations_client_id_created_at_idx" ON "quotations"("client_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "quotations_status_created_at_idx" ON "quotations"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "quotations_created_by_id_idx" ON "quotations"("created_by_id");

-- CreateIndex
CREATE INDEX "quotation_items_item_id_idx" ON "quotation_items"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotation_items_quotation_id_item_id_key" ON "quotation_items"("quotation_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "quality_inspections_inspection_code_key" ON "quality_inspections"("inspection_code");

-- CreateIndex
CREATE INDEX "quality_inspections_lot_id_inspected_at_idx" ON "quality_inspections"("lot_id", "inspected_at" DESC);

-- CreateIndex
CREATE INDEX "quality_inspections_production_order_id_inspected_at_idx" ON "quality_inspections"("production_order_id", "inspected_at" DESC);

-- CreateIndex
CREATE INDEX "quality_inspections_verdict_inspected_at_idx" ON "quality_inspections"("verdict", "inspected_at" DESC);

-- CreateIndex
CREATE INDEX "quality_inspections_inspector_id_idx" ON "quality_inspections"("inspector_id");

-- CreateIndex
CREATE INDEX "machine_maintenance_logs_machine_id_scheduled_at_idx" ON "machine_maintenance_logs"("machine_id", "scheduled_at" DESC);

-- CreateIndex
CREATE INDEX "machine_maintenance_logs_status_scheduled_at_idx" ON "machine_maintenance_logs"("status", "scheduled_at" DESC);

-- CreateIndex
CREATE INDEX "machine_maintenance_logs_recorded_by_id_idx" ON "machine_maintenance_logs"("recorded_by_id");

-- CreateIndex
CREATE INDEX "world_office_sync_records_status_created_at_idx" ON "world_office_sync_records"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "world_office_sync_records_document_type_status_idx" ON "world_office_sync_records"("document_type", "status");

-- CreateIndex
CREATE INDEX "world_office_sync_records_reference_code_idx" ON "world_office_sync_records"("reference_code");

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "third_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_converted_sale_order_id_fkey" FOREIGN KEY ("converted_sale_order_id") REFERENCES "sale_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_inspections" ADD CONSTRAINT "quality_inspections_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "inventory_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_inspections" ADD CONSTRAINT "quality_inspections_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_inspections" ADD CONSTRAINT "quality_inspections_inspector_id_fkey" FOREIGN KEY ("inspector_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_maintenance_logs" ADD CONSTRAINT "machine_maintenance_logs_machine_id_fkey" FOREIGN KEY ("machine_id") REFERENCES "machines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_maintenance_logs" ADD CONSTRAINT "machine_maintenance_logs_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
