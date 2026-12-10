import { z } from "zod";
import { positiveDecimal3Schema } from "./raw-material.schema";

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }
  return value;
}

function normalizeDecimalInput(value: unknown): unknown {
  if (typeof value === "string") {
    return value.trim().replace(/\s+/g, "").replace(",", ".");
  }
  return value;
}

const optionalNotesSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .max(500, { error: "Las observaciones no pueden superar 500 caracteres." })
    .optional()
);

/**
 * Cantidad decimal no negativa (`>= 0`, máximo 3 decimales) validada como `string`.
 */
export const nonNegativeDecimal3Schema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim().length === 0) {
      return "0";
    }
    return normalizeDecimalInput(value);
  },
  z
    .string({ error: "Ingresa un valor numérico válido." })
    .regex(/^\d{1,9}(\.\d{1,3})?$/, {
      error: "Ingresa un número igual o mayor a 0 con máximo 3 decimales.",
    })
);

const optionalCommitmentDateSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .refine(
      (value) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          const parsed = new Date(`${value}T17:00:00-05:00`);
          return !Number.isNaN(parsed.getTime());
        }
        const parsed = new Date(value);
        return !Number.isNaN(parsed.getTime());
      },
      { error: "Ingresa una fecha de compromiso válida." }
    )
    .optional()
);

export const createProductionOrderSchema = z.object({
  itemId: z.uuid({ error: "Selecciona el tubo o producto a fabricar." }),
  recipeId: z.uuid({ error: "Selecciona una receta activa para el producto." }),
  machineId: z.uuid({ error: "Selecciona una máquina extrusora activa." }),
  targetQuantity: positiveDecimal3Schema,
  commitmentDate: optionalCommitmentDateSchema,
  notes: optionalNotesSchema,
});

export type CreateProductionOrderInput = z.infer<
  typeof createProductionOrderSchema
>;

export const startProductionOrderSchema = z.object({
  orderId: z.uuid({ error: "Orden de producción inválida." }),
});

export type StartProductionOrderInput = z.infer<
  typeof startProductionOrderSchema
>;

export const completeProductionOrderSchema = z.object({
  orderId: z.uuid({ error: "Orden de producción inválida." }),
  producedQuantity: positiveDecimal3Schema,
  scrapQuantityKg: nonNegativeDecimal3Schema,
  targetLocationId: z.uuid({
    error: "Selecciona la bodega destino para los tubos buenos.",
  }),
  scrapLocationId: z.preprocess(
    emptyToUndefined,
    z
      .uuid({ error: "Selecciona una ubicación válida para el scrap." })
      .optional()
  ),
  notes: optionalNotesSchema,
});

export type CompleteProductionOrderInput = z.infer<
  typeof completeProductionOrderSchema
>;
