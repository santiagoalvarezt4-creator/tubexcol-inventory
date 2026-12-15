import { z } from "zod";
import {
  MaintenanceStatus,
  MaintenanceType,
  QualityVerdict,
} from "../generated/prisma/enums";
import { emptyToUndefinedSanitized, sanitizeTextInput } from "./sanitize";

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
  emptyToUndefinedSanitized,
  z.uuid({ error: "Identificador inválido." }).optional()
);

const optionalDateSchema = z.preprocess(
  emptyToUndefinedSanitized,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, {
      error: "Ingresa una fecha válida (AAAA-MM-DD).",
    })
    .optional()
);

const optionalNotesSchema = z.preprocess(
  emptyToUndefinedSanitized,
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
  description: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Describe la actividad o novedad de mantenimiento." })
      .min(5, { error: "La descripción debe tener al menos 5 caracteres." })
      .max(500, { error: "La descripción no puede superar 500 caracteres." })
  ),
  technicianName: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el técnico o responsable." })
      .min(2, { error: "El nombre del responsable es obligatorio." })
      .max(120, { error: "El nombre no puede superar 120 caracteres." })
  ),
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
      const cleaned = emptyToUndefinedSanitized(value);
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

export const createExtruderMachineSchema = z
  .object({
    code: z.preprocess(
      (value) => {
        const cleaned = sanitizeTextInput(value);
        return typeof cleaned === "string" ? cleaned.toUpperCase() : cleaned;
      },
      z
        .string({ error: "Ingresa el código de la extrusora (ej. EXT-03)." })
        .min(2, { error: "El código debe tener al menos 2 caracteres." })
        .max(30, { error: "El código no puede superar 30 caracteres." })
        .regex(/^[A-Z0-9][A-Z0-9._-]*$/, {
          error: "Usa solo letras mayúsculas, números y guiones (ej. EXT-03).",
        })
    ),
    name: z.preprocess(
      sanitizeTextInput,
      z
        .string({ error: "Ingresa el nombre descriptivo de la extrusora." })
        .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
        .max(120, { error: "El nombre no puede superar 120 caracteres." })
    ),
    technicalNotes: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .string()
        .max(80, {
          error: "La observación o capacidad no puede superar 80 caracteres.",
        })
        .optional()
    ),
  })
  .refine(
    (data) => {
      if (!data.technicalNotes) {
        return true;
      }
      return `${data.name} — ${data.technicalNotes}`.length <= 120;
    },
    {
      error:
        "El nombre junto con la observación/capacidad no puede superar 120 caracteres.",
      path: ["technicalNotes"],
    }
  );

export type CreateExtruderMachineInput = z.infer<
  typeof createExtruderMachineSchema
>;

export const toggleMachineActiveSchema = z.object({
  machineId: z.uuid({ error: "Máquina extrusora inválida." }),
  active: z.boolean({ error: "Estado de activación inválido." }),
});

export type ToggleMachineActiveInput = z.infer<
  typeof toggleMachineActiveSchema
>;
