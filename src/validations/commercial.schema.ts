import { z } from "zod";
import { SaleOrderStatus } from "../generated/prisma/enums";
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

export const createReservationSchema = z.object({
  itemId: z.uuid({ error: "Selecciona el producto a reservar." }),
  clientId: z.uuid({ error: "Selecciona un cliente válido." }),
  quantity: positiveDecimal3Schema,
  commitmentDate: optionalCommitmentDateSchema,
  notes: optionalNotesSchema,
});

export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const manageReservationSchema = z.object({
  reservationId: z.uuid({ error: "Reserva inválida." }),
  action: z.enum(["DESPACHAR", "CANCELAR"], {
    error: "Acción de reserva no válida.",
  }),
  notes: optionalNotesSchema,
});

export type ManageReservationInput = z.infer<typeof manageReservationSchema>;

export const saleOrderLineInputSchema = z.object({
  itemId: z.uuid({ error: "Selecciona un producto válido." }),
  quantitySold: positiveDecimal3Schema,
  unitPrice: nonNegativePriceSchema,
});

export type SaleOrderLineInput = z.infer<typeof saleOrderLineInputSchema>;

export const createSaleOrderSchema = z.object({
  clientId: z.uuid({ error: "Selecciona un cliente válido." }),
  commitmentDate: optionalCommitmentDateSchema,
  pendingProduction: z.boolean().default(false),
  notes: optionalNotesSchema,
  items: z
    .array(saleOrderLineInputSchema)
    .min(1, { error: "Agrega al menos un producto a la orden de venta." })
    .refine(
      (lines) => {
        const uniqueIds = new Set(lines.map((line) => line.itemId));
        return uniqueIds.size === lines.length;
      },
      {
        error: "No puedes repetir el mismo producto en dos líneas de la venta.",
      }
    ),
});

export type CreateSaleOrderInput = z.infer<typeof createSaleOrderSchema>;

export const advanceSaleStatusSchema = z.object({
  saleOrderId: z.uuid({ error: "Orden de venta inválida." }),
  nextStatus: z.enum(
    [
      SaleOrderStatus.LISTO_ALMACEN,
      SaleOrderStatus.EN_TRANSPORTE,
      SaleOrderStatus.ENTREGADO,
    ],
    { error: "Estado destino inválido." }
  ),
});

export type AdvanceSaleStatusInput = z.infer<typeof advanceSaleStatusSchema>;

export const registerSaleReturnSchema = z.object({
  saleOrderId: z.uuid({ error: "Orden de venta inválida." }),
  saleOrderItemId: z.uuid({ error: "Línea de producto inválida." }),
  quantityReturned: positiveDecimal3Schema,
  locationId: z.uuid({ error: "Selecciona la bodega de reingreso." }),
  isDefective: z.boolean().default(false),
  notes: z
    .string({ error: "Debes indicar el motivo de la devolución." })
    .trim()
    .min(5, {
      error: "Describe el motivo de la devolución (mínimo 5 caracteres).",
    })
    .max(500, { error: "El motivo no puede superar 500 caracteres." }),
});

export type RegisterSaleReturnInput = z.infer<typeof registerSaleReturnSchema>;
