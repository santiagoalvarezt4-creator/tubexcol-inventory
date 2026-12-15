#!/usr/bin/env node
/**
 * Agente Puente Local — Tubexcol ERP <-> World Office 9.0.3 (Escritorio / SQL Server)
 * Base de datos por defecto: `TUBEXCOL S. A. S.` en `DESKTOP-I6IL211\WORLDOF`.
 * Node.js 20+ puro (sin dependencias externas obligatorias).
 *
 * 1) Consulta periódicamente `/api/integrations/world-office/pending`, normaliza
 *    documentos, prefijos, bodega `Principal`, lotes y NIT/CC sin guiones, inserta
 *    los comprobantes en la tabla puente de SQL Server / ODBC y reporta el resultado
 *    a `/api/integrations/world-office/ack`.
 * 2) Opcionalmente (`WO_SYNC_CATALOG=true`), lee los maestros activos de ítems y
 *    terceros desde `TUBEXCOL S. A. S.` y los homologa hacia
 *    `/api/integrations/world-office/catalog-sync` en lotes seguros <= 256 KB.
 */

import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

function loadLocalEnvFile() {
  const envPath = join(SCRIPT_DIR, ".env");
  if (!existsSync(envPath)) {
    return;
  }
  const content = readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/\\\\/g, "\\");
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadLocalEnvFile();

function readEnv(key, fallback) {
  const val = process.env[key]?.trim();
  return val && val.length > 0 ? val : fallback;
}

const SQL_INSTANCE = readEnv(
  "WO_SQL_INSTANCE",
  readEnv("WO_SQL_SERVER", "DESKTOP-I6IL211\\WORLDOF")
).replace(/\\\\/g, "\\");
const SQL_DATABASE = readEnv("WO_SQL_DATABASE", "TUBEXCOL S. A. S.");

const DEFAULT_ITEMS_CATALOG_SQL = `
SELECT
  LTRIM(RTRIM(CAST(CodigoProducto AS NVARCHAR(50)))) AS sku,
  LTRIM(RTRIM(CAST(Descripcion AS NVARCHAR(200)))) AS name,
  CASE
    WHEN UPPER(ISNULL(CAST(Grupo AS NVARCHAR(60)), '')) LIKE '%SCRAP%' THEN 'SCRAP_MOLIDO'
    WHEN UPPER(ISNULL(CAST(Grupo AS NVARCHAR(60)), '')) LIKE '%MATERIA%'
      OR UPPER(ISNULL(CAST(Grupo AS NVARCHAR(60)), '')) LIKE '%RESINA%' THEN 'MATERIA_PRIMA'
    ELSE 'PRODUCTO_TERMINADO'
  END AS itemType,
  LTRIM(RTRIM(ISNULL(CAST(Unidad_de_Medida AS NVARCHAR(20)), 'UND'))) AS unit,
  CAST(ISNULL(Stock_Minimo, 0) AS DECIMAL(12, 3)) AS minStock,
  CAST(ISNULL(Costo_Promedio, 0) AS DECIMAL(12, 2)) AS averageCost,
  CAST(ISNULL(Precio1, 0) AS DECIMAL(12, 2)) AS salePrice,
  CAST(CASE WHEN ISNULL(Activo, 1) = 1 THEN 1 ELSE 0 END AS BIT) AS active
FROM dbo.Inventario
WHERE ISNULL(Activo, 1) = 1
  AND LTRIM(RTRIM(ISNULL(CAST(CodigoProducto AS NVARCHAR(50)), ''))) <> ''
`.trim();

