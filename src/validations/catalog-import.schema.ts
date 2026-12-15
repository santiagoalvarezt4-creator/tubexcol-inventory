import { z } from "zod";
import { normalizeWorldOfficeThirdPartyId } from "../lib/integrations/world-office-format";
import { emptyToUndefinedSanitized, sanitizeTextInput } from "./sanitize";

export const MAX_CATALOG_IMPORT_BATCH_SIZE = 500;

export const WO_IMPORT_ITEM_TYPES = [
  "MATERIA_PRIMA",
  "PRODUCTO_TERMINADO",
  "SCRAP_MOLIDO",
  "INSUMO_CONSUMIBLE",
  "COMPUESTO",
  "SEMI_ELABORADO",
] as const;

export type WoImportItemType = (typeof WO_IMPORT_ITEM_TYPES)[number];

export const WO_IMPORT_UNITS = ["UND", "KG", "MT", "PZA", "GAL"] as const;

export type WoImportUnit = (typeof WO_IMPORT_UNITS)[number];

export const WO_IMPORT_PARTY_TYPES = ["PROVEEDOR", "CLIENTE", "AMBOS"] as const;

export type WoImportPartyType = (typeof WO_IMPORT_PARTY_TYPES)[number];

function stripAccentsUpper(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

export function normalizeWorldOfficeUnit(value: unknown): unknown {
  const cleaned = sanitizeTextInput(value);
  if (typeof cleaned !== "string") {
    return cleaned;
  }
  const token = stripAccentsUpper(cleaned).replace(/[.\s]+/g, "");
  switch (token) {
    case "UND":
    case "UN":
    case "UNID":
    case "UNIDAD":
    case "UNIDADES":
    case "U":
      return "UND";
    case "KG":
    case "KGS":
    case "KILO":
    case "KILOS":
    case "KILOGRAMO":
    case "KILOGRAMOS":
      return "KG";
    case "MT":
    case "MTS":
    case "M":
    case "ML":
    case "METRO":
    case "METROS":
    case "METROLINEAL":
    case "METRO_LINEAL":
      return "MT";
    case "PZA":
    case "PZAS":
    case "PIEZA":
    case "PIEZAS":
      return "PZA";
    case "GAL":
    case "GL":
    case "GALON":
    case "GALONES":
      return "GAL";
    default:
      return token;
  }
}

export function normalizeWorldOfficeItemType(value: unknown): unknown {
  const cleaned = sanitizeTextInput(value);
  if (typeof cleaned !== "string") {
    return cleaned;
  }
  const token = stripAccentsUpper(cleaned).replace(/[\s-]+/g, "_");
  switch (token) {
    case "MATERIA_PRIMA":
    case "MATERIAPRIMA":
    case "MP":
    case "RESINA":
      return "MATERIA_PRIMA";
    case "PRODUCTO_TERMINADO":
    case "PRODUCTOTERMINADO":
    case "PT":
    case "PRODUCTO":
    case "TUBERIA":
    case "TUBO":
      return "PRODUCTO_TERMINADO";
    case "SCRAP_MOLIDO":
    case "SCRAPMOLIDO":
    case "SCRAP":
    case "REPROCESO":
      return "SCRAP_MOLIDO";
    case "INSUMO_CONSUMIBLE":
    case "INSUMO":
    case "CONSUMIBLE":
      return "INSUMO_CONSUMIBLE";
    case "COMPUESTO":
      return "COMPUESTO";
    case "SEMI_ELABORADO":
    case "SEMIELABORADO":
      return "SEMI_ELABORADO";
    default:
      return token;
  }
}

export function normalizeWorldOfficePartyType(value: unknown): unknown {
  const cleaned = sanitizeTextInput(value);
  if (typeof cleaned !== "string") {
    return cleaned;
  }
  const token = stripAccentsUpper(cleaned).replace(/[\s-]+/g, "_");
  switch (token) {
    case "PROVEEDOR":
    case "PROVEEDORES":
    case "PROV":
      return "PROVEEDOR";
    case "CLIENTE":
    case "CLIENTES":
    case "CLI":
      return "CLIENTE";
    case "AMBOS":
    case "CLIENTE_PROVEEDOR":
    case "PROVEEDOR_CLIENTE":
    case "CLIENTE/PROVEEDOR":
      return "AMBOS";
    default:
      return token;
  }
}

function normalizeBooleanInput(value: unknown): unknown {
  if (value === undefined || value === null || value === "") {
    return true;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "string") {
    const token = stripAccentsUpper(value);
    if (
      token === "TRUE" ||
      token === "1" ||
      token === "SI" ||
      token === "S" ||
      token === "ACTIVO" ||
      token === "ACTIVA" ||
      token === "YES"
    ) {
      return true;
    }
    if (
      token === "FALSE" ||
      token === "0" ||
      token === "NO" ||
      token === "N" ||
      token === "INACTIVO" ||
      token === "INACTIVA"
    ) {
      return false;
    }
  }
  return value;
}

function normalizeNonNegativeDecimalString(value: unknown): unknown {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim().replace(/\$\s*/g, "").replace(/\s+/g, "");
    if (trimmed.length === 0) {
      return undefined;
    }
    // Soporta formato colombiano con separador de miles (ej. "1.250,50") o punto decimal ("1250.50")
    if (/^\d{1,3}(\.\d{3})+(,\d{1,3})?$/.test(trimmed)) {
      return trimmed.replace(/\./g, "").replace(",", ".");
    }
    return trimmed.replace(",", ".");
  }
  return value;
}

