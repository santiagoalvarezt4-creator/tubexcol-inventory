import { MovementType, WorldOfficeDocType } from "../../generated/prisma/enums";

export interface WorldOfficeRuntimeConfig {
  readonly companyName: string;
  readonly defaultWarehouse: string;
  readonly documents: Readonly<Record<WorldOfficeDocType, string>>;
  readonly prefixes: Readonly<Record<WorldOfficeDocType, string>>;
}

export const DEFAULT_WORLD_OFFICE_CONFIG: WorldOfficeRuntimeConfig = {
  companyName: "TUBEXCOL S. A. S.",
  defaultWarehouse: "Principal",
  documents: {
    [WorldOfficeDocType.COMPRA_MP]: "Factura de Compra",
    [WorldOfficeDocType.PRODUCCION]: "Ajuste a Inventario",
    [WorldOfficeDocType.VENTA]: "Factura de Venta",
    [WorldOfficeDocType.DEVOLUCION]: "Devolución de Clientes",
  },
  prefixes: {
    [WorldOfficeDocType.COMPRA_MP]: "FC",
    [WorldOfficeDocType.PRODUCCION]: "AJI",
    [WorldOfficeDocType.VENTA]: "FV",
    [WorldOfficeDocType.DEVOLUCION]: "DC",
  },
};

const SPANISH_MONTH_CODES: readonly string[] = [
  "ENE",
  "FEB",
  "MAR",
  "ABR",
  "MAY",
  "JUN",
  "JUL",
  "AGO",
  "SEP",
  "OCT",
  "NOV",
  "DIC",
];

const COLOMBIA_YM_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
});

/**
 * Normaliza NIT / Cédula de terceros para World Office 9.0.3 eliminando
 * prefijo "NIT", puntos, guiones y espacios (ej. "900.824.397-1" -> "9008243971").
 */
export function normalizeWorldOfficeThirdPartyId(
  taxId: string | null | undefined
): string {
  if (!taxId) {
    return "";
  }
  return taxId
    .trim()
    .replace(/^NIT[:\s]*/i, "")
    .replace(/[\s.-]+/g, "");
}

/**
 * Genera el prefijo contable mensual en español en mayúsculas formato `MMMYY`
 * en zona horaria de Colombia (ej. diciembre 2026 -> "DIC26").
 */
export function formatWorldOfficeMonthlyPrefix(
  value: Date | string = new Date()
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = COLOMBIA_YM_FORMATTER.formatToParts(date);
  const yearStr = parts.find((p) => p.type === "year")?.value ?? "2026";
  const monthStr = parts.find((p) => p.type === "month")?.value ?? "01";
  const monthIndex = Math.max(
    0,
    Math.min(11, Number.parseInt(monthStr, 10) - 1)
  );
  const monthCode = SPANISH_MONTH_CODES[monthIndex] ?? "ENE";
  return `${monthCode}${yearStr.slice(-2)}`;
}

/**
 * Extrae el número de factura o remisión del proveedor desde notas estructuradas
 * (ej. "Remisión: REM-4521 | Factura: FV-9104").
 */
export function extractWorldOfficeExternalDoc(
  notes: string | null | undefined,
  fallback = ""
): string {
  if (notes) {
    const invoiceMatch = notes.match(/Factura:\s*([^|·\r\n]+)/i);
    if (invoiceMatch?.[1]?.trim()) {
      return invoiceMatch[1].trim();
    }
    const remisionMatch = notes.match(/Remisi[oó]n:\s*([^|·\r\n]+)/i);
    if (remisionMatch?.[1]?.trim()) {
      return remisionMatch[1].trim();
    }
  }
  return fallback.trim();
}

export interface WorldOfficeDocumentMeta {
  readonly documento: string;
  readonly prefijo: string;
  readonly prefijoMensual: string;
  readonly bodega: string;
}

export function resolveWorldOfficeMetaForDocType(
  documentType: WorldOfficeDocType,
  date: Date | string = new Date(),
  config: WorldOfficeRuntimeConfig = DEFAULT_WORLD_OFFICE_CONFIG
): WorldOfficeDocumentMeta {
  return {
    documento: config.documents[documentType],
    prefijo: config.prefixes[documentType],
    prefijoMensual:
      documentType === WorldOfficeDocType.COMPRA_MP
        ? formatWorldOfficeMonthlyPrefix(date)
        : "",
    bodega: config.defaultWarehouse,
  };
}

export function resolveWorldOfficeMetaForMovement(
  movementType: MovementType,
  date: Date | string,
  config: WorldOfficeRuntimeConfig = DEFAULT_WORLD_OFFICE_CONFIG
): WorldOfficeDocumentMeta {
  switch (movementType) {
    case MovementType.ENTRADA_MP:
      return resolveWorldOfficeMetaForDocType(
        WorldOfficeDocType.COMPRA_MP,
        date,
        config
      );
    case MovementType.VENTA_SALIDA:
      return resolveWorldOfficeMetaForDocType(
        WorldOfficeDocType.VENTA,
        date,
        config
      );
    case MovementType.DEVOLUCION_CLIENTE:
      return resolveWorldOfficeMetaForDocType(
        WorldOfficeDocType.DEVOLUCION,
        date,
        config
      );
    case MovementType.PRODUCCION_TERMINADA:
    case MovementType.CONSUMO_PRODUCCION:
    case MovementType.SCRAP_GENERADO:
    case MovementType.AJUSTE:
      return resolveWorldOfficeMetaForDocType(
        WorldOfficeDocType.PRODUCCION,
        date,
        config
      );
    case MovementType.RESERVA_BLOQUEADA:
    case MovementType.LIBERACION_RESERVA:
      return {
        documento: "Reserva Informativa",
        prefijo: "RES",
        prefijoMensual: "",
        bodega: config.defaultWarehouse,
      };
  }
}
