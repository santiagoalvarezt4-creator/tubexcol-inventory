#!/usr/bin/env node
/**
 * Agente Puente Local — Tubexcol ERP <-> World Office 9.0.3 (Escritorio / SQL Server)
 * Base de datos por defecto: `TUBEXCOL S. A. S.` en `DESKTOP-I6IL211\WORLDOF`.
 * Node.js 20+ puro (sin dependencias externas obligatorias).
 *
 * Consulta periódicamente `/api/integrations/world-office/pending`, normaliza
 * documentos, prefijos, bodega `Principal`, lotes y NIT/CC sin guiones, inserta
 * los comprobantes en la tabla puente de SQL Server / ODBC y reporta el resultado
 * a `/api/integrations/world-office/ack`.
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
};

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
    `Agente Puente World Office 9.0.3 iniciado · Instancia=${CONFIG.sqlInstance} · BD=${CONFIG.sqlDatabase} · Bodega=${CONFIG.defaultWarehouse} · Modo=${CONFIG.executionMode} · Intervalo=${CONFIG.pollIntervalMs}ms`
  );

  void runPollCycle();
  const timer = setInterval(() => {
    void runPollCycle();
  }, CONFIG.pollIntervalMs);

  const shutdown = () => {
    console.info("Deteniendo Agente Puente World Office...");
    clearInterval(timer);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
