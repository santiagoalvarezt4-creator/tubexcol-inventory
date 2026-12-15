import { timingSafeEqual } from "node:crypto";
import {
  Prisma,
  WorldOfficeDocType,
  WorldOfficeSyncStatus,
} from "../../generated/prisma/client";

export type WorldOfficeTokenCheckResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly status: 401 | 503;
      readonly error: string;
    };

export function verifyWorldOfficeSyncToken(
  headerValue: string | null
): WorldOfficeTokenCheckResult {
  const configuredToken = process.env.WORLD_OFFICE_SYNC_TOKEN?.trim();
  if (!configuredToken || configuredToken.length < 16) {
    return {
      ok: false,
      status: 503,
      error: "Servicio de sincronización no disponible.",
    };
  }

  const provided = headerValue?.trim() ?? "";
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: "No autorizado.",
    };
  }

  const expectedBuf = Buffer.from(configuredToken, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (
    expectedBuf.length !== providedBuf.length ||
    !timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return {
      ok: false,
      status: 401,
      error: "No autorizado.",
    };
  }

  return { ok: true };
}

export interface EnqueueWorldOfficeInput {
  readonly documentType: WorldOfficeDocType;
  readonly referenceCode: string;
  readonly payload: Prisma.InputJsonValue;
}

export async function enqueueWorldOfficeSyncRecord(
  tx: Prisma.TransactionClient,
  input: EnqueueWorldOfficeInput
): Promise<void> {
  await tx.worldOfficeSyncRecord.create({
    data: {
      documentType: input.documentType,
      referenceCode: input.referenceCode,
      payload: input.payload,
      status: WorldOfficeSyncStatus.PENDIENTE,
    },
  });
}