const nonNegativeStockDecimalSchema = z.preprocess(
  (value) => {
    const normalized = normalizeNonNegativeDecimalString(value);
    return normalized === undefined ? "0" : normalized;
  },
  z
    .string({ error: "minStock debe ser un número >= 0." })
    .regex(/^\d{1,9}(\.\d{1,3})?$/, {
      error: "minStock debe ser >= 0 con máximo 3 decimales.",
    })
);

const optionalNonNegativeMoneySchema = z.preprocess(
  (value) => {
    if (value === null || value === undefined) {
      return undefined;
    }
    return normalizeNonNegativeDecimalString(value);
  },
  z
    .string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, {
      error: "El valor monetario debe ser >= 0 con máximo 2 decimales.",
    })
    .optional()
);

export const catalogImportItemSchema = z
  .object({
    sku: z.preprocess(
      (value) => {
        const cleaned = sanitizeTextInput(value);
        return typeof cleaned === "string" ? cleaned.toUpperCase() : cleaned;
      },
      z
        .string({ error: "El código SKU de World Office es obligatorio." })
        .min(1, { error: "El SKU no puede estar vacío." })
        .max(50, { error: "El SKU no puede superar 50 caracteres." })
        .regex(/^[A-Z0-9][A-Z0-9._/-]*$/, {
          error:
            "El SKU solo permite letras mayúsculas, números y símbolos . _ - /",
        })
    ),
    name: z.preprocess(
      sanitizeTextInput,
      z
        .string({ error: "El nombre del ítem es obligatorio." })
        .min(2, { error: "El nombre debe tener al menos 2 caracteres." })
        .max(200, { error: "El nombre no puede superar 200 caracteres." })
    ),
    itemType: z.preprocess(
      normalizeWorldOfficeItemType,
      z.enum(WO_IMPORT_ITEM_TYPES, {
        error:
          "Tipo de ítem inválido. Usa MATERIA_PRIMA, PRODUCTO_TERMINADO o SCRAP_MOLIDO.",
      })
    ),
    unit: z.preprocess(
      normalizeWorldOfficeUnit,
      z.enum(WO_IMPORT_UNITS, {
        error: "Unidad inválida. Usa UND, KG, MT, PZA o GAL.",
      })
    ),
    minStock: nonNegativeStockDecimalSchema.default("0"),
    averageCost: optionalNonNegativeMoneySchema,
    salePrice: optionalNonNegativeMoneySchema,
    active: z.preprocess(normalizeBooleanInput, z.boolean()).default(true),
  })
  .strict();

export type CatalogImportItemInput = z.infer<typeof catalogImportItemSchema>;

