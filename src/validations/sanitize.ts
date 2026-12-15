/**
 * Sanitiza entradas de texto libre eliminando caracteres de control ASCII no imprimibles
 * (conservando saltos de línea/tabuladores y acentos del español) y recortando extremos.
 */
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeTextInput(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  return value.replace(CONTROL_CHARS_REGEX, "").trim();
}

export function emptyToUndefinedSanitized(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  const cleaned = value.replace(CONTROL_CHARS_REGEX, "").trim();
  return cleaned.length === 0 ? undefined : cleaned;
}
