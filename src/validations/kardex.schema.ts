import { z } from "zod";
import { UnitType } from "../generated/prisma/enums";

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

const nonNegativeDecimal3Schema = z.preprocess(
  normalizeDecimalInput,
  z
    .string({ error: "Ingresa el conteo físico real." })
    .regex(/^\d{1,9}(\.\d{1,3})?$/, {
      error: "Ingresa una cantidad >= 0 con máximo 3 decimales.",
    })
);

export const manualAdjustmentSchema = z.object({
  itemId: z.uuid({ error: "Selecciona el ítem a ajustar." }),
  locationId: z.uuid({ error: "Selecciona la bodega del conteo físico." }),
  countedStock: nonNegativeDecimal3Schema,
  referenceDoc: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .max(60, {
        error: "El documento de referencia no puede superar 60 caracteres.",
      })
      .optional()
  ),
  notes: z
    .string({ error: "Debes justificar el motivo del ajuste físico." })
    .trim()
    .min(5, {
      error:
        "Describe el motivo del ajuste de auditoría (mínimo 5 caracteres).",
    })
    .max(500, {
      error: "La justificación no puede superar 500 caracteres.",
    }),
});

export type ManualAdjustmentInput = z.infer<typeof manualAdjustmentSchema>;

/**
 * Valida que el conteo físico (`>= 0`) respete la escala entera para `UNIDAD` y `PIEZA`
 * (`AGENTS.md` §4.1).
 */
export function isValidCountedStockForUnit(
  value: string,
  unitType: UnitType
): boolean {
  const normalized = value.trim().replace(",", ".");
  if (unitType === UnitType.UNIDAD || unitType === UnitType.PIEZA) {
    return /^\d+(\.0{1,3})?$/.test(normalized);
  }
  return /^\d+(\.\d{1,3})?$/.test(normalized);
}