export const catalogImportThirdPartySchema = z
  .object({
    taxId: z.preprocess(
      (value) => {
        const cleaned = sanitizeTextInput(value);
        if (typeof cleaned !== "string") {
          return cleaned;
        }
        return normalizeWorldOfficeThirdPartyId(cleaned);
      },
      z
        .string({ error: "El NIT o Cédula del tercero es obligatorio." })
        .min(4, { error: "El NIT/CC debe tener al menos 4 caracteres." })
        .max(20, { error: "El NIT/CC no puede superar 20 caracteres." })
        .regex(/^[A-Z0-9]+$/i, {
          error: "El NIT/CC normalizado solo debe contener números o letras.",
        })
    ),
    name: z.preprocess(
      sanitizeTextInput,
      z
        .string({ error: "El nombre o razón social es obligatorio." })
        .min(2, { error: "El nombre debe tener al menos 2 caracteres." })
        .max(200, { error: "El nombre no puede superar 200 caracteres." })
    ),
    partyType: z.preprocess(
      normalizeWorldOfficePartyType,
      z.enum(WO_IMPORT_PARTY_TYPES, {
        error: "Tipo de tercero inválido. Usa PROVEEDOR, CLIENTE o AMBOS.",
      })
    ),
    email: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .email({ error: "Ingresa un correo electrónico válido." })
        .max(254, { error: "El correo no puede superar 254 caracteres." })
        .optional()
    ),
    phone: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .string()
        .max(30, { error: "El teléfono no puede superar 30 caracteres." })
        .optional()
    ),
    city: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .string()
        .max(80, { error: "La ciudad no puede superar 80 caracteres." })
        .optional()
    ),
    address: z.preprocess(
      emptyToUndefinedSanitized,
      z
        .string()
        .max(180, { error: "La dirección no puede superar 180 caracteres." })
        .optional()
    ),
    active: z.preprocess(normalizeBooleanInput, z.boolean()).default(true),
  })
  .strict();

export type CatalogImportThirdPartyInput = z.infer<
  typeof catalogImportThirdPartySchema
>;

export const worldOfficeCatalogSyncSchema = z
  .object({
    items: z
      .array(catalogImportItemSchema)
      .max(MAX_CATALOG_IMPORT_BATCH_SIZE, {
        error: `Máximo ${MAX_CATALOG_IMPORT_BATCH_SIZE} ítems por lote.`,
      })
      .optional(),
    thirdParties: z
      .array(catalogImportThirdPartySchema)
      .max(MAX_CATALOG_IMPORT_BATCH_SIZE, {
        error: `Máximo ${MAX_CATALOG_IMPORT_BATCH_SIZE} terceros por lote.`,
      })
      .optional(),
  })
  .strict()
  .refine(
    (payload) =>
      (payload.items?.length ?? 0) + (payload.thirdParties?.length ?? 0) > 0,
    {
      error: "Envía al menos un ítem o un tercero para homologar.",
    }
  );

export type WorldOfficeCatalogSyncInput = z.infer<
  typeof worldOfficeCatalogSyncSchema
>;

export const importCatalogActionPayloadSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("ITEMS"),
      items: z
        .array(catalogImportItemSchema)
        .min(1, { error: "El archivo no contiene ítems válidos para cargar." })
        .max(MAX_CATALOG_IMPORT_BATCH_SIZE, {
          error: `Máximo ${MAX_CATALOG_IMPORT_BATCH_SIZE} ítems por importación.`,
        }),
    })
    .strict(),
  z
    .object({
      kind: z.literal("THIRD_PARTIES"),
      thirdParties: z
        .array(catalogImportThirdPartySchema)
        .min(1, {
          error: "El archivo no contiene terceros válidos para cargar.",
        })
        .max(MAX_CATALOG_IMPORT_BATCH_SIZE, {
          error: `Máximo ${MAX_CATALOG_IMPORT_BATCH_SIZE} terceros por importación.`,
        }),
    })
    .strict(),
]);

export type ImportCatalogActionPayload = z.infer<
  typeof importCatalogActionPayloadSchema
>;
