import { z } from "zod";
import { ItemType, ReceiptStatus, UnitType } from "../generated/prisma/enums";

export const RAW_MATERIAL_ITEM_TYPES: readonly ItemType[] = [
  ItemType.MATERIA_PRIMA,
  ItemType.INSUMO_CONSUMIBLE,
  ItemType.COMPUESTO,
  ItemType.SCRAP,
];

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

const optionalTrimmedString = (maxLength: number, label: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .max(maxLength, {
        error: `${label} no puede superar ${maxLength} caracteres.`,
      })
      .optional()
  );

/**
 * Valida una cantidad decimal positiva como `string` (escala máxima 3, Decimal(12,3))
 * sin convertirla a `number` ni usar `parseFloat`.
 */
export const positiveDecimal3Schema = z.preprocess(
  normalizeDecimalInput,
  z
    .string({ error: "Ingresa una cantidad válida." })
    .regex(/^\d{1,9}(\.\d{1,3})?$/, {
      error: "Ingresa un número positivo con máximo 3 decimales.",
    })
    .refine((value) => /[1-9]/.test(value), {
      error: "La cantidad debe ser mayor a 0.",
    })
);

/**
 * Valida un valor monetario COP positivo como `string` (escala máxima 2, Decimal(12,2))
 * sin convertirlo a `number`.
 */
export const positiveCurrencySchema = z.preprocess(
  normalizeDecimalInput,
  z
    .string({ error: "Ingresa un costo unitario válido en COP." })
    .regex(/^\d{1,10}(\.\d{1,2})?$/, {
      error: "Ingresa un valor en COP positivo con máximo 2 decimales.",
    })
    .refine((value) => /[1-9]/.test(value), {
      error: "El costo unitario debe ser mayor a 0.",
    })
);

export function isValidQuantityForUnit(
  normalizedDecimal: string,
  unitType: UnitType
): boolean {
  if (unitType === UnitType.UNIDAD || unitType === UnitType.PIEZA) {
    const [, fraction = ""] = normalizedDecimal.split(".");
    return !/[1-9]/.test(fraction);
  }
  return true;
}

export const createRawMaterialReceiptSchema = z.object({
  itemId: z.uuid({ error: "Selecciona una materia prima válida." }),
  supplierId: z.uuid({ error: "Selecciona un proveedor válido." }),
  quantity: positiveDecimal3Schema,
  referenceDoc: optionalTrimmedString(60, "El documento o remisión"),
  initialStatus: z.preprocess(
    emptyToUndefined,
    z
      .enum([
        ReceiptStatus.PENDIENTE_LOGISTICA,
        ReceiptStatus.PENDIENTE_CONTABILIDAD,
      ])
      .optional()
  ),
  notes: optionalTrimmedString(400, "Las observaciones"),
});

export type CreateRawMaterialReceiptInput = z.infer<
  typeof createRawMaterialReceiptSchema
>;

export const advanceReceiptStepSchema = z.discriminatedUnion("stepAction", [
  z.object({
    stepAction: z.literal("CONFIRM_LOGISTICS"),
    receiptId: z.uuid({ error: "Recepción inválida." }),
    verifiedQuantity: z.preprocess(
      emptyToUndefined,
      positiveDecimal3Schema.optional()
    ),
    notes: optionalTrimmedString(400, "Las observaciones de báscula"),
  }),
  z.object({
    stepAction: z.literal("APPROVE_ACCOUNTING"),
    receiptId: z.uuid({ error: "Recepción inválida." }),
    unitCost: positiveCurrencySchema,
    locationId: z.preprocess(
      emptyToUndefined,
      z
        .uuid({ error: "Selecciona una ubicación de almacén válida." })
        .optional()
    ),
    invoiceRef: optionalTrimmedString(60, "El número de factura"),
    notes: optionalTrimmedString(400, "Las observaciones contables"),
  }),
  z.object({
    stepAction: z.literal("REJECT"),
    receiptId: z.uuid({ error: "Recepción inválida." }),
    rejectionReason: z
      .string({ error: "Debes indicar el motivo del rechazo." })
      .trim()
      .min(5, {
        error: "Describe el motivo del rechazo (mínimo 5 caracteres).",
      })
      .max(400, {
        error: "El motivo del rechazo no puede superar 400 caracteres.",
      }),
  }),
]);

export type AdvanceReceiptStepInput = z.infer<typeof advanceReceiptStepSchema>;
