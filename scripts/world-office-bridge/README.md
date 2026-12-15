# Agente Puente Local — Tubexcol ERP ↔ World Office (Escritorio)

Este servicio liviano en **Node.js puro (v20+, sin dependencias npm)** corre en el equipo de contabilidad o servidor local Windows donde reside la base de datos SQL Server de **World Office**.

Cada **30 segundos** consulta la cola contable de Tubexcol ERP (`GET /api/integrations/world-office/pending`), inserta cada documento (`COMPRA_MP`, `PRODUCCION`, `VENTA`, `DEVOLUCION`) en la tabla puente de World Office y confirma el resultado (`POST /api/integrations/world-office/ack`).

---

## 1. Requisitos previos en Windows

- **Node.js 20 LTS o superior** (`node -v`).
- Conectividad HTTPS saliente hacia el dominio de **Tubexcol ERP**.
- Acceso local a la instancia SQL Server de World Office mediante `sqlcmd` o un origen **ODBC Driver for SQL Server**.

---

## 2. Crear la tabla puente en SQL Server (World Office)

Ejecuta una sola vez este script en la base de datos de World Office (SSMS o `sqlcmd`):

```sql
IF OBJECT_ID('dbo.Tubexcol_WO_Staging', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.Tubexcol_WO_Staging (
    Id                INT IDENTITY(1,1) PRIMARY KEY,
    ExternalSyncId    VARCHAR(64)   NOT NULL UNIQUE,
    DocumentType      VARCHAR(32)   NOT NULL,
    ReferenceCode     VARCHAR(64)   NOT NULL,
    ExternalDocNumber VARCHAR(64)   NOT NULL,
    PayloadJson       NVARCHAR(MAX) NOT NULL,
    CreatedAtUtc      DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    ProcessedByWO     BIT           NOT NULL DEFAULT 0
  );
END;
```

---

## 3. Configurar variables de entorno

Crea el archivo `scripts/world-office-bridge/.env` (este archivo **no** se sube a Git) con el mismo `WORLD_OFFICE_SYNC_TOKEN` configurado en el servidor de Tubexcol ERP:

```env
TUBEXCOL_API_URL="https://erp.tubexcol.com"
WORLD_OFFICE_SYNC_TOKEN="reemplazar-por-token-seguro-de-32-caracteres"
WO_POLL_INTERVAL_MS="30000"

# Modos soportados:
# - DRY_RUN         : Solo prueba lectura de cola sin escribir en SQL Server
# - ODBC_POWERSHELL : Inserción parametrizada vía ODBC en Windows (Recomendado)
# - SQLCMD          : Inserción vía herramienta sqlcmd.exe
WO_EXECUTION_MODE="DRY_RUN"
WO_DRY_RUN_ACK="false"
WO_STAGING_TABLE="dbo.Tubexcol_WO_Staging"

# Para modo ODBC_POWERSHELL:
WO_ODBC_CONNECTION_STRING="Driver={ODBC Driver 17 for SQL Server};Server=localhost\SQLEXPRESS;Database=WorldOffice;Trusted_Connection=Yes;"

# Para modo SQLCMD (dejar usuario/clave vacíos para Autenticación de Windows):
WO_SQL_SERVER="localhost\SQLEXPRESS"
WO_SQL_DATABASE="WorldOffice"
WO_SQL_USER=""
WO_SQL_PASSWORD=""
```

---

## 4. Prueba inicial y ejecución continua en Windows

1. **Prueba en modo seguro (`DRY_RUN`):**

   ```powershell
   node .\scripts\world-office-bridge\agent.mjs
   ```

   Verifica en consola que el agente autentica y lista los registros `PENDIENTE`.

2. **Activación productiva:**
   Cambia `WO_EXECUTION_MODE="ODBC_POWERSHELL"` (o `"SQLCMD"`) en `.env` y reinicia el agente.

3. **Ejecución automática al iniciar Windows (Programador de Tareas):**
   - Abre **Programador de tareas** (`taskschd.msc`) → _Crear tarea_.
   - Pestaña **General**: marca _Ejecutar tanto si el usuario inició sesión como si no_.
   - Pestaña **Desencadenadores**: _Al iniciar el equipo_.
   - Pestaña **Acciones**:
     - Programa: `C:\Program Files\nodejs\node.exe`
     - Argumentos: `C:\Tubexcol\world-office-bridge\agent.mjs`
     - Iniciar en: `C:\Tubexcol\world-office-bridge`

---

## 5. Monitoreo y reintentos desde Tubexcol ERP

En **Movimientos Kardex → pestaña "Puente World Office"** (visible para `CONTABILIDAD`, `ADMIN` y `SUPERADMIN`) puedes revisar el estado de cada documento (`Pendiente`, `Sincronizado`, `Error`), ver el consecutivo externo asignado y reintentar envíos fallidos con un clic.
