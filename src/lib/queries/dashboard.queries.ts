import {
  ItemType,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  ReceiptStatus,
  ReservationStatus,
  Role,
  SaleOrderStatus,
  UnitType,
} from "../../generated/prisma/client";
import { canSubjectViewCosts, type PermissionSubject } from "../auth/roles";
import { prisma } from "../prisma";

export interface DashboardAlertItem {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly itemType: ItemType;
  readonly isCustomTube: boolean;
  readonly unitType: UnitType;
  readonly categoryName: string;
  readonly currentStock: string;
  readonly reservedStock: string;
  readonly availableStock: string;
  readonly minStock: string;
  readonly deficit: string;
  readonly isOutOfStock: boolean;
  readonly actionHref: string;
  readonly actionLabel: string;
}

export interface DashboardCommitmentItem {
  readonly id: string;
  readonly kind: "VENTA" | "RESERVA";
  readonly code: string;
  readonly clientName: string;
  readonly summaryLabel: string;
  readonly statusLabel: string;
  readonly commitmentDateIso: string;
  readonly isOverdue: boolean;
  readonly href: string;
}

export interface DashboardRecentMovement {
  readonly id: string;
  readonly type: MovementType;
  readonly quantity: string;
  readonly previousStock: string;
  readonly newStock: string;
  readonly referenceDoc: string | null;
  readonly lotBarcode: string | null;
  readonly createdAtIso: string;
  readonly itemSku: string;
  readonly itemName: string;
  readonly itemUnitType: UnitType;
  readonly locationName: string;
  readonly userName: string;
}

interface DashboardBaseData {
  readonly finishedAvailableTotal: string;
  readonly finishedReferencesCount: number;
  readonly lowStockCount: number;
  readonly outOfStockCount: number;
  readonly rawMaterialKgTotal: string;
  readonly pendingLogisticsReceiptsCount: number;
  readonly pendingAccountingReceiptsCount: number;
  readonly activeProductionOrdersCount: number;
  readonly scheduledProductionOrdersCount: number;
  readonly activeReservationsCount: number;
  readonly totalReservedUnits: string;
  readonly movementsTodayCount: number;
  readonly alertItems: readonly DashboardAlertItem[];
  readonly upcomingCommitments: readonly DashboardCommitmentItem[];
  readonly recentMovements: readonly DashboardRecentMovement[];
}

export type DashboardPageData =
  | (DashboardBaseData & {
      readonly canViewCosts: true;
      readonly totalValuationCop: string;
    })
  | (DashboardBaseData & {
      readonly canViewCosts: false;
    });

const RAW_MATERIAL_ITEM_TYPES: readonly ItemType[] = [
  ItemType.MATERIA_PRIMA,
  ItemType.INSUMO_CONSUMIBLE,
  ItemType.COMPUESTO,
  ItemType.SCRAP,
];

const SALE_STATUS_SHORT_LABELS: Readonly<Record<SaleOrderStatus, string>> = {
  [SaleOrderStatus.PENDIENTE_PRODUCCION]: "Pendiente Producción",
  [SaleOrderStatus.LISTO_ALMACEN]: "Listo en Almacén",
  [SaleOrderStatus.EN_TRANSPORTE]: "En Transporte",
  [SaleOrderStatus.ENTREGADO]: "Entregado",
  [SaleOrderStatus.DEVOLUCION_PARCIAL]: "Devolución Parcial",
  [SaleOrderStatus.DEVOLUCION_TOTAL]: "Devolución Total",
};

function getStartOfTodayColombia(): Date {
  const colombiaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return new Date(`${colombiaDate}T00:00:00-05:00`);
}

function getAlertActionTarget(itemType: ItemType): {
  readonly href: string;
  readonly label: string;
} {
  if (RAW_MATERIAL_ITEM_TYPES.includes(itemType)) {
    return {
      href: "/dashboard/materia-prima",
      label: "Recibir MP",
    };
  }
  return {
    href: "/dashboard/produccion",
    label: "Programar OP",
  };
}

interface ItemMetricRow {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly itemType: ItemType;
  readonly isCustomTube: boolean;
  readonly unitType: UnitType;
  readonly currentStock: Prisma.Decimal;
  readonly reservedStock: Prisma.Decimal;
  readonly minStock: Prisma.Decimal;
  readonly category: { readonly name: string };
}

