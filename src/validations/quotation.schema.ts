import { z } from "zod";
import { QuotationStatus } from "../generated/prisma/enums";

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

const optionalDateStringSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, {
      error: "Ingresa una fecha válida (AAAA-MM-DD).",
    })
    .optional()
);

const optionalNotesSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .max(500, {
      error: "Las observaciones no pueden superar 500 caracteres.",
    })
    .optional()
);

const positiveDecimal3Schema = z.preprocess(
  normalizeDecimalInput,
  z
    .string({ error: "Ingresa una cantidad positiva válida." })
    .regex(/^\d{1,9}(\.\d{1,3})?$/, {
      error: "La cantidad debe ser positiva con máximo 3 decimales.",
    })
    .refine((value) => /[1-9]/.test(value), {
      error: "La cantidad debe ser mayor a 0.",
    })
);

const nonNegativePriceSchema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim().length === 0) {
      return "0.00";
    }
    return normalizeDecimalInput(value);
  },
  z
    .string({ error: "Ingresa un precio unitario válido en COP." })
    .regex(/^\d{1,10}(\.\d{1,2})?$/, {
      error: "El precio unitario debe ser >= 0 con máximo 2 decimales.",
    })
);

export const quotationLineInputSchema = z.object({
  itemId: z.uuid({ error: "Selecciona un producto válido." }),
  quantity: positiveDecimal3Schema,
  unitPrice: nonNegativePriceSchema,
});

export type QuotationLineInput = z.infer<typeof quotationLineInputSchema>;

export const createQuotationSchema = z.object({
  clientId: z.uuid({ error: "Selecciona un cliente registrado." }),
  validUntil: optionalDateStringSchema,
  status: z
    .enum([
      QuotationStatus.BORRADOR,
      QuotationStatus.ENVIADA,
      QuotationStatus.APROBADA,
    ])
    .default(QuotationStatus.ENVIADA),
  notes: optionalNotesSchema,
  items: z
    .array(quotationLineInputSchema)
    .min(1, { error: "Agrega al menos un producto a la cotización." })
    .max(50, { error: "Máximo 50 líneas por cotización." })
    .refine(
      (lines) => {
        const seen = new Set<string>();
        for (const line of lines) {
          if (seen.has(line.itemId)) {
            return false;
          }
          seen.add(line.itemId);
        }
        return true;
      },
      { error: "No repitas el mismo producto en dos líneas de la cotización." }
    ),
});

export type CreateQuotationInput = z.infer<typeof createQuotationSchema>;

export const updateQuotationStatusSchema = z.object({
  quotationId: z.uuid({ error: "Cotización inválida." }),
  nextStatus: z.enum(
    [
      QuotationStatus.ENVIADA,
      QuotationStatus.APROBADA,
      QuotationStatus.RECHAZADA,
    ],
    { error: "Estado de cotización inválido." }
  ),
});

export type UpdateQuotationStatusInput = z.infer<
  typeof updateQuotationStatusSchema
>;

export const convertQuotationToSaleSchema = z.object({
  quotationId: z.uuid({ error: "Cotización inválida." }),
  commitmentDate: optionalDateStringSchema,
  notes: optionalNotesSchema,
});

export type ConvertQuotationToSaleInput = z.infer<
  typeof convertQuotationToSaleSchema
>;