const DEFAULT_THIRD_PARTIES_CATALOG_SQL = `
SELECT
  LTRIM(RTRIM(CAST(Identificacion AS NVARCHAR(30)))) AS taxId,
  LTRIM(RTRIM(CAST(Nombre AS NVARCHAR(200)))) AS name,
  CASE
    WHEN ISNULL(Cliente, 0) = 1 AND ISNULL(Proveedor, 0) = 1 THEN 'AMBOS'
    WHEN ISNULL(Proveedor, 0) = 1 THEN 'PROVEEDOR'
    ELSE 'CLIENTE'
  END AS partyType,
  LTRIM(RTRIM(ISNULL(CAST(Email AS NVARCHAR(254)), ''))) AS email,
  LTRIM(RTRIM(ISNULL(CAST(Telefono AS NVARCHAR(30)), ''))) AS phone,
  LTRIM(RTRIM(ISNULL(CAST(Ciudad AS NVARCHAR(80)), ''))) AS city,
  LTRIM(RTRIM(ISNULL(CAST(Direccion AS NVARCHAR(180)), ''))) AS address,
  CAST(CASE WHEN ISNULL(Activo, 1) = 1 THEN 1 ELSE 0 END AS BIT) AS active
FROM dbo.Terceros
WHERE ISNULL(Activo, 1) = 1
  AND LTRIM(RTRIM(ISNULL(CAST(Identificacion AS NVARCHAR(30)), ''))) <> ''
`.trim();

const CONFIG = {
  apiUrl: readEnv("TUBEXCOL_API_URL", "http://localhost:3000").replace(
    /\/+$/,
    ""
  ),
  syncToken: readEnv("WORLD_OFFICE_SYNC_TOKEN", ""),
  pollIntervalMs: Math.max(
    5000,
    Number.parseInt(readEnv("WO_POLL_INTERVAL_MS", "30000"), 10) || 30000
  ),
  executionMode: readEnv("WO_EXECUTION_MODE", "DRY_RUN").toUpperCase(),
  dryRunAck: readEnv("WO_DRY_RUN_ACK", "false").toLowerCase() === "true",
  stagingTable: readEnv("WO_STAGING_TABLE", "dbo.Tubexcol_WO_Staging"),
  sqlInstance: SQL_INSTANCE,
  sqlDatabase: SQL_DATABASE,
  sqlUser: readEnv("WO_SQL_USER", ""),
  sqlPassword: readEnv("WO_SQL_PASSWORD", ""),
  odbcConnectionString: readEnv(
    "WO_ODBC_CONNECTION_STRING",
    `Driver={ODBC Driver 17 for SQL Server};Server=${SQL_INSTANCE};Database=${SQL_DATABASE};Trusted_Connection=Yes;`
  ),
  defaultWarehouse: readEnv("WO_DEFAULT_WAREHOUSE", "Principal"),
  docs: {
    COMPRA_MP: readEnv("WO_DOC_COMPRA", "Factura de Compra"),
    PRODUCCION: readEnv("WO_DOC_PRODUCCION", "Ajuste a Inventario"),
    VENTA: readEnv("WO_DOC_VENTA", "Factura de Venta"),
    DEVOLUCION: readEnv("WO_DOC_DEVOLUCION", "Devolución de Clientes"),
  },
  prefixes: {
    COMPRA_MP: readEnv("WO_PREFIX_COMPRA", "FC"),
    PRODUCCION: readEnv("WO_PREFIX_PRODUCCION", "AJI"),
    VENTA: readEnv("WO_PREFIX_VENTA", "FV"),
    DEVOLUCION: readEnv("WO_PREFIX_DEVOLUCION", "DC"),
  },
  syncCatalog: readEnv("WO_SYNC_CATALOG", "false").toLowerCase() === "true",
  catalogSyncIntervalMs: Math.max(
    60000,
    Number.parseInt(readEnv("WO_CATALOG_SYNC_INTERVAL_MS", "1800000"), 10) ||
      1800000
  ),
  catalogBatchSize: Math.max(
    1,
    Math.min(
      500,
      Number.parseInt(readEnv("WO_CATALOG_BATCH_SIZE", "200"), 10) || 200
    )
  ),
  catalogItemsSql: readEnv("WO_CATALOG_ITEMS_SQL", DEFAULT_ITEMS_CATALOG_SQL),
  catalogThirdPartiesSql: readEnv(
    "WO_CATALOG_THIRD_PARTIES_SQL",
    DEFAULT_THIRD_PARTIES_CATALOG_SQL
  ),
};

