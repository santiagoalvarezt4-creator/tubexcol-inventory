-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('ACTIVO', 'AVISO_RENOVACION', 'SUSPENDIDO');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'SUPERADMIN';
ALTER TYPE "Role" ADD VALUE 'OPERARIO_MAQUINA';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "custom_permissions" JSONB,
ADD COLUMN     "is_approved" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "system_contracts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL DEFAULT 'MAIN',
    "status" "ContractStatus" NOT NULL DEFAULT 'ACTIVO',
    "expires_at" TIMESTAMPTZ(3),
    "message" TEXT,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "system_contracts_code_key" ON "system_contracts"("code");

-- CreateIndex
CREATE INDEX "system_contracts_updated_by_id_idx" ON "system_contracts"("updated_by_id");

-- CreateIndex
CREATE INDEX "users_is_approved_idx" ON "users"("is_approved");

-- AddForeignKey
ALTER TABLE "system_contracts" ADD CONSTRAINT "system_contracts_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
