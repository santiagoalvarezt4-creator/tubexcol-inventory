import { Suspense, type ReactElement } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
import { StockStatusBadge } from "@/components/inventory/stock-status-badge";
import { MovementTypeBadge } from "@/components/kardex/movement-type-badge";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ProductionOrderStatus,
  ReceiptStatus,
  Role,
} from "@/generated/prisma/enums";
import {
  canSubjectAccessPath,
  getRoleMetadata,
  type PermissionSubject,
} from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import {
  getDashboardPageData,
  type DashboardPageData,
} from "@/lib/queries/dashboard.queries";
import {
  getProductionPageData,
  type ProductionOrderRowView,
} from "@/lib/queries/production.queries";
import {
  getRawMaterialPageData,
  type CostAwareReceiptRow,
  type StandardReceiptRow,
} from "@/lib/queries/raw-material.queries";

interface PrimaryActionConfig {
  readonly label: string;
  readonly href: string;
}

interface MetricCardItem {
  readonly label: string;
  readonly value: string;
  readonly tone?: "default" | "alert" | "primary";
}

const PRIMARY_ACTION_BY_ROLE: Readonly<Record<Role, PrimaryActionConfig>> = {
  [Role.SUPERADMIN]: {
    label: "Usuarios y Licencia",
    href: "/dashboard/usuarios",
  },
  [Role.ADMIN]: {
    label: "Auditoría Kardex",
    href: "/dashboard/kardex",
  },
  [Role.PRODUCCION]: {
    label: "Programar Orden OP",
    href: "/dashboard/produccion",
  },
  [Role.OPERARIO_MAQUINA]: {
    label: "Reportar Turno OP",
    href: "/dashboard/produccion",
  },
  [Role.LOGISTICA]: {
    label: "+ Recibir Materia Prima",
    href: "/dashboard/materia-prima",
  },
  [Role.CONTABILIDAD]: {
    label: "Validar Facturas MP",
    href: "/dashboard/materia-prima",
  },
  [Role.BODEGUERO]: {
    label: "Gestionar Lotes",
    href: "/dashboard/inventario",
  },
  [Role.VENTAS]: {
    label: "+ Nueva Venta",
    href: "/dashboard/ventas",
  },
};

const FALLBACK_ACTIONS: readonly PrimaryActionConfig[] = [
  { label: "Producción y Máquinas", href: "/dashboard/produccion" },
  { label: "Materia Prima", href: "/dashboard/materia-prima" },
  { label: "Inventario y Lotes", href: "/dashboard/inventario" },
  { label: "Ventas y Devoluciones", href: "/dashboard/ventas" },
  { label: "Reservas Clientes", href: "/dashboard/reservas" },
  { label: "Auditoría Kardex", href: "/dashboard/kardex" },
  { label: "Recetas y Fórmulas", href: "/dashboard/recetas" },
  { label: "Catálogo y Terceros", href: "/dashboard/catalogo" },
  { label: "Usuarios y Permisos", href: "/dashboard/usuarios" },
];

function resolvePrimaryAction(
  subject: PermissionSubject
): PrimaryActionConfig | null {
  const preferred = PRIMARY_ACTION_BY_ROLE[subject.role];
  if (canSubjectAccessPath(subject, preferred.href)) {
    return preferred;
  }
  return (
    FALLBACK_ACTIONS.find((candidate) =>
      canSubjectAccessPath(subject, candidate.href)
    ) ?? null
  );
}

const RECEIPT_STATUS_DOTS: Readonly<
  Record<ReceiptStatus, { readonly label: string; readonly dotClass: string }>
> = {
  [ReceiptStatus.PENDIENTE_LOGISTICA]: {
    label: "Recibido Muelle",
    dotClass: "bg-amber-500",
  },
  [ReceiptStatus.PENDIENTE_CONTABILIDAD]: {
    label: "Pend. Contabilidad",
    dotClass: "bg-sky-500",
  },
  [ReceiptStatus.APROBADO_ALMACEN]: {
    label: "En Almacén",
    dotClass: "bg-emerald-500",
  },
  [ReceiptStatus.RECHAZADO]: {
    label: "Rechazado",
    dotClass: "bg-red-500",
  },
};