const MAX_CATALOG_POST_BYTES = 240 * 1024;
const SAFE_TABLE_PATTERN = /^[A-Za-z0-9_[\].]+$/;
const SPANISH_MONTH_CODES = [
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

function sanitizeSqlLiteral(value) {
  return String(value ?? "").replace(/'/g, "''");
}

function normalizeWorldOfficeThirdPartyId(taxId) {
  if (typeof taxId !== "string" || !taxId.trim()) {
    return "";
  }
  return taxId
    .trim()
    .replace(/^NIT[:\s]*/i, "")
    .replace(/[\s.-]+/g, "");
}

function formatWorldOfficeMonthlyPrefix(dateInput) {
  const date = dateInput ? new Date(dateInput) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const parts = COLOMBIA_YM_FORMATTER.formatToParts(safeDate);
  const yearStr = parts.find((p) => p.type === "year")?.value ?? "2026";
  const monthStr = parts.find((p) => p.type === "month")?.value ?? "01";
  const monthIdx = Math.max(0, Math.min(11, Number.parseInt(monthStr, 10) - 1));
  return `${SPANISH_MONTH_CODES[monthIdx] ?? "ENE"}${yearStr.slice(-2)}`;
}

function buildExternalDocNumber(record) {
  const docType = record.documentType;
  const prefix = CONFIG.prefixes[docType] ?? "WO";
  if (docType === "COMPRA_MP") {
    const monthly =
      typeof record.payload?.woPrefijoMensual === "string" &&
      record.payload.woPrefijoMensual.trim()
        ? record.payload.woPrefijoMensual.trim()
        : formatWorldOfficeMonthlyPrefix(record.createdAt);
    return `${prefix}-${monthly}-${record.referenceCode}`.slice(0, 60);
  }
  return `${prefix}-${record.referenceCode}`.slice(0, 60);
}

function normalizePayloadForWorldOffice(record) {
  const raw =
    record.payload &&
    typeof record.payload === "object" &&
    !Array.isArray(record.payload)
      ? { ...record.payload }
      : {};

  const docType = record.documentType;
  const woDocumento = CONFIG.docs[docType] ?? "Documento";
  const woPrefijo = CONFIG.prefixes[docType] ?? "WO";
  const woPrefijoMensual =
    docType === "COMPRA_MP"
      ? typeof raw.woPrefijoMensual === "string" && raw.woPrefijoMensual.trim()
        ? raw.woPrefijoMensual.trim()
        : formatWorldOfficeMonthlyPrefix(record.createdAt)
      : "";

  const supplierNit = normalizeWorldOfficeThirdPartyId(raw.supplierNit);
  const clientNit = normalizeWorldOfficeThirdPartyId(raw.clientNit);
  const terceroId =
    normalizeWorldOfficeThirdPartyId(raw.terceroId) || supplierNit || clientNit;

  const lotCode =
    raw.lote ??
    raw.lotCode ??
    raw.finishedLotBarcode ??
    raw.returnLotBarcode ??
    raw.lotBarcode ??
    null;

  const docExterno = raw.docExterno ?? raw.invoiceRef ?? record.referenceCode;

  return {
    ...raw,
    woEmpresa: CONFIG.sqlDatabase,
    woDocumento,
    woPrefijo,
    ...(woPrefijoMensual
      ? { woPrefijoMensual, prefijoMensual: woPrefijoMensual }
      : {}),
    bodega: CONFIG.defaultWarehouse,
    docExterno,
    ...(terceroId ? { terceroId } : {}),
    ...("supplierNit" in raw ? { supplierNit: supplierNit || null } : {}),
    ...("clientNit" in raw ? { clientNit: clientNit || null } : {}),
    ...(lotCode ? { lote: lotCode, lotCode } : {}),
  };
}

async function insertViaSqlcmd(record, externalDocNumber, normalizedPayload) {
  if (!SAFE_TABLE_PATTERN.test(CONFIG.stagingTable)) {
    throw new Error("Nombre de tabla WO_STAGING_TABLE inválido.");
  }

  const payloadJson = sanitizeSqlLiteral(JSON.stringify(normalizedPayload));
  const sqlQuery = `
SET NOCOUNT ON;
IF NOT EXISTS (SELECT 1 FROM ${CONFIG.stagingTable} WHERE ExternalSyncId = '${sanitizeSqlLiteral(record.id)}')
BEGIN
  INSERT INTO ${CONFIG.stagingTable}
    (ExternalSyncId, DocumentType, ReferenceCode, ExternalDocNumber, PayloadJson, CreatedAtUtc)
  VALUES
    ('${sanitizeSqlLiteral(record.id)}', '${sanitizeSqlLiteral(record.documentType)}', '${sanitizeSqlLiteral(record.referenceCode)}', '${sanitizeSqlLiteral(externalDocNumber)}', N'${payloadJson}', SYSUTCDATETIME());
END;
`;

  const args = [
    "-S",
    CONFIG.sqlInstance,
    "-d",
    CONFIG.sqlDatabase,
    "-b",
    "-Q",
    sqlQuery,
  ];
  if (CONFIG.sqlUser && CONFIG.sqlPassword) {
    args.push("-U", CONFIG.sqlUser, "-P", CONFIG.sqlPassword);
  } else {
    args.push("-E");
  }

  await execFileAsync("sqlcmd", args, {
    timeout: 20000,
    windowsHide: true,
  });
}

async function insertViaOdbcPowerShell(
  record,
  externalDocNumber,
  normalizedPayload
) {
  if (!CONFIG.odbcConnectionString) {
    throw new Error(
      "WO_ODBC_CONNECTION_STRING es obligatorio en modo ODBC_POWERSHELL."
    );
  }
  if (!SAFE_TABLE_PATTERN.test(CONFIG.stagingTable)) {
    throw new Error("Nombre de tabla WO_STAGING_TABLE inválido.");
  }

  const psScript = `
$ErrorActionPreference = 'Stop'
$conn = New-Object System.Data.Odbc.OdbcConnection($env:WO_PS_CONN)
$conn.Open()
try {
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = "IF NOT EXISTS (SELECT 1 FROM ${CONFIG.stagingTable} WHERE ExternalSyncId = ?) INSERT INTO ${CONFIG.stagingTable} (ExternalSyncId, DocumentType, ReferenceCode, ExternalDocNumber, PayloadJson, CreatedAtUtc) VALUES (?, ?, ?, ?, ?, SYSUTCDATETIME())"
  [void]$cmd.Parameters.Add("@p0", [System.Data.Odbc.OdbcType]::VarChar, 64).Value = $env:WO_PS_ID
  [void]$cmd.Parameters.Add("@p1", [System.Data.Odbc.OdbcType]::VarChar, 64).Value = $env:WO_PS_ID
  [void]$cmd.Parameters.Add("@p2", [System.Data.Odbc.OdbcType]::VarChar, 32).Value = $env:WO_PS_TYPE
  [void]$cmd.Parameters.Add("@p3", [System.Data.Odbc.OdbcType]::VarChar, 64).Value = $env:WO_PS_REF
  [void]$cmd.Parameters.Add("@p4", [System.Data.Odbc.OdbcType]::VarChar, 64).Value = $env:WO_PS_DOC
  [void]$cmd.Parameters.Add("@p5", [System.Data.Odbc.OdbcType]::NText).Value = $env:WO_PS_PAYLOAD
  [void]$cmd.ExecuteNonQuery()
} finally {
  $conn.Close()
}
`;

  await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", psScript],
    {
      timeout: 20000,
      windowsHide: true,
      env: {
        ...process.env,
        WO_PS_CONN: CONFIG.odbcConnectionString,
        WO_PS_ID: String(record.id),
        WO_PS_TYPE: String(record.documentType),
        WO_PS_REF: String(record.referenceCode),
        WO_PS_DOC: externalDocNumber,
        WO_PS_PAYLOAD: JSON.stringify(normalizedPayload),
      },
    }
  );
}

async function queryCatalogRowsViaOdbcPowerShell(sqlSelect) {
  const psScript = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$conn = New-Object System.Data.Odbc.OdbcConnection($env:WO_PS_CONN)
$conn.Open()
try {
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = $env:WO_PS_SQL
  $adapter = New-Object System.Data.Odbc.OdbcDataAdapter($cmd)
  $table = New-Object System.Data.DataTable
  [void]$adapter.Fill($table)
  $rows = @()
  foreach ($r in $table.Rows) {
    $obj = [ordered]@{}
    foreach ($col in $table.Columns) {
      $val = $r[$col.ColumnName]
      if ($val -is [System.DBNull]) {
        $obj[$col.ColumnName] = $null
      } else {
        $obj[$col.ColumnName] = $val
      }
    }
    $rows += [PSCustomObject]$obj
  }
  ConvertTo-Json -InputObject $rows -Compress -Depth 4
} finally {
  $conn.Close()
}
`;

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", psScript],
    {
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
      env: {
        ...process.env,
        WO_PS_CONN: CONFIG.odbcConnectionString,
        WO_PS_SQL: sqlSelect,
      },
    }
  );

  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }
  const parsed = JSON.parse(trimmed);
  return Array.isArray(parsed) ? parsed : [parsed];
}

async function queryCatalogRowsViaSqlcmd(sqlSelect) {
  const jsonQuery = `SET NOCOUNT ON; SELECT * FROM (${sqlSelect}) AS wo_rows FOR JSON PATH;`;
  const args = [
    "-S",
    CONFIG.sqlInstance,
    "-d",
    CONFIG.sqlDatabase,
    "-b",
    "-h",
    "-1",
    "-y",
    "0",
    "-Q",
    jsonQuery,
  ];
  if (CONFIG.sqlUser && CONFIG.sqlPassword) {
    args.push("-U", CONFIG.sqlUser, "-P", CONFIG.sqlPassword);
  } else {
    args.push("-E");
  }

  const { stdout } = await execFileAsync("sqlcmd", args, {
    timeout: 30000,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });

  const joined = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("");
  if (!joined) {
    return [];
  }
  const parsed = JSON.parse(joined);
  return Array.isArray(parsed) ? parsed : [];
}

async function readLocalCatalogRows(sqlSelect) {
  if (CONFIG.executionMode === "ODBC_POWERSHELL") {
    return queryCatalogRowsViaOdbcPowerShell(sqlSelect);
  }
  if (CONFIG.executionMode === "SQLCMD") {
    return queryCatalogRowsViaSqlcmd(sqlSelect);
  }
  return [];
}

function sanitizeCatalogItemRow(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const sku = String(raw.sku ?? "")
    .trim()
    .toUpperCase();
  const name = String(raw.name ?? "").trim();
  if (!sku || name.length < 2) {
    return null;
  }

  const out = {
    sku,
    name: name.slice(0, 200),
    itemType: String(raw.itemType ?? "PRODUCTO_TERMINADO").trim(),
    unit: String(raw.unit ?? "UND").trim(),
    minStock: String(raw.minStock ?? "0"),
    active: Boolean(raw.active ?? true),
  };

  if (raw.averageCost !== null && raw.averageCost !== undefined) {
    out.averageCost = String(raw.averageCost);
  }
  if (raw.salePrice !== null && raw.salePrice !== undefined) {
    out.salePrice = String(raw.salePrice);
  }
  return out;
}

function sanitizeCatalogThirdPartyRow(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const taxId = normalizeWorldOfficeThirdPartyId(String(raw.taxId ?? ""));
  const name = String(raw.name ?? "").trim();
  if (taxId.length < 4 || name.length < 2) {
    return null;
  }

  const out = {
    taxId: taxId.slice(0, 20),
    name: name.slice(0, 200),
    partyType: String(raw.partyType ?? "CLIENTE").trim(),
    active: Boolean(raw.active ?? true),
  };

  const email = String(raw.email ?? "").trim();
  const phone = String(raw.phone ?? "").trim();
  const city = String(raw.city ?? "").trim();
  const address = String(raw.address ?? "").trim();

  if (email && email.includes("@")) {
    out.email = email.slice(0, 254);
  }
  if (phone) {
    out.phone = phone.slice(0, 30);
  }
  if (city) {
    out.city = city.slice(0, 80);
  }
  if (address) {
    out.address = address.slice(0, 180);
  }
  return out;
}

function splitRecordsByByteLimit(fieldKey, records) {
  const batches = [];
  let current = [];

  for (const rec of records) {
    const candidate = [...current, rec];
    const serializedBytes = Buffer.byteLength(
      JSON.stringify({ [fieldKey]: candidate }),
      "utf8"
    );
    if (
      current.length > 0 &&
      (candidate.length > CONFIG.catalogBatchSize ||
        serializedBytes > MAX_CATALOG_POST_BYTES)
    ) {
      batches.push(current);
      current = [rec];
    } else {
      current = candidate;
    }
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

async function postCatalogSyncBatch(payload) {
  const response = await fetch(
    `${CONFIG.apiUrl}/api/integrations/world-office/catalog-sync`,
    {
      method: "POST",
      headers: {
        "x-wo-sync-token": CONFIG.syncToken,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    }
  );

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} enviando lote a /api/integrations/world-office/catalog-sync`
    );
  }

  return response.json();
}

