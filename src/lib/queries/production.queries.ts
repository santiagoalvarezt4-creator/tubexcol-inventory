import {
  ItemType,
  LotStatus,
  Prisma,
  ProductionOrderStatus,
  UnitType,
} from "../../generated/prisma/client";
import { prisma } from "../prisma";
import { RECIPE_OUTPUT_ITEM_TYPES } from "../../validations/recipe.schema";

export interface MachineStatusCardView {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  readonly activeOrder: {
    readonly id: string;
    readonly orderCode: string;
    readonly itemSku: string;
    readonly itemName: string;
    readonly unitType: UnitType;
    readonly recipeCode: string;
    readonly recipeName: string;
    readonly targetQuantity: string;
    readonly producedQuantity: string;
    readonly operatorName: string;
    readonly commitmentDateIso: string | null;
    readonly lotBarcode: string | null;
  } | null;
}

export interface ProductionOrderIngredientSpec {
  readonly materialItemId: string;
  readonly materialSku: string;
  readonly materialName: string;
  readonly materialType: ItemType;
  readonly unitType: UnitType;
  readonly quantityRequired: string;
  readonly availableStock: string;
}

export interface ProductionOrderLotView {
  readonly id: string;
  readonly lotBarcode: string;
  readonly status: LotStatus;
  readonly quantity: string;
  readonly locationName: string;
  readonly itemSku: string;
}

export interface ProductionOrderRowView {
  readonly id: string;
  readonly orderCode: string;
  readonly status: ProductionOrderStatus;
  readonly targetQuantity: string;
  readonly producedQuantity: string;
  readonly scrapQuantityKg: string;
  readonly commitmentDateIso: string | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly item: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly diameter: string | null;
    readonly unitType: UnitType;
  };
  readonly recipe: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly outputQuantity: string;
    readonly totalWeightKg: string;
    readonly ingredients: readonly ProductionOrderIngredientSpec[];
  };
  readonly machine: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  };
  readonly operator: {
    readonly id: string;
    readonly name: string;
  };
  readonly primaryLotBarcode: string | null;
  readonly lots: readonly ProductionOrderLotView[];
}

export interface FormulatedItemOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unitType: UnitType;
  readonly recipes: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly hasScrap: boolean;
  }[];
}

export interface ProductionLocationOption {
  readonly id: string;
  readonly name: string;
}

export interface ProductionPageData {
  readonly serverNowIso: string;
  readonly machines: readonly MachineStatusCardView[];
  readonly orders: readonly ProductionOrderRowView[];
  readonly formulatedItems: readonly FormulatedItemOption[];
  readonly locations: readonly ProductionLocationOption[];
  readonly scrapItemLabel: string | null;
}

const STATUS_SORT_PRIORITY: Readonly<Record<ProductionOrderStatus, number>> = {
  [ProductionOrderStatus.EN_PROCESO]: 0,
  [ProductionOrderStatus.PROGRAMADA]: 1,
  [ProductionOrderStatus.FINALIZADA]: 2,
  [ProductionOrderStatus.CANCELADA]: 3,
};

/**
 * Consulta del módulo de Producción y Máquinas.
 * Nota de seguridad: nunca selecciona ni serializa `unitCost` de ningún ítem.
 */
