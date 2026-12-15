#!/usr/bin/env node
/**
 * Agente Puente Local — Tubexcol ERP <-> World Office (Escritorio / SQL Server)
 * Node.js 20+ puro (sin dependencias externas obligatorias).
 *
 * Consulta periódicamente `/api/integrations/world-office/pending`, inserta
 * los comprobantes en la tabla puente de SQL Server / ODBC de World Office
 * y reporta el resultado a `/api/integrations/world-office/ack`.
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
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadLocalEnvFile();

const CONFIG = {
  apiUrl: (process.env.TUBEXCOL_API_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    ""
  ),
  syncToken: (process.env.WORLD_OFFICE_SYNC_TOKEN ?? "").trim(),
  pollIntervalMs: Math.max(
    5000,
    Number.parseInt(process.env.WO_POLL_INTERVAL_MS ?? "30000", 10) || 30000
  ),
  executionMode: (process.env.WO_EXECUTION_MODE ?? "DRY_RUN").toUpperCase(),
  dryRunAck: (process.env.WO_DRY_RUN_ACK ?? "false").toLowerCase() === "true",
  stagingTable: process.env.WO_STAGING_TABLE ?? "dbo.Tubexcol_WO_Staging",
  sqlServer: process.env.WO_SQL_SERVER ?? "localhost\\SQLEXPRESS",
  sqlDatabase: process.env.WO_SQL_DATABASE ?? "WorldOffice",
  sqlUser: process.env.WO_SQL_USER ?? "",
  sqlPassword: process.env.WO_SQL_PASSWORD ?? "",
  odbcConnectionString: process.env.WO_ODBC_CONNECTION_STRING ?? "",
};

const SAFE_TABLE_PATTERN = /^[A-Za-z0-9_[\].]+$/;

function sanitizeSqlLiteral(value) {
  return String(value ?? "").replace(/'/g, "''");
}

function buildExternalDocNumber(record) {
  const prefixByType = {
    COMPRA_MP: "WO-CMP",
    PRODUCCION: "WO-PRD",
    VENTA: "WO-VTA",
    DEVOLUCION: "WO-DEV",
  };
  const prefix = prefixByType[record.documentType] ?? "WO-DOC";
  return `${prefix}-${record.referenceCode}`;
}

async function insertViaSqlcmd(record, externalDocNumber) {
  if (!SAFE_TABLE_PATTERN.test(CONFIG.stagingTable)) {
    throw new Error("Nombre de tabla WO_STAGING_TABLE inválido.");
  }

  const payloadJson = sanitizeSqlLiteral(JSON.stringify(record.payload ?? {}));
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
    CONFIG.sqlServer,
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

async function insertViaOdbcPowerShell(record, externalDocNumber) {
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
        WO_PS_PAYLOAD: JSON.stringify(record.payload ?? {}),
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
  const externalDocNumber = buildExternalDocNumber(record);

  if (CONFIG.executionMode === "DRY_RUN") {
    console.info(
      `[DRY_RUN] ${record.documentType} ${record.referenceCode} -> ${externalDocNumber}`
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
      await insertViaSqlcmd(record, externalDocNumber);
    } else if (CONFIG.executionMode === "ODBC_POWERSHELL") {
      await insertViaOdbcPowerShell(record, externalDocNumber);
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
      `[OK] ${record.documentType} ${record.referenceCode} sincronizado como ${externalDocNumber}`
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
    `Agente Puente World Office iniciado · URL=${CONFIG.apiUrl} · Modo=${CONFIG.executionMode} · Intervalo=${CONFIG.pollIntervalMs}ms`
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