const ORDER_STATUS_DOTS: Readonly<
  Record<
    ProductionOrderStatus,
    { readonly label: string; readonly dotClass: string }
  >
> = {
  [ProductionOrderStatus.EN_PROCESO]: {
    label: "En Curso",
    dotClass: "bg-primary",
  },
  [ProductionOrderStatus.PROGRAMADA]: {
    label: "Programada",
    dotClass: "bg-amber-500",
  },
  [ProductionOrderStatus.FINALIZADA]: {
    label: "Finalizada",
    dotClass: "bg-emerald-500",
  },
  [ProductionOrderStatus.CANCELADA]: {
    label: "Cancelada",
    dotClass: "bg-slate-400",
  },
};

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(iso));
}

function buildMetricsForRole(
  role: Role,
  data: DashboardPageData
): readonly [MetricCardItem, MetricCardItem, MetricCardItem] {
  if ((role === Role.ADMIN || role === Role.SUPERADMIN) && data.canViewCosts) {
    return [
      {
        label: "Valor Inventario COP",
        value: formatCop(data.totalValuationCop),
        tone: "primary",
      },
      {
        label: "Tubos Disponibles",
        value: `${formatDecimalQuantity(data.finishedAvailableTotal)} Ud`,
      },
      {
        label: "Alertas Stock Bajo",
        value: formatInteger(data.lowStockCount),
        tone: data.lowStockCount > 0 ? "alert" : "default",
      },
    ];
  }

  if (role === Role.CONTABILIDAD && data.canViewCosts) {
    return [
      {
        label: "Valor Inventario COP",
        value: formatCop(data.totalValuationCop),
        tone: "primary",
      },
      {
        label: "Facturas por Validar",
        value: formatInteger(data.pendingAccountingReceiptsCount),
        tone: data.pendingAccountingReceiptsCount > 0 ? "alert" : "default",
      },
      {
        label: "Materia Prima",
        value: `${formatDecimalQuantity(data.rawMaterialKgTotal)} Kg`,
      },
    ];
  }

  if (role === Role.LOGISTICA) {
    return [
      {
        label: "Pend. Contabilidad",
        value: formatInteger(data.pendingAccountingReceiptsCount),
        tone: data.pendingAccountingReceiptsCount > 0 ? "alert" : "default",
      },
      {
        label: "Materia Prima",
        value: `${formatDecimalQuantity(data.rawMaterialKgTotal)} Kg`,
      },
      {
        label: "Tubos Disponibles",
        value: `${formatDecimalQuantity(data.finishedAvailableTotal)} Ud`,
      },
    ];
  }

  if (role === Role.PRODUCCION || role === Role.OPERARIO_MAQUINA) {
    return [
      {
        label: "En Máquina",
        value: formatInteger(data.activeProductionOrdersCount),
      },
      {
        label: "Programadas",
        value: formatInteger(data.scheduledProductionOrdersCount),
      },
      {
        label: "Materia Prima",
        value: `${formatDecimalQuantity(data.rawMaterialKgTotal)} Kg`,
      },
    ];
  }

  if (role === Role.BODEGUERO) {
    return [
      {
        label: "Tubos Disponibles",
        value: `${formatDecimalQuantity(data.finishedAvailableTotal)} Ud`,
      },
      {
        label: "Alertas Stock Bajo",
        value: formatInteger(data.lowStockCount),
        tone: data.lowStockCount > 0 ? "alert" : "default",
      },
      {
        label: "Reservas Bloqueadas",
        value: formatInteger(data.activeReservationsCount),
      },
    ];
  }

  // VENTAS
  return [
    {
      label: "Tubos Disponibles",
      value: `${formatDecimalQuantity(data.finishedAvailableTotal)} Ud`,
    },
    {
      label: "Reservas Activas",
      value: formatInteger(data.activeReservationsCount),
    },
    {
      label: "Entregas Próximas",
      value: formatInteger(data.upcomingCommitments.length),
    },
  ];
}

