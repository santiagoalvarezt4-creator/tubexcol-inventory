# Agente Puente Local — Tubexcol ERP ↔ World Office 9.0.3 (`TUBEXCOL S. A. S.`)

Este servicio liviano en **Node.js puro (v20+, sin dependencias npm)** corre en el equipo de contabilidad o servidor local Windows donde reside la instancia SQL Server de **World Office 9.0.3** (`DESKTOP-I6IL211\WORLDOF`, base de datos `TUBEXCOL S. A. S.`).

Cada **30 segundos** consulta la cola contable de Tubexcol ERP (`GET /api/integrations/world-office/pending`), asegura la parametrización real de Tubexcol (bodega única `Principal`, prefijos `FC` / `AJI` / `FV` / `DC`, prefijo contable mensual `MMMYY` para compras, `lote` en producción/devoluciones y NIT/CC normalizado sin puntos ni guiones), inserta cada comprobante en la tabla puente de SQL Server y confirma el resultado (`POST /api/integrations/world-office/ack`).

---

## 1. Parametrización real de `TUBEXCOL S. A. S.` (World Office 9.0.3)

| Operación ERP | Documento World Office   | Prefijo                       | Bodega      | Campos clave                                                     |
| ------------- | ------------------------ | ----------------------------- | ----------- | ---------------------------------------------------------------- |
| `COMPRA_MP`   | `Factura de Compra`      | `FC` (`+ MMMYY`, ej. `DIC26`) | `Principal` | `docExterno` (factura/remisión), `terceroId` sin guiones, `lote` |
| `PRODUCCION`  | `Ajuste a Inventario`    | `AJI`                         | `Principal` | `lote` (`LOT-...`), `lotCode`, consumos de receta                |
| `VENTA`       | `Factura de Venta`       | `FV`                          | `Principal` | `terceroId` sin guiones, ítems vendidos COP                      |
| `DEVOLUCION`  | `Devolución de Clientes` | `DC`                          | `Principal` | `terceroId` sin guiones, `lote` de reingreso                     |

- **Normalización de terceros:** todo NIT o Cédula se limpia automáticamente eliminando puntos, guiones y espacios (ej. `900.824.397-1` → `9008243971`).

---

## 2. Requisitos previos en Windows

- **Node.js 20 LTS o superior** (`node -v`).
- Conectividad HTTPS saliente hacia el dominio de **Tubexcol ERP**.
- Acceso local a la instancia `DESKTOP-I6IL211\WORLDOF` mediante `sqlcmd` o **ODBC Driver 17 for SQL Server**.

---

## 3. Crear la tabla puente en SQL Server (`TUBEXCOL S. A. S.`)

Ejecuta una sola vez este script dentro de la base de datos **`TUBEXCOL S. A. S.`** (SSMS o `sqlcmd`):

```sql
USE [TUBEXCOL S. A. S.];
GO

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

## 4. Configurar variables de entorno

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

# Instancia y base de datos real de World Office 9.0.3 (Tubexcol)
WO_SQL_INSTANCE="DESKTOP-I6IL211\WORLDOF"
WO_SQL_DATABASE="TUBEXCOL S. A. S."
WO_SQL_USER=""
WO_SQL_PASSWORD=""

# Opcional: cadena ODBC explícita (si se omite, se construye con WO_SQL_INSTANCE y WO_SQL_DATABASE)
WO_ODBC_CONNECTION_STRING="Driver={ODBC Driver 17 for SQL Server};Server=DESKTOP-I6IL211\WORLDOF;Database=TUBEXCOL S. A. S.;Trusted_Connection=Yes;"

# Parametrización contable Tubexcol S. A. S.
WO_DEFAULT_WAREHOUSE="Principal"
WO_DOC_COMPRA="Factura de Compra"
WO_PREFIX_COMPRA="FC"
WO_DOC_PRODUCCION="Ajuste a Inventario"
WO_PREFIX_PRODUCCION="AJI"
WO_DOC_VENTA="Factura de Venta"
WO_PREFIX_VENTA="FV"
WO_DOC_DEVOLUCION="Devolución de Clientes"
WO_PREFIX_DEVOLUCION="DC"

# Sincronización opcional de maestros (Ítems y Terceros activos -> /api/integrations/world-office/catalog-sync)
WO_SYNC_CATALOG="false"
WO_CATALOG_SYNC_INTERVAL_MS="1800000"
WO_CATALOG_BATCH_SIZE="200"
# Opcional: sobrescribir consultas SQL si las vistas/columnas de tu versión de WO difieren
# WO_CATALOG_ITEMS_SQL="SELECT ..."
# WO_CATALOG_THIRD_PARTIES_SQL="SELECT ..."
```

---

## 5. Prueba inicial y ejecución continua en Windows

1. **Prueba en modo seguro (`DRY_RUN`):**

   ```powershell
   node .\scripts\world-office-bridge\agent.mjs
   ```

   Verifica en consola que el agente autentica, muestra la bodega `Principal` y lista los registros `PENDIENTE`.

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

## 6. Homologación de Catálogos (Maestros) y Exportación Manual

- **Sincronización automática por agente (`WO_SYNC_CATALOG="true"`):** el agente lee los ítems y terceros activos de `TUBEXCOL S. A. S.`, normaliza NIT/CC sin guiones y unidades (`Und.` → `UND`, `Kg.` → `KG`, `Mt.` → `MT`) y los envía en lotes seguros (≤ 256 KB, máx. 500 filas) a `POST /api/integrations/world-office/catalog-sync` sin afectar lotes ni historial del Kardex.
- **Carga manual por `.CSV`:** en **Catálogo y Terceros → "Importar Catálogo WO (.CSV)"** (habilitado para `SUPERADMIN`, `ADMIN`, `CONTABILIDAD` y `BODEGUERO/ALMACEN`) puedes descargar la plantilla Excel, previsualizar registros normalizados y homologar ítems o terceros al instante.
- **Monitoreo y plantilla contable:** en **Movimientos Kardex → pestaña "Puente World Office"** revisas envíos y reintentos; con **"Plantilla World Office (.CSV)"** descargas los movimientos filtrados con bodega `Principal`, prefijos `FC`/`AJI`/`FV`/`DC`, NIT limpio y columna `Lote`.
