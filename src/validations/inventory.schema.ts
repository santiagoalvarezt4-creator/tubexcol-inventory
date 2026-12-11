import { z } from "zod";
import { ItemType, LotStatus, UnitType } from "../generated/prisma/enums";
import { nonNegativeDecimal3Schema } from "./production.schema";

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

const nonNegativeCurrencySchema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim().length === 0) {
      return "0.00";
    }
    return normalizeDecimalInput(value);
  },
  z
    .string({ error: "Ingresa un costo unitario válido en COP." })
    .regex(/^\d{1,10}(\.\d{1,2})?$/, {
      error: "El costo unitario debe ser >= 0 con máximo 2 decimales.",
    })
);

const optionalPositiveLengthSchema = z.preprocess(
  (value) => {
    const cleaned = emptyToUndefined(value);
    return cleaned === undefined ? undefined : normalizeDecimalInput(cleaned);
  },
  z
    .string()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, {
      error: "La longitud en metros debe ser positiva con máximo 2 decimales.",
    })
    .refine((val) => /[1-9]/.test(val), {
      error: "La longitud en metros debe ser mayor a 0.",
    })
    .optional()
);

export const createItemSchema = z.object({
  sku: z
    .string({ error: "Ingresa un SKU técnico." })
    .trim()
    .min(2, { error: "El SKU debe tener al menos 2 caracteres." })
    .max(50, { error: "El SKU no puede superar 50 caracteres." })
    .transform((value) => value.toUpperCase())
    .refine((value) => /^[A-Z0-9][A-Z0-9._-]*$/.test(value), {
      error:
        "El SKU solo permite mayúsculas, números, guiones, puntos o guion bajo.",
    }),
  barcode: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .max(64, { error: "El código de barras no puede superar 64 caracteres." })
      .transform((value) => value.toUpperCase())
      .refine((value) => /^[A-Z0-9._-]+$/.test(value), {
        error: "El código de barras solo permite letras, números y guiones.",
      })
      .optional()
  ),
  name: z
    .string({ error: "Ingresa el nombre del ítem." })
    .trim()
    .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
    .max(200, { error: "El nombre no puede superar 200 caracteres." }),
  description: optionalTrimmedString(500, "La descripción"),
  itemType: z.enum(ItemType, {
    error: "Selecciona un tipo de ítem válido.",
  }),
  isCustomTube: z.boolean().default(false),
  categoryId: z.uuid({ error: "Selecciona una categoría válida." }),
  unitType: z.enum(UnitType, {
    error: "Selecciona una unidad de medida válida.",
  }),
  diameter: optionalTrimmedString(30, "El diámetro"),
  lengthMeters: optionalPositiveLengthSchema,
  minStock: nonNegativeDecimal3Schema,
  unitCost: nonNegativeCurrencySchema,
});

export type CreateItemInput = z.infer<typeof createItemSchema>;

export const transferLotStatusSchema = z.object({
  lotId: z.uuid({ error: "Lote inválido." }),
  newStatus: z.enum(LotStatus, {
    error: "Selecciona un estado físico válido.",
  }),
  newLocationId: z.uuid({ error: "Selecciona una bodega destino válida." }),
  notes: optionalTrimmedString(500, "Las observaciones"),
});

export type TransferLotStatusInput = z.infer<typeof transferLotStatusSchema>;

export const toggleItemActiveSchema = z.object({
  itemId: z.uuid({ error: "Ítem inválido." }),
  active: z.boolean({ error: "Estado de activación inválido." }),
});

export type ToggleItemActiveInput = z.infer<typeof toggleItemActiveSchema>;
