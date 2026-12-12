import {
  ItemType,
  MovementType,
  Prisma,
  ReservationStatus,
  Role,
  SaleOrderStatus,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/client";
import {
  canSubjectViewSalePrices,
  type PermissionSubject,
} from "../auth/roles";
import { formatDecimalQuantity } from "../format";
import { UNIT_TYPE_SHORT } from "../inventory/constants";
import { prisma } from "../prisma";

export interface CommercialClientOption {
  readonly id: string;
  readonly name: string;
  readonly documentNit: string | null;
}

export interface CommercialLocationOption {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
}

export interface CommercialRecipeIngredientCheck {
  readonly sku: string;
  readonly name: string;
  readonly unitType: UnitType;
  readonly quantityRequired: string;
  readonly availableStock: string;
}

export interface CommercialActiveRecipeSummary {
  readonly code: string;
  readonly outputQuantity: string;
  readonly ingredients: readonly CommercialRecipeIngredientCheck[];
}

export interface CommercialItemOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly isCustomTube: boolean;
  readonly currentStock: string;
  readonly reservedStock: string;
  readonly availableStock: string;
  readonly activeRecipe?: CommercialActiveRecipeSummary | null;
}

export interface ReservationRow {
  readonly id: string;
  readonly reservationCode: string;
  readonly status: ReservationStatus;
  readonly quantity: string;
  readonly commitmentDateIso: string | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly item: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly unitType: UnitType;
    readonly isCustomTube: boolean;
    readonly currentStock: string;
    readonly reservedStock: string;
    readonly availableStock: string;
  };
  readonly client: {
    readonly id: string;
    readonly name: string;
    readonly documentNit: string | null;
  };
  readonly createdBy: {
    readonly id: string;
    readonly name: string;
  };
}

export interface ReservationsSummary {
  readonly activeCount: number;
  readonly dispatchedCount: number;
  readonly cancelledCount: number;
  readonly totalBlockedQuantity: string;
  readonly distinctActiveClients: number;
}

export interface ReservationsPageData {
  readonly reservations: readonly ReservationRow[];
  readonly reservableItems: readonly CommercialItemOption[];
  readonly clients: readonly CommercialClientOption[];
  readonly summary: ReservationsSummary;
}

const RESERVATION_STATUS_ORDER: Readonly<Record<ReservationStatus, number>> = {
  [ReservationStatus.ACTIVA_BLOQUEADA]: 0,
  [ReservationStatus.DESPACHADA]: 1,
  [ReservationStatus.CANCELADA]: 2,
};

