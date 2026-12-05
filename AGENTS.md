# AGENTS.md — Reglas obligatorias para agentes

Sistema empresarial de gestión de inventarios y Kardex para **Tubexcol** (fabricante y comercializadora de tubería y accesorios PVC en Colombia).

Estas reglas son **estrictas y no negociables**. Aplican a todo agente (humano o IA) que lea, genere o modifique código en este repositorio. Ante cualquier conflicto entre una sugerencia y estas reglas, prevalecen estas reglas.

## Stack de referencia

Respeta las versiones instaladas en `package.json`; no actualices ni degrades dependencias sin autorización explícita.

- Next.js 16 (App Router) + React 19 + TypeScript.
- Prisma con PostgreSQL. Esquema en `prisma/schema.prisma`.
- Zod 4 para validación.
- Tailwind CSS 4 + `shadcn/ui`.

## 1. TypeScript estricto

- **Prohibido usar `any`**, explícito o implícito. Usa `unknown` y reduce el tipo con type guards o con Zod.
- **Prohibido ignorar errores de tipos**: no se permite `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, ni casts forzados del tipo `as unknown as T` para silenciar al compilador.
- No relajes `tsconfig.json` (`strict` siempre en `true`) ni las reglas de ESLint para que el código compile.
- Toda función exportada declara explícitamente sus tipos de parámetros y de retorno.
- Los tipos de dominio se derivan de la fuente de verdad: tipos generados por Prisma para las entidades y `z.infer<typeof schema>` para las entradas validadas. No dupliques tipos a mano.
- Los valores monetarios (`Decimal` de Prisma) nunca se convierten a `number` para hacer cálculos; usa la aritmética de `Decimal`.

## 2. Arquitectura limpia

| Responsabilidad | Ubicación obligatoria |
| --- | --- |
| Esquemas de validación Zod | `src/validations/` |
| Server Actions y toda mutación de datos | `src/actions/` |
| Cliente Prisma (singleton) | `src/lib/prisma.ts` |
| Utilidades compartidas | `src/lib/` |
| Componentes de interfaz | `src/components/` (primitivas `shadcn/ui` en `src/components/ui/`) |

Reglas:

- **Un único cliente Prisma**: se instancia solo en `src/lib/prisma.ts` con el patrón singleton (reutilizando la instancia en `globalThis` durante desarrollo). Prohibido crear `new PrismaClient()` en cualquier otro archivo.
- **Toda entrada se valida con Zod en el servidor** antes de tocar la base de datos, aunque ya se haya validado en el cliente.
- **Las mutaciones solo viven en `src/actions/`**. Los componentes no importan Prisma ni ejecutan escrituras directamente.
- **Kardex inmutable**: los registros de `InventoryMovement` nunca se actualizan ni se eliminan. Las correcciones se registran con un nuevo movimiento (`AJUSTE`, `DEVOLUCION`, etc.).
- Todo movimiento de inventario se ejecuta dentro de una **transacción** (`prisma.$transaction`) que, de forma atómica, lee el stock actual, valida que no quede negativo, crea el movimiento con `previousStock`/`newStock` y actualiza `Product.currentStock`.
- Los componentes de interfaz son de presentación: sin lógica de negocio ni reglas de autorización embebidas.

## 3. Seguridad por roles

| Rol | Permisos |
| --- | --- |
| `ADMIN` | Acceso total. **Único rol que puede ver costos unitarios (`unitCost`) y la valorización del inventario en pesos (COP).** |
| `BODEGUERO` | Registra entradas, salidas, devoluciones y mermas. **No ve costos ni valorizaciones.** |
| `VENTAS` | Solo consulta de stock en tiempo real. Sin permisos de escritura. |

Reglas:

- **La autorización se verifica en el servidor** en cada Server Action, ruta y consulta de datos. Ocultar un botón en la interfaz no es una medida de seguridad.
- **Los costos se excluyen en la consulta**, no en el renderizado: para roles distintos de `ADMIN`, `unitCost` y cualquier valorización nunca se seleccionan en Prisma ni se serializan hacia el cliente.
- Los usuarios con `active = false` no pueden autenticarse ni ejecutar acciones.
- Toda acción que registre un movimiento guarda el `userId` del usuario autenticado; nunca se acepta desde el cliente.
- Prohibido registrar en logs contraseñas, `passwordHash`, cadenas de conexión o secretos. Las credenciales viven solo en `.env` (ver `.env.example`).

## 4. Diseño UI/UX

- Estética **SaaS B2B industrial, limpia y sobria**.
- Usa **exclusivamente `shadcn/ui` y Tailwind CSS**. Prohibido agregar otras librerías de componentes o de estilos (MUI, Chakra, Bootstrap, CSS-in-JS, etc.).
- Fondo de la aplicación: `slate-50`. Superficies (tarjetas, tablas, paneles): blancas.
- Bordes de `1px` (`border`) en tonos `slate`; sombras mínimas o nulas.
- Color primario: **azul industrial sobrio**, definido una sola vez como token `primary` en `src/app/globals.css` y consumido mediante las clases semánticas (`bg-primary`, `text-primary-foreground`, etc.). No se codifican colores hexadecimales en los componentes.
- **Cero degradados**, cero glassmorphism, cero ilustraciones o plantillas genéricas de landing page.
- Prioriza la densidad de información: tablas legibles, cifras alineadas a la derecha con fuente tabular (`tabular-nums`), estados claros (stock bajo, inactivo) y formato colombiano (`es-CO`, COP) para números y moneda.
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