let isCatalogSyncing = false;

async function runCatalogSyncCycle() {
  if (!CONFIG.syncCatalog || isCatalogSyncing) {
    return;
  }
  if (CONFIG.executionMode === "DRY_RUN") {
    console.info(
      `[DRY_RUN] WO_SYNC_CATALOG=true habilitado · Cambia WO_EXECUTION_MODE a ODBC_POWERSHELL o SQLCMD para leer maestros de ${CONFIG.sqlDatabase}.`
    );
    return;
  }

  isCatalogSyncing = true;
  try {
    const [rawItems, rawThirdParties] = await Promise.all([
      readLocalCatalogRows(CONFIG.catalogItemsSql),
      readLocalCatalogRows(CONFIG.catalogThirdPartiesSql),
    ]);

    const items = rawItems.map(sanitizeCatalogItemRow).filter(Boolean);
    const thirdParties = rawThirdParties
      .map(sanitizeCatalogThirdPartyRow)
      .filter(Boolean);

    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;

    for (const batch of splitRecordsByByteLimit("items", items)) {
      const res = await postCatalogSyncBatch({ items: batch });
      totalCreated += res.summary?.created ?? 0;
      totalUpdated += res.summary?.updated ?? 0;
      totalSkipped += res.summary?.skipped ?? 0;
    }

    for (const batch of splitRecordsByByteLimit("thirdParties", thirdParties)) {
      const res = await postCatalogSyncBatch({ thirdParties: batch });
      totalCreated += res.summary?.created ?? 0;
      totalUpdated += res.summary?.updated ?? 0;
      totalSkipped += res.summary?.skipped ?? 0;
    }

    console.info(
      `[CATALOGO] Sincronización completada (${items.length} ítems, ${thirdParties.length} terceros) -> creados=${totalCreated}, actualizados=${totalUpdated}, sin_cambios=${totalSkipped}`
    );
  } catch (error) {
    console.error(
      `[${new Date().toISOString()}] Error en sincronización de catálogo:`,
      error instanceof Error ? error.message : error
    );
  } finally {
    isCatalogSyncing = false;
  }
}