export async function getReservationsPageData(): Promise<ReservationsPageData> {
  const [rawReservations, rawItems, clients] = await Promise.all([
    prisma.stockReservation.findMany({
      select: {
        id: true,
        reservationCode: true,
        status: true,
        quantity: true,
        commitmentDate: true,
        notes: true,
        createdAt: true,
        item: {
          select: {
            id: true,
            sku: true,
            name: true,
            unitType: true,
            isCustomTube: true,
            currentStock: true,
            reservedStock: true,
          },
        },
        client: {
          select: {
            id: true,
            name: true,
            documentNit: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.item.findMany({
      where: {
        active: true,
        itemType: {
          in: [ItemType.PRODUCTO_TERMINADO, ItemType.SEMI_ELABORADO],
        },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        itemType: true,
        unitType: true,
        isCustomTube: true,
        currentStock: true,
        reservedStock: true,
      },
      orderBy: [{ name: "asc" }],
    }),
    prisma.thirdParty.findMany({
      where: { type: ThirdPartyType.CLIENTE },
      select: {
        id: true,
        name: true,
        documentNit: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);

  let activeCount = 0;
  let dispatchedCount = 0;
  let cancelledCount = 0;
  let totalBlocked = new Prisma.Decimal("0.000");
  const activeClientIds = new Set<string>();

  const reservations: ReservationRow[] = rawReservations
    .map((res) => {
      if (res.status === ReservationStatus.ACTIVA_BLOQUEADA) {
        activeCount += 1;
        totalBlocked = totalBlocked.add(res.quantity);
        activeClientIds.add(res.client.id);
      } else if (res.status === ReservationStatus.DESPACHADA) {
        dispatchedCount += 1;
      } else {
        cancelledCount += 1;
      }

      const available = res.item.currentStock.sub(res.item.reservedStock);

      return {
        id: res.id,
        reservationCode: res.reservationCode,
        status: res.status,
        quantity: res.quantity.toFixed(3),
        commitmentDateIso: res.commitmentDate
          ? res.commitmentDate.toISOString()
          : null,
        notes: res.notes,
        createdAtIso: res.createdAt.toISOString(),
        item: {
          id: res.item.id,
          sku: res.item.sku,
          name: res.item.name,
          unitType: res.item.unitType,
          isCustomTube: res.item.isCustomTube,
          currentStock: res.item.currentStock.toFixed(3),
          reservedStock: res.item.reservedStock.toFixed(3),
          availableStock: available.toFixed(3),
        },
        client: res.client,
        createdBy: res.createdBy,
      };
    })
    .sort((a, b) => {
      const rankDiff =
        RESERVATION_STATUS_ORDER[a.status] - RESERVATION_STATUS_ORDER[b.status];
      if (rankDiff !== 0) {
        return rankDiff;
      }
      return b.createdAtIso.localeCompare(a.createdAtIso);
    });

  const reservableItems: CommercialItemOption[] = rawItems.map((item) => {
    const available = item.currentStock.sub(item.reservedStock);
    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      itemType: item.itemType,
      unitType: item.unitType,
      isCustomTube: item.isCustomTube,
      currentStock: item.currentStock.toFixed(3),
      reservedStock: item.reservedStock.toFixed(3),
      availableStock: available.toFixed(3),
    };
  });

  return {
    reservations,
    reservableItems,
    clients,
    summary: {
      activeCount,
      dispatchedCount,
      cancelledCount,
      totalBlockedQuantity: totalBlocked.toFixed(3),
      distinctActiveClients: activeClientIds.size,
    },
  };
}

export interface SaleOrderItemBaseRow {
  readonly id: string;
  readonly itemId: string;
  readonly sku: string;
  readonly name: string;
  readonly unitType: UnitType;
  readonly isCustomTube: boolean;
  readonly quantitySold: string;
  readonly quantityReturned: string;
  readonly remainingReturnable: string;
  readonly fulfillmentSplitLabel: string | null;
}

export interface SaleOrderItemWithPriceRow extends SaleOrderItemBaseRow {
  readonly unitPriceCop: string;
  readonly lineTotalCop: string;
}

export interface SaleOrderBaseRow {
  readonly id: string;
  readonly saleCode: string;
  readonly status: SaleOrderStatus;
  readonly commitmentDateIso: string | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly hasReturnableItems: boolean;
  readonly client: {
    readonly id: string;
    readonly name: string;
    readonly documentNit: string | null;
  };
  readonly createdBy: {
    readonly id: string;
    readonly name: string;
  };
}

export interface SaleOrderWithPricesRow extends SaleOrderBaseRow {
  readonly items: readonly SaleOrderItemWithPriceRow[];
  readonly orderTotalCop: string;
}

export interface SaleOrderWithoutPricesRow extends SaleOrderBaseRow {
  readonly items: readonly SaleOrderItemBaseRow[];
}

export interface SalesSummary {
  readonly totalOrders: number;
  readonly pendingProductionCount: number;
  readonly readyWarehouseCount: number;
  readonly inTransitCount: number;
  readonly deliveredCount: number;
  readonly withReturnsCount: number;
}

export interface SalesPageDataWithPrices {
  readonly canViewPrices: true;
  readonly orders: readonly SaleOrderWithPricesRow[];
  readonly clients: readonly CommercialClientOption[];
  readonly sellableItems: readonly CommercialItemOption[];
  readonly locations: readonly CommercialLocationOption[];
  readonly summary: SalesSummary;
}

export interface SalesPageDataWithoutPrices {
  readonly canViewPrices: false;
  readonly orders: readonly SaleOrderWithoutPricesRow[];
  readonly clients: readonly CommercialClientOption[];
  readonly sellableItems: readonly CommercialItemOption[];
  readonly locations: readonly CommercialLocationOption[];
  readonly summary: SalesSummary;
}

export type SalesPageData =
  SalesPageDataWithPrices | SalesPageDataWithoutPrices;

function buildSalesSummary(statuses: readonly SaleOrderStatus[]): SalesSummary {
  let pendingProductionCount = 0;
  let readyWarehouseCount = 0;
  let inTransitCount = 0;
  let deliveredCount = 0;
  let withReturnsCount = 0;

  for (const status of statuses) {
    switch (status) {
      case SaleOrderStatus.PENDIENTE_PRODUCCION:
        pendingProductionCount += 1;
        break;
      case SaleOrderStatus.LISTO_ALMACEN:
        readyWarehouseCount += 1;
        break;
      case SaleOrderStatus.EN_TRANSPORTE:
        inTransitCount += 1;
        break;
      case SaleOrderStatus.ENTREGADO:
        deliveredCount += 1;
        break;
      case SaleOrderStatus.DEVOLUCION_PARCIAL:
      case SaleOrderStatus.DEVOLUCION_TOTAL:
        withReturnsCount += 1;
        break;
    }
  }

  return {
    totalOrders: statuses.length,
    pendingProductionCount,
    readyWarehouseCount,
    inTransitCount,
    deliveredCount,
    withReturnsCount,
  };
}

interface SaleLinkedProductionOrder {
  readonly orderCode: string;
  readonly itemId: string;
  readonly targetQuantity: Prisma.Decimal;
  readonly notes: string | null;
}

function buildLineFulfillmentSplitLabel(params: {
  readonly saleCode: string;
  readonly saleStatus: SaleOrderStatus;
  readonly itemId: string;
  readonly unitType: UnitType;
  readonly quantitySold: Prisma.Decimal;
  readonly saleExitMovements: readonly {
    readonly itemId: string;
    readonly quantity: Prisma.Decimal;
  }[];
  readonly linkedProductionOrders: readonly SaleLinkedProductionOrder[];
}): string | null {
  const matchingOps = params.linkedProductionOrders.filter(
    (op) =>
      op.itemId === params.itemId &&
      Boolean(op.notes && op.notes.includes(params.saleCode))
  );

  const unitLabel = UNIT_TYPE_SHORT[params.unitType].toLowerCase();

  if (matchingOps.length > 0) {
    let opTotal = new Prisma.Decimal("0.000");
    for (const op of matchingOps) {
      opTotal = opTotal.add(op.targetQuantity);
    }
    const rawWarehouse = params.quantitySold.sub(opTotal);
    const warehouseQty =
      rawWarehouse.comparedTo(0) > 0
        ? rawWarehouse
        : new Prisma.Decimal("0.000");

    const opSegments = matchingOps
      .map(
        (op) =>
          `${formatDecimalQuantity(op.targetQuantity.toFixed(3), params.unitType)} ${unitLabel} en ${op.orderCode}`
      )
      .join(" + ");

    return `${formatDecimalQuantity(warehouseQty.toFixed(3), params.unitType)} ${unitLabel} de bodega · ${opSegments}`;
  }

  if (params.saleStatus === SaleOrderStatus.PENDIENTE_PRODUCCION) {
    let takenFromWarehouse = new Prisma.Decimal("0.000");
    for (const mov of params.saleExitMovements) {
      if (mov.itemId === params.itemId) {
        takenFromWarehouse = takenFromWarehouse.add(mov.quantity);
      }
    }
    if (takenFromWarehouse.comparedTo(params.quantitySold) < 0) {
      const pendingQty = params.quantitySold.sub(takenFromWarehouse);
      return `${formatDecimalQuantity(takenFromWarehouse.toFixed(3), params.unitType)} ${unitLabel} de bodega · ${formatDecimalQuantity(pendingQty.toFixed(3), params.unitType)} ${unitLabel} pend. producción`;
    }
  }

  return null;
}

function stripAutoBreakdownFromNotes(notes: string | null): string | null {
  if (!notes) {
    return null;
  }
  const cleanedParts = notes
    .split("|")
    .map((part) => part.trim())
    .filter(
      (part) =>
        part.length > 0 && !/:\s*tomadas\s+[\d.,]+.*de bodega;/i.test(part)
    );
  return cleanedParts.length > 0 ? cleanedParts.join(" | ") : null;
}

export async function getSalesPageData(
  subjectOrRole: PermissionSubject | Role
): Promise<SalesPageData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const canViewPrices = canSubjectViewSalePrices(subject);

  const [clients, rawSellableItems, locations, linkedProductionOrders] =
    await Promise.all([
      prisma.thirdParty.findMany({
        where: { type: ThirdPartyType.CLIENTE },
        select: {
          id: true,
          name: true,
          documentNit: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.item.findMany({
        where: {
          active: true,
          itemType: {
            in: [
              ItemType.PRODUCTO_TERMINADO,
              ItemType.SEMI_ELABORADO,
              ItemType.INSUMO_CONSUMIBLE,
            ],
          },
        },
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          unitType: true,
          isCustomTube: true,
          currentStock: true,
          reservedStock: true,
          outputRecipes: {
            where: { active: true },
            select: {
              code: true,
              outputQuantity: true,
              ingredients: {
                select: {
                  quantityRequired: true,
                  materialItem: {
                    select: {
                      sku: true,
                      name: true,
                      unitType: true,
                      currentStock: true,
                      reservedStock: true,
                    },
                  },
                },
              },
            },
            orderBy: { createdAt: "asc" },
            take: 1,
          },
        },
        orderBy: [{ name: "asc" }],
      }),
      prisma.location.findMany({
        select: {
          id: true,
          name: true,
          description: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.productionOrder.findMany({
        where: {
          notes: { contains: "VTA-" },
        },
        select: {
          orderCode: true,
          itemId: true,
          targetQuantity: true,
          notes: true,
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  const sellableItems: CommercialItemOption[] = rawSellableItems.map((item) => {
    const available = item.currentStock.sub(item.reservedStock);
    const firstRecipe = item.outputRecipes[0] ?? null;

    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      itemType: item.itemType,
      unitType: item.unitType,
      isCustomTube: item.isCustomTube,
      currentStock: item.currentStock.toFixed(3),
      reservedStock: item.reservedStock.toFixed(3),
      availableStock: available.toFixed(3),
      activeRecipe: firstRecipe
        ? {
            code: firstRecipe.code,
            outputQuantity: firstRecipe.outputQuantity.toFixed(3),
            ingredients: firstRecipe.ingredients.map((ing) => ({
              sku: ing.materialItem.sku,
              name: ing.materialItem.name,
              unitType: ing.materialItem.unitType,
              quantityRequired: ing.quantityRequired.toFixed(3),
              availableStock: ing.materialItem.currentStock
                .sub(ing.materialItem.reservedStock)
                .toFixed(3),
            })),
          }
        : null,
    };
  });

  if (canViewPrices) {
    const rawOrders = await prisma.saleOrder.findMany({
      select: {
        id: true,
        saleCode: true,
        status: true,
        commitmentDate: true,
        notes: true,
        createdAt: true,
        client: {
          select: {
            id: true,
            name: true,
            documentNit: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
          },
        },
        items: {
          select: {
            id: true,
            itemId: true,
            quantitySold: true,
            quantityReturned: true,
            unitPrice: true,
            item: {
              select: {
                sku: true,
                name: true,
                unitType: true,
                isCustomTube: true,
              },
            },
          },
          orderBy: { item: { name: "asc" } },
        },
        movements: {
          where: { type: MovementType.VENTA_SALIDA },
          select: { itemId: true, quantity: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const orders: SaleOrderWithPricesRow[] = rawOrders.map((order) => {
      let orderTotal = new Prisma.Decimal("0.00");
      let hasReturnableItems = false;

      const items: SaleOrderItemWithPriceRow[] = order.items.map((line) => {
        const remaining = line.quantitySold.sub(line.quantityReturned);
        if (
          remaining.comparedTo(0) > 0 &&
          order.status !== SaleOrderStatus.PENDIENTE_PRODUCCION &&
          order.status !== SaleOrderStatus.DEVOLUCION_TOTAL
        ) {
          hasReturnableItems = true;
        }
        const lineTotal = line.unitPrice.mul(line.quantitySold);
        orderTotal = orderTotal.add(lineTotal);

        return {
          id: line.id,
          itemId: line.itemId,
          sku: line.item.sku,
          name: line.item.name,
          unitType: line.item.unitType,
          isCustomTube: line.item.isCustomTube,
          quantitySold: line.quantitySold.toFixed(3),
          quantityReturned: line.quantityReturned.toFixed(3),
          remainingReturnable: remaining.toFixed(3),
          fulfillmentSplitLabel: buildLineFulfillmentSplitLabel({
            saleCode: order.saleCode,
            saleStatus: order.status,
            itemId: line.itemId,
            unitType: line.item.unitType,
            quantitySold: line.quantitySold,
            saleExitMovements: order.movements,
            linkedProductionOrders,
          }),
          unitPriceCop: line.unitPrice.toFixed(2),
          lineTotalCop: lineTotal.toFixed(2),
        };
      });

      return {
        id: order.id,
        saleCode: order.saleCode,
        status: order.status,
        commitmentDateIso: order.commitmentDate
          ? order.commitmentDate.toISOString()
          : null,
        notes: stripAutoBreakdownFromNotes(order.notes),
        createdAtIso: order.createdAt.toISOString(),
        hasReturnableItems,
        client: order.client,
        createdBy: order.createdBy,
        items,
        orderTotalCop: orderTotal.toFixed(2),
      };
    });

    return {
      canViewPrices: true,
      orders,
      clients,
      sellableItems,
      locations,
      summary: buildSalesSummary(orders.map((o) => o.status)),
    };
  }

  // Privacidad estricta: unitPrice NO se selecciona en SQL para BODEGUERO ni LOGISTICA
  const rawOrders = await prisma.saleOrder.findMany({
    select: {
      id: true,
      saleCode: true,
      status: true,
      commitmentDate: true,
      notes: true,
      createdAt: true,
      client: {
        select: {
          id: true,
          name: true,
          documentNit: true,
        },
      },
      createdBy: {
        select: {
          id: true,
          name: true,
        },
      },
      items: {
        select: {
          id: true,
          itemId: true,
          quantitySold: true,
          quantityReturned: true,
          item: {
            select: {
              sku: true,
              name: true,
              unitType: true,
              isCustomTube: true,
            },
          },
        },
        orderBy: { item: { name: "asc" } },
      },
      movements: {
        where: { type: MovementType.VENTA_SALIDA },
        select: { itemId: true, quantity: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const orders: SaleOrderWithoutPricesRow[] = rawOrders.map((order) => {
    let hasReturnableItems = false;

    const items: SaleOrderItemBaseRow[] = order.items.map((line) => {
      const remaining = line.quantitySold.sub(line.quantityReturned);
      if (
        remaining.comparedTo(0) > 0 &&
        order.status !== SaleOrderStatus.PENDIENTE_PRODUCCION &&
        order.status !== SaleOrderStatus.DEVOLUCION_TOTAL
      ) {
        hasReturnableItems = true;
      }

      return {
        id: line.id,
        itemId: line.itemId,
        sku: line.item.sku,
        name: line.item.name,
        unitType: line.item.unitType,
        isCustomTube: line.item.isCustomTube,
        quantitySold: line.quantitySold.toFixed(3),
        quantityReturned: line.quantityReturned.toFixed(3),
        remainingReturnable: remaining.toFixed(3),
        fulfillmentSplitLabel: buildLineFulfillmentSplitLabel({
          saleCode: order.saleCode,
          saleStatus: order.status,
          itemId: line.itemId,
          unitType: line.item.unitType,
          quantitySold: line.quantitySold,
          saleExitMovements: order.movements,
          linkedProductionOrders,
        }),
      };
    });

    return {
      id: order.id,
      saleCode: order.saleCode,
      status: order.status,
      commitmentDateIso: order.commitmentDate
        ? order.commitmentDate.toISOString()
        : null,
      notes: stripAutoBreakdownFromNotes(order.notes),
      createdAtIso: order.createdAt.toISOString(),
      hasReturnableItems,
      client: order.client,
      createdBy: order.createdBy,
      items,
    };
  });

  return {
    canViewPrices: false,
    orders,
    clients,
    sellableItems,
    locations,
    summary: buildSalesSummary(orders.map((o) => o.status)),
  };
}
