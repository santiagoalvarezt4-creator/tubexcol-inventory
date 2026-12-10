/**
 * Aritmética decimal exacta basada en `BigInt` para cálculos en componentes cliente
 * (simulador de lotes, peso total de mezcla y estimación de costos en vivo)
 * sin convertir montos ni kilogramos a `number` en punto flotante.
 */

function pow10(exponent: number): bigint {
  return BigInt(10) ** BigInt(exponent);
}

export function parseDecimalToScaled(
  raw: string,
  scale: number
): bigint | null {
  const normalized = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  const isNegative = normalized.startsWith("-");
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [intPart = "0", fracPart = ""] = unsigned.split(".");
  const paddedFrac = fracPart.padEnd(scale, "0").slice(0, scale);
  const scaled = BigInt(intPart) * pow10(scale) + BigInt(paddedFrac || "0");

  return isNegative ? -scaled : scaled;
}

export function formatScaledToDecimal(value: bigint, scale: number): string {
  const isNegative = value < BigInt(0);
  const absValue = isNegative ? -value : value;
  const factor = pow10(scale);
  const intPart = absValue / factor;
  const fracPart = absValue % factor;
  const sign = isNegative ? "-" : "";

  if (scale === 0) {
    return `${sign}${intPart.toString()}`;
  }

  return `${sign}${intPart.toString()}.${fracPart.toString().padStart(scale, "0")}`;
}

export function sumDecimalStrings(
  values: readonly string[],
  scale: number
): string {
  let total = BigInt(0);
  for (const val of values) {
    const parsed = parseDecimalToScaled(val, scale);
    if (parsed !== null) {
      total += parsed;
    }
  }
  return formatScaledToDecimal(total, scale);
}

export function multiplyDecimalStrings(
  left: string,
  right: string,
  leftScale: number,
  rightScale: number,
  outputScale: number
): string | null {
  const a = parseDecimalToScaled(left, leftScale);
  const b = parseDecimalToScaled(right, rightScale);
  if (a === null || b === null) {
    return null;
  }

  const product = a * b;
  const totalInputScale = leftScale + rightScale;

  if (totalInputScale === outputScale) {
    return formatScaledToDecimal(product, outputScale);
  }

  if (totalInputScale > outputScale) {
    const divisor = pow10(totalInputScale - outputScale);
    const half = divisor / BigInt(2);
    const rounded =
      product >= BigInt(0)
        ? (product + half) / divisor
        : (product - half) / divisor;
    return formatScaledToDecimal(rounded, outputScale);
  }

  const multiplier = pow10(outputScale - totalInputScale);
  return formatScaledToDecimal(product * multiplier, outputScale);
}

export function subtractDecimalStrings(
  left: string,
  right: string,
  scale: number
): string | null {
  const a = parseDecimalToScaled(left, scale);
  const b = parseDecimalToScaled(right, scale);
  if (a === null || b === null) {
    return null;
  }
  return formatScaledToDecimal(a - b, scale);
}

export function compareDecimalStrings(
  left: string,
  right: string,
  scale: number
): -1 | 0 | 1 {
  const a = parseDecimalToScaled(left, scale) ?? BigInt(0);
  const b = parseDecimalToScaled(right, scale) ?? BigInt(0);
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

/**
 * Divide dos cadenas decimales exactas con redondeo HALF_UP a `outputScale` decimales
 * usando exclusivamente `BigInt` (sin conversión a `number`).
 */
export function divideDecimalStrings(
  numerator: string,
  denominator: string,
  inputScale: number,
  outputScale: number
): string | null {
  const num = parseDecimalToScaled(numerator, inputScale);
  const den = parseDecimalToScaled(denominator, inputScale);
  if (num === null || den === null || den === BigInt(0)) {
    return null;
  }

  const isNegative =
    (num < BigInt(0) && den > BigInt(0)) ||
    (num > BigInt(0) && den < BigInt(0));
  const absNum = num < BigInt(0) ? -num : num;
  const absDen = den < BigInt(0) ? -den : den;

  const scaledNum = absNum * pow10(outputScale);
  const quotient = (scaledNum + absDen / BigInt(2)) / absDen;

  return formatScaledToDecimal(isNegative ? -quotient : quotient, outputScale);
}
