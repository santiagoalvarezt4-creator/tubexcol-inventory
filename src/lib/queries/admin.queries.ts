import {
  ProductionOrderStatus,
  Role,
  ThirdPartyType,
} from "../../generated/prisma/client";
import { prisma } from "../prisma";

export interface CatalogThirdPartyRow {
  readonly id: string;
  readonly name: string;
  readonly documentNit: string | null;
  readonly type: ThirdPartyType;
  readonly contactPhone: string | null;
  readonly totalLinkedDocs: number;
}

export interface CatalogMachineRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  readonly currentItem: {
    readonly sku: string;
    readonly name: string;
  } | null;
  readonly hasRunningOrder: boolean;
  readonly totalOrdersCount: number;
}

export interface CatalogLocationRow {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly lotsCount: number;
  readonly movementsCount: number;
}

export interface CatalogCategoryRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly itemsCount: number;
}

export interface CatalogPageData {
  readonly thirdParties: readonly CatalogThirdPartyRow[];
  readonly machines: readonly CatalogMachineRow[];
  readonly locations: readonly CatalogLocationRow[];
  readonly categories: readonly CatalogCategoryRow[];
}

export async function getCatalogPageData(): Promise<CatalogPageData> {
  const [rawThirdParties, rawMachines, rawLocations, rawCategories] =
    await Promise.all([
      prisma.thirdParty.findMany({
        select: {
          id: true,
          name: true,
          documentNit: true,
          type: true,
          contactPhone: true,
          _count: {
            select: {
              saleOrders: true,
              stockReservations: true,
              suppliedReceipts: true,
            },
          },
        },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      }),
      prisma.machine.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          active: true,
          currentItem: {
            select: { sku: true, name: true },
          },
          productionOrders: {
            where: { status: ProductionOrderStatus.EN_PROCESO },
            select: { id: true },
          },
          _count: {
            select: { productionOrders: true },
          },
        },
        orderBy: { code: "asc" },
      }),
      prisma.location.findMany({
        select: {
          id: true,
          name: true,
          description: true,
          _count: {
            select: {
              lots: true,
              movements: true,
            },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.category.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          _count: {
            select: { items: true },
          },
        },
        orderBy: { name: "asc" },
      }),
    ]);

  return {
    thirdParties: rawThirdParties.map((tp) => ({
      id: tp.id,
      name: tp.name,
      documentNit: tp.documentNit,
      type: tp.type,
      contactPhone: tp.contactPhone,
      totalLinkedDocs:
        tp._count.saleOrders +
        tp._count.stockReservations +
        tp._count.suppliedReceipts,
    })),
    machines: rawMachines.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      active: m.active,
      currentItem: m.currentItem,
      hasRunningOrder: m.productionOrders.length > 0,
      totalOrdersCount: m._count.productionOrders,
    })),
    locations: rawLocations.map((loc) => ({
      id: loc.id,
      name: loc.name,
      description: loc.description,
      lotsCount: loc._count.lots,
      movementsCount: loc._count.movements,
    })),
    categories: rawCategories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      itemsCount: cat._count.items,
    })),
  };
}

export interface ManagedUserRow {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
  readonly active: boolean;
  readonly createdAtIso: string;
}

export interface UsersPageData {
  readonly users: readonly ManagedUserRow[];
  readonly activeCount: number;
  readonly inactiveCount: number;
}

export async function getUsersPageData(): Promise<UsersPageData> {
  const rawUsers = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      active: true,
      createdAt: true,
    },
    orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }],
  });

  let activeCount = 0;
  let inactiveCount = 0;

  const users: ManagedUserRow[] = rawUsers.map((u) => {
    if (u.active) {
      activeCount += 1;
    } else {
      inactiveCount += 1;
    }
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      active: u.active,
      createdAtIso: u.createdAt.toISOString(),
    };
  });

  return {
    users,
    activeCount,
    inactiveCount,
  };
}
