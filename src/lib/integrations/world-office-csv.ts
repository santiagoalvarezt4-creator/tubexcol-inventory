import {
  normalizeWorldOfficeItemType,
  normalizeWorldOfficePartyType,
  normalizeWorldOfficeUnit,
} from "../../validations/catalog-import.schema";
import { normalizeWorldOfficeThirdPartyId } from "./world-office-format";

export type CatalogCsvKind = "ITEMS" | "THIRD_PARTIES";

export interface ParsedCsvItemRow {
  readonly rowNumber: number;
  readonly sku: string;
  readonly name: string;
  readonly itemType: string;
  readonly unit: string;
  readonly minStock: string;
  readonly averageCost?: string;
  readonly salePrice?: string;
  readonly active: string;
}

export interface ParsedCsvThirdPartyRow {
  readonly rowNumber: number;
  readonly taxId: string;
  readonly name: string;
  readonly partyType: string;
  readonly email?: string;
  readonly phone?: string;
  readonly city?: string;
  readonly address?: string;
  readonly active: string;
}

function normalizeHeaderKey(rawHeader: string): string {
  return rawHeader
    .replace(/^\uFEFF/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function detectDelimiter(headerLine: string): ";" | "," {
  let semicolons = 0;
  let commas = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ";") {
        semicolons += 1;
      } else if (ch === ",") {
        commas += 1;
      }
    }
  }
  return semicolons >= commas ? ";" : ",";
}

/**
 * Parser CSV compatible con Excel Colombia (`;`) y CSV estándar (`,`),
 * manejando comillas escapadas (`""`) y BOM UTF-8.
 */
export function parseCsvMatrix(
  rawText: string
): readonly (readonly string[])[] {
  const cleaned = rawText.replace(/^\uFEFF/, "");
  const firstBreak = cleaned.search(/\r?\n/);
  const headerSample = firstBreak >= 0 ? cleaned.slice(0, firstBreak) : cleaned;
  const delimiter = detectDelimiter(headerSample);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

function getColumnValue(
  row: readonly string[],
  headerIndex: ReadonlyMap<string, number>,
  aliases: readonly string[]
): string {
  for (const alias of aliases) {
    const idx = headerIndex.get(alias);
    if (idx !== undefined && idx < row.length) {
      return row[idx]?.trim() ?? "";
    }
  }
  return "";
}

export function parseWorldOfficeItemsCsv(rawText: string): {
  readonly rows: readonly ParsedCsvItemRow[];
  readonly error?: string;
} {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) {
    return {
      rows: [],
      error: "El archivo CSV debe incluir encabezados y al menos una fila.",
    };
  }

  const headerIndex = new Map<string, number>();
  matrix[0].forEach((cell, idx) => {
    headerIndex.set(normalizeHeaderKey(cell), idx);
  });

  const rows: ParsedCsvItemRow[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const line = matrix[i];
    const rawSku = getColumnValue(line, headerIndex, [
      "sku",
      "codigo",
      "codigo_producto",
      "codigo_wo",
      "cod_producto",
      "referencia",
    ]);
    const rawName = getColumnValue(line, headerIndex, [
      "name",
      "nombre",
      "descripcion",
      "descripcion_producto",
      "producto",
    ]);
    const rawType = getColumnValue(line, headerIndex, [
      "itemtype",
      "item_type",
      "tipo",
      "tipo_item",
      "clasificacion",
    ]);
    const rawUnit = getColumnValue(line, headerIndex, [
      "unit",
      "unidad",
      "unidad_medida",
      "um",
    ]);
    const rawMinStock = getColumnValue(line, headerIndex, [
      "minstock",
      "min_stock",
      "stock_minimo",
      "minimo",
    ]);
    const rawAvgCost = getColumnValue(line, headerIndex, [
      "averagecost",
      "average_cost",
      "costo_promedio",
      "costo",
      "costo_unitario",
      "costo_unitario_cop",
    ]);
    const rawSalePrice = getColumnValue(line, headerIndex, [
      "saleprice",
      "sale_price",
      "precio_venta",
      "precio",
      "precio_unitario",
    ]);
    const rawActive = getColumnValue(line, headerIndex, [
      "active",
      "activo",
      "estado",
    ]);

    const normalizedType = normalizeWorldOfficeItemType(
      rawType || "PRODUCTO_TERMINADO"
    );
    const normalizedUnit = normalizeWorldOfficeUnit(rawUnit || "UND");

    rows.push({
      rowNumber: i + 1,
      sku: rawSku.toUpperCase(),
      name: rawName,
      itemType:
        typeof normalizedType === "string"
          ? normalizedType
          : "PRODUCTO_TERMINADO",
      unit: typeof normalizedUnit === "string" ? normalizedUnit : "UND",
      minStock: rawMinStock || "0",
      ...(rawAvgCost ? { averageCost: rawAvgCost } : {}),
      ...(rawSalePrice ? { salePrice: rawSalePrice } : {}),
      active: rawActive || "SI",
    });
  }

  return { rows };
}

