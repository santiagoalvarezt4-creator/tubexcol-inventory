import {
  MovementType,
  Prisma,
  ProductionOrderStatus,
  Role,
  ThirdPartyType,
  UnitType,
  WorldOfficeDocType,
  WorldOfficeSyncStatus,
} from "../../generated/prisma/client";
import {
  canSubjectViewCosts,
  canSubjectViewSalePrices,
  type PermissionSubject,
} from "../auth/roles";
import { prisma } from "../prisma";

export interface WorldOfficeSyncRow {
  readonly id: string;
  readonly documentType: WorldOfficeDocType;
  readonly referenceCode: string;
  readonly status: WorldOfficeSyncStatus;
  readonly externalDocNumber: string | null;
  readonly errorMessage: string | null;
  readonly syncedAtIso: string | null;
  readonly createdAtIso: string;
  readonly summaryLabel: string;
}

export interface WorldOfficeSyncData {
  readonly pendingCount: number;
  readonly syncedCount: number;
  readonly errorCount: number;
  readonly records: readonly WorldOfficeSyncRow[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function summarizePayload(rawPayload: unknown): string {
  if (!isPlainRecord(rawPayload)) {
    return "Documento contable";
  }
  const obj = rawPayload;
  const parts: string[] = [];
  if (typeof obj.supplierName === "string") {
    parts.push(obj.supplierName);
  }
  if (typeof obj.clientName === "string") {
    parts.push(obj.clientName);
  }
  if (typeof obj.docExterno === "string" && obj.docExterno.trim().length > 0) {
    parts.push(`Ext: ${obj.docExterno.trim()}`);
  }
  if (typeof obj.itemSku === "string") {
    parts.push(obj.itemSku);
  }
  const lotCode =
    typeof obj.lote === "string"
      ? obj.lote
      : typeof obj.lotCode === "string"
        ? obj.lotCode
        : typeof obj.finishedLotBarcode === "string"
          ? obj.finishedLotBarcode
          : null;
  if (lotCode) {
    parts.push(`Lote ${lotCode}`);
  }
  if (typeof obj.machineCode === "string") {
    parts.push(obj.machineCode);
  }
  if (typeof obj.bodega === "string") {
    parts.push(`Bod. ${obj.bodega}`);
  }
  if (typeof obj.totalCop === "string") {
    parts.push(`$${obj.totalCop} COP`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Documento contable";
}

export async function getWorldOfficeSyncData(): Promise<WorldOfficeSyncData> {
  const [recordsRaw, groupedCounts] = await Promise.all([
    prisma.worldOfficeSyncRecord.findMany({
      select: {
        id: true,
        documentType: true,
        referenceCode: true,
        payload: true,
        status: true,
        externalDocNumber: true,
        errorMessage: true,
        syncedAt: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: "desc" }],
      take: 150,
    }),
    prisma.worldOfficeSyncRecord.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  let pendingCount = 0;
  let syncedCount = 0;
  let errorCount = 0;

  for (const row of groupedCounts) {
    if (row.status === WorldOfficeSyncStatus.PENDIENTE) {
      pendingCount = row._count._all;
    } else if (row.status === WorldOfficeSyncStatus.SINCRONIZADO) {
      syncedCount = row._count._all;
    } else if (row.status === WorldOfficeSyncStatus.ERROR) {
      errorCount = row._count._all;
    }
  }

  const records: WorldOfficeSyncRow[] = recordsRaw.map((record) => ({
    id: record.id,
    documentType: record.documentType,
    referenceCode: record.referenceCode,
    status: record.status,
    externalDocNumber: record.externalDocNumber,
    errorMessage: record.errorMessage,
    syncedAtIso: record.syncedAt ? record.syncedAt.toISOString() : null,
    createdAtIso: record.createdAt.toISOString(),
    summaryLabel: summarizePayload(record.payload),
  }));

  return {
    pendingCount,
    syncedCount,
    errorCount,
    records,
  };
}

export interface ExtruderYieldReportRow {
  readonly machineId: string;
  readonly machineCode: string;
  readonly machineName: string;
  readonly totalOrders: number;
  readonly finishedOrders: number;
  readonly totalUnitsProduced: string;
  readonly estimatedGoodKg: string;
  readonly totalScrapKg: string;
  readonly scrapPercentage: string;
}

export interface ProductionOrderCostReportRow {
  readonly orderId: string;
  readonly orderCode: string;
  readonly status: ProductionOrderStatus;
  readonly machineCode: string;
  readonly recipeCode: string;
  readonly itemSku: string;
  readonly itemName: string;
  readonly unitType: UnitType;
  readonly producedQuantity: string;
  readonly scrapQuantityKg: string;
  readonly realMaterialCostCop: string;
  readonly realUnitCostCop: string;
  readonly createdAtIso: string;
}

export interface ClientCommercialReportRow {
  readonly clientId: string;
  readonly clientName: string;
  readonly documentNit: string | null;
  readonly ordersCount: number;
  readonly totalUnitsSold: string;
  readonly totalUnitsReturned: string;
  readonly netUnits: string;
  readonly totalInvoicedCop: string | null;
}

export interface ManagerialReportsData {
  readonly canViewCosts: boolean;
  readonly canViewSalePrices: boolean;
  readonly extruderYields: readonly ExtruderYieldReportRow[];
  readonly productionOrderCosts: readonly ProductionOrderCostReportRow[];
  readonly clientVolumes: readonly ClientCommercialReportRow[];
}

/**
 * Reportes Gerenciales con aislamiento estricto de costos en Prisma (`AGENTS.md` §3).
 * Si `canSubjectViewCosts(subject)` es `false`, `unitCost` jamás se selecciona en SQL.
 */
export async function getManagerialReportsData(
  subjectOrRole: PermissionSubject | Role
): Promise<ManagerialReportsData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;

  const canViewCosts = canSubjectViewCosts(subject);
  const canViewSalePrices = canSubjectViewSalePrices(subject);
  const zero = new Prisma.Decimal("0.000");
  const hundred = new Prisma.Decimal("100");

  const [machinesRaw, clientsRaw, costOrdersRaw] = await Promise.all([
    prisma.machine.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        productionOrders: {
          select: {
            status: true,
            producedQuantity: true,
            scrapQuantityKg: true,
            recipe: {
              select: {
                outputQuantity: true,
                ingredients: {
                  select: {
                    quantityRequired: true,
                    materialItem: { select: { unitType: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { code: "asc" },
    }),
    canViewSalePrices
      ? prisma.thirdParty.findMany({
          where: { type: ThirdPartyType.CLIENTE },
          select: {
            id: true,
            name: true,
            documentNit: true,
            saleOrders: {
              select: {
                id: true,
                items: {
                  select: {
                    quantitySold: true,
                    quantityReturned: true,
                    unitPrice: true,
                  },
                },
              },
            },
          },
          orderBy: { name: "asc" },
        })
      : prisma.thirdParty.findMany({
          where: { type: ThirdPartyType.CLIENTE },
          select: {
            id: true,
            name: true,
            documentNit: true,
            saleOrders: {
              select: {
                id: true,
                items: {
                  select: {
                    quantitySold: true,
                    quantityReturned: true,
                  },
                },
              },
            },
          },
          orderBy: { name: "asc" },
        }),
    canViewCosts
      ? prisma.productionOrder.findMany({
          select: {
            id: true,
            orderCode: true,
            status: true,
            producedQuantity: true,
            scrapQuantityKg: true,
            createdAt: true,
            machine: { select: { code: true } },
            recipe: { select: { code: true } },
            item: { select: { sku: true, name: true, unitType: true } },
            movements: {
              where: { type: MovementType.CONSUMO_PRODUCCION },
              select: {
                quantity: true,
                item: { select: { unitCost: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const extruderYields: ExtruderYieldReportRow[] = machinesRaw.map(
    (machine) => {
      let finishedOrders = 0;
      let totalUnits = zero;
      let estimatedGoodKg = zero;
      let totalScrapKg = zero;

      for (const order of machine.productionOrders) {
        if (order.status === ProductionOrderStatus.FINALIZADA) {
          finishedOrders += 1;
        }
        totalUnits = totalUnits.add(order.producedQuantity);
        totalScrapKg = totalScrapKg.add(order.scrapQuantityKg);

        let recipeKg = zero;
        for (const ing of order.recipe.ingredients) {
          if (ing.materialItem.unitType === UnitType.KG) {
            recipeKg = recipeKg.add(ing.quantityRequired);
          }
        }
        if (
          order.recipe.outputQuantity.comparedTo(zero) > 0 &&
          recipeKg.comparedTo(zero) > 0
        ) {
          const orderGoodKg = order.producedQuantity
            .div(order.recipe.outputQuantity)
            .mul(recipeKg);
          estimatedGoodKg = estimatedGoodKg.add(orderGoodKg);
        }
      }

      const totalProcessedKg = estimatedGoodKg.add(totalScrapKg);
      const scrapPct =
        totalProcessedKg.comparedTo(zero) > 0
          ? totalScrapKg
              .div(totalProcessedKg)
              .mul(hundred)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          : new Prisma.Decimal("0.00");

      return {
        machineId: machine.id,
        machineCode: machine.code,
        machineName: machine.name,
        totalOrders: machine.productionOrders.length,
        finishedOrders,
        totalUnitsProduced: totalUnits.toFixed(3),
        estimatedGoodKg: estimatedGoodKg.toFixed(3),
        totalScrapKg: totalScrapKg.toFixed(3),
        scrapPercentage: scrapPct.toFixed(2),
      };
    }
  );

  const productionOrderCosts: ProductionOrderCostReportRow[] =
    costOrdersRaw.map((order) => {
      let realMaterialCost = new Prisma.Decimal("0.00");
      for (const mov of order.movements) {
        realMaterialCost = realMaterialCost.add(
          mov.quantity.mul(mov.item.unitCost)
        );
      }

      const realUnitCost =
        order.producedQuantity.comparedTo(zero) > 0
          ? realMaterialCost
              .div(order.producedQuantity)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          : new Prisma.Decimal("0.00");

      return {
        orderId: order.id,
        orderCode: order.orderCode,
        status: order.status,
        machineCode: order.machine.code,
        recipeCode: order.recipe.code,
        itemSku: order.item.sku,
        itemName: order.item.name,
        unitType: order.item.unitType,
        producedQuantity: order.producedQuantity.toFixed(3),
        scrapQuantityKg: order.scrapQuantityKg.toFixed(3),
        realMaterialCostCop: realMaterialCost.toFixed(2),
        realUnitCostCop: realUnitCost.toFixed(2),
        createdAtIso: order.createdAt.toISOString(),
      };
    });

  const clientVolumes: ClientCommercialReportRow[] = clientsRaw.map(
    (client) => {
      let unitsSold = zero;
      let unitsReturned = zero;
      let totalInvoiced = new Prisma.Decimal("0.00");

      for (const sale of client.saleOrders) {
        for (const line of sale.items) {
          unitsSold = unitsSold.add(line.quantitySold);
          unitsReturned = unitsReturned.add(line.quantityReturned);
          if ("unitPrice" in line) {
            const netLine = line.quantitySold.sub(line.quantityReturned);
            totalInvoiced = totalInvoiced.add(netLine.mul(line.unitPrice));
          }
        }
      }

      const netUnits = unitsSold.sub(unitsReturned);

      return {
        clientId: client.id,
        clientName: client.name,
        documentNit: client.documentNit,
        ordersCount: client.saleOrders.length,
        totalUnitsSold: unitsSold.toFixed(3),
        totalUnitsReturned: unitsReturned.toFixed(3),
        netUnits: netUnits.toFixed(3),
        totalInvoicedCop: canViewSalePrices ? totalInvoiced.toFixed(2) : null,
      };
    }
  );

  return {
    canViewCosts,
    canViewSalePrices,
    extruderYields,
    productionOrderCosts,
    clientVolumes,
  };
}
