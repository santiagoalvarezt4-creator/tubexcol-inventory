"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, Role } from "../generated/prisma/client";
import { AuthError, requireRole } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import { isValidQuantityForUnit } from "../validations/raw-material.schema";
import {
  createRecipeSchema,
  duplicateRecipeSchema,
  RECIPE_INGREDIENT_ITEM_TYPES,
  RECIPE_OUTPUT_ITEM_TYPES,
  toggleRecipeStatusSchema,
  type RecipeIngredientInput,
} from "../validations/recipe.schema";

export interface RecipeFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type RecipeActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: RecipeFieldErrors;
    };

class RecipeDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "RecipeDomainError";
  }
}

async function validateIngredientsOnServer(
  ingredients: readonly RecipeIngredientInput[]
): Promise<void> {
  const materialIds = ingredients.map((item) => item.materialItemId);
  const foundMaterials = await prisma.item.findMany({
    where: { id: { in: materialIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      itemType: true,
      unitType: true,
      active: true,
    },
  });

  const materialById = new Map(foundMaterials.map((item) => [item.id, item]));

  for (const ingredient of ingredients) {
    const material = materialById.get(ingredient.materialItemId);
    if (!material || !material.active) {
      throw new RecipeDomainError(
        "Uno de los ingredientes seleccionados no existe o está inactivo."
      );
    }

    if (!RECIPE_INGREDIENT_ITEM_TYPES.includes(material.itemType)) {
      throw new RecipeDomainError(
        `El ítem ${material.sku} (${material.name}) no puede usarse como ingrediente de receta.`
      );
    }

    if (
      !isValidQuantityForUnit(ingredient.quantityRequired, material.unitType)
    ) {
      throw new RecipeDomainError(
        `La cantidad de ${material.sku} debe ser entera para su unidad de medida.`
      );
    }
  }
}

export interface RecipeMutationData {
  readonly id: string;
  readonly code: string;
}

export async function createRecipeAction(
  rawInput: unknown
): Promise<RecipeActionResult<RecipeMutationData>> {
  try {
    await requireRole([Role.ADMIN, Role.PRODUCCION, Role.CONTABILIDAD]);

    const parsed = createRecipeSchema.safeParse(rawInput);
    if (!parsed.success) {
      const flattened = z.flattenError(parsed.error);
      const firstIngredientError = flattened.fieldErrors.ingredients?.[0];
      return {
        ok: false,
        error:
          firstIngredientError ??
          "Revisa los datos de la receta y sus ingredientes antes de guardar.",
        fieldErrors: flattened.fieldErrors,
      };
    }

    const input = parsed.data;

    const outputItem = await prisma.item.findUnique({
      where: { id: input.outputItemId },
      select: {
        id: true,
        sku: true,
        name: true,
        itemType: true,
        unitType: true,
        active: true,
      },
    });

    if (!outputItem || !outputItem.active) {
      return {
        ok: false,
        error: "El producto terminado seleccionado no existe o está inactivo.",
        fieldErrors: {
          outputItemId: ["Selecciona un producto terminado activo."],
        },
      };
    }

    if (!RECIPE_OUTPUT_ITEM_TYPES.includes(outputItem.itemType)) {
      return {
        ok: false,
        error:
          "La receta debe producir un ítem de tipo Producto Terminado o Semi Elaborado.",
        fieldErrors: {
          outputItemId: ["Este ítem no es un producto fabricable."],
        },
      };
    }

    if (!isValidQuantityForUnit(input.outputQuantity, outputItem.unitType)) {
      return {
        ok: false,
        error: "La cantidad producida base debe ser entera para este producto.",
        fieldErrors: {
          outputQuantity: ["Ingresa una cantidad entera para esta unidad."],
        },
      };
    }

    await validateIngredientsOnServer(input.ingredients);

    const created = await prisma.$transaction(async (tx) => {
      const recipe = await tx.recipe.create({
        data: {
          code: input.code,
          name: input.name,
          outputItemId: outputItem.id,
          outputQuantity: new Prisma.Decimal(input.outputQuantity),
          active: true,
          notes: input.notes ?? null,
        },
        select: { id: true, code: true },
      });

      await tx.recipeIngredient.createMany({
        data: input.ingredients.map((ingredient) => ({
          recipeId: recipe.id,
          materialItemId: ingredient.materialItemId,
          quantityRequired: new Prisma.Decimal(ingredient.quantityRequired),
        })),
      });

      return recipe;
    });

    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard/produccion");

    return {
      ok: true,
      message: `Receta ${created.code} creada para ${outputItem.sku}.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof RecipeDomainError) {
      return { ok: false, error: error.message };
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe una receta registrada con ese código.",
        fieldErrors: {
          code: ["Este código de receta ya está en uso."],
        },
      };
    }

    console.error("Error en createRecipeAction:", error);
    return {
      ok: false,
      error: "No fue posible crear la receta. Intenta nuevamente.",
    };
  }
}

export async function duplicateRecipeAction(
  rawInput: unknown
): Promise<RecipeActionResult<RecipeMutationData>> {
  try {
    await requireRole([Role.ADMIN, Role.PRODUCCION, Role.CONTABILIDAD]);

    const parsed = duplicateRecipeSchema.safeParse(rawInput);
    if (!parsed.success) {
      const flattened = z.flattenError(parsed.error);
      const firstIngredientError = flattened.fieldErrors.ingredients?.[0];
      return {
        ok: false,
        error:
          firstIngredientError ??
          "Revisa el código, nombre e ingredientes de la nueva variante.",
        fieldErrors: flattened.fieldErrors,
      };
    }

    const input = parsed.data;

    const sourceRecipe = await prisma.recipe.findUnique({
      where: { id: input.sourceRecipeId },
      select: {
        id: true,
        code: true,
        outputItemId: true,
        outputQuantity: true,
        outputItem: {
          select: { sku: true, active: true },
        },
      },
    });

    if (!sourceRecipe || !sourceRecipe.outputItem.active) {
      return {
        ok: false,
        error: "La receta origen no existe o su producto está inactivo.",
      };
    }

    await validateIngredientsOnServer(input.ingredients);

    const created = await prisma.$transaction(async (tx) => {
      const cloned = await tx.recipe.create({
        data: {
          code: input.code,
          name: input.name,
          outputItemId: sourceRecipe.outputItemId,
          outputQuantity: sourceRecipe.outputQuantity,
          active: true,
          notes: input.notes ?? null,
        },
        select: { id: true, code: true },
      });

      await tx.recipeIngredient.createMany({
        data: input.ingredients.map((ingredient) => ({
          recipeId: cloned.id,
          materialItemId: ingredient.materialItemId,
          quantityRequired: new Prisma.Decimal(ingredient.quantityRequired),
        })),
      });

      return cloned;
    });

    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard/produccion");

    return {
      ok: true,
      message: `Variante ${created.code} creada a partir de ${sourceRecipe.code}.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof RecipeDomainError) {
      return { ok: false, error: error.message };
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe otra fórmula registrada con ese código.",
        fieldErrors: {
          code: ["Elige un código único para esta variante."],
        },
      };
    }

    console.error("Error en duplicateRecipeAction:", error);
    return {
      ok: false,
      error: "No fue posible duplicar la receta. Intenta nuevamente.",
    };
  }
}

export interface ToggleRecipeResultData {
  readonly id: string;
  readonly code: string;
  readonly active: boolean;
}

export async function toggleRecipeActiveAction(
  rawInput: unknown
): Promise<RecipeActionResult<ToggleRecipeResultData>> {
  try {
    await requireRole([Role.ADMIN, Role.PRODUCCION]);

    const parsed = toggleRecipeStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Solicitud inválida para cambiar el estado de la receta.",
      };
    }

    const existing = await prisma.recipe.findUnique({
      where: { id: parsed.data.recipeId },
      select: { id: true, code: true },
    });

    if (!existing) {
      return { ok: false, error: "La receta seleccionada no existe." };
    }

    const updated = await prisma.recipe.update({
      where: { id: existing.id },
      data: { active: parsed.data.active },
      select: { id: true, code: true, active: true },
    });

    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard/produccion");

    return {
      ok: true,
      message: updated.active
        ? `Receta ${updated.code} activada para producción.`
        : `Receta ${updated.code} desactivada (historial conservado).`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en toggleRecipeActiveAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar el estado de la receta.",
    };
  }
}
