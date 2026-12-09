import { z } from "zod";
import { Role } from "../generated/prisma/enums";

export const roleSchema = z.enum(Role);

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Ingresa un correo electrónico válido." })),
  password: z
    .string()
    .min(6, { error: "La contraseña debe tener al menos 6 caracteres." }),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const sessionPayloadSchema = z.object({
  userId: z.uuid(),
  name: z.string().min(1),
  email: z.email(),
  role: roleSchema,
});

export type SessionPayload = z.infer<typeof sessionPayloadSchema>;