function summarizeItems(items: readonly ItemMetricRow[]): {
  readonly finishedAvailableTotal: string;
  readonly finishedReferencesCount: number;
  readonly lowStockCount: number;
  readonly outOfStockCount: number;
  readonly rawMaterialKgTotal: string;
  readonly alertItems: readonly DashboardAlertItem[];
} {
  let finishedAvailable = new Prisma.Decimal("0.000");
  let finishedReferencesCount = 0;
  let rawMaterialKg = new Prisma.Decimal("0.000");
  let outOfStockCount = 0;
  const alerts: {
    readonly row: DashboardAlertItem;
    readonly deficitDecimal: Prisma.Decimal;
  }[] = [];

  for (const item of items) {
    const available = item.currentStock.sub(item.reservedStock);

    if (item.itemType === ItemType.PRODUCTO_TERMINADO) {
      finishedReferencesCount += 1;
      if (available.comparedTo(0) > 0) {
        finishedAvailable = finishedAvailable.add(available);
      }
    }

    if (
      (item.itemType === ItemType.MATERIA_PRIMA ||
        item.itemType === ItemType.COMPUESTO ||
        item.itemType === ItemType.SCRAP) &&
      item.unitType === UnitType.KG
    ) {
      rawMaterialKg = rawMaterialKg.add(item.currentStock);
    }

    const isOutOfStock = item.currentStock.comparedTo(0) <= 0;
    const hasMinThreshold = item.minStock.comparedTo(0) > 0;
    const isBelowOrAtMin =
      hasMinThreshold && item.currentStock.comparedTo(item.minStock) <= 0;

    // Tubos especiales bajo pedido con minStock = 0 no disparan alertas falsas de agotado
    const shouldAlert = item.isCustomTube
      ? isBelowOrAtMin
      : isOutOfStock || isBelowOrAtMin;

    if (shouldAlert) {
      if (isOutOfStock) {
        outOfStockCount += 1;
      }
      const rawDeficit = item.minStock.sub(item.currentStock);
      const deficitDecimal =
        rawDeficit.comparedTo(0) > 0 ? rawDeficit : new Prisma.Decimal("0.000");
      const action = getAlertActionTarget(item.itemType);

      alerts.push({
        deficitDecimal,
        row: {
          id: item.id,
          sku: item.sku,
          name: item.name,
          itemType: item.itemType,
          isCustomTube: item.isCustomTube,
          unitType: item.unitType,
          categoryName: item.category.name,
          currentStock: item.currentStock.toFixed(3),
          reservedStock: item.reservedStock.toFixed(3),
          availableStock: available.toFixed(3),
          minStock: item.minStock.toFixed(3),
          deficit: deficitDecimal.toFixed(3),
          isOutOfStock,
          actionHref: action.href,
          actionLabel: action.label,
        },
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.row.isOutOfStock !== b.row.isOutOfStock) {
      return a.row.isOutOfStock ? -1 : 1;
    }
    const deficitCompare = b.deficitDecimal.comparedTo(a.deficitDecimal);
    if (deficitCompare !== 0) {
      return deficitCompare;
    }
    return a.row.sku.localeCompare(b.row.sku);
  });

  return {
    finishedAvailableTotal: finishedAvailable.toFixed(3),
    finishedReferencesCount,
    lowStockCount: alerts.length,
    outOfStockCount,
    rawMaterialKgTotal: rawMaterialKg.toFixed(3),
    alertItems: alerts.slice(0, 8).map((entry) => entry.row),
  };
}

/**
 * Consulta operativa del Panel General de planta.
 * Privacidad estricta: `unitCost` solo se selecciona y valoriza con `Prisma.Decimal`
 * cuando `canSubjectViewCosts(subject)` es `true` (`ADMIN`, `SUPERADMIN` y `CONTABILIDAD`).
 */
export async function getDashboardPageData(
  subjectOrRole: PermissionSubject | Role
): Promise<DashboardPageData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const showCosts = canSubjectViewCosts(subject);
  const startOfToday = getStartOfTodayColombia();
  const nowMs = Date.now();

  const [
    pendingLogisticsReceiptsCount,
    pendingAccountingReceiptsCount,
    activeProductionOrdersCount,
    scheduledProductionOrdersCount,
    activeReservations,
    upcomingSales,
    movementsTodayCount,
    rawRecentMovements,
  ] = await Promise.all([
    prisma.rawMaterialReceipt.count({
      where: { status: ReceiptStatus.PENDIENTE_LOGISTICA },
    }),
    prisma.rawMaterialReceipt.count({
      where: { status: ReceiptStatus.PENDIENTE_CONTABILIDAD },
    }),
    prisma.productionOrder.count({
      where: { status: ProductionOrderStatus.EN_PROCESO },
    }),
    prisma.productionOrder.count({
      where: { status: ProductionOrderStatus.PROGRAMADA },
    }),
    prisma.stockReservation.findMany({
      where: { status: ReservationStatus.ACTIVA_BLOQUEADA },
      select: {
        id: true,
        reservationCode: true,
        quantity: true,
        commitmentDate: true,
        client: { select: { name: true } },
        item: { select: { sku: true, name: true } },
      },
      orderBy: { commitmentDate: "asc" },
    }),
    prisma.saleOrder.findMany({
      where: {
        status: {
          in: [
            SaleOrderStatus.PENDIENTE_PRODUCCION,
            SaleOrderStatus.LISTO_ALMACEN,
            SaleOrderStatus.EN_TRANSPORTE,
          ],
        },
        commitmentDate: { not: null },
      },
      select: {
        id: true,
        saleCode: true,
        status: true,
        commitmentDate: true,
        client: { select: { name: true } },
        items: {
          select: { id: true },
        },
      },
      orderBy: { commitmentDate: "asc" },
      take: 8,
    }),
    prisma.inventoryMovement.count({
      where: { createdAt: { gte: startOfToday } },
    }),
    prisma.inventoryMovement.findMany({
      select: {
        id: true,
        type: true,
        quantity: true,
        previousStock: true,
        newStock: true,
        referenceDoc: true,
        createdAt: true,
        item: {
          select: {
            sku: true,
            name: true,
            unitType: true,
          },
        },
        location: {
          select: { name: true },
        },
        lot: {
          select: { lotBarcode: true },
        },
        user: {
          select: { name: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 6,
    }),
  ]);

  let totalReserved = new Prisma.Decimal("0.000");
  const commitmentRows: DashboardCommitmentItem[] = [];

  for (const res of activeReservations) {
    totalReserved = totalReserved.add(res.quantity);
    if (res.commitmentDate) {
      commitmentRows.push({
        id: `res-${res.id}`,
        kind: "RESERVA",
        code: res.reservationCode,
        clientName: res.client.name,
        summaryLabel: `${res.item.sku} · ${res.item.name}`,
        statusLabel: "Reserva Bloqueada",
        commitmentDateIso: res.commitmentDate.toISOString(),
        isOverdue: res.commitmentDate.getTime() < nowMs,
        href: "/dashboard/reservas",
      });
    }
  }

  for (const sale of upcomingSales) {
    if (!sale.commitmentDate) {
      continue;
    }
    const lineCount = sale.items.length;
    commitmentRows.push({
      id: `sale-${sale.id}`,
      kind: "VENTA",
      code: sale.saleCode,
      clientName: sale.client.name,
      summaryLabel:
        lineCount === 1
          ? "1 referencia vendida"
          : `${lineCount} referencias vendidas`,
      statusLabel: SALE_STATUS_SHORT_LABELS[sale.status],
      commitmentDateIso: sale.commitmentDate.toISOString(),
      isOverdue: sale.commitmentDate.getTime() < nowMs,
      href: "/dashboard/ventas",
    });
  }

  commitmentRows.sort((a, b) =>
    a.commitmentDateIso.localeCompare(b.commitmentDateIso)
  );

  const recentMovements: DashboardRecentMovement[] = rawRecentMovements.map(
    (movement) => ({
      id: movement.id,
      type: movement.type,
      quantity: movement.quantity.toFixed(3),
      previousStock: movement.previousStock.toFixed(3),
      newStock: movement.newStock.toFixed(3),
      referenceDoc: movement.referenceDoc,
      lotBarcode: movement.lot?.lotBarcode ?? null,
      createdAtIso: movement.createdAt.toISOString(),
      itemSku: movement.item.sku,
      itemName: movement.item.name,
      itemUnitType: movement.item.unitType,
      locationName: movement.location.name,
      userName: movement.user.name,
    })
  );

  if (showCosts) {
    const activeItems = await prisma.item.findMany({
      where: { active: true },
      select: {
        id: true,
        sku: true,
        name: true,
        itemType: true,
        isCustomTube: true,
        unitType: true,
        currentStock: true,
        reservedStock: true,
        minStock: true,
        unitCost: true,
        category: { select: { name: true } },
      },
      orderBy: { sku: "asc" },
    });

    let totalValuation = new Prisma.Decimal("0.00");
    for (const item of activeItems) {
      totalValuation = totalValuation.add(item.unitCost.mul(item.currentStock));
    }

    const metrics = summarizeItems(activeItems);

    return {
      canViewCosts: true,
      totalValuationCop: totalValuation.toFixed(2),
      ...metrics,
      pendingLogisticsReceiptsCount,
      pendingAccountingReceiptsCount,
      activeProductionOrdersCount,
      scheduledProductionOrdersCount,
      activeReservationsCount: activeReservations.length,
      totalReservedUnits: totalReserved.toFixed(3),
      movementsTodayCount,
      upcomingCommitments: commitmentRows.slice(0, 6),
      recentMovements,
    };
  }

  // Privacidad estricta: unitCost NO se selecciona en SQL para roles sin permiso
  const activeItems = await prisma.item.findMany({
    where: { active: true },
    select: {
      id: true,
      sku: true,
      name: true,
      itemType: true,
      isCustomTube: true,
      unitType: true,
      currentStock: true,
      reservedStock: true,
      minStock: true,
      category: { select: { name: true } },
    },
    orderBy: { sku: "asc" },
  });

  const metrics = summarizeItems(activeItems);

  return {
    canViewCosts: false,
    ...metrics,
    pendingLogisticsReceiptsCount,
    pendingAccountingReceiptsCount,
    activeProductionOrdersCount,
    scheduledProductionOrdersCount,
    activeReservationsCount: activeReservations.length,
    totalReservedUnits: totalReserved.toFixed(3),
    movementsTodayCount,
    upcomingCommitments: commitmentRows.slice(0, 6),
    recentMovements,
  };
}