export function parseWorldOfficeThirdPartiesCsv(rawText: string): {
  readonly rows: readonly ParsedCsvThirdPartyRow[];
  readonly error?: string;
} {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) {
    return {
      rows: [],
      error: "El archivo CSV debe incluir encabezados y al menos una fila.",
    };
  }

  const headerIndex = new Map<string, number>();
  matrix[0].forEach((cell, idx) => {
    headerIndex.set(normalizeHeaderKey(cell), idx);
  });

  const rows: ParsedCsvThirdPartyRow[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const line = matrix[i];
    const rawTaxId = getColumnValue(line, headerIndex, [
      "taxid",
      "tax_id",
      "nit",
      "nit_cc",
      "identificacion",
      "documento",
      "tercero_id",
    ]);
    const rawName = getColumnValue(line, headerIndex, [
      "name",
      "nombre",
      "razon_social",
      "tercero",
      "nombre_razon_social",
    ]);
    const rawType = getColumnValue(line, headerIndex, [
      "partytype",
      "party_type",
      "tipo",
      "tipo_tercero",
      "clasificacion",
    ]);
    const rawEmail = getColumnValue(line, headerIndex, [
      "email",
      "correo",
      "correo_electronico",
    ]);
    const rawPhone = getColumnValue(line, headerIndex, [
      "phone",
      "telefono",
      "celular",
      "tel",
    ]);
    const rawCity = getColumnValue(line, headerIndex, ["city", "ciudad"]);
    const rawAddress = getColumnValue(line, headerIndex, [
      "address",
      "direccion",
    ]);
    const rawActive = getColumnValue(line, headerIndex, [
      "active",
      "activo",
      "estado",
    ]);

    const normalizedType = normalizeWorldOfficePartyType(rawType || "CLIENTE");

    rows.push({
      rowNumber: i + 1,
      taxId: normalizeWorldOfficeThirdPartyId(rawTaxId),
      name: rawName,
      partyType:
        typeof normalizedType === "string" ? normalizedType : "CLIENTE",
      ...(rawEmail ? { email: rawEmail } : {}),
      ...(rawPhone ? { phone: rawPhone } : {}),
      ...(rawCity ? { city: rawCity } : {}),
      ...(rawAddress ? { address: rawAddress } : {}),
      active: rawActive || "SI",
    });
  }

  return { rows };
}

export function buildWorldOfficeCatalogTemplateCsv(
  kind: CatalogCsvKind
): string {
  if (kind === "ITEMS") {
    const lines = [
      "sku;name;itemType;unit;minStock;averageCost;salePrice;active",
      'TUB-SAN-3-6M;Tubo PVC Sanitario 3" x 6m (NTC 1087);PRODUCTO_TERMINADO;Und.;40;34200;46900;SI',
      "MP-RES-K67;Resina PVC Suspensión K-67;MATERIA_PRIMA;Kg.;1500;5200;0;SI",
      "SCR-PVC-MOL;Scrap PVC Molido Reutilizable;SCRAP_MOLIDO;Kg.;200;2100;0;SI",
    ];
    return `\uFEFF${lines.join("\r\n")}`;
  }

  const lines = [
    "taxId;name;partyType;email;phone;city;address;active",
    "900.824.397-1;Constructora Sabana S.A.S.;CLIENTE;compras@sabana.co;+57 601 745 8210;Bogotá;Calle 100 # 19-61;SI",
    "890.400.215-1;Petroquímica Colombiana S.A.;PROVEEDOR;ventas@petco.com.co;+57 605 668 5100;Cartagena;Zona Industrial Mamonal;SI",
    "901.124.890-7;Ferretería Industrial Aliada S.A.S.;AMBOS;pedidos@aliada.co;+57 312 489 6520;Medellín;Cra 43A # 14-27;SI",
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}
