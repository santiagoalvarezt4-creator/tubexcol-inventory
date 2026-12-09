# AGENTS.md — Reglas obligatorias para agentes

Sistema ERP de manufactura, inventarios, trazabilidad y Kardex para **Tubexcol** (fabricante y comercializadora de tubería y accesorios PVC en Colombia). Cubre el flujo completo de planta: recepción de materia prima, formulación (recetas), producción por máquina extrusora, lotes con código de barras, almacén, reservas bloqueadas, ventas, despachos y devoluciones.

Estas reglas son **estrictas y no negociables**. Aplican a todo agente (humano o IA) que lea, genere o modifique código en este repositorio. Ante cualquier conflicto entre una sugerencia y estas reglas, prevalecen estas reglas.

## Stack de referencia

Respeta las versiones instaladas en `package.json`; no actualices ni degrades dependencias sin autorización explícita.

- Next.js 16 (App Router) + React 19 + TypeScript.
- Prisma ORM 7.10.1 con PostgreSQL (Neon), `@prisma/adapter-pg` y cliente generado en `src/generated/prisma`. Esquema en `prisma/schema.prisma`, configuración en `prisma.config.ts`.
- Zod 4 para validación.
- Tailwind CSS 4 + `shadcn/ui`.

## 1. TypeScript estricto

