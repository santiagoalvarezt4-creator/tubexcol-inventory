import {
  ItemType,
  LotStatus,
  MovementType,
  Prisma,
  Role,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/client";
import { canSubjectViewCosts, type PermissionSubject } from "../auth/roles";
import { prisma } from "../prisma";

export interface KardexMovementBaseRow {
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
    readonly documentNit: string | null;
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

export interface CostAwareKardexMovementRow extends KardexMovementBaseRow {
  readonly unitValueCop: string;
  readonly totalValueCop: string;
}

export type KardexMovementRow =
  KardexMovementBaseRow | CostAwareKardexMovementRow;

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

interface KardexPageBaseData {
  readonly items: readonly KardexItemOption[];
  readonly locations: readonly KardexLocationOption[];
  readonly totalRecords: number;
}

export type KardexPageData =
  | (KardexPageBaseData & {
      readonly canViewCosts: true;
      readonly movements: readonly CostAwareKardexMovementRow[];
    })
  | (KardexPageBaseData & {
      readonly canViewCosts: false;
      readonly movements: readonly KardexMovementBaseRow[];
    });

/**
 * Consulta auditable del Kardex.
 * Privacidad estricta (`AGENTS.md` §3): `unitCost` y valorizaciones COP para exportación
 * World Office solo se seleccionan en Prisma cuando `canSubjectViewCosts(subject)` es `true`
 * (`ADMIN`, `SUPERADMIN` y `CONTABILIDAD`).
 */
export async function getKardexPageData(
  subjectOrRole: PermissionSubject | Role
): Promise<KardexPageData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const showCosts = canSubjectViewCosts(subject);

  const [rawItems, locations, totalRecords] = await Promise.all([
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

  if (showCosts) {
    const zero = new Prisma.Decimal(0);
    const rawMovements = await prisma.inventoryMovement.findMany({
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
            unitCost: true,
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
            documentNit: true,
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
            items: {
              select: {
                itemId: true,
                unitPrice: true,
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 500,
    });

    const movements: CostAwareKardexMovementRow[] = rawMovements.map((m) => {
      const isSaleOrReturn =
        m.type === MovementType.VENTA_SALIDA ||
        m.type === MovementType.DEVOLUCION_CLIENTE;
      const matchedSaleLine = isSaleOrReturn
        ? m.saleOrder?.items.find((line) => line.itemId === m.item.id)
        : undefined;

      const unitValue =
        matchedSaleLine && matchedSaleLine.unitPrice.comparedTo(zero) > 0
          ? matchedSaleLine.unitPrice
          : m.item.unitCost;
      const totalValue = unitValue
        .mul(m.quantity)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      return {
        id: m.id,
        type: m.type,
        quantity: m.quantity.toFixed(3),
        previousStock: m.previousStock.toFixed(3),
        newStock: m.newStock.toFixed(3),
        referenceDoc: m.referenceDoc,
        notes: m.notes,
        createdAtIso: m.createdAt.toISOString(),
        item: {
          id: m.item.id,
          sku: m.item.sku,
          name: m.item.name,
          itemType: m.item.itemType,
          unitType: m.item.unitType,
        },
        location: m.location,
        user: m.user,
        thirdParty: m.thirdParty,
        lot: m.lot,
        productionOrder: m.productionOrder,
        saleOrder: m.saleOrder
          ? { id: m.saleOrder.id, saleCode: m.saleOrder.saleCode }
          : null,
        unitValueCop: unitValue.toFixed(2),
        totalValueCop: totalValue.toFixed(2),
      };
    });

    return {
      canViewCosts: true,
      movements,
      items,
      locations,
      totalRecords,
    };
  }

  // Roles sin permiso de costos: `unitCost` y `unitPrice` excluidos de la consulta SQL
  const rawMovements = await prisma.inventoryMovement.findMany({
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
          documentNit: true,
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
  });

  const movements: KardexMovementBaseRow[] = rawMovements.map((m) => ({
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

  return {
    canViewCosts: false,
    movements,
    items,
    locations,
    totalRecords,
  };
}
