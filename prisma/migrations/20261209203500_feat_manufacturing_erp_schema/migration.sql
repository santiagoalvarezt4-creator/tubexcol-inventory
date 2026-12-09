-- =============================================================================
-- Tubexcol — Evolución a ERP de Manufactura, Trazabilidad por Lotes y Kardex
-- Migración versionada sin pérdida de datos + restricciones CHECK + trigger Kardex
-- =============================================================================

-- 1. Nuevos Enums de Manufactura, Lotes, Recepciones, Reservas y Ventas
CREATE TYPE "ItemType" AS ENUM ('MATERIA_PRIMA', 'INSUMO_CONSUMIBLE', 'COMPUESTO', 'SEMI_ELABORADO', 'PRODUCTO_TERMINADO', 'SCRAP');

CREATE TYPE "ReceiptStatus" AS ENUM ('PENDIENTE_LOGISTICA', 'PENDIENTE_CONTABILIDAD', 'APROBADO_ALMACEN', 'RECHAZADO');

CREATE TYPE "ProductionOrderStatus" AS ENUM ('PROGRAMADA', 'EN_PROCESO', 'FINALIZADA', 'CANCELADA');

CREATE TYPE "LotStatus" AS ENUM ('EN_PRODUCCION', 'EN_ALMACEN', 'EN_TRANSPORTE', 'DEFECTUOSO_REPROCESO', 'DESPACHADO');

CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVA_BLOQUEADA', 'DESPACHADA', 'CANCELADA');

CREATE TYPE "SaleOrderStatus" AS ENUM ('PENDIENTE_PRODUCCION', 'LISTO_ALMACEN', 'EN_TRANSPORTE', 'ENTREGADO', 'DEVOLUCION_PARCIAL', 'DEVOLUCION_TOTAL');

-- 2. Ampliar Enum Role con los nuevos perfiles operativos de planta
ALTER TYPE "Role" ADD VALUE 'LOGISTICA';
ALTER TYPE "Role" ADD VALUE 'CONTABILIDAD';
ALTER TYPE "Role" ADD VALUE 'PRODUCCION';

-- 3. Evolución de UnitType y migración de products -> items sin pérdida de datos
CREATE TYPE "UnitType_new" AS ENUM ('KG', 'UNIDAD', 'METRO_LINEAL', 'PIEZA', 'GALON');