- **Prohibido usar `any`**, explícito o implícito. Usa `unknown` y reduce el tipo con type guards o con Zod.
- **Prohibido ignorar errores de tipos**: no se permite `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, ni casts forzados del tipo `as unknown as T` para silenciar al compilador.
- No relajes `tsconfig.json` (`strict` siempre en `true`) ni las reglas de ESLint para que el código compile.
- Toda función exportada declara explícitamente sus tipos de parámetros y de retorno.
- Los tipos de dominio se derivan de la fuente de verdad: tipos generados por Prisma para las entidades y `z.infer<typeof schema>` para las entradas validadas. No dupliques tipos a mano.
- **Ningún `Decimal` de Prisma se convierte a `number`** para calcular: ni valores monetarios (`Decimal(12,2)`) ni cantidades de inventario (`Decimal(12,3)`). Usa la aritmética de `Prisma.Decimal` (`add`, `sub`, `mul`, `div`, `comparedTo`) y serializa hacia el cliente como `string` (`toFixed(n)`).

## 2. Arquitectura limpia

| Responsabilidad | Ubicación obligatoria |
| --- | --- |
| Esquemas de validación Zod | `src/validations/` |
| Server Actions y toda mutación de datos | `src/actions/` |
| Cliente Prisma (singleton) | `src/lib/prisma.ts` |
| Consultas de lectura y utilidades compartidas | `src/lib/` |
| Componentes de interfaz | `src/components/` (primitivas `shadcn/ui` en `src/components/ui/`) |

Reglas:

- **Un único cliente Prisma**: se instancia solo en `src/lib/prisma.ts` con el patrón singleton (reutilizando la instancia en `globalThis` durante desarrollo). Prohibido crear `new PrismaClient()` en cualquier otro archivo.
- **Toda entrada se valida con Zod en el servidor** antes de tocar la base de datos, aunque ya se haya validado en el cliente.
- **Las mutaciones solo viven en `src/actions/`**. Los componentes no importan Prisma ni ejecutan escrituras directamente.
- Los componentes de interfaz son de presentación: sin lógica de negocio ni reglas de autorización embebidas.
- Los cambios de esquema se hacen **solo mediante migraciones versionadas** en `prisma/migrations/`. Prohibido `prisma db push` contra Neon y prohibido editar migraciones ya aplicadas.

## 3. Seguridad por roles

| Rol | Responsabilidad | Ve costos (`unitCost`) y valorización COP |
| --- | --- | --- |
| `ADMIN` | Acceso total. Único rol que registra `AJUSTE` de inventario, administra usuarios, máquinas, recetas y catálogos. | Sí |
| `CONTABILIDAD` | Aprueba o rechaza recepciones de materia prima (`PENDIENTE_CONTABILIDAD` → `APROBADO_ALMACEN` / `RECHAZADO`), valida costos de compra, consulta costeo de recetas y valorización. No registra producción ni despachos. | Sí |
| `LOGISTICA` | Valida recepciones de materia prima (`PENDIENTE_LOGISTICA` → `PENDIENTE_CONTABILIDAD`), gestiona despachos y transporte (`EN_TRANSPORTE`, `DESPACHADO`, `ENTREGADO`) y ejecuta la salida física de ventas. | No |
| `PRODUCCION` | Programa y ejecuta órdenes de producción, asigna máquinas, registra consumos, producción terminada y scrap. Consulta recetas (cantidades, nunca costos). | No |
| `BODEGUERO` | Recibe físicamente la materia prima (crea la recepción en `PENDIENTE_LOGISTICA`), ubica y cambia de estado los lotes dentro de almacén, registra devoluciones de clientes y salidas físicas de despacho. | No |
| `VENTAS` | Consulta stock **disponible** en tiempo real, crea reservas bloqueadas y órdenes de venta, registra precios de venta. No mueve stock físico. | No (sí ve `unitPrice` de venta) |

Matriz de movimientos de Kardex permitidos por rol (validada siempre en el servidor):

| Tipo de movimiento | Roles autorizados | Origen obligatorio |
| --- | --- | --- |
| `ENTRADA_MP` | `CONTABILIDAD`, `ADMIN` | Solo al aprobar una `RawMaterialReceipt` (nunca manual). |
| `CONSUMO_PRODUCCION`, `PRODUCCION_TERMINADA`, `SCRAP_GENERADO` | `PRODUCCION`, `ADMIN` | Ligados a una `ProductionOrder`. |
| `RESERVA_BLOQUEADA`, `LIBERACION_RESERVA` | `VENTAS`, `LOGISTICA`, `ADMIN` | Ligados a una `StockReservation`. |
| `VENTA_SALIDA` | `LOGISTICA`, `BODEGUERO`, `ADMIN` | Ligado a una `SaleOrder`. |
| `DEVOLUCION_CLIENTE` | `LOGISTICA`, `BODEGUERO`, `ADMIN` | Ligado a una `SaleOrder` existente (por `saleCode`). |
| `AJUSTE` | `ADMIN` | Requiere `notes` con la justificación. |

Reglas:

- **La autorización se verifica en el servidor** en cada Server Action, ruta y consulta de datos. Ocultar un botón en la interfaz no es una medida de seguridad.
- **Los costos se excluyen en la consulta**, no en el renderizado: para roles distintos de `ADMIN` y `CONTABILIDAD`, `unitCost`, costos de recepción, costeo de recetas y cualquier valorización nunca se seleccionan en Prisma ni se serializan hacia el cliente.
- Los usuarios con `active = false` no pueden autenticarse ni ejecutar acciones.
- Toda acción que registre un movimiento, recepción, orden, reserva o venta guarda el usuario autenticado (`userId`, `receivedById`, `validatedById`, `operatorId`, `createdById`); nunca se acepta desde el cliente.
- Prohibido registrar en logs contraseñas, `passwordHash`, cadenas de conexión o secretos. Las credenciales viven solo en `.env` (ver `.env.example`).

## 4. Reglas de negocio de planta

### 4.1 Cantidades y unidades

- Todo stock y cantidad se almacena en **`Decimal(12, 3)`**: soporta kilogramos exactos (materias primas, compuestos, scrap) y metros/galones con fracción.
- Ítems con `unitType` `UNIDAD` o `PIEZA` (tubos terminados, accesorios) **solo admiten cantidades enteras** (escala 0); la validación Zod lo exige según el `unitType` del ítem. `KG`, `METRO_LINEAL` y `GALON` admiten hasta 3 decimales.
- Las cantidades llegan del cliente como `string` y se validan con Zod antes de construir `Prisma.Decimal`. Nunca se usa `parseFloat` para cantidades o dinero.
- La base de datos refuerza con restricciones `CHECK`: stock y cantidades nunca negativos, cantidades de movimiento siempre `> 0`, `reservedStock <= currentStock` y `quantityReturned <= quantitySold`.

### 4.2 Stock disponible y reservas bloqueadas

- `Item.currentStock` es el stock físico total; `Item.reservedStock` es la porción comprometida con reservas `ACTIVA_BLOQUEADA`.
- **Stock disponible = `currentStock − reservedStock`**. Ninguna salida (venta a otro cliente, consumo de producción, scrap o ajuste negativo) puede tomar stock reservado. Si la cantidad solicitada supera el disponible, la operación se rechaza con un error claro.
- El stock reservado **solo** puede salir para el cliente dueño de la reserva: en la misma transacción se registra `LIBERACION_RESERVA` (reduce `reservedStock`, sin mover stock físico), luego `VENTA_SALIDA` (reduce `currentStock`), y la reserva pasa a `DESPACHADA`.
- Cancelar una reserva registra `LIBERACION_RESERVA` y la deja en `CANCELADA`. Una reserva `DESPACHADA` o `CANCELADA` es terminal.
- Los tubos especiales bajo pedido (`isCustomTube = true`) solo se fabrican contra una venta o reserva de un cliente; su stock nunca queda libre para otros clientes.

### 4.3 Estados físicos de lotes (`InventoryLot.status`)

Estados separados de forma estricta; cada lote tiene un único estado y una única ubicación:

| Estado | Significado | Transiciones permitidas |
| --- | --- | --- |
| `EN_PRODUCCION` | Material en proceso en planta de extrusión. | → `EN_ALMACEN`, `DEFECTUOSO_REPROCESO` |
| `EN_ALMACEN` | Conforme y almacenado. **Único estado vendible o reservable.** | → `EN_TRANSPORTE`, `DEFECTUOSO_REPROCESO` |
| `EN_TRANSPORTE` | Cargado y en ruta al cliente (ya se registró `VENTA_SALIDA`). | → `DESPACHADO`, `EN_ALMACEN` (retorno sin entrega) |
| `DEFECTUOSO_REPROCESO` | No conforme; destinado a molino o reproceso como scrap. | Terminal (se consume como `SCRAP`). |
| `DESPACHADO` | Entregado al cliente. | Terminal. Una devolución crea un **lote nuevo**. |

- Los códigos de barras (`Item.barcode`, `InventoryLot.lotBarcode`) son únicos y son la llave de escaneo y búsqueda en planta.

### 4.4 Recepción de materia prima (flujo obligatorio)

1. `BODEGUERO` recibe físicamente y crea la `RawMaterialReceipt` en `PENDIENTE_LOGISTICA` (sin afectar stock).
2. `LOGISTICA` valida cantidades y documentos → `PENDIENTE_CONTABILIDAD`.
3. `CONTABILIDAD` valida costo y factura → `APROBADO_ALMACEN` o `RECHAZADO`.
4. **Solo** al pasar a `APROBADO_ALMACEN`, en la misma transacción, se registra exactamente un `ENTRADA_MP` (con `referenceDoc = receiptCode`) y se crea el lote en `EN_ALMACEN`. `APROBADO_ALMACEN` y `RECHAZADO` son terminales e inmutables.

### 4.5 Recetas y producción

- Un producto puede tener **varias recetas** activas (p. ej. 100 % resina virgen vs. con scrap reutilizado) para control de costos. Los ingredientes solo pueden ser ítems `MATERIA_PRIMA`, `COMPUESTO` o `SCRAP`.
- Una máquina solo puede tener **una orden `EN_PROCESO`** a la vez; `Machine.currentItemId` refleja el producto en línea.
- Al finalizar una orden, en una sola transacción: se registran los `CONSUMO_PRODUCCION` de cada ingrediente (receta × cantidad procesada, validando stock disponible), el `PRODUCCION_TERMINADA` con su lote `EN_ALMACEN`, y el `SCRAP_GENERADO` (kg) con su lote `DEFECTUOSO_REPROCESO`. `producedQuantity` y `scrapQuantityKg` deben coincidir con esos movimientos.

### 4.6 Ventas y devoluciones

- Cada venta tiene un `saleCode` único (`VTA-AAAA-NNNN`). Toda devolución (`DEVOLUCION_CLIENTE`) referencia su `saleOrderId`, incrementa `SaleOrderItem.quantityReturned` sin superar `quantitySold`, y actualiza el estado a `DEVOLUCION_PARCIAL` o `DEVOLUCION_TOTAL`.
- El material devuelto entra como lote nuevo `EN_ALMACEN` si es conforme o `DEFECTUOSO_REPROCESO` si no lo es.

### 4.7 Kardex inmutable

- Los registros de `InventoryMovement` **nunca se actualizan ni se eliminan**; la base de datos lo impide con un trigger. Las correcciones se registran con un nuevo movimiento (`AJUSTE`, `DEVOLUCION_CLIENTE`, `LIBERACION_RESERVA`).
- Todo movimiento se ejecuta dentro de `prisma.$transaction` que, de forma atómica, bloquea la fila del ítem (`SELECT ... FOR UPDATE`), valida stock y disponible, crea el movimiento y actualiza `Item.currentStock` / `Item.reservedStock`.
- `quantity` es siempre la magnitud positiva. `previousStock` y `newStock` registran **siempre el stock físico** (`currentStock`); en `RESERVA_BLOQUEADA` y `LIBERACION_RESERVA` ambos son iguales porque la reserva no mueve stock físico.
- Formatos de códigos: `OP-AAAA-NNNN` (producción), `RMR-AAAA-NNNN` (recepción), `RES-AAAA-NNNN` (reserva), `VTA-AAAA-NNNN` (venta).

## 5. Diseño UI/UX

- Estética **SaaS B2B industrial, limpia y sobria**, coherente con la identidad de Tubexcol (`tubexcol.com`) y pensada para operarios sin conocimientos técnicos.
- Usa **exclusivamente `shadcn/ui` y Tailwind CSS**. Prohibido agregar otras librerías de componentes o de estilos (MUI, Chakra, Bootstrap, CSS-in-JS, etc.).
- Área de trabajo clara (`background` / superficies blancas), barra lateral industrial oscura (token `sidebar`) y azul corporativo Tubexcol como token `primary`, definidos una sola vez en `src/app/globals.css` y consumidos mediante clases semánticas (`bg-primary`, `bg-sidebar`, etc.). No se codifican colores hexadecimales en los componentes.
- Bordes de `1px` y radios sutiles (`rounded-md`); sombras mínimas o nulas. **Cero degradados**, cero glassmorphism, cero plantillas genéricas de landing page.
- Prioriza la densidad de información: tablas legibles, cifras alineadas a la derecha con `tabular-nums`, estados claros (stock bajo, reservado, defectuoso, inactivo) y formato colombiano (`es-CO`, COP) para números y moneda.
- Accesibilidad: contraste AA, foco visible y etiquetas en todos los campos de formulario.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
