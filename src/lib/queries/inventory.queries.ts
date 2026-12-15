import {
  ItemType,
  LotStatus,
  Prisma,
  Role,
  UnitType,
} from "../../generated/prisma/client";
import { canSubjectViewCosts, type PermissionSubject } from "../auth/roles";
import { prisma } from "../prisma";

export interface CategoryOption {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface LocationOption {
  readonly id: string;
  readonly name: string;
}

export interface StandardInventoryItemRow {
  readonly id: string;
  readonly sku: string;
  readonly barcode: string;
  readonly name: string;
  readonly description: string | null;
  readonly itemType: ItemType;
  readonly isCustomTube: boolean;
  readonly unitType: UnitType;
  readonly diameter: string | null;
  readonly lengthMeters: string | null;
  readonly currentStock: string;
  readonly reservedStock: string;
  readonly availableStock: string;
  readonly minStock: string;
  readonly active: boolean;
  readonly category: CategoryOption;
  readonly lotsCount: number;
  readonly canDeleteSafely: boolean;
}

export interface CostAwareInventoryItemRow extends StandardInventoryItemRow {
  readonly unitCostCop: string;
  readonly totalValueCop: string;
}

export interface InventoryLotRow {
  readonly id: string;
  readonly lotBarcode: string;
  readonly status: LotStatus;
  readonly quantity: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly item: {
    readonly id: string;
    readonly sku: string;
    readonly barcode: string;
    readonly name: string;
    readonly itemType: ItemType;
    readonly isCustomTube: boolean;
    readonly unitType: UnitType;
    readonly currentStock: string;
    readonly reservedStock: string;
    readonly availableStock: string;
  };
  readonly location: {
    readonly id: string;
    readonly name: string;
  };
  readonly productionOrder: {
    readonly id: string;
    readonly orderCode: string;
    readonly machineCode: string;
  } | null;
}

interface InventoryPageBaseData {
  readonly activeItemsCount: number;
  readonly discontinuedItemsCount: number;
  readonly lots: readonly InventoryLotRow[];
  readonly categories: readonly CategoryOption[];
  readonly locations: readonly LocationOption[];
}

export type InventoryPageData =
  | (InventoryPageBaseData & {
      readonly canViewCosts: true;
      readonly items: readonly CostAwareInventoryItemRow[];
      readonly totalValuationCop: string;
    })
  | (InventoryPageBaseData & {
      readonly canViewCosts: false;
      readonly items: readonly StandardInventoryItemRow[];
    });

/**
 * Consulta unificada de Inventario (`Item`) y Lotes Físicos (`InventoryLot`).
 * Regla estricta de seguridad: `unitCost` y valorización en COP solo se seleccionan
 * en Prisma cuando `canSubjectViewCosts(subject)` es `true` (`ADMIN`, `SUPERADMIN` y `CONTABILIDAD`).
 */
export async function getInventoryPageData(
  subjectOrRole: PermissionSubject | Role
): Promise<InventoryPageData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const showCosts = canSubjectViewCosts(subject);

