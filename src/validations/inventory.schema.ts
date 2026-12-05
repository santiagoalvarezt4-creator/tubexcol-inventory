import { z } from "zod";
import { MovementType, UnitType } from "../generated/prisma/enums";

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }
  return value;
}

const optionalTrimmedString = (maxLength: number, fieldLabel: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .max(maxLength, {
        error: `${fieldLabel} no puede superar ${maxLength} caracteres.`,
      })
      .optional()
  );

export const createProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, { error: "El SKU debe tener al menos 2 caracteres." })
    .max(50, { error: "El SKU no puede superar 50 caracteres." })
    .transform((value) => value.toUpperCase())
    .refine((value) => /^[A-Z0-9][A-Z0-9._-]*$/.test(value), {
      error:
        "El SKU solo permite letras mayúsculas, números, guiones, puntos o guion bajo.",
    }),
  name: z
    .string()
    .trim()
    .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
    .max(200, { error: "El nombre no puede superar 200 caracteres." }),
  description: optionalTrimmedString(500, "La descripción"),
  categoryId: z.uuid({ error: "Selecciona una categoría válida." }),
  unitType: z.enum(UnitType, {
    error: "Selecciona una unidad de medida válida.",
  }),
  diameter: optionalTrimmedString(30, "El diámetro"),
  minStock: z.coerce
    .number({ error: "El stock mínimo debe ser un número entero." })
    .int({ error: "El stock mínimo debe ser un número entero." })
    .min(0, { error: "El stock mínimo no puede ser negativo." })
    .max(1_000_000, { error: "El stock mínimo excede el límite permitido." }),
  unitCost: z
    .preprocess(
      (value) =>
        typeof value === "string" ? value.trim().replace(",", ".") : value,
      z.coerce
        .number({ error: "El costo unitario debe ser un número válido." })
        .positive({ error: "El costo unitario debe ser mayor a 0." })
        .max(9_999_999_999.99, {
          error: "El costo unitario excede el límite de Decimal(12,2).",
        })
    )
    .refine((value) => /^\d+(\.\d{1,2})?$/.test(value.toString()), {
      error: "El costo unitario admite máximo 2 decimales.",
    }),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const adjustmentDirectionSchema = z.enum(["INCREASE", "DECREASE"]);
export type AdjustmentDirection = z.infer<typeof adjustmentDirectionSchema>;

export const createMovementSchema = z.object({
  productId: z.uuid({ error: "Selecciona un producto válido." }),
  locationId: z.uuid({ error: "Selecciona una bodega o ubicación válida." }),
  thirdPartyId: z.preprocess(
    (value) => {
      if (value === "__NONE__") {
        return undefined;
      }
      return emptyToUndefined(value);
    },
    z.uuid({ error: "El tercero seleccionado no es válido." }).optional()
  ),
  type: z.enum(MovementType, {
    error: "Selecciona un tipo de movimiento válido.",
  }),
  /**
   * Dirección del ajuste cuando `type === AJUSTE`:
   * - `INCREASE`: suma `quantity` al stock actual (sobrante en conteo físico).
   * - `DECREASE`: resta `quantity` del stock actual (faltante en conteo físico, valida no negativo).
   * Para otros tipos de movimiento este campo se ignora.
   */
  adjustmentDirection: z.preprocess(
    emptyToUndefined,
    adjustmentDirectionSchema.optional().default("INCREASE")
  ),
  quantity: z.coerce
    .number({ error: "La cantidad debe ser un número entero." })
    .int({ error: "La cantidad debe ser un número entero." })
    .positive({ error: "La cantidad debe ser mayor a 0." })
    .max(1_000_000, { error: "La cantidad excede el límite permitido." }),
  referenceDoc: optionalTrimmedString(60, "El documento de referencia"),
  notes: optionalTrimmedString(500, "Las notas"),
});

export type CreateMovementInput = z.infer<typeof createMovementSchema>;
