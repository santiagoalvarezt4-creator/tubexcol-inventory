import {
  ItemType,
  LotStatus,
  MovementType,
  Role,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/client";
import { prisma } from "../prisma";

export interface KardexMovementRow {
  readonly id: string;
  readonly type: MovementType;
  readonly quantity: string;
  readonly previousStock: string;
  readonly newStock: string;
  readonly referenceDoc: string | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly item: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly itemType: ItemType;
    readonly unitType: UnitType;
  };
  readonly location: {
    readonly id: string;
    readonly name: string;
  };
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly role: Role;
  };
  readonly thirdParty: {
    readonly id: string;
    readonly name: string;
    readonly type: ThirdPartyType;
  } | null;
  readonly lot: {
    readonly id: string;
    readonly lotBarcode: string;
    readonly status: LotStatus;
  } | null;
  readonly productionOrder: {
    readonly id: string;
    readonly orderCode: string;
  } | null;
  readonly saleOrder: {
    readonly id: string;
    readonly saleCode: string;
  } | null;
}

export interface KardexItemOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly currentStock: string;
  readonly reservedStock: string;
  readonly availableStock: string;
}

export interface KardexLocationOption {
  readonly id: string;
  readonly name: string;
}

export interface KardexPageData {
  readonly movements: readonly KardexMovementRow[];
  readonly items: readonly KardexItemOption[];
  readonly locations: readonly KardexLocationOption[];
  readonly totalRecords: number;
}

export async function getKardexPageData(): Promise<KardexPageData> {
  const [rawMovements, rawItems, locations, totalRecords] = await Promise.all([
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
        item: {
          select: {
            id: true,
            sku: true,
            name: true,
            itemType: true,
            unitType: true,
          },
        },
        location: {
          select: {
            id: true,
            name: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        thirdParty: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
        lot: {
          select: {
            id: true,
            lotBarcode: true,
            status: true,
          },
        },
        productionOrder: {
          select: {
            id: true,
            orderCode: true,
          },
        },
        saleOrder: {
          select: {
            id: true,
            saleCode: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 500,
    }),
    prisma.item.findMany({
      where: { active: true },
      select: {
        id: true,
        sku: true,
        name: true,
        itemType: true,
        unitType: true,
        currentStock: true,
        reservedStock: true,
      },
      orderBy: [{ itemType: "asc" }, { name: "asc" }],
    }),
    prisma.location.findMany({
      select: {
        id: true,
        name: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.inventoryMovement.count(),
  ]);

  const movements: KardexMovementRow[] = rawMovements.map((m) => ({
    id: m.id,
    type: m.type,
    quantity: m.quantity.toFixed(3),
    previousStock: m.previousStock.toFixed(3),
    newStock: m.newStock.toFixed(3),
    referenceDoc: m.referenceDoc,
    notes: m.notes,
    createdAtIso: m.createdAt.toISOString(),
    item: m.item,
    location: m.location,
    user: m.user,
    thirdParty: m.thirdParty,
    lot: m.lot,
    productionOrder: m.productionOrder,
    saleOrder: m.saleOrder,
  }));

  const items: KardexItemOption[] = rawItems.map((item) => {
    const available = item.currentStock.sub(item.reservedStock);
    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      itemType: item.itemType,
      unitType: item.unitType,
      currentStock: item.currentStock.toFixed(3),
      reservedStock: item.reservedStock.toFixed(3),
      availableStock: available.toFixed(3),
    };
  });

  return {
    movements,
    items,
    locations,
    totalRecords,
  };
}
