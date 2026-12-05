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

export function formatInteger(value: number): string {
  return INTEGER_FORMATTER.format(value);
}

export function formatColombiaDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return COLOMBIA_DATE_TIME_FORMATTER.format(date);
}
