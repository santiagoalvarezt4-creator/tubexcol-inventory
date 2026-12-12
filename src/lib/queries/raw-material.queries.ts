import {
  ItemType,
  Prisma,
  ReceiptStatus,
  Role,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/client";
import { canSubjectViewCosts, type PermissionSubject } from "../auth/roles";
import { prisma } from "../prisma";
import { RAW_MATERIAL_ITEM_TYPES } from "../../validations/raw-material.schema";

export interface RawMaterialItemOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly currentStock: string;
}

export interface SupplierOption {
  readonly id: string;
  readonly name: string;
  readonly documentNit: string | null;
}

export interface WarehouseLocationOption {
  readonly id: string;
  readonly name: string;
}

export interface StandardReceiptRow {
  readonly id: string;
  readonly receiptCode: string;
  readonly quantity: string;
  readonly status: ReceiptStatus;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly item: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly itemType: ItemType;
    readonly unitType: UnitType;
  };
  readonly supplier: {
    readonly id: string;
    readonly name: string;
    readonly documentNit: string | null;
  };
  readonly receivedBy: {
    readonly id: string;
    readonly name: string;
  };
  readonly validatedBy: {
    readonly id: string;
    readonly name: string;
  } | null;
}

export interface CostAwareReceiptRow extends StandardReceiptRow {
  readonly unitCostCop: string;
  readonly totalCostCop: string;
  readonly referenceItemUnitCostCop: string;
}

interface RawMaterialPageBaseData {
  readonly totalRawMaterialKg: string;
  readonly pendingLogisticsCount: number;
  readonly pendingAccountingCount: number;
  readonly rawMaterialItems: readonly RawMaterialItemOption[];
  readonly suppliers: readonly SupplierOption[];
  readonly locations: readonly WarehouseLocationOption[];
}

export type RawMaterialPageData =
  | (RawMaterialPageBaseData & {
      readonly canViewCosts: true;
      readonly receipts: readonly CostAwareReceiptRow[];
    })
  | (RawMaterialPageBaseData & {
      readonly canViewCosts: false;
      readonly receipts: readonly StandardReceiptRow[];
    });

/**
 * Consulta del módulo de Recepción de Materia Prima.
 * Seguridad estricta por rol: `unitCost` solo se selecciona y serializa cuando el rol
 * es `ADMIN` o `CONTABILIDAD`. Para cualquier otro rol, los costos jamás salen de Prisma.
 */
export async function getRawMaterialPageData(
  subjectOrRole: PermissionSubject | Role
): Promise<RawMaterialPageData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const showCosts = canSubjectViewCosts(subject);

  const [
    rawMaterialStockRows,
    pendingLogisticsCount,
    pendingAccountingCount,
    rawMaterialItemsRaw,
    suppliers,
    locations,
  ] = await Promise.all([
    prisma.item.findMany({
      where: {
        active: true,
        itemType: { in: [...RAW_MATERIAL_ITEM_TYPES] },
        unitType: UnitType.KG,
      },
      select: { currentStock: true },
    }),
    prisma.rawMaterialReceipt.count({
      where: { status: ReceiptStatus.PENDIENTE_LOGISTICA },
    }),
    prisma.rawMaterialReceipt.count({
      where: { status: ReceiptStatus.PENDIENTE_CONTABILIDAD },
    }),
    prisma.item.findMany({
      where: {
        active: true,
        itemType: { in: [...RAW_MATERIAL_ITEM_TYPES] },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        itemType: true,
        unitType: true,
        currentStock: true,
      },
      orderBy: [{ itemType: "asc" }, { name: "asc" }],
    }),
    prisma.thirdParty.findMany({
      where: { type: ThirdPartyType.PROVEEDOR },
      select: { id: true, name: true, documentNit: true },
      orderBy: { name: "asc" },
    }),
    prisma.location.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  let totalKg = new Prisma.Decimal(0);
  for (const row of rawMaterialStockRows) {
    totalKg = totalKg.add(row.currentStock);
  }

  const rawMaterialItems: RawMaterialItemOption[] = rawMaterialItemsRaw.map(
    (item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      itemType: item.itemType,
      unitType: item.unitType,
      currentStock: item.currentStock.toFixed(3),
    })
  );

  if (showCosts) {
    const rawReceipts = await prisma.rawMaterialReceipt.findMany({
      select: {
        id: true,
        receiptCode: true,
        quantity: true,
        unitCost: true,
        status: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        item: {
          select: {
            id: true,
            sku: true,
            name: true,
            itemType: true,
            unitType: true,
            unitCost: true,
          },
        },
        supplier: {
          select: { id: true, name: true, documentNit: true },
        },
        receivedBy: {
          select: { id: true, name: true },
        },
        validatedBy: {
          select: { id: true, name: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });

    const receipts: CostAwareReceiptRow[] = rawReceipts.map((receipt) => {
      const totalCost = receipt.unitCost.mul(receipt.quantity);

      return {
        id: receipt.id,
        receiptCode: receipt.receiptCode,
        quantity: receipt.quantity.toFixed(3),
        unitCostCop: receipt.unitCost.toFixed(2),
        totalCostCop: totalCost.toFixed(2),
        referenceItemUnitCostCop: receipt.item.unitCost.toFixed(2),
        status: receipt.status,
        notes: receipt.notes,
        createdAtIso: receipt.createdAt.toISOString(),
        updatedAtIso: receipt.updatedAt.toISOString(),
        item: {
          id: receipt.item.id,
          sku: receipt.item.sku,
          name: receipt.item.name,
          itemType: receipt.item.itemType,
          unitType: receipt.item.unitType,
        },
        supplier: receipt.supplier,
        receivedBy: receipt.receivedBy,
        validatedBy: receipt.validatedBy,
      };
    });

    return {
      canViewCosts: true,
      totalRawMaterialKg: totalKg.toFixed(3),
      pendingLogisticsCount,
      pendingAccountingCount,
      rawMaterialItems,
      suppliers,
      locations,
      receipts,
    };
  }

  // Roles sin visibilidad de costos: `unitCost` se excluye por completo del SELECT
  const rawReceipts = await prisma.rawMaterialReceipt.findMany({
    select: {
      id: true,
      receiptCode: true,
      quantity: true,
      status: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
      item: {
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          unitType: true,
        },
      },
      supplier: {
        select: { id: true, name: true, documentNit: true },
      },
      receivedBy: {
        select: { id: true, name: true },
      },
      validatedBy: {
        select: { id: true, name: true },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });

  const receipts: StandardReceiptRow[] = rawReceipts.map((receipt) => ({
    id: receipt.id,
    receiptCode: receipt.receiptCode,
    quantity: receipt.quantity.toFixed(3),
    status: receipt.status,
    notes: receipt.notes,
    createdAtIso: receipt.createdAt.toISOString(),
    updatedAtIso: receipt.updatedAt.toISOString(),
    item: receipt.item,
    supplier: receipt.supplier,
    receivedBy: receipt.receivedBy,
    validatedBy: receipt.validatedBy,
  }));

  return {
    canViewCosts: false,
    totalRawMaterialKg: totalKg.toFixed(3),
    pendingLogisticsCount,
    pendingAccountingCount,
    rawMaterialItems,
    suppliers,
    locations,
    receipts,
  };
}
