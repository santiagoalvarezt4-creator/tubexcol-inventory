import {
  ItemType,
  Prisma,
  Role,
  UnitType,
} from "../../generated/prisma/client";
import { canSubjectViewCosts, type PermissionSubject } from "../auth/roles";
import { prisma } from "../prisma";
import {
  RECIPE_INGREDIENT_ITEM_TYPES,
  RECIPE_OUTPUT_ITEM_TYPES,
} from "../../validations/recipe.schema";

export interface RecipeOutputItemOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly diameter: string | null;
  readonly unitType: UnitType;
  readonly categoryName: string;
}

export interface StandardMaterialOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly currentStock: string;
  readonly availableStock: string;
}

export interface CostAwareMaterialOption extends StandardMaterialOption {
  readonly unitCostCop: string;
}

export interface StandardRecipeIngredientView {
  readonly id: string;
  readonly materialItemId: string;
  readonly materialSku: string;
  readonly materialName: string;
  readonly materialType: ItemType;
  readonly unitType: UnitType;
  readonly quantityRequired: string;
  /** Cantidad requerida normalizada por 1 unidad de producto terminado. */
  readonly quantityPerUnit: string;
  /** Participación porcentual en peso dentro de la mezcla en Kg (null si no es Kg). */
  readonly mixPercent: string | null;
  readonly currentStock: string;
  readonly availableStock: string;
}

export interface CostAwareRecipeIngredientView extends StandardRecipeIngredientView {
  readonly materialUnitCostCop: string;
  readonly lineCostPerUnitCop: string;
}

export interface StandardRecipeView {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly outputItemId: string;
  readonly outputQuantity: string;
  readonly active: boolean;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly totalWeightPerUnitKg: string;
  readonly scrapPercent: string;
  readonly hasScrap: boolean;
  readonly productionOrdersCount: number;
  readonly outputItem: RecipeOutputItemOption;
  readonly ingredients: readonly StandardRecipeIngredientView[];
}

export interface CostAwareRecipeView extends Omit<
  StandardRecipeView,
  "ingredients"
> {
  readonly theoreticalUnitCostCop: string;
  readonly ingredients: readonly CostAwareRecipeIngredientView[];
}

interface RecipePageBaseData {
  readonly outputItems: readonly RecipeOutputItemOption[];
  readonly totalActiveRecipes: number;
  readonly recipesWithScrapCount: number;
}

export type RecipePageData =
  | (RecipePageBaseData & {
      readonly canViewCosts: true;
      readonly recipes: readonly CostAwareRecipeView[];
      readonly materialItems: readonly CostAwareMaterialOption[];
    })
  | (RecipePageBaseData & {
      readonly canViewCosts: false;
      readonly recipes: readonly StandardRecipeView[];
      readonly materialItems: readonly StandardMaterialOption[];
    });

/**
 * Consulta de Recetas y Formulación con aislamiento estricto de costos en Prisma.
 * Todos los pesos, porcentajes y costos teóricos se calculan con `Prisma.Decimal`.
 */
