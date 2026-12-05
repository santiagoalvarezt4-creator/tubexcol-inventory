import {
  MovementType,
  Prisma,
  Role,
  UnitType,
} from "../../generated/prisma/client";
import { prisma } from "../prisma";
import type {
  LocationOption,
  ProductSelectOption,
  ThirdPartyOption,
} from "./inventory.queries";

export interface DashboardAlertProduct {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly diameter: string | null;
  readonly unitType: UnitType;
  readonly currentStock: number;
  readonly minStock: number;
  readonly categoryName: string;
}

export interface DashboardRecentMovement {
  readonly id: string;
  readonly type: MovementType;
  readonly quantity: number;
  readonly previousStock: number;
  readonly newStock: number;
  readonly referenceDoc: string | null;
  readonly createdAtIso: string;
  readonly productSku: string;
  readonly productName: string;
  readonly locationName: string;
  readonly userName: string;
}

export interface DashboardQuickActionOptions {
  readonly products: readonly ProductSelectOption[];
  readonly locations: readonly LocationOption[];
  readonly thirdParties: readonly ThirdPartyOption[];
}

interface DashboardPageBaseData {
  readonly totalActiveProducts: number;
  readonly lowStockCount: number;
  readonly outOfStockCount: number;
  readonly movementsTodayCount: number;
  readonly alertProducts: readonly DashboardAlertProduct[];
  readonly recentMovements: readonly DashboardRecentMovement[];
  readonly quickActionOptions: DashboardQuickActionOptions | null;
}

export type DashboardPageData =
  | (DashboardPageBaseData & {
      readonly canViewCosts: true;
      readonly totalValuationCop: string;
    })
  | (DashboardPageBaseData & {
      readonly canViewCosts: false;
    });

function getStartOfTodayColombia(): Date {
  const colombiaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return new Date(`${colombiaDate}T00:00:00-05:00`);
}

function sortAlertProducts(
  items: DashboardAlertProduct[]
): DashboardAlertProduct[] {
  return items.sort((a, b) => {
    if (a.currentStock === 0 && b.currentStock > 0) {
      return -1;
    }
    if (b.currentStock === 0 && a.currentStock > 0) {
      return 1;
    }
    const deficitA = a.minStock - a.currentStock;
    const deficitB = b.minStock - b.currentStock;
    if (deficitB !== deficitA) {
      return deficitB - deficitA;
    }
    return a.sku.localeCompare(b.sku);
  });
}

/**
 * Consulta operativa del Panel General.
 * Regla estricta de seguridad: `unitCost` solo se selecciona y valoriza con `Decimal`
 * cuando el rol autenticado es `ADMIN`.
 */
export async function getDashboardPageData(
  role: Role
): Promise<DashboardPageData> {
  const startOfToday = getStartOfTodayColombia();
  const canRegisterMovement = role === Role.ADMIN || role === Role.BODEGUERO;

  const [movementsTodayCount, rawRecentMovements, locations, thirdParties] =
    await Promise.all([
      prisma.inventoryMovement.count({
        where: {
          createdAt: { gte: startOfToday },
        },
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
          product: {
            select: { sku: true, name: true },
          },
          location: {
            select: { name: true },
          },
          user: {
            select: { name: true },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
      }),
      canRegisterMovement
        ? prisma.location.findMany({
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          })
        : Promise.resolve<LocationOption[]>([]),
      canRegisterMovement
        ? prisma.thirdParty.findMany({
            select: { id: true, name: true, type: true },
            orderBy: [{ type: "asc" }, { name: "asc" }],
          })
        : Promise.resolve<ThirdPartyOption[]>([]),
    ]);

  const recentMovements: DashboardRecentMovement[] = rawRecentMovements.map(
    (movement) => ({
      id: movement.id,
      type: movement.type,
      quantity: movement.quantity,
      previousStock: movement.previousStock,
      newStock: movement.newStock,
      referenceDoc: movement.referenceDoc,
      createdAtIso: movement.createdAt.toISOString(),
      productSku: movement.product.sku,
      productName: movement.product.name,
      locationName: movement.location.name,
      userName: movement.user.name,
    })
  );

  if (role === Role.ADMIN) {
    const activeProducts = await prisma.product.findMany({
      where: { active: true },
      select: {
        id: true,
        sku: true,
        name: true,
        diameter: true,
        unitType: true,
        currentStock: true,
        minStock: true,
        unitCost: true,
        category: {
          select: { name: true },
        },
      },
      orderBy: { sku: "asc" },
    });

    let totalValuation = new Prisma.Decimal(0);
    let outOfStockCount = 0;
    const alertProducts: DashboardAlertProduct[] = [];

    for (const product of activeProducts) {
      totalValuation = totalValuation.add(
        product.unitCost.mul(product.currentStock)
      );

      if (product.currentStock === 0) {
        outOfStockCount += 1;
      }

      if (product.currentStock <= product.minStock) {
        alertProducts.push({
          id: product.id,
          sku: product.sku,
          name: product.name,
          diameter: product.diameter,
          unitType: product.unitType,
          currentStock: product.currentStock,
          minStock: product.minStock,
          categoryName: product.category.name,
        });
      }
    }

    const quickActionOptions: DashboardQuickActionOptions = {
      products: activeProducts.map((product) => ({
        id: product.id,
        sku: product.sku,
        name: product.name,
        currentStock: product.currentStock,
        unitType: product.unitType,
      })),
      locations,
      thirdParties,
    };

    return {
      canViewCosts: true,
      totalValuationCop: totalValuation.toFixed(2),
      totalActiveProducts: activeProducts.length,
      lowStockCount: alertProducts.length,
      outOfStockCount,
      movementsTodayCount,
      alertProducts: sortAlertProducts(alertProducts),
      recentMovements,
      quickActionOptions,
    };
  }

  const activeProducts = await prisma.product.findMany({
    where: { active: true },
    select: {
      id: true,
      sku: true,
      name: true,
      diameter: true,
      unitType: true,
      currentStock: true,
      minStock: true,
      category: {
        select: { name: true },
      },
    },
    orderBy: { sku: "asc" },
  });

  let outOfStockCount = 0;
  const alertProducts: DashboardAlertProduct[] = [];

  for (const product of activeProducts) {
    if (product.currentStock === 0) {
      outOfStockCount += 1;
    }

    if (product.currentStock <= product.minStock) {
      alertProducts.push({
        id: product.id,
        sku: product.sku,
        name: product.name,
        diameter: product.diameter,
        unitType: product.unitType,
        currentStock: product.currentStock,
        minStock: product.minStock,
        categoryName: product.category.name,
      });
    }
  }

  const quickActionOptions: DashboardQuickActionOptions | null =
    canRegisterMovement
      ? {
          products: activeProducts.map((product) => ({
            id: product.id,
            sku: product.sku,
            name: product.name,
            currentStock: product.currentStock,
            unitType: product.unitType,
          })),
          locations,
          thirdParties,
        }
      : null;

  return {
    canViewCosts: false,
    totalActiveProducts: activeProducts.length,
    lowStockCount: alertProducts.length,
    outOfStockCount,
    movementsTodayCount,
    alertProducts: sortAlertProducts(alertProducts),
    recentMovements,
    quickActionOptions,
  };
}
