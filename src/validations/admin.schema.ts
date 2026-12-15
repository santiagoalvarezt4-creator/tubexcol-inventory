import { z } from "zod";
import {
  ContractStatus,
  Role,
  ThirdPartyType,
} from "../generated/prisma/enums";
import { APP_PERMISSIONS } from "../lib/auth/roles";
import { emptyToUndefinedSanitized, sanitizeTextInput } from "./sanitize";

export const createThirdPartySchema = z.object({
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el nombre o razón social." })
      .min(2, { error: "El nombre debe tener al menos 2 caracteres." })
      .max(200, { error: "El nombre no puede superar 200 caracteres." })
  ),
  documentNit: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(20, { error: "El NIT o documento no puede superar 20 caracteres." })
      .optional()
  ),
  type: z.enum(ThirdPartyType, {
    error: "Selecciona el tipo de tercero.",
  }),
  contactPhone: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(30, { error: "El teléfono no puede superar 30 caracteres." })
      .optional()
  ),
});

export type CreateThirdPartyInput = z.infer<typeof createThirdPartySchema>;

export const createCategorySchema = z.object({
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el nombre de la categoría o línea." })
      .min(2, { error: "El nombre debe tener al menos 2 caracteres." })
      .max(120, { error: "El nombre no puede superar 120 caracteres." })
  ),
  description: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(400, { error: "La descripción no puede superar 400 caracteres." })
      .optional()
  ),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const createLocationSchema = z.object({
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el nombre de la bodega o ubicación." })
      .min(2, { error: "El nombre debe tener al menos 2 caracteres." })
      .max(120, { error: "El nombre no puede superar 120 caracteres." })
  ),
  description: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(400, { error: "La descripción no puede superar 400 caracteres." })
      .optional()
  ),
});

export type CreateLocationInput = z.infer<typeof createLocationSchema>;

export const createMachineSchema = z.object({
  code: z.preprocess(
    (value) => (typeof value === "string" ? value.trim().toUpperCase() : value),
    z
      .string({ error: "Ingresa el código de la máquina (ej. EXT-03)." })
      .min(2, { error: "El código debe tener al menos 2 caracteres." })
      .max(30, { error: "El código no puede superar 30 caracteres." })
      .regex(/^[A-Z0-9-]+$/, {
        error: "Usa solo letras mayúsculas, números y guiones (ej. EXT-03).",
      })
  ),
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el nombre descriptivo de la máquina." })
      .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
      .max(120, { error: "El nombre no puede superar 120 caracteres." })
  ),
});

export type CreateMachineInput = z.infer<typeof createMachineSchema>;

export const toggleMachineStatusSchema = z.object({
  machineId: z.uuid({ error: "Máquina inválida." }),
  active: z.boolean(),
});

export type ToggleMachineStatusInput = z.infer<
  typeof toggleMachineStatusSchema
>;

export const createUserSchema = z.object({
  name: z.preprocess(
    sanitizeTextInput,
    z
      .string({ error: "Ingresa el nombre completo del empleado." })
      .min(3, { error: "El nombre debe tener al menos 3 caracteres." })
      .max(120, { error: "El nombre no puede superar 120 caracteres." })
  ),
  email: z.preprocess(
    (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
    z
      .email({ error: "Ingresa un correo corporativo válido." })
      .max(254, { error: "El correo no puede superar 254 caracteres." })
  ),
  password: z
    .string({ error: "Ingresa una contraseña temporal o inicial." })
    .min(8, { error: "La contraseña debe tener mínimo 8 caracteres." })
    .max(100, { error: "La contraseña no puede superar 100 caracteres." }),
  role: z.enum(Role, {
    error: "Selecciona el rol operativo del empleado.",
  }),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserRoleOrStatusSchema = z.object({
  userId: z.uuid({ error: "Usuario inválido." }),
  role: z.enum(Role, {
    error: "Selecciona un rol operativo válido.",
  }),
  active: z.boolean(),
});

export type UpdateUserRoleOrStatusInput = z.infer<
  typeof updateUserRoleOrStatusSchema
>;

export const appPermissionSchema = z.enum(APP_PERMISSIONS, {
  error: "Permiso operativo inválido.",
});

export const updateUserPermissionsSchema = z.object({
  userId: z.uuid({ error: "Usuario inválido." }),
  isApproved: z.boolean(),
  useRoleDefaults: z.boolean().default(false),
  permissions: z.array(appPermissionSchema),
});

export type UpdateUserPermissionsInput = z.infer<
  typeof updateUserPermissionsSchema
>;

export const updateSystemContractSchema = z.object({
  status: z.enum(ContractStatus, {
    error: "Selecciona un estado de contrato válido.",
  }),
  expiresAt: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, {
        error: "Ingresa una fecha de vigencia válida (AAAA-MM-DD).",
      })
      .optional()
  ),
  message: z.preprocess(
    emptyToUndefinedSanitized,
    z
      .string()
      .max(280, {
        error: "El mensaje del contrato no puede superar 280 caracteres.",
      })
      .optional()
  ),
});

export type UpdateSystemContractInput = z.infer<
  typeof updateSystemContractSchema
>;

export const deleteCatalogItemSchema = z.object({
  itemId: z.uuid({ error: "Ítem inválido." }),
});

export type DeleteCatalogItemInput = z.infer<typeof deleteCatalogItemSchema>;