  const [categories, locations, rawLots] = await Promise.all([
    prisma.category.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.location.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.inventoryLot.findMany({
      select: {
        id: true,
        lotBarcode: true,
        status: true,
        quantity: true,
        createdAt: true,
        updatedAt: true,
        item: {
          select: {
            id: true,
            sku: true,
            barcode: true,
            name: true,
            itemType: true,
            isCustomTube: true,
            unitType: true,
            currentStock: true,
            reservedStock: true,
          },
        },
        location: {
          select: { id: true, name: true },
        },
        productionOrder: {
          select: {
            id: true,
            orderCode: true,
            machine: { select: { code: true } },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 250,
    }),
  ]);

  const lots: InventoryLotRow[] = rawLots.map((lot) => ({
    id: lot.id,
    lotBarcode: lot.lotBarcode,
    status: lot.status,
    quantity: lot.quantity.toFixed(3),
    createdAtIso: lot.createdAt.toISOString(),
    updatedAtIso: lot.updatedAt.toISOString(),
    item: {
      id: lot.item.id,
      sku: lot.item.sku,
      barcode: lot.item.barcode,
      name: lot.item.name,
      itemType: lot.item.itemType,
      isCustomTube: lot.item.isCustomTube,
      unitType: lot.item.unitType,
      currentStock: lot.item.currentStock.toFixed(3),
      reservedStock: lot.item.reservedStock.toFixed(3),
      availableStock: lot.item.currentStock
        .sub(lot.item.reservedStock)
        .toFixed(3),
    },
    location: lot.location,
    productionOrder: lot.productionOrder
      ? {
          id: lot.productionOrder.id,
          orderCode: lot.productionOrder.orderCode,
          machineCode: lot.productionOrder.machine.code,
        }
      : null,
  }));

  if (showCosts) {
    const rawItems = await prisma.item.findMany({
      select: {
        id: true,
        sku: true,
        barcode: true,
        name: true,
        description: true,
        itemType: true,
        isCustomTube: true,
        unitType: true,
        diameter: true,
        lengthMeters: true,
        currentStock: true,
        reservedStock: true,
        minStock: true,
        unitCost: true,
        active: true,
        category: { select: { id: true, name: true, slug: true } },
        _count: {
          select: {
            lots: true,
            movements: true,
            productionOrders: true,
            saleItems: true,
            reservations: true,
            quotationItems: true,
            outputRecipes: true,
            usedInRecipes: true,
            rawMaterialReceipts: true,
            assignedMachines: true,
          },
        },
      },
      orderBy: [{ active: "desc" }, { itemType: "asc" }, { sku: "asc" }],
    });

    let totalValuation = new Prisma.Decimal(0);
    let activeItemsCount = 0;
    let discontinuedItemsCount = 0;
    const items: CostAwareInventoryItemRow[] = rawItems.map((item) => {
      const available = item.currentStock.sub(item.reservedStock);
      const lineValue = item.unitCost.mul(item.currentStock);
      totalValuation = totalValuation.add(lineValue);
      if (item.active) {
        activeItemsCount += 1;
      } else {
        discontinuedItemsCount += 1;
      }
      const totalLinked =
        item._count.lots +
        item._count.movements +
        item._count.productionOrders +
        item._count.saleItems +
        item._count.reservations +
        item._count.quotationItems +
        item._count.outputRecipes +
        item._count.usedInRecipes +
        item._count.rawMaterialReceipts +
        item._count.assignedMachines;
      const canDeleteSafely =
        totalLinked === 0 &&
        item.currentStock.comparedTo(0) === 0 &&
        item.reservedStock.comparedTo(0) === 0;

      return {
        id: item.id,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        description: item.description,
        itemType: item.itemType,
        isCustomTube: item.isCustomTube,
        unitType: item.unitType,
        diameter: item.diameter,
        lengthMeters: item.lengthMeters ? item.lengthMeters.toFixed(2) : null,
        currentStock: item.currentStock.toFixed(3),
        reservedStock: item.reservedStock.toFixed(3),
        availableStock: available.toFixed(3),
        minStock: item.minStock.toFixed(3),
        active: item.active,
        category: item.category,
        lotsCount: item._count.lots,
        canDeleteSafely,
        unitCostCop: item.unitCost.toFixed(2),
        totalValueCop: lineValue.toFixed(2),
      };
    });

    return {
      canViewCosts: true,
      items,
      activeItemsCount,
      discontinuedItemsCount,
      totalValuationCop: totalValuation.toFixed(2),
      lots,
      categories,
      locations,
    };
  }

  // Roles sin visibilidad de costos: `unitCost` nunca se selecciona en Prisma
  const rawItems = await prisma.item.findMany({
    select: {
      id: true,
      sku: true,
      barcode: true,
      name: true,
      description: true,
      itemType: true,
      isCustomTube: true,
      unitType: true,
      diameter: true,
      lengthMeters: true,
      currentStock: true,
      reservedStock: true,
      minStock: true,
      active: true,
      category: { select: { id: true, name: true, slug: true } },
      _count: {
        select: {
          lots: true,
          movements: true,
          productionOrders: true,
          saleItems: true,
          reservations: true,
          quotationItems: true,
          outputRecipes: true,
          usedInRecipes: true,
          rawMaterialReceipts: true,
          assignedMachines: true,
        },
      },
    },
    orderBy: [{ active: "desc" }, { itemType: "asc" }, { sku: "asc" }],
  });

  let activeItemsCount = 0;
  let discontinuedItemsCount = 0;
  const items: StandardInventoryItemRow[] = rawItems.map((item) => {
    const available = item.currentStock.sub(item.reservedStock);
    if (item.active) {
      activeItemsCount += 1;
    } else {
      discontinuedItemsCount += 1;
    }
    const totalLinked =
      item._count.lots +
      item._count.movements +
      item._count.productionOrders +
      item._count.saleItems +
      item._count.reservations +
      item._count.quotationItems +
      item._count.outputRecipes +
      item._count.usedInRecipes +
      item._count.rawMaterialReceipts +
      item._count.assignedMachines;
    const canDeleteSafely =
      totalLinked === 0 &&
      item.currentStock.comparedTo(0) === 0 &&
      item.reservedStock.comparedTo(0) === 0;
    return {
      id: item.id,
      sku: item.sku,
      barcode: item.barcode,
      name: item.name,
      description: item.description,
      itemType: item.itemType,
      isCustomTube: item.isCustomTube,
      unitType: item.unitType,
      diameter: item.diameter,
      lengthMeters: item.lengthMeters ? item.lengthMeters.toFixed(2) : null,
      currentStock: item.currentStock.toFixed(3),
      reservedStock: item.reservedStock.toFixed(3),
      availableStock: available.toFixed(3),
      minStock: item.minStock.toFixed(3),
      active: item.active,
      category: item.category,
      lotsCount: item._count.lots,
      canDeleteSafely,
    };
  });

  return {
    canViewCosts: false,
    items,
    activeItemsCount,
    discontinuedItemsCount,
    lots,
    categories,
    locations,
  };
}