export async function getRecipePageData(
  subjectOrRole: PermissionSubject | Role
): Promise<RecipePageData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const showCosts = canSubjectViewCosts(subject);

  const outputItemsRaw = await prisma.item.findMany({
    where: {
      active: true,
      itemType: { in: [...RECIPE_OUTPUT_ITEM_TYPES] },
    },
    select: {
      id: true,
      sku: true,
      name: true,
      diameter: true,
      unitType: true,
      category: { select: { name: true } },
    },
    orderBy: [{ name: "asc" }],
  });

  const outputItems: RecipeOutputItemOption[] = outputItemsRaw.map((item) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    diameter: item.diameter,
    unitType: item.unitType,
    categoryName: item.category.name,
  }));

  if (showCosts) {
    const [rawMaterials, rawRecipes] = await Promise.all([
      prisma.item.findMany({
        where: {
          active: true,
          itemType: { in: [...RECIPE_INGREDIENT_ITEM_TYPES] },
        },
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          unitType: true,
          currentStock: true,
          reservedStock: true,
          unitCost: true,
        },
        orderBy: [{ itemType: "asc" }, { name: "asc" }],
      }),
      prisma.recipe.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          outputItemId: true,
          outputQuantity: true,
          active: true,
          notes: true,
          createdAt: true,
          outputItem: {
            select: {
              id: true,
              sku: true,
              name: true,
              diameter: true,
              unitType: true,
              category: { select: { name: true } },
            },
          },
          ingredients: {
            select: {
              id: true,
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
                  unitCost: true,
                },
              },
            },
            orderBy: { quantityRequired: "desc" },
          },
          _count: {
            select: { productionOrders: true },
          },
        },
        orderBy: [{ active: "desc" }, { code: "asc" }],
      }),
    ]);

    const materialItems: CostAwareMaterialOption[] = rawMaterials.map(
      (item) => ({
        id: item.id,
        sku: item.sku,
        name: item.name,
        itemType: item.itemType,
        unitType: item.unitType,
        currentStock: item.currentStock.toFixed(3),
        availableStock: item.currentStock.sub(item.reservedStock).toFixed(3),
        unitCostCop: item.unitCost.toFixed(2),
      })
    );

    const zero = new Prisma.Decimal(0);
    const hundred = new Prisma.Decimal(100);

    const recipes: CostAwareRecipeView[] = rawRecipes.map((recipe) => {
      let totalBatchKg = zero;
      let totalScrapKg = zero;

      for (const ing of recipe.ingredients) {
        if (ing.materialItem.unitType === UnitType.KG) {
          totalBatchKg = totalBatchKg.add(ing.quantityRequired);
          if (ing.materialItem.itemType === ItemType.SCRAP) {
            totalScrapKg = totalScrapKg.add(ing.quantityRequired);
          }
        }
      }

      let totalBatchCost = zero;

      const ingredients: CostAwareRecipeIngredientView[] =
        recipe.ingredients.map((ing) => {
          const perUnitQty = ing.quantityRequired.div(recipe.outputQuantity);
          const batchLineCost = ing.quantityRequired.mul(
            ing.materialItem.unitCost
          );
          totalBatchCost = totalBatchCost.add(batchLineCost);
          const perUnitLineCost = batchLineCost.div(recipe.outputQuantity);

          const mixPercent =
            ing.materialItem.unitType === UnitType.KG &&
            totalBatchKg.comparedTo(zero) > 0
              ? ing.quantityRequired.mul(hundred).div(totalBatchKg).toFixed(1)
              : null;

          return {
            id: ing.id,
            materialItemId: ing.materialItemId,
            materialSku: ing.materialItem.sku,
            materialName: ing.materialItem.name,
            materialType: ing.materialItem.itemType,
            unitType: ing.materialItem.unitType,
            quantityRequired: ing.quantityRequired.toFixed(3),
            quantityPerUnit: perUnitQty.toFixed(3),
            mixPercent,
            currentStock: ing.materialItem.currentStock.toFixed(3),
            availableStock: ing.materialItem.currentStock
              .sub(ing.materialItem.reservedStock)
              .toFixed(3),
            materialUnitCostCop: ing.materialItem.unitCost.toFixed(2),
            lineCostPerUnitCop: perUnitLineCost.toFixed(2),
          };
        });

      const weightPerUnitKg = totalBatchKg.div(recipe.outputQuantity);
      const theoreticalUnitCost = totalBatchCost.div(recipe.outputQuantity);
      const scrapPercent =
        totalBatchKg.comparedTo(zero) > 0
          ? totalScrapKg.mul(hundred).div(totalBatchKg).toFixed(1)
          : "0.0";

      return {
        id: recipe.id,
        code: recipe.code,
        name: recipe.name,
        outputItemId: recipe.outputItemId,
        outputQuantity: recipe.outputQuantity.toFixed(3),
        active: recipe.active,
        notes: recipe.notes,
        createdAtIso: recipe.createdAt.toISOString(),
        totalWeightPerUnitKg: weightPerUnitKg.toFixed(3),
        scrapPercent,
        hasScrap: totalScrapKg.comparedTo(zero) > 0,
        productionOrdersCount: recipe._count.productionOrders,
        theoreticalUnitCostCop: theoreticalUnitCost.toFixed(2),
        outputItem: {
          id: recipe.outputItem.id,
          sku: recipe.outputItem.sku,
          name: recipe.outputItem.name,
          diameter: recipe.outputItem.diameter,
          unitType: recipe.outputItem.unitType,
          categoryName: recipe.outputItem.category.name,
        },
        ingredients,
      };
    });

    return {
      canViewCosts: true,
      outputItems,
      materialItems,
      recipes,
      totalActiveRecipes: recipes.filter((r) => r.active).length,
      recipesWithScrapCount: recipes.filter((r) => r.active && r.hasScrap)
        .length,
    };
  }

  // Roles sin visibilidad de costos: `unitCost` nunca se selecciona en Prisma
  const [rawMaterials, rawRecipes] = await Promise.all([
    prisma.item.findMany({
      where: {
        active: true,
        itemType: { in: [...RECIPE_INGREDIENT_ITEM_TYPES] },
      },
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
    prisma.recipe.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        outputItemId: true,
        outputQuantity: true,
        active: true,
        notes: true,
        createdAt: true,
        outputItem: {
          select: {
            id: true,
            sku: true,
            name: true,
            diameter: true,
            unitType: true,
            category: { select: { name: true } },
          },
        },
        ingredients: {
          select: {
            id: true,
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
        _count: {
          select: { productionOrders: true },
        },
      },
      orderBy: [{ active: "desc" }, { code: "asc" }],
    }),
  ]);

  const materialItems: StandardMaterialOption[] = rawMaterials.map((item) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    itemType: item.itemType,
    unitType: item.unitType,
    currentStock: item.currentStock.toFixed(3),
    availableStock: item.currentStock.sub(item.reservedStock).toFixed(3),
  }));

  const zero = new Prisma.Decimal(0);
  const hundred = new Prisma.Decimal(100);

  const recipes: StandardRecipeView[] = rawRecipes.map((recipe) => {
    let totalBatchKg = zero;
    let totalScrapKg = zero;

    for (const ing of recipe.ingredients) {
      if (ing.materialItem.unitType === UnitType.KG) {
        totalBatchKg = totalBatchKg.add(ing.quantityRequired);
        if (ing.materialItem.itemType === ItemType.SCRAP) {
          totalScrapKg = totalScrapKg.add(ing.quantityRequired);
        }
      }
    }

    const ingredients: StandardRecipeIngredientView[] = recipe.ingredients.map(
      (ing) => {
        const perUnitQty = ing.quantityRequired.div(recipe.outputQuantity);
        const mixPercent =
          ing.materialItem.unitType === UnitType.KG &&
          totalBatchKg.comparedTo(zero) > 0
            ? ing.quantityRequired.mul(hundred).div(totalBatchKg).toFixed(1)
            : null;

        return {
          id: ing.id,
          materialItemId: ing.materialItemId,
          materialSku: ing.materialItem.sku,
          materialName: ing.materialItem.name,
          materialType: ing.materialItem.itemType,
          unitType: ing.materialItem.unitType,
          quantityRequired: ing.quantityRequired.toFixed(3),
          quantityPerUnit: perUnitQty.toFixed(3),
          mixPercent,
          currentStock: ing.materialItem.currentStock.toFixed(3),
          availableStock: ing.materialItem.currentStock
            .sub(ing.materialItem.reservedStock)
            .toFixed(3),
        };
      }
    );

    const weightPerUnitKg = totalBatchKg.div(recipe.outputQuantity);
    const scrapPercent =
      totalBatchKg.comparedTo(zero) > 0
        ? totalScrapKg.mul(hundred).div(totalBatchKg).toFixed(1)
        : "0.0";

    return {
      id: recipe.id,
      code: recipe.code,
      name: recipe.name,
      outputItemId: recipe.outputItemId,
      outputQuantity: recipe.outputQuantity.toFixed(3),
      active: recipe.active,
      notes: recipe.notes,
      createdAtIso: recipe.createdAt.toISOString(),
      totalWeightPerUnitKg: weightPerUnitKg.toFixed(3),
      scrapPercent,
      hasScrap: totalScrapKg.comparedTo(zero) > 0,
      productionOrdersCount: recipe._count.productionOrders,
      outputItem: {
        id: recipe.outputItem.id,
        sku: recipe.outputItem.sku,
        name: recipe.outputItem.name,
        diameter: recipe.outputItem.diameter,
        unitType: recipe.outputItem.unitType,
        categoryName: recipe.outputItem.category.name,
      },
      ingredients,
    };
  });

  return {
    canViewCosts: false,
    outputItems,
    materialItems,
    recipes,
    totalActiveRecipes: recipes.filter((r) => r.active).length,
    recipesWithScrapCount: recipes.filter((r) => r.active && r.hasScrap).length,
  };
}
