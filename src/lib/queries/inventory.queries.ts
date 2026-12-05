import {
  MovementType,
  Prisma,
  Role,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/client";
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

export interface ThirdPartyOption {
  readonly id: string;
  readonly name: string;
  readonly type: ThirdPartyType;
}

export interface ProductSelectOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly currentStock: number;
  readonly unitType: UnitType;
}

export interface StandardInventoryProductRow {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly description: string | null;
  readonly diameter: string | null;
  readonly unitType: UnitType;
  readonly currentStock: number;
  readonly minStock: number;
  readonly active: boolean;
  readonly category: CategoryOption;
}

export interface AdminInventoryProductRow extends StandardInventoryProductRow {
  readonly unitCostCop: string;
  readonly totalValueCop: string;
}

export type InventoryPageData =
  | {
      readonly canViewCosts: true;
      readonly products: readonly AdminInventoryProductRow[];
      readonly totalValuationCop: string;
      readonly categories: readonly CategoryOption[];
      readonly locations: readonly LocationOption[];
      readonly thirdParties: readonly ThirdPartyOption[];
    }
  | {
      readonly canViewCosts: false;
      readonly products: readonly StandardInventoryProductRow[];
      readonly categories: readonly CategoryOption[];
      readonly locations: readonly LocationOption[];
      readonly thirdParties: readonly ThirdPartyOption[];
    };

/**
 * Consulta de inventario con aislamiento estricto de costos por rol en Prisma:
 * `unitCost` nunca se selecciona ni serializa cuando el rol es distinto de `ADMIN`.
 */
export async function getInventoryPageData(
  role: Role
): Promise<InventoryPageData> {
  const [categories, locations, thirdParties] = await Promise.all([
    prisma.category.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.location.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.thirdParty.findMany({
      select: { id: true, name: true, type: true },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    }),
  ]);

  if (role === Role.ADMIN) {
    const rawProducts = await prisma.product.findMany({
      select: {
        id: true,
        sku: true,
        name: true,
        description: true,
        diameter: true,
        unitType: true,
        currentStock: true,
        minStock: true,
        active: true,
        unitCost: true,
        category: {
          select: { id: true, name: true, slug: true },
        },
      },
      orderBy: [{ active: "desc" }, { sku: "asc" }],
    });

    let totalValuation = new Prisma.Decimal(0);
    const products: AdminInventoryProductRow[] = rawProducts.map((product) => {
      const lineValue = product.unitCost.mul(product.currentStock);
      totalValuation = totalValuation.add(lineValue);

      return {
        id: product.id,
        sku: product.sku,
        name: product.name,
        description: product.description,
        diameter: product.diameter,
        unitType: product.unitType,
        currentStock: product.currentStock,
        minStock: product.minStock,
        active: product.active,
        category: product.category,
        unitCostCop: product.unitCost.toFixed(2),
        totalValueCop: lineValue.toFixed(2),
      };
    });

    return {
      canViewCosts: true,
      products,
      totalValuationCop: totalValuation.toFixed(2),
      categories,
      locations,
      thirdParties,
    };
  }

  const products = await prisma.product.findMany({
    select: {
      id: true,
      sku: true,
      name: true,
      description: true,
      diameter: true,
      unitType: true,
      currentStock: true,
      minStock: true,
      active: true,
      category: {
        select: { id: true, name: true, slug: true },
      },
    },
    orderBy: [{ active: "desc" }, { sku: "asc" }],
  });

  return {
    canViewCosts: false,
    products,
    categories,
    locations,
    thirdParties,
  };
}

export interface KardexMovementRow {
  readonly id: string;
  readonly type: MovementType;
  readonly quantity: number;
  readonly previousStock: number;
  readonly newStock: number;
  readonly referenceDoc: string | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly product: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly unitType: UnitType;
  };
  readonly location: {
    readonly id: string;
    readonly name: string;
  };
  readonly thirdParty: {
    readonly id: string;
    readonly name: string;
    readonly type: ThirdPartyType;
  } | null;
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly role: Role;
  };
}

export interface KardexPageData {
  readonly movements: readonly KardexMovementRow[];
  readonly products: readonly ProductSelectOption[];
  readonly locations: readonly LocationOption[];
  readonly thirdParties: readonly ThirdPartyOption[];
}

export async function getKardexPageData(): Promise<KardexPageData> {
  const [rawMovements, products, locations, thirdParties] = await Promise.all([
    prisma.inventoryMovement.findMany({
      select: {
        id: true,
        type: true,
        quantity: true,
        previousStock: true,
        newStock: true,
        referenceDoc: true,
        notes: true,
        createdAt: true,
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            unitType: true,
          },
        },
        location: {
          select: { id: true, name: true },
        },
        thirdParty: {
          select: { id: true, name: true, type: true },
        },
        user: {
          select: { id: true, name: true, role: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 250,
    }),
    prisma.product.findMany({
      where: { active: true },
      select: {
        id: true,
        sku: true,
        name: true,
        currentStock: true,
        unitType: true,
      },
      orderBy: { sku: "asc" },
    }),
    prisma.location.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.thirdParty.findMany({
      select: { id: true, name: true, type: true },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    }),
  ]);

  const movements: KardexMovementRow[] = rawMovements.map((movement) => ({
    id: movement.id,
    type: movement.type,
    quantity: movement.quantity,
    previousStock: movement.previousStock,
    newStock: movement.newStock,
    referenceDoc: movement.referenceDoc,
    notes: movement.notes,
    createdAtIso: movement.createdAt.toISOString(),
    product: movement.product,
    location: movement.location,
    thirdParty: movement.thirdParty,
    user: movement.user,
  }));

  return {
    movements,
    products,
    locations,
    thirdParties,
  };
}