export async function getProductionPageData(): Promise<ProductionPageData> {
  const [rawMachines, rawOrders, rawFormulatedItems, locations, scrapItem] =
    await Promise.all([
      prisma.machine.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          active: true,
          productionOrders: {
            where: { status: ProductionOrderStatus.EN_PROCESO },
            select: {
              id: true,
              orderCode: true,
              targetQuantity: true,
              producedQuantity: true,
              commitmentDate: true,
              item: { select: { sku: true, name: true, unitType: true } },
              recipe: { select: { code: true, name: true } },
              operator: { select: { name: true } },
              lots: {
                where: { status: LotStatus.EN_PRODUCCION },
                select: { lotBarcode: true },
                take: 1,
              },
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
        orderBy: { code: "asc" },
      }),
      prisma.productionOrder.findMany({
        select: {
          id: true,
          orderCode: true,
          status: true,
          targetQuantity: true,
          producedQuantity: true,
          scrapQuantityKg: true,
          commitmentDate: true,
          notes: true,
          createdAt: true,
          item: {
            select: {
              id: true,
              sku: true,
              name: true,
              diameter: true,
              unitType: true,
            },
          },
          recipe: {
            select: {
              id: true,
              code: true,
              name: true,
              outputQuantity: true,
              ingredients: {
                select: {
                  materialItemId: true,
                  quantityRequired: true,
                  materialItem: {
                    select: {
                      sku: true,
                      name: true,
                      itemType: true,
                      unitType: true,
                      currentStock: true,
                      reservedStock: true,
                    },
                  },
                },
                orderBy: { quantityRequired: "desc" },
              },
            },
          },
          machine: {
            select: { id: true, code: true, name: true },
          },
          operator: {
            select: { id: true, name: true },
          },
          lots: {
            select: {
              id: true,
              lotBarcode: true,
              status: true,
              quantity: true,
              location: { select: { name: true } },
              item: { select: { sku: true } },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
      }),
      prisma.item.findMany({
        where: {
          active: true,
          itemType: { in: [...RECIPE_OUTPUT_ITEM_TYPES] },
          outputRecipes: { some: { active: true } },
        },
        select: {
          id: true,
          sku: true,
          name: true,
          unitType: true,
          outputRecipes: {
            where: { active: true },
            select: {
              id: true,
              code: true,
              name: true,
              ingredients: {
                select: {
                  materialItem: { select: { itemType: true } },
                },
              },
            },
            orderBy: { code: "asc" },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.location.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.item.findFirst({
        where: {
          itemType: ItemType.SCRAP,
          unitType: UnitType.KG,
          active: true,
        },
        select: { sku: true, name: true },
        orderBy: { sku: "asc" },
      }),
    ]);

  const machines: MachineStatusCardView[] = rawMachines.map((machine) => {
    const activeOrder = machine.productionOrders[0] ?? null;

    return {
      id: machine.id,
      code: machine.code,
      name: machine.name,
      active: machine.active,
      activeOrder: activeOrder
        ? {
            id: activeOrder.id,
            orderCode: activeOrder.orderCode,
            itemSku: activeOrder.item.sku,
            itemName: activeOrder.item.name,
            unitType: activeOrder.item.unitType,
            recipeCode: activeOrder.recipe.code,
            recipeName: activeOrder.recipe.name,
            targetQuantity: activeOrder.targetQuantity.toFixed(3),
            producedQuantity: activeOrder.producedQuantity.toFixed(3),
            operatorName: activeOrder.operator.name,
            commitmentDateIso: activeOrder.commitmentDate
              ? activeOrder.commitmentDate.toISOString()
              : null,
            lotBarcode: activeOrder.lots[0]?.lotBarcode ?? null,
          }
        : null,
    };
  });

  const zero = new Prisma.Decimal(0);

  const orders: ProductionOrderRowView[] = rawOrders
    .map((order) => {
      let totalWeightKg = zero;
      const ingredients: ProductionOrderIngredientSpec[] =
        order.recipe.ingredients.map((ing) => {
          if (ing.materialItem.unitType === UnitType.KG) {
            totalWeightKg = totalWeightKg.add(ing.quantityRequired);
          }

          return {
            materialItemId: ing.materialItemId,
            materialSku: ing.materialItem.sku,
            materialName: ing.materialItem.name,
            materialType: ing.materialItem.itemType,
            unitType: ing.materialItem.unitType,
            quantityRequired: ing.quantityRequired.toFixed(3),
            availableStock: ing.materialItem.currentStock
              .sub(ing.materialItem.reservedStock)
              .toFixed(3),
          };
        });

      const lots: ProductionOrderLotView[] = order.lots.map((lot) => ({
        id: lot.id,
        lotBarcode: lot.lotBarcode,
        status: lot.status,
        quantity: lot.quantity.toFixed(3),
        locationName: lot.location.name,
        itemSku: lot.item.sku,
      }));

      const primaryLot =
        lots.find((l) => l.status !== LotStatus.DEFECTUOSO_REPROCESO) ??
        lots[0] ??
        null;

      return {
        id: order.id,
        orderCode: order.orderCode,
        status: order.status,
        targetQuantity: order.targetQuantity.toFixed(3),
        producedQuantity: order.producedQuantity.toFixed(3),
        scrapQuantityKg: order.scrapQuantityKg.toFixed(3),
        commitmentDateIso: order.commitmentDate
          ? order.commitmentDate.toISOString()
          : null,
        notes: order.notes,
        createdAtIso: order.createdAt.toISOString(),
        item: order.item,
        recipe: {
          id: order.recipe.id,
          code: order.recipe.code,
          name: order.recipe.name,
          outputQuantity: order.recipe.outputQuantity.toFixed(3),
          totalWeightKg: totalWeightKg.toFixed(3),
          ingredients,
        },
        machine: order.machine,
        operator: order.operator,
        primaryLotBarcode: primaryLot?.lotBarcode ?? null,
        lots,
      };
    })
    .sort((a, b) => {
      const priorityDiff =
        STATUS_SORT_PRIORITY[a.status] - STATUS_SORT_PRIORITY[b.status];
      if (priorityDiff !== 0) {
        return priorityDiff;
      }
      return b.createdAtIso.localeCompare(a.createdAtIso);
    });

  const formulatedItems: FormulatedItemOption[] = rawFormulatedItems.map(
    (item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      unitType: item.unitType,
      recipes: item.outputRecipes.map((rec) => ({
        id: rec.id,
        code: rec.code,
        name: rec.name,
        hasScrap: rec.ingredients.some(
          (i) => i.materialItem.itemType === ItemType.SCRAP
        ),
      })),
    })
  );

  return {
    serverNowIso: new Date().toISOString(),
    machines,
    orders,
    formulatedItems,
    locations,
    scrapItemLabel: scrapItem ? `${scrapItem.sku} — ${scrapItem.name}` : null,
  };
}
