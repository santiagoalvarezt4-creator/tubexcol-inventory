import { z } from "zod";
import {
  MaintenanceStatus,
  MaintenanceType,
  QualityVerdict,
} from "../generated/prisma/enums";

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }
  return value;
}

function normalizeDecimal(value: unknown): unknown {
  if (typeof value === "string") {
    return value.trim().replace(/\s+/g, "").replace(",", ".");
  }
  return value;
}

const positiveDec2Schema = z.preprocess(
  normalizeDecimal,
  z
    .string({ error: "Ingresa una medida numérica válida." })
    .regex(/^\d{1,6}(\.\d{1,2})?$/, {
      error: "Ingresa un valor positivo con máximo 2 decimales.",
    })
    .refine((v) => /[1-9]/.test(v), { error: "El valor debe ser mayor a 0." })
);

const positiveDec3Schema = z.preprocess(
  normalizeDecimal,
  z
    .string({ error: "Ingresa un peso numérico válido." })
    .regex(/^\d{1,5}(\.\d{1,3})?$/, {
      error: "Ingresa un valor positivo con máximo 3 decimales.",
    })
    .refine((v) => /[1-9]/.test(v), { error: "El valor debe ser mayor a 0." })
);

const nonNegativeHoursSchema = z.preprocess(
  normalizeDecimal,
  z
    .string({ error: "Ingresa las horas acumuladas de máquina." })
    .regex(/^\d{1,8}(\.\d{1})?$/, {
      error: "Ingresa horas >= 0 con máximo 1 decimal (ej. 1985.5).",
    })
);

const optionalUuidSchema = z.preprocess(
  emptyToUndefined,
  z.uuid({ error: "Identificador inválido." }).optional()
);

const optionalDateSchema = z.preprocess(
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

export const createQualityInspectionSchema = z
  .object({
    lotId: optionalUuidSchema,
    productionOrderId: optionalUuidSchema,
    outerDiameterMm: positiveDec2Schema,
    wallThicknessMm: positiveDec2Schema,
    weightPerMeterKg: positiveDec3Schema,
    pressureTestPassed: z.boolean(),
    verdict: z.enum(QualityVerdict, {
      error: "Selecciona un dictamen NTC válido.",
    }),
    notes: optionalNotesSchema,
  })
  .refine((data) => Boolean(data.lotId || data.productionOrderId), {
    error: "Selecciona al menos un lote (LOT) o una orden de producción (OP).",
    path: ["lotId"],
  });

export type CreateQualityInspectionInput = z.infer<
  typeof createQualityInspectionSchema
>;

export const createMaintenanceLogSchema = z.object({
  machineId: z.uuid({ error: "Selecciona una máquina extrusora válida." }),
  type: z.enum(MaintenanceType, {
    error: "Selecciona el tipo de mantenimiento o parada.",
  }),
  machineHours: nonNegativeHoursSchema,
  description: z
    .string({ error: "Describe la actividad o novedad de mantenimiento." })
    .trim()
    .min(5, { error: "La descripción debe tener al menos 5 caracteres." })
    .max(500, { error: "La descripción no puede superar 500 caracteres." }),
  technicianName: z
    .string({ error: "Ingresa el técnico o responsable." })
    .trim()
    .min(2, { error: "El nombre del responsable es obligatorio." })
    .max(120, { error: "El nombre no puede superar 120 caracteres." }),
  status: z.enum(MaintenanceStatus).default(MaintenanceStatus.PROGRAMADO),
  scheduledAt: optionalDateSchema,
});

export type CreateMaintenanceLogInput = z.infer<
  typeof createMaintenanceLogSchema
>;

export const completeMaintenanceLogSchema = z.object({
  maintenanceId: z.uuid({ error: "Registro de mantenimiento inválido." }),
  machineHours: z.preprocess(
    (value) => {
      const cleaned = emptyToUndefined(value);
      return cleaned === undefined ? undefined : normalizeDecimal(cleaned);
    },
    z
      .string()
      .regex(/^\d{1,8}(\.\d{1})?$/, {
        error: "Ingresa horas >= 0 con máximo 1 decimal.",
      })
      .optional()
  ),
  notes: optionalNotesSchema,
});

export type CompleteMaintenanceLogInput = z.infer<
  typeof completeMaintenanceLogSchema
>;
