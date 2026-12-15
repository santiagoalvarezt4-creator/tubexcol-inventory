import { UnitType } from "../generated/prisma/enums";

const INTEGER_FORMATTER = new Intl.NumberFormat("es-CO", {
  maximumFractionDigits: 0,
});

const COLOMBIA_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const COLOMBIA_SHORT_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Formatea una cadena decimal exacta (ej. "48500.00") en pesos colombianos (COP)
 * sin convertir a `number`, evitando errores de precisión en punto flotante.
 */
export function formatCop(decimalString: string): string {
  const trimmed = decimalString.trim();
  const isNegative = trimmed.startsWith("-");
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const [rawInteger = "0", rawFraction = ""] = unsigned.split(".");

  const integerPart = BigInt(rawInteger || "0");
  const formattedInteger = INTEGER_FORMATTER.format(integerPart);
  const fractionPadded = rawFraction.padEnd(2, "0").slice(0, 2);
  const hasCents = fractionPadded !== "00";

  const sign = isNegative ? "-" : "";
  return hasCents
    ? `${sign}$ ${formattedInteger},${fractionPadded}`
    : `${sign}$ ${formattedInteger}`;
}

/**
 * Formatea una cantidad `Decimal(12,3)` serializada como `string` en formato colombiano
 * sin convertirla a `number`.
 */
export function formatDecimalQuantity(
  decimalString: string,
  unitType?: UnitType
): string {
  const trimmed = decimalString.trim();
  const isNegative = trimmed.startsWith("-");
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const [rawInteger = "0", rawFraction = ""] = unsigned.split(".");

  const integerPart = BigInt(rawInteger || "0");
  const formattedInteger = INTEGER_FORMATTER.format(integerPart);
  const sign = isNegative ? "-" : "";

  if (unitType === UnitType.UNIDAD || unitType === UnitType.PIEZA) {
    return `${sign}${formattedInteger}`;
  }

  const trimmedFraction = rawFraction.slice(0, 3).replace(/0+$/, "");
  return trimmedFraction.length > 0
    ? `${sign}${formattedInteger},${trimmedFraction}`
    : `${sign}${formattedInteger}`;
}

export function formatInteger(value: number): string {
  return INTEGER_FORMATTER.format(value);
}

export function formatColombiaDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return COLOMBIA_DATE_TIME_FORMATTER.format(date);
}

/**
 * Formatea una fecha/hora en zona horaria de Colombia como `DD/MM HH:mm`
 * de forma determinística entre servidor y navegador.
 */
export function formatColombiaShortDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = COLOMBIA_SHORT_DATE_TIME_FORMATTER.formatToParts(date);
  const byType = new Map(parts.map((part) => [part.type, part.value]));
  const day = byType.get("day") ?? "00";
  const month = byType.get("month") ?? "00";
  const hour = byType.get("hour") ?? "00";
  const minute = byType.get("minute") ?? "00";
  return `${day}/${month} ${hour}:${minute}`;
}
