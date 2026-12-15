import { z } from "zod";
import { ItemType } from "../generated/prisma/enums";
import { positiveDecimal3Schema } from "./raw-material.schema";
import { emptyToUndefinedSanitized, sanitizeTextInput } from "./sanitize";

export const RECIPE_OUTPUT_ITEM_TYPES: readonly ItemType[] = [
  ItemType.PRODUCTO_TERMINADO,
  ItemType.SEMI_ELABORADO,
];

export const RECIPE_INGREDIENT_ITEM_TYPES: readonly ItemType[] = [
  ItemType.MATERIA_PRIMA,
  ItemType.INSUMO_CONSUMIBLE,
  ItemType.COMPUESTO,
  ItemType.SCRAP,
];

export const recipeCodeSchema = z
  .string({ error: "Ingresa un código de receta." })
  .trim()
  .min(3, { error: "El código debe tener al menos 3 caracteres." })
  .max(40, { error: "El código no puede superar 40 caracteres." })
  .transform((value) => value.toUpperCase())
  .refine((value) => /^[A-Z0-9][A-Z0-9._-]*$/.test(value), {
    error:
      "El código solo permite mayúsculas, números, guiones, puntos o guion bajo.",
  });

export const recipeIngredientInputSchema = z.object({
  materialItemId: z.uuid({ error: "Selecciona una materia prima válida." }),
  quantityRequired: positiveDecimal3Schema,
});

export type RecipeIngredientInput = z.infer<typeof recipeIngredientInputSchema>;

export const createRecipeSchema = z.object({
  code: recipeCodeSchema,
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa un nombre descriptivo para la fórmula." })
      .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
      .max(160, { error: "El nombre no puede superar 160 caracteres." })
  ),
  outputItemId: z.uuid({
    error: "Selecciona el tubo o producto terminado que produce esta receta.",
  }),
  outputQuantity: z.preprocess(
    emptyToUndefinedSanitized,
    positiveDecimal3Schema.optional().default("1.000")
  ),
  notes: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(500, { error: "Las notas no pueden superar 500 caracteres." })
      .optional()
  ),
  ingredients: z
    .array(recipeIngredientInputSchema)
    .min(1, { error: "Agrega al menos un ingrediente a la receta." })
    .max(30, { error: "Máximo 30 ingredientes por receta." })
    .refine(
      (items) => {
        const uniqueIds = new Set(items.map((item) => item.materialItemId));
        return uniqueIds.size === items.length;
      },
      {
        error:
          "No puedes repetir el mismo material dos veces en una misma fórmula.",
      }
    ),
});

export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;

export const duplicateRecipeSchema = z.object({
  sourceRecipeId: z.uuid({ error: "Receta origen inválida." }),
  code: recipeCodeSchema,
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el nombre de la nueva variante." })
      .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
      .max(160, { error: "El nombre no puede superar 160 caracteres." })
  ),
  notes: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(500, { error: "Las notas no pueden superar 500 caracteres." })
      .optional()
  ),
  ingredients: z
    .array(recipeIngredientInputSchema)
    .min(1, { error: "La variante debe tener al menos un ingrediente." })
    .max(30, { error: "Máximo 30 ingredientes por receta." })
    .refine(
      (items) => {
        const uniqueIds = new Set(items.map((item) => item.materialItemId));
        return uniqueIds.size === items.length;
      },
      {
        error:
          "No puedes repetir el mismo material dos veces en una misma fórmula.",
      }
    ),
});

export type DuplicateRecipeInput = z.infer<typeof duplicateRecipeSchema>;

export const toggleRecipeStatusSchema = z.object({
  recipeId: z.uuid({ error: "Receta inválida." }),
  active: z.boolean(),
});

export type ToggleRecipeStatusInput = z.infer<typeof toggleRecipeStatusSchema>;
