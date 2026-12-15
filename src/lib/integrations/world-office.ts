import { timingSafeEqual } from "node:crypto";
import {
  Prisma,
  WorldOfficeDocType,
  WorldOfficeSyncStatus,
} from "../../generated/prisma/client";
import {
  DEFAULT_WORLD_OFFICE_CONFIG,
  extractWorldOfficeExternalDoc,
  formatWorldOfficeMonthlyPrefix,
  normalizeWorldOfficeThirdPartyId,
  resolveWorldOfficeMetaForDocType,
  resolveWorldOfficeMetaForMovement,
  type WorldOfficeDocumentMeta,
  type WorldOfficeRuntimeConfig,
} from "./world-office-format";

export {
  DEFAULT_WORLD_OFFICE_CONFIG,
  extractWorldOfficeExternalDoc,
  formatWorldOfficeMonthlyPrefix,
  normalizeWorldOfficeThirdPartyId,
  resolveWorldOfficeMetaForDocType,
  resolveWorldOfficeMetaForMovement,
};
export type { WorldOfficeDocumentMeta, WorldOfficeRuntimeConfig };

function readEnvTrimmed(key: string, fallback: string): string {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : fallback;
}

/**
 * Resuelve la parametrización activa de World Office 9.0.3 para `TUBEXCOL S. A. S.`
 * permitiendo sobrescribir bodega, documentos y prefijos mediante variables de entorno.
 */
export function getWorldOfficeConfig(): WorldOfficeRuntimeConfig {
  return {
    companyName: readEnvTrimmed(
      "WO_SQL_DATABASE",
      DEFAULT_WORLD_OFFICE_CONFIG.companyName
    ),
    defaultWarehouse: readEnvTrimmed(
      "WO_DEFAULT_WAREHOUSE",
      DEFAULT_WORLD_OFFICE_CONFIG.defaultWarehouse
    ),
    documents: {
      [WorldOfficeDocType.COMPRA_MP]: readEnvTrimmed(
        "WO_DOC_COMPRA",
        DEFAULT_WORLD_OFFICE_CONFIG.documents[WorldOfficeDocType.COMPRA_MP]
      ),
      [WorldOfficeDocType.PRODUCCION]: readEnvTrimmed(
        "WO_DOC_PRODUCCION",
        DEFAULT_WORLD_OFFICE_CONFIG.documents[WorldOfficeDocType.PRODUCCION]
      ),
      [WorldOfficeDocType.VENTA]: readEnvTrimmed(
        "WO_DOC_VENTA",
        DEFAULT_WORLD_OFFICE_CONFIG.documents[WorldOfficeDocType.VENTA]
      ),
      [WorldOfficeDocType.DEVOLUCION]: readEnvTrimmed(
        "WO_DOC_DEVOLUCION",
        DEFAULT_WORLD_OFFICE_CONFIG.documents[WorldOfficeDocType.DEVOLUCION]
      ),
    },
    prefixes: {
      [WorldOfficeDocType.COMPRA_MP]: readEnvTrimmed(
        "WO_PREFIX_COMPRA",
        DEFAULT_WORLD_OFFICE_CONFIG.prefixes[WorldOfficeDocType.COMPRA_MP]
      ),
      [WorldOfficeDocType.PRODUCCION]: readEnvTrimmed(
        "WO_PREFIX_PRODUCCION",
        DEFAULT_WORLD_OFFICE_CONFIG.prefixes[WorldOfficeDocType.PRODUCCION]
      ),
      [WorldOfficeDocType.VENTA]: readEnvTrimmed(
        "WO_PREFIX_VENTA",
        DEFAULT_WORLD_OFFICE_CONFIG.prefixes[WorldOfficeDocType.VENTA]
      ),
      [WorldOfficeDocType.DEVOLUCION]: readEnvTrimmed(
        "WO_PREFIX_DEVOLUCION",
        DEFAULT_WORLD_OFFICE_CONFIG.prefixes[WorldOfficeDocType.DEVOLUCION]
      ),
    },
  };
}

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
  readonly payload: Prisma.InputJsonObject;
  readonly occurredAt?: Date;
}

