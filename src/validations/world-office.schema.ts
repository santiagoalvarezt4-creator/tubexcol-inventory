import { z } from "zod";
import { WorldOfficeSyncStatus } from "../generated/prisma/enums";
import { emptyToUndefinedSanitized } from "./sanitize";

export const worldOfficeAckSchema = z
  .object({
    id: z.uuid({ error: "Identificador de registro inválido." }),
    status: z.enum(
      [WorldOfficeSyncStatus.SINCRONIZADO, WorldOfficeSyncStatus.ERROR],
      {
        error: "Estado ACK inválido. Usa SINCRONIZADO o ERROR.",
      }
    ),
    externalDocNumber: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .string()
        .max(60, {
          error: "externalDocNumber no puede superar 60 caracteres.",
        })
        .optional()
    ),
    errorMessage: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .string()
        .max(500, {
          error: "errorMessage no puede superar 500 caracteres.",
        })
        .optional()
    ),
  })
  .strict();

export type WorldOfficeAckInput = z.infer<typeof worldOfficeAckSchema>;

export const retryWorldOfficeSyncSchema = z.object({
  recordId: z.uuid({ error: "Registro de sincronización inválido." }),
});

export type RetryWorldOfficeSyncInput = z.infer<
  typeof retryWorldOfficeSyncSchema
>;