async function fetchPendingRecords() {
  const response = await fetch(
    `${CONFIG.apiUrl}/api/integrations/world-office/pending`,
    {
      method: "GET",
      headers: {
        "x-wo-sync-token": CONFIG.syncToken,
        Accept: "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} consultando /api/integrations/world-office/pending`
    );
  }

  const body = await response.json();
  return Array.isArray(body.records) ? body.records : [];
}

async function sendAck(payload) {
  const response = await fetch(
    `${CONFIG.apiUrl}/api/integrations/world-office/ack`,
    {
      method: "POST",
      headers: {
        "x-wo-sync-token": CONFIG.syncToken,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    }
  );

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} reportando ACK para registro ${payload.id}`
    );
  }
}

async function processRecord(record) {
  const normalizedPayload = normalizePayloadForWorldOffice(record);
  const externalDocNumber = buildExternalDocNumber({
    ...record,
    payload: normalizedPayload,
  });

  if (CONFIG.executionMode === "DRY_RUN") {
    console.info(
      `[DRY_RUN] ${normalizedPayload.woDocumento} (${externalDocNumber}) · Bodega=${normalizedPayload.bodega}${normalizedPayload.lote ? ` · Lote=${normalizedPayload.lote}` : ""}${normalizedPayload.terceroId ? ` · Tercero=${normalizedPayload.terceroId}` : ""}`
    );
    if (CONFIG.dryRunAck) {
      await sendAck({
        id: record.id,
        status: "SINCRONIZADO",
        externalDocNumber,
      });
      console.info(`[DRY_RUN] ACK SINCRONIZADO enviado (${record.id})`);
    }
    return;
  }

  try {
    if (CONFIG.executionMode === "SQLCMD") {
      await insertViaSqlcmd(record, externalDocNumber, normalizedPayload);
    } else if (CONFIG.executionMode === "ODBC_POWERSHELL") {
      await insertViaOdbcPowerShell(
        record,
        externalDocNumber,
        normalizedPayload
      );
    } else {
      throw new Error(
        `WO_EXECUTION_MODE no soportado: ${CONFIG.executionMode}. Usa DRY_RUN, SQLCMD u ODBC_POWERSHELL.`
      );
    }

    await sendAck({
      id: record.id,
      status: "SINCRONIZADO",
      externalDocNumber,
    });
    console.info(
      `[OK] ${normalizedPayload.woDocumento} ${record.referenceCode} sincronizado como ${externalDocNumber}`
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message.slice(0, 450)
        : "Error desconocido";
    console.error(
      `[ERROR] Fallo procesando ${record.referenceCode}: ${message}`
    );
    try {
      await sendAck({
        id: record.id,
        status: "ERROR",
        errorMessage: message,
      });
    } catch (ackError) {
      console.error(
        `[ERROR] No se pudo enviar ACK de error para ${record.id}:`,
        ackError instanceof Error ? ackError.message : ackError
      );
    }
  }
}

let isPolling = false;

async function runPollCycle() {
  if (isPolling) {
    return;
  }
  isPolling = true;
  try {
    const records = await fetchPendingRecords();
    if (records.length > 0) {
      console.info(
        `[${new Date().toISOString()}] ${records.length} registro(s) pendiente(s) por sincronizar.`
      );
    }
    for (const record of records) {
      await processRecord(record);
    }
  } catch (error) {
    console.error(
      `[${new Date().toISOString()}] Error en ciclo de sondeo:`,
      error instanceof Error ? error.message : error
    );
  } finally {
    isPolling = false;
  }
}

function main() {
  if (!CONFIG.syncToken) {
    console.error(
      "Error: define WORLD_OFFICE_SYNC_TOKEN en el entorno o en scripts/world-office-bridge/.env antes de iniciar el agente."
    );
    process.exit(1);
  }

  console.info(
    `Agente Puente World Office 9.0.3 iniciado · Instancia=${CONFIG.sqlInstance} · BD=${CONFIG.sqlDatabase} · Bodega=${CONFIG.defaultWarehouse} · Modo=${CONFIG.executionMode} · CatalogSync=${CONFIG.syncCatalog ? "ON" : "OFF"} · Intervalo=${CONFIG.pollIntervalMs}ms`
  );

  void runPollCycle();
  const pollTimer = setInterval(() => {
    void runPollCycle();
  }, CONFIG.pollIntervalMs);

  let catalogTimer = null;
  if (CONFIG.syncCatalog) {
    void runCatalogSyncCycle();
    catalogTimer = setInterval(() => {
      void runCatalogSyncCycle();
    }, CONFIG.catalogSyncIntervalMs);
  }

  const shutdown = () => {
    console.info("Deteniendo Agente Puente World Office...");
    clearInterval(pollTimer);
    if (catalogTimer) {
      clearInterval(catalogTimer);
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