function normalizeOptionalNitField(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = normalizeWorldOfficeThirdPartyId(value);
  return normalized.length > 0 ? normalized : null;
}

export async function enqueueWorldOfficeSyncRecord(
  tx: Prisma.TransactionClient,
  input: EnqueueWorldOfficeInput
): Promise<void> {
  const config = getWorldOfficeConfig();
  const meta = resolveWorldOfficeMetaForDocType(
    input.documentType,
    input.occurredAt ?? new Date(),
    config
  );

  const normalizedPayload: Prisma.InputJsonObject = {
    ...input.payload,
    woEmpresa: config.companyName,
    woDocumento: meta.documento,
    woPrefijo: meta.prefijo,
    ...(meta.prefijoMensual ? { woPrefijoMensual: meta.prefijoMensual } : {}),
    bodega: meta.bodega,
    ...("supplierNit" in input.payload
      ? { supplierNit: normalizeOptionalNitField(input.payload.supplierNit) }
      : {}),
    ...("clientNit" in input.payload
      ? { clientNit: normalizeOptionalNitField(input.payload.clientNit) }
      : {}),
    ...("terceroId" in input.payload
      ? { terceroId: normalizeOptionalNitField(input.payload.terceroId) }
      : {}),
  };

  await tx.worldOfficeSyncRecord.create({
    data: {
      documentType: input.documentType,
      referenceCode: input.referenceCode,
      payload: normalizedPayload,
      status: WorldOfficeSyncStatus.PENDIENTE,
    },
  });
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickFirstNonEmptyString(
  obj: Record<string, unknown>,
  keys: readonly string[]
): string | null {
  for (const key of keys) {
    const candidate = obj[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return null;
}

/**
 * Garantiza que cualquier registro entregado por `/api/integrations/world-office/pending`
 * (incluyendo registros históricos en cola) salga con la parametrización real de
 * `TUBEXCOL S. A. S.`, bodega `Principal` y NIT/CC normalizado sin guiones ni puntos.
 */
export function enrichWorldOfficePayloadForDelivery(
  documentType: WorldOfficeDocType,
  referenceCode: string,
  rawPayload: unknown,
  createdAt: Date
): Record<string, unknown> {
  const config = getWorldOfficeConfig();
  const meta = resolveWorldOfficeMetaForDocType(
    documentType,
    createdAt,
    config
  );
  const base: Record<string, unknown> = isRecordObject(rawPayload)
    ? { ...rawPayload }
    : {};

  const supplierNit = normalizeOptionalNitField(base.supplierNit);
  const clientNit = normalizeOptionalNitField(base.clientNit);
  const terceroId =
    normalizeOptionalNitField(base.terceroId) ?? supplierNit ?? clientNit;
  const lotCode = pickFirstNonEmptyString(base, [
    "lote",
    "lotCode",
    "finishedLotBarcode",
    "returnLotBarcode",
    "lotBarcode",
  ]);
  const docExterno =
    pickFirstNonEmptyString(base, ["docExterno", "invoiceRef"]) ??
    referenceCode;

  return {
    ...base,
    woEmpresa: config.companyName,
    woDocumento: meta.documento,
    woPrefijo: meta.prefijo,
    ...(meta.prefijoMensual
      ? {
          woPrefijoMensual: meta.prefijoMensual,
          prefijoMensual: meta.prefijoMensual,
        }
      : {}),
    bodega: config.defaultWarehouse,
    docExterno,
    ...(terceroId ? { terceroId } : {}),
    ...("supplierNit" in base ? { supplierNit } : {}),
    ...("clientNit" in base ? { clientNit } : {}),
    ...(lotCode ? { lote: lotCode, lotCode } : {}),
  };
}