function prioritizeReceiptsForRole(
  role: Role,
  receipts: readonly (StandardReceiptRow | CostAwareReceiptRow)[]
): readonly (StandardReceiptRow | CostAwareReceiptRow)[] {
  const priorityStatus =
    role === Role.CONTABILIDAD
      ? ReceiptStatus.PENDIENTE_CONTABILIDAD
      : ReceiptStatus.PENDIENTE_LOGISTICA;

  return [...receipts]
    .sort((a, b) => {
      const aMatch = a.status === priorityStatus ? 0 : 1;
      const bMatch = b.status === priorityStatus ? 0 : 1;
      if (aMatch !== bMatch) {
        return aMatch - bMatch;
      }
      return b.createdAtIso.localeCompare(a.createdAtIso);
    })
    .slice(0, 5);
}

function prioritizeOrdersForProduction(
  orders: readonly ProductionOrderRowView[]
): readonly ProductionOrderRowView[] {
  const activeOrScheduled = orders.filter(
    (order) =>
      order.status === ProductionOrderStatus.EN_PROCESO ||
      order.status === ProductionOrderStatus.PROGRAMADA
  );
  const source = activeOrScheduled.length > 0 ? activeOrScheduled : orders;
  return source.slice(0, 5);
}

function TrayHeader({
  title,
  href,
  linkLabel,
}: {
  readonly title: string;
  readonly href: string;
  readonly linkLabel: string;
}): ReactElement {
  return (
    <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
      <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
        {title}
      </h2>
      <Link
        href={href}
        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 transition-colors hover:text-slate-950"
      >
        <span>{linkLabel}</span>
        <ArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}

async function DashboardOperationalContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const isReceiptRole =
    user.role === Role.LOGISTICA || user.role === Role.CONTABILIDAD;
  const isProductionRole =
    user.role === Role.PRODUCCION || user.role === Role.OPERARIO_MAQUINA;

  const [data, rawMaterialData, productionData] = await Promise.all([
    getDashboardPageData(user),
    isReceiptRole ? getRawMaterialPageData(user) : Promise.resolve(null),
    isProductionRole ? getProductionPageData() : Promise.resolve(null),
  ]);

  const roleMeta = getRoleMetadata(user.role);
  const primaryAction = resolvePrimaryAction(user);
  const metrics = buildMetricsForRole(user.role, data);

  const receiptsTray = rawMaterialData
    ? prioritizeReceiptsForRole(user.role, rawMaterialData.receipts)
    : [];
  const ordersTray = productionData
    ? prioritizeOrdersForProduction(productionData.orders)
    : [];
  const alertsTray = data.alertItems.slice(0, 5);
  const commitmentsTray = data.upcomingCommitments.slice(0, 5);
  const movementsTray = data.recentMovements.slice(0, 5);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Zona 1: Cabecera despejada + 1 botón primario */}
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            {roleMeta.label}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Hola, {user.name}
          </h1>
        </div>

        {primaryAction ? (
          <Button
            asChild
            className="h-10 rounded-md px-5 text-xs font-semibold tracking-wider uppercase"
          >
            <Link href={primaryAction.href}>{primaryAction.label}</Link>
          </Button>
        ) : null}
      </header>

      <GuideHint text="Ejemplo: Usa el botón superior derecho para ir directo a tu tarea principal del turno y revisa abajo tus 5 pendientes prioritarios." />

      {/* Zona 2: 3 métricas protagonistas sin texto de relleno */}
      <section
        aria-label="Indicadores principales"
        className="grid grid-cols-1 gap-6 md:grid-cols-3"
      >
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-md border border-slate-200 bg-white p-6"
          >
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              {metric.label}
            </p>
            <p
              className={
                metric.tone === "alert"
                  ? "mt-3 text-3xl font-bold tracking-tight text-amber-700 tabular-nums"
                  : metric.tone === "primary"
                    ? "text-primary mt-3 text-3xl font-bold tracking-tight tabular-nums"
                    : "mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums"
              }
            >
              {metric.value}
            </p>
          </div>
        ))}
      </section>

      {/* Zona 3: 1 única bandeja de trabajo del día (máximo 5 filas) */}
      <section
        aria-label="Bandeja operativa del día"
        className="rounded-md border border-slate-200 bg-white"
      >
        {isReceiptRole ? (
          <>
            <TrayHeader
              title="Recepciones de Materia Prima"
              href="/dashboard/materia-prima"
              linkLabel="Ver recepciones"
            />
            {receiptsTray.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                Sin recepciones registradas.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-200 bg-white hover:bg-white">
                    <TableHead className="px-6">Código</TableHead>
                    <TableHead className="px-6">Material</TableHead>
                    <TableHead className="px-6">Proveedor</TableHead>
                    <TableHead className="px-6 text-right">Cantidad</TableHead>
                    <TableHead className="px-6 text-right">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {receiptsTray.map((receipt) => {
                    const badge = RECEIPT_STATUS_DOTS[receipt.status];
                    return (
                      <TableRow key={receipt.id}>
                        <TableCell className="px-6 font-mono text-xs font-semibold text-slate-900">
                          {receipt.receiptCode}
                        </TableCell>
                        <TableCell className="px-6 text-sm font-medium text-slate-900">
                          {receipt.item.name}
                        </TableCell>
                        <TableCell className="px-6 text-sm text-slate-600">
                          {receipt.supplier.name}
                        </TableCell>
                        <TableCell className="px-6 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatDecimalQuantity(
                            receipt.quantity,
                            receipt.item.unitType
                          )}{" "}
                          {UNIT_TYPE_SHORT[receipt.item.unitType]}
                        </TableCell>
                        <TableCell className="px-6 text-right">
                          <Badge variant="outline">
                            <span
                              className={`size-1.5 rounded-full ${badge.dotClass}`}
                            />
                            {badge.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </>
        ) : isProductionRole ? (
          <>
            <TrayHeader
              title="Órdenes en Planta"
              href="/dashboard/produccion"
              linkLabel="Ver producción"
            />
            {ordersTray.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                Sin órdenes activas o programadas.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-200 bg-white hover:bg-white">
                    <TableHead className="px-6">Orden</TableHead>
                    <TableHead className="px-6">Máquina</TableHead>
                    <TableHead className="px-6">Producto</TableHead>
                    <TableHead className="px-6 text-right">Meta</TableHead>
                    <TableHead className="px-6 text-right">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ordersTray.map((order) => {
                    const badge = ORDER_STATUS_DOTS[order.status];
                    return (
                      <TableRow key={order.id}>
                        <TableCell className="px-6 font-mono text-xs font-semibold text-slate-900">
                          {order.orderCode}
                        </TableCell>
                        <TableCell className="px-6 font-mono text-xs font-semibold text-slate-700">
                          {order.machine.code}
                        </TableCell>
                        <TableCell className="px-6">
                          <div className="flex items-center gap-3">
                            <PipeThumbnail
                              itemName={order.item.name}
                              sku={order.item.sku}
                              size="sm"
                            />
                            <span className="text-sm font-medium text-slate-900">
                              {order.item.name}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="px-6 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatDecimalQuantity(
                            order.targetQuantity,
                            order.item.unitType
                          )}{" "}
                          {UNIT_TYPE_SHORT[order.item.unitType]}
                        </TableCell>
                        <TableCell className="px-6 text-right">
                          <Badge variant="outline">
                            <span
                              className={`size-1.5 rounded-full ${badge.dotClass}`}
                            />
                            {badge.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </>
        ) : user.role === Role.BODEGUERO ? (
          <>
            <TrayHeader
              title="Alertas de Reposición"
              href="/dashboard/inventario?estado=ALERTS"
              linkLabel="Ver inventario"
            />
            {alertsTray.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                Sin alertas de stock bajo.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-200 bg-white hover:bg-white">
                    <TableHead className="px-6">SKU</TableHead>
                    <TableHead className="px-6">Referencia</TableHead>
                    <TableHead className="px-6 text-right">
                      Stock Actual
                    </TableHead>
                    <TableHead className="px-6 text-right">Mínimo</TableHead>
                    <TableHead className="px-6 text-right">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {alertsTray.map((item) => {
                    const unitShort = UNIT_TYPE_SHORT[item.unitType];
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="px-6 font-mono text-xs font-semibold text-slate-900">
                          {item.sku}
                        </TableCell>
                        <TableCell className="px-6">
                          <div className="flex items-center gap-3">
                            <PipeThumbnail
                              categoryName={item.categoryName}
                              itemName={item.name}
                              sku={item.sku}
                              itemType={item.itemType}
                              size="sm"
                            />
                            <span className="text-sm font-medium text-slate-900">
                              {item.name}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="px-6 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatDecimalQuantity(
                            item.currentStock,
                            item.unitType
                          )}{" "}
                          {unitShort}
                        </TableCell>
                        <TableCell className="px-6 text-right font-mono text-sm text-slate-500 tabular-nums">
                          {formatDecimalQuantity(item.minStock, item.unitType)}{" "}
                          {unitShort}
                        </TableCell>
                        <TableCell className="px-6 text-right">
                          <StockStatusBadge
                            currentStock={item.currentStock}
                            minStock={item.minStock}
                            isCustomTube={item.isCustomTube}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </>
        ) : user.role === Role.VENTAS ? (
          <>
            <TrayHeader
              title="Pedidos por Fecha Compromiso"
              href="/dashboard/ventas"
              linkLabel="Ver ventas"
            />
            {commitmentsTray.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                Sin entregas programadas.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-200 bg-white hover:bg-white">
                    <TableHead className="px-6">Código</TableHead>
                    <TableHead className="px-6">Cliente</TableHead>
                    <TableHead className="px-6">Detalle</TableHead>
                    <TableHead className="px-6 text-right">
                      Compromiso
                    </TableHead>
                    <TableHead className="px-6 text-right">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {commitmentsTray.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="px-6 font-mono text-xs font-semibold text-slate-900">
                        {item.code}
                      </TableCell>
                      <TableCell className="px-6 text-sm font-medium text-slate-900">
                        {item.clientName}
                      </TableCell>
                      <TableCell className="px-6 text-sm text-slate-600">
                        {item.summaryLabel}
                      </TableCell>
                      <TableCell
                        className={
                          item.isOverdue
                            ? "px-6 text-right text-xs font-semibold text-red-700 tabular-nums"
                            : "px-6 text-right text-xs font-medium text-slate-700 tabular-nums"
                        }
                      >
                        {formatShortDate(item.commitmentDateIso)}
                      </TableCell>
                      <TableCell className="px-6 text-right">
                        <Badge variant="outline">
                          <span className="bg-primary size-1.5 rounded-full" />
                          {item.statusLabel}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </>
        ) : (
          <>
            <TrayHeader
              title="Últimos Movimientos en Planta"
              href="/dashboard/kardex"
              linkLabel="Ver Kardex completo"
            />
            {movementsTray.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500">
                Sin movimientos registrados.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-200 bg-white hover:bg-white">
                    <TableHead className="px-6">Fecha</TableHead>
                    <TableHead className="px-6">Tipo</TableHead>
                    <TableHead className="px-6">Ítem</TableHead>
                    <TableHead className="px-6">Documento</TableHead>
                    <TableHead className="px-6 text-right">Saldo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movementsTray.map((movement) => (
                    <TableRow key={movement.id}>
                      <TableCell className="px-6 text-xs text-slate-600 tabular-nums">
                        {formatColombiaDateTime(movement.createdAtIso)}
                      </TableCell>
                      <TableCell className="px-6">
                        <MovementTypeBadge type={movement.type} />
                      </TableCell>
                      <TableCell className="px-6">
                        <div className="flex items-center gap-3">
                          <PipeThumbnail
                            itemName={movement.itemName}
                            sku={movement.itemSku}
                            size="sm"
                          />
                          <span className="text-sm font-medium text-slate-900">
                            {movement.itemName}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-6 font-mono text-xs text-slate-600">
                        {movement.referenceDoc ?? movement.lotBarcode ?? "—"}
                      </TableCell>
                      <TableCell className="px-6 text-right font-mono text-xs tabular-nums">
                        <span className="text-slate-400">
                          {formatDecimalQuantity(
                            movement.previousStock,
                            movement.itemUnitType
                          )}
                        </span>
                        <span className="mx-1.5 text-slate-300">→</span>
                        <span className="font-semibold text-slate-900">
                          {formatDecimalQuantity(
                            movement.newStock,
                            movement.itemUnitType
                          )}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default function DashboardPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl rounded-md border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Cargando panel...
        </div>
      }
    >
      <DashboardOperationalContent />
    </Suspense>
  );
}