CREATE TABLE "items" (
    "id" UUID NOT NULL,
    "sku" VARCHAR(50) NOT NULL,
    "barcode" VARCHAR(64) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "item_type" "ItemType" NOT NULL,
    "is_custom_tube" BOOLEAN NOT NULL DEFAULT false,
    "category_id" UUID NOT NULL,
    "unit_type" "UnitType_new" NOT NULL,
    "diameter" VARCHAR(30),
    "length_meters" DECIMAL(8,2),
    "current_stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "reserved_stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "min_stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

INSERT INTO "items" (
    "id",
    "sku",
    "barcode",
    "name",
    "description",
    "item_type",
    "is_custom_tube",
    "category_id",
    "unit_type",
    "diameter",
    "length_meters",
    "current_stock",
    "reserved_stock",
    "min_stock",
    "unit_cost",
    "active",
    "created_at",
    "updated_at"
)
SELECT
    p."id",
    p."sku",
    'TBX-' || p."sku",
    p."name",
    p."description",
    CASE
        WHEN p."unit_type"::text = 'GALON' THEN 'INSUMO_CONSUMIBLE'::"ItemType"
        ELSE 'PRODUCTO_TERMINADO'::"ItemType"
    END,
    false,
    p."category_id",
    CASE
        WHEN p."unit_type"::text = 'UNIDAD_6M' THEN 'UNIDAD'::"UnitType_new"
        ELSE p."unit_type"::text::"UnitType_new"
    END,
    p."diameter",
    CASE
        WHEN p."unit_type"::text = 'UNIDAD_6M' THEN 6.00::DECIMAL(8,2)
        ELSE NULL
    END,
    p."current_stock"::DECIMAL(12,3),
    0::DECIMAL(12,3),
    p."min_stock"::DECIMAL(12,3),
    p."unit_cost",
    p."active",
    p."created_at",
    p."updated_at"
FROM "products" p;

ALTER TABLE "inventory_movements" DROP CONSTRAINT "inventory_movements_product_id_fkey";
ALTER TABLE "products" DROP CONSTRAINT "products_category_id_fkey";
DROP TABLE "products";

DROP TYPE "public"."UnitType";
ALTER TYPE "UnitType_new" RENAME TO "UnitType";

-- 4. Evolución de MovementType y tabla inventory_movements preservando historial
CREATE TYPE "MovementType_new" AS ENUM ('ENTRADA_MP', 'CONSUMO_PRODUCCION', 'PRODUCCION_TERMINADA', 'SCRAP_GENERADO', 'RESERVA_BLOQUEADA', 'LIBERACION_RESERVA', 'VENTA_SALIDA', 'DEVOLUCION_CLIENTE', 'AJUSTE');

ALTER TABLE "inventory_movements"
    ALTER COLUMN "type" TYPE "MovementType_new"
    USING (
        CASE "type"::text
            WHEN 'ENTRADA' THEN
                CASE
                    WHEN COALESCE("reference_doc", '') LIKE 'OC-%' THEN 'ENTRADA_MP'::"MovementType_new"
                    ELSE 'PRODUCCION_TERMINADA'::"MovementType_new"
                END
            WHEN 'SALIDA' THEN 'VENTA_SALIDA'::"MovementType_new"
            WHEN 'MERMA' THEN 'SCRAP_GENERADO'::"MovementType_new"
            WHEN 'DEVOLUCION' THEN 'DEVOLUCION_CLIENTE'::"MovementType_new"
            WHEN 'AJUSTE' THEN 'AJUSTE'::"MovementType_new"
            ELSE 'AJUSTE'::"MovementType_new"
        END
    );

DROP TYPE "public"."MovementType";
ALTER TYPE "MovementType_new" RENAME TO "MovementType";

DROP INDEX "inventory_movements_product_id_created_at_idx";

ALTER TABLE "inventory_movements"
    RENAME COLUMN "product_id" TO "item_id";

ALTER TABLE "inventory_movements"
    ADD COLUMN "lot_id" UUID,
    ADD COLUMN "production_order_id" UUID,
    ADD COLUMN "sale_order_id" UUID,
    ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(12,3) USING "quantity"::DECIMAL(12,3),
    ALTER COLUMN "previous_stock" SET DATA TYPE DECIMAL(12,3) USING "previous_stock"::DECIMAL(12,3),
    ALTER COLUMN "new_stock" SET DATA TYPE DECIMAL(12,3) USING "new_stock"::DECIMAL(12,3);

-- 5. Nuevas tablas de Planta, Recetas, Recepciones, Producción, Lotes, Reservas y Ventas
CREATE TABLE "machines" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "current_item_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "machines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recipes" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "output_item_id" UUID NOT NULL,
    "output_quantity" DECIMAL(12,3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recipe_ingredients" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "material_item_id" UUID NOT NULL,
    "quantity_required" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "raw_material_receipts" (
    "id" UUID NOT NULL,
    "receipt_code" VARCHAR(40) NOT NULL,
    "item_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL,
    "status" "ReceiptStatus" NOT NULL DEFAULT 'PENDIENTE_LOGISTICA',
    "received_by_id" UUID NOT NULL,
    "validated_by_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "raw_material_receipts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "production_orders" (
    "id" UUID NOT NULL,
    "order_code" VARCHAR(40) NOT NULL,
    "item_id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "machine_id" UUID NOT NULL,
    "target_quantity" DECIMAL(12,3) NOT NULL,
    "produced_quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "scrap_quantity_kg" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "status" "ProductionOrderStatus" NOT NULL DEFAULT 'PROGRAMADA',
    "commitment_date" TIMESTAMPTZ(3),
    "operator_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inventory_lots" (
    "id" UUID NOT NULL,
    "lot_barcode" VARCHAR(64) NOT NULL,
    "item_id" UUID NOT NULL,
    "production_order_id" UUID,
    "location_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "status" "LotStatus" NOT NULL DEFAULT 'EN_ALMACEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_lots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "stock_reservations" (
    "id" UUID NOT NULL,
    "reservation_code" VARCHAR(40) NOT NULL,
    "item_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVA_BLOQUEADA',
    "commitment_date" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_reservations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sale_orders" (
    "id" UUID NOT NULL,
    "sale_code" VARCHAR(40) NOT NULL,
    "client_id" UUID NOT NULL,
    "status" "SaleOrderStatus" NOT NULL DEFAULT 'LISTO_ALMACEN',
    "commitment_date" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sale_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sale_order_items" (
    "id" UUID NOT NULL,
    "sale_order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity_sold" DECIMAL(12,3) NOT NULL,
    "quantity_returned" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "sale_order_items_pkey" PRIMARY KEY ("id")
);

-- 6. Índices únicos y compuestos
CREATE UNIQUE INDEX "machines_code_key" ON "machines"("code");
CREATE INDEX "machines_active_idx" ON "machines"("active");
CREATE INDEX "machines_current_item_id_idx" ON "machines"("current_item_id");

CREATE UNIQUE INDEX "items_sku_key" ON "items"("sku");
CREATE UNIQUE INDEX "items_barcode_key" ON "items"("barcode");
CREATE INDEX "items_category_id_idx" ON "items"("category_id");
CREATE INDEX "items_item_type_active_idx" ON "items"("item_type", "active");
CREATE INDEX "items_active_category_id_idx" ON "items"("active", "category_id");
CREATE INDEX "items_is_custom_tube_idx" ON "items"("is_custom_tube");
CREATE INDEX "items_name_idx" ON "items"("name");
CREATE INDEX "items_diameter_idx" ON "items"("diameter");

CREATE UNIQUE INDEX "recipes_code_key" ON "recipes"("code");
CREATE INDEX "recipes_output_item_id_active_idx" ON "recipes"("output_item_id", "active");

CREATE INDEX "recipe_ingredients_material_item_id_idx" ON "recipe_ingredients"("material_item_id");
CREATE UNIQUE INDEX "recipe_ingredients_recipe_id_material_item_id_key" ON "recipe_ingredients"("recipe_id", "material_item_id");

CREATE UNIQUE INDEX "raw_material_receipts_receipt_code_key" ON "raw_material_receipts"("receipt_code");
CREATE INDEX "raw_material_receipts_status_created_at_idx" ON "raw_material_receipts"("status", "created_at" DESC);
CREATE INDEX "raw_material_receipts_item_id_created_at_idx" ON "raw_material_receipts"("item_id", "created_at" DESC);
CREATE INDEX "raw_material_receipts_supplier_id_created_at_idx" ON "raw_material_receipts"("supplier_id", "created_at" DESC);
CREATE INDEX "raw_material_receipts_received_by_id_idx" ON "raw_material_receipts"("received_by_id");
CREATE INDEX "raw_material_receipts_validated_by_id_idx" ON "raw_material_receipts"("validated_by_id");

CREATE UNIQUE INDEX "production_orders_order_code_key" ON "production_orders"("order_code");
CREATE INDEX "production_orders_status_created_at_idx" ON "production_orders"("status", "created_at" DESC);
CREATE INDEX "production_orders_machine_id_status_idx" ON "production_orders"("machine_id", "status");
CREATE INDEX "production_orders_item_id_status_idx" ON "production_orders"("item_id", "status");
CREATE INDEX "production_orders_recipe_id_idx" ON "production_orders"("recipe_id");
CREATE INDEX "production_orders_operator_id_idx" ON "production_orders"("operator_id");
CREATE INDEX "production_orders_commitment_date_idx" ON "production_orders"("commitment_date");

CREATE UNIQUE INDEX "inventory_lots_lot_barcode_key" ON "inventory_lots"("lot_barcode");
CREATE INDEX "inventory_lots_item_id_status_idx" ON "inventory_lots"("item_id", "status");
CREATE INDEX "inventory_lots_location_id_status_idx" ON "inventory_lots"("location_id", "status");
CREATE INDEX "inventory_lots_status_created_at_idx" ON "inventory_lots"("status", "created_at" DESC);
CREATE INDEX "inventory_lots_production_order_id_idx" ON "inventory_lots"("production_order_id");

CREATE UNIQUE INDEX "stock_reservations_reservation_code_key" ON "stock_reservations"("reservation_code");
CREATE INDEX "stock_reservations_item_id_status_idx" ON "stock_reservations"("item_id", "status");
CREATE INDEX "stock_reservations_client_id_status_idx" ON "stock_reservations"("client_id", "status");
CREATE INDEX "stock_reservations_status_commitment_date_idx" ON "stock_reservations"("status", "commitment_date");
CREATE INDEX "stock_reservations_created_by_id_idx" ON "stock_reservations"("created_by_id");

CREATE UNIQUE INDEX "sale_orders_sale_code_key" ON "sale_orders"("sale_code");
CREATE INDEX "sale_orders_client_id_created_at_idx" ON "sale_orders"("client_id", "created_at" DESC);
CREATE INDEX "sale_orders_status_created_at_idx" ON "sale_orders"("status", "created_at" DESC);
CREATE INDEX "sale_orders_commitment_date_idx" ON "sale_orders"("commitment_date");
CREATE INDEX "sale_orders_created_by_id_idx" ON "sale_orders"("created_by_id");

CREATE INDEX "sale_order_items_item_id_idx" ON "sale_order_items"("item_id");
CREATE UNIQUE INDEX "sale_order_items_sale_order_id_item_id_key" ON "sale_order_items"("sale_order_id", "item_id");

CREATE INDEX "inventory_movements_item_id_created_at_idx" ON "inventory_movements"("item_id", "created_at" DESC);
CREATE INDEX "inventory_movements_lot_id_created_at_idx" ON "inventory_movements"("lot_id", "created_at" DESC);
CREATE INDEX "inventory_movements_sale_order_id_created_at_idx" ON "inventory_movements"("sale_order_id", "created_at" DESC);
CREATE INDEX "inventory_movements_production_order_id_created_at_idx" ON "inventory_movements"("production_order_id", "created_at" DESC);

-- 7. Llaves foráneas con ON DELETE RESTRICT para proteger trazabilidad histórica
ALTER TABLE "machines" ADD CONSTRAINT "machines_current_item_id_fkey" FOREIGN KEY ("current_item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "items" ADD CONSTRAINT "items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recipes" ADD CONSTRAINT "recipes_output_item_id_fkey" FOREIGN KEY ("output_item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_material_item_id_fkey" FOREIGN KEY ("material_item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "raw_material_receipts" ADD CONSTRAINT "raw_material_receipts_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "raw_material_receipts" ADD CONSTRAINT "raw_material_receipts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "third_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "raw_material_receipts" ADD CONSTRAINT "raw_material_receipts_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "raw_material_receipts" ADD CONSTRAINT "raw_material_receipts_validated_by_id_fkey" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_machine_id_fkey" FOREIGN KEY ("machine_id") REFERENCES "machines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "third_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sale_orders" ADD CONSTRAINT "sale_orders_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "third_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sale_orders" ADD CONSTRAINT "sale_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sale_order_items" ADD CONSTRAINT "sale_order_items_sale_order_id_fkey" FOREIGN KEY ("sale_order_id") REFERENCES "sale_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sale_order_items" ADD CONSTRAINT "sale_order_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "inventory_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_sale_order_id_fkey" FOREIGN KEY ("sale_order_id") REFERENCES "sale_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. Restricciones CHECK de integridad de inventario y reglas de negocio (AGENTS.md §4.1)
ALTER TABLE "items"
    ADD CONSTRAINT "items_stock_non_negative_chk" CHECK (
        "current_stock" >= 0 AND "reserved_stock" >= 0 AND "min_stock" >= 0 AND "unit_cost" >= 0
    ),
    ADD CONSTRAINT "items_reserved_lte_current_chk" CHECK (
        "reserved_stock" <= "current_stock"
    ),
    ADD CONSTRAINT "items_length_positive_chk" CHECK (
        "length_meters" IS NULL OR "length_meters" > 0
    );

ALTER TABLE "recipes"
    ADD CONSTRAINT "recipes_output_quantity_positive_chk" CHECK ("output_quantity" > 0);

ALTER TABLE "recipe_ingredients"
    ADD CONSTRAINT "recipe_ingredients_quantity_positive_chk" CHECK ("quantity_required" > 0);

ALTER TABLE "raw_material_receipts"
    ADD CONSTRAINT "raw_material_receipts_values_chk" CHECK ("quantity" > 0 AND "unit_cost" >= 0);

ALTER TABLE "production_orders"
    ADD CONSTRAINT "production_orders_quantities_chk" CHECK (
        "target_quantity" > 0 AND "produced_quantity" >= 0 AND "scrap_quantity_kg" >= 0
    );

ALTER TABLE "inventory_lots"
    ADD CONSTRAINT "inventory_lots_quantity_non_negative_chk" CHECK ("quantity" >= 0);

ALTER TABLE "stock_reservations"
    ADD CONSTRAINT "stock_reservations_quantity_positive_chk" CHECK ("quantity" > 0);

ALTER TABLE "sale_order_items"
    ADD CONSTRAINT "sale_order_items_quantities_chk" CHECK (
        "quantity_sold" > 0
        AND "quantity_returned" >= 0
        AND "quantity_returned" <= "quantity_sold"
        AND "unit_price" >= 0
    );

ALTER TABLE "inventory_movements"
    ADD CONSTRAINT "inventory_movements_quantities_chk" CHECK (
        "quantity" > 0 AND "previous_stock" >= 0 AND "new_stock" >= 0
    );

-- 9. Trigger de inmutabilidad absoluta del Kardex (AGENTS.md §4.7)
CREATE OR REPLACE FUNCTION prevent_inventory_movement_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Los registros de Kardex (inventory_movements) son inmutables y no pueden actualizarse ni eliminarse.';
END;
$$;

CREATE TRIGGER trg_inventory_movements_immutable
BEFORE UPDATE OR DELETE ON "inventory_movements"
FOR EACH ROW
EXECUTE FUNCTION prevent_inventory_movement_mutation();
