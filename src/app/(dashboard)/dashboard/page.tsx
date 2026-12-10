import { Suspense, type ReactElement } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  Factory,
  Lock,
  Package,
  Plus,
  Scale,
  ShoppingCart,
} from "lucide-react";
import { StockStatusBadge } from "@/components/inventory/stock-status-badge";
import { MovementTypeBadge } from "@/components/kardex/movement-type-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MovementType, Role } from "@/generated/prisma/enums";
import { canRoleAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { compareDecimalStrings } from "@/lib/decimal-string";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import { ITEM_TYPE_LABELS, UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import { getDashboardPageData } from "@/lib/queries/dashboard.queries";

interface QuickActionLink {
  readonly label: string;
  readonly href: string;
  readonly primary?: boolean;
}

function getQuickActionsForRole(role: Role): readonly QuickActionLink[] {
  switch (role) {
    case Role.LOGISTICA:
      return [
        {
          label: "+ Recibir Materia Prima",
          href: "/dashboard/materia-prima",
          primary: true,
        },
        {
          label: "Ver Despachos",
          href: "/dashboard/ventas",
        },
      ];
    case Role.CONTABILIDAD:
      return [
        {
          label: "Validar Compras MP",
          href: "/dashboard/materia-prima",
          primary: true,
        },
        {
          label: "Costeo de Recetas",
          href: "/dashboard/recetas",
        },
      ];
    case Role.PRODUCCION:
      return [
        {
          label: "Nueva Orden de Producción",
          href: "/dashboard/produccion",
          primary: true,
        },
        {
          label: "Ver Recetas",
          href: "/dashboard/recetas",
        },
      ];
    case Role.BODEGUERO:
      return [
        {
          label: "Consultar Inventario / Lotes",
          href: "/dashboard/inventario",
          primary: true,
        },
        {
          label: "Ver Despachos",
          href: "/dashboard/ventas",
        },
      ];
    case Role.VENTAS:
      return [
        {
          label: "+ Nueva Venta",
          href: "/dashboard/ventas",
          primary: true,
        },
        {
          label: "Apartar Reserva",
          href: "/dashboard/reservas",
        },
      ];
    case Role.ADMIN:
      return [
        {
          label: "Materia Prima",
          href: "/dashboard/materia-prima",
          primary: true,
        },
        {
          label: "Producción",
          href: "/dashboard/produccion",
        },
        {
          label: "Inventario",
          href: "/dashboard/inventario",
        },
        {
          label: "Ventas",
          href: "/dashboard/ventas",
        },
      ];
  }
}

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(iso));
}

function getMovementDeltaStyle(
  type: MovementType,
  previousStock: string,
  newStock: string
): { readonly prefix: string; readonly className: string } {
  const cmp = compareDecimalStrings(newStock, previousStock, 3);
  if (
    type === MovementType.RESERVA_BLOQUEADA ||
    type === MovementType.LIBERACION_RESERVA ||
    cmp === 0
  ) {
    return { prefix: "", className: "text-slate-700" };
  }
  if (cmp > 0) {
    return { prefix: "+", className: "text-emerald-700" };
  }
  return { prefix: "-", className: "text-red-700" };
}

async function DashboardOperationalContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const data = await getDashboardPageData(user.role);
  const quickActions = getQuickActionsForRole(user.role);
  const pendingReceiptsTotal =
    data.pendingLogisticsReceiptsCount + data.pendingAccountingReceiptsCount;
  const canOpenKardex = canRoleAccessPath(user.role, "/dashboard/kardex");

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Panel General de Planta Tubexcol
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Hola,{" "}
            <span className="font-medium text-slate-900">{user.name}</span>.
            Resumen operativo de tubería disponible, materia prima, extrusión y
            compromisos de entrega.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {quickActions.map((action) => (
            <Button
              key={action.href + action.label}
              asChild
              variant={action.primary ? "default" : "outline"}
              className={
                action.primary
                  ? "h-10 rounded-md px-4 text-sm font-semibold"
                  : "h-10 rounded-md border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-100"
              }
            >
              <Link href={action.href}>
                {action.primary && !action.label.startsWith("+") ? (
                  <Plus className="mr-1.5 h-4 w-4" />
                ) : null}
                {action.label}
              </Link>
            </Button>
          ))}
        </div>
      </header>

      {/* Tarjetas resumen operativas */}
      <section
        aria-label="Indicadores principales de planta"
        className={
          data.canViewCosts
            ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            : "grid gap-4 sm:grid-cols-3"
        }
      >
        <Card className="rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
            <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Tubos Terminados Disponibles
            </CardDescription>
            <Package className="text-primary size-4" />
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatDecimalQuantity(data.finishedAvailableTotal)}{" "}
              <span className="text-sm font-medium text-slate-500">Ud</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">
                Libre sin reservas (
                {formatInteger(data.finishedReferencesCount)} ref.)
              </span>
              {data.lowStockCount > 0 ? (
                <Link
                  href="/dashboard/inventario?estado=ALERTS"
                  className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline"
                >
                  <AlertTriangle className="size-3.5" />
                  {formatInteger(data.lowStockCount)} stock bajo
                </Link>
              ) : (
                <span className="font-medium text-emerald-700">
                  Sin stock bajo
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card
          className={
            pendingReceiptsTotal > 0
              ? "rounded-md border border-amber-300 bg-white py-4 shadow-none ring-0"
              : "rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0"
          }
        >
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
            <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Materia Prima en Almacén
            </CardDescription>
            <Scale className="text-primary size-4" />
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatDecimalQuantity(data.rawMaterialKgTotal)}{" "}
              <span className="text-sm font-medium text-slate-500">Kg</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={
                  pendingReceiptsTotal > 0
                    ? "font-medium text-amber-800"
                    : "text-slate-500"
                }
              >
                {pendingReceiptsTotal > 0
                  ? `${formatInteger(pendingReceiptsTotal)} pend. (${data.pendingLogisticsReceiptsCount} Log. / ${data.pendingAccountingReceiptsCount} Cont.)`
                  : "Sin recepciones pendientes"}
              </span>
              {canRoleAccessPath(user.role, "/dashboard/materia-prima") ? (
                <Link
                  href="/dashboard/materia-prima"
                  className="text-primary hover:text-primary-hover inline-flex items-center gap-1 font-medium"
                >
                  Revisar
                  <ArrowRight className="size-3" />
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
            <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Producción y Reservas
            </CardDescription>
            <Factory className="text-primary size-4" />
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {formatInteger(data.activeProductionOrdersCount)}
                </p>
                <p className="text-xs text-slate-500">
                  En máquina (
                  {formatInteger(data.scheduledProductionOrdersCount)} prog.)
                </p>
              </div>
              <div className="border-l border-slate-200 pl-3">
                <p className="text-2xl font-bold tracking-tight text-amber-800 tabular-nums">
                  {formatInteger(data.activeReservationsCount)}
                </p>
                <p className="flex items-center gap-1 text-xs text-slate-500">
                  <Lock className="size-3 text-amber-600" />
                  {formatDecimalQuantity(data.totalReservedUnits)} bloq.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {data.canViewCosts ? (
          <Card className="rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0">
            <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
              <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Valor Total del Inventario
              </CardDescription>
              <CircleDollarSign className="text-primary size-4" />
            </CardHeader>
            <CardContent className="px-4 pt-1">
              <p className="text-primary text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                {formatCop(data.totalValuationCop)}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Stock físico valorizado en COP (
                {formatInteger(data.movementsTodayCount)} mov. hoy)
              </p>
            </CardContent>
          </Card>
        ) : null}
      </section>

      {/* Dos bloques superiores: Alertas de Reposición + Pedidos con Fecha Compromiso */}
      <section className="grid gap-5 xl:grid-cols-12">
        <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0 xl:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Boxes className="size-4 text-amber-600" />
                Alertas de Reposición
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-slate-600">
                Materias primas (Kg) y tubos por debajo de su stock mínimo.
              </CardDescription>
            </div>
            <Link
              href="/dashboard/inventario?estado=ALERTS"
              className="text-primary hover:text-primary-hover shrink-0 text-xs font-medium"
            >
              Ver todas
            </Link>
          </CardHeader>

          <CardContent className="p-0">
            {data.alertItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                <CheckCircle2 className="size-6 text-emerald-600" />
                <p className="text-sm font-medium text-slate-800">
                  Sin alertas de reposición
                </p>
                <p className="text-xs text-slate-500">
                  Todos los ítems activos están por encima de su stock mínimo.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {data.alertItems.map((item) => {
                  const unitShort = UNIT_TYPE_SHORT[item.unitType];
                  const targetHref = canRoleAccessPath(
                    user.role,
                    item.actionHref
                  )
                    ? item.actionHref
                    : "/dashboard/inventario?estado=ALERTS";
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col justify-between gap-2.5 px-5 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {item.sku}
                          </span>
                          <StockStatusBadge
                            currentStock={item.currentStock}
                            minStock={item.minStock}
                            isCustomTube={item.isCustomTube}
                          />
                          <span className="text-[11px] text-slate-500">
                            {ITEM_TYPE_LABELS[item.itemType]}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-medium text-slate-900">
                          {item.name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.categoryName}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="text-right tabular-nums">
                          <p className="text-sm font-bold text-slate-900">
                            {formatDecimalQuantity(
                              item.currentStock,
                              item.unitType
                            )}{" "}
                            <span className="text-xs font-normal text-slate-500">
                              / mín.{" "}
                              {formatDecimalQuantity(
                                item.minStock,
                                item.unitType
                              )}{" "}
                              {unitShort}
                            </span>
                          </p>
                          <p className="text-[11px] text-amber-700">
                            Faltan{" "}
                            {formatDecimalQuantity(item.deficit, item.unitType)}{" "}
                            {unitShort}
                          </p>
                        </div>

                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 border-slate-300 px-2.5 text-xs font-semibold"
                        >
                          <Link href={targetHref}>{item.actionLabel}</Link>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0 xl:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <CalendarClock className="text-primary size-4" />
                Pedidos con Fecha Compromiso Próxima
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-slate-600">
                Ventas abiertas y reservas bloqueadas ordenadas por fecha de
                entrega.
              </CardDescription>
            </div>
            {canRoleAccessPath(user.role, "/dashboard/ventas") ? (
              <Link
                href="/dashboard/ventas"
                className="text-primary hover:text-primary-hover shrink-0 text-xs font-medium"
              >
                Ver ventas
              </Link>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {data.upcomingCommitments.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                <ShoppingCart className="size-6 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">
                  Sin fechas compromiso pendientes
                </p>
                <p className="text-xs text-slate-500">
                  Cuando ventas o reservas definan una fecha de entrega
                  aparecerán aquí por prioridad.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {data.upcomingCommitments.map((commitment) => {
                  const canVisit = canRoleAccessPath(
                    user.role,
                    commitment.href
                  );
                  return (
                    <li
                      key={commitment.id}
                      className="flex flex-col justify-between gap-2 px-5 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {commitment.code}
                          </span>
                          <Badge
                            variant="outline"
                            className={
                              commitment.kind === "RESERVA"
                                ? "border-amber-200 bg-amber-50 text-[11px] text-amber-900"
                                : "border-sky-200 bg-sky-50 text-[11px] text-sky-900"
                            }
                          >
                            {commitment.statusLabel}
                          </Badge>
                        </div>
                        <p className="mt-1 truncate text-sm font-medium text-slate-900">
                          {commitment.clientName}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {commitment.summaryLabel}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="text-right">
                          <p
                            className={
                              commitment.isOverdue
                                ? "text-xs font-semibold text-red-700"
                                : "text-xs font-semibold text-slate-900"
                            }
                          >
                            {formatShortDate(commitment.commitmentDateIso)}
                          </p>
                          <p
                            className={
                              commitment.isOverdue
                                ? "text-[11px] font-medium text-red-600"
                                : "text-[11px] text-slate-500"
                            }
                          >
                            {commitment.isOverdue ? "Vencida" : "Compromiso"}
                          </p>
                        </div>

                        {canVisit ? (
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-8 border-slate-300 px-2.5 text-xs"
                          >
                            <Link href={commitment.href}>Abrir</Link>
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Bloque inferior: Últimos 6 Movimientos en Planta (Kardex) */}
      <section aria-label="Últimos movimientos en planta">
        <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <CardTitle className="text-base font-semibold text-slate-900">
                Últimos 6 Movimientos en Planta (Kardex)
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-slate-600">
                Actividad auditable más reciente en almacén, extrusión y
                despachos ({formatInteger(data.movementsTodayCount)} hoy).
              </CardDescription>
            </div>
            {canOpenKardex ? (
              <Link
                href="/dashboard/kardex"
                className="text-primary hover:text-primary-hover shrink-0 text-xs font-medium"
              >
                Abrir Kardex completo
              </Link>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {data.recentMovements.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                Aún no hay movimientos registrados en el Kardex.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 hover:bg-slate-50">
                      <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                        Fecha / Bodega
                      </TableHead>
                      <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                        Tipo
                      </TableHead>
                      <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                        Ítem
                      </TableHead>
                      <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                        Documento / Lote
                      </TableHead>
                      <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                        Cantidad
                      </TableHead>
                      <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                        Cambio de Saldo
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recentMovements.map((movement) => {
                      const delta = getMovementDeltaStyle(
                        movement.type,
                        movement.previousStock,
                        movement.newStock
                      );
                      const unitShort = UNIT_TYPE_SHORT[movement.itemUnitType];

                      return (
                        <TableRow
                          key={movement.id}
                          className="border-slate-200 hover:bg-slate-50/80"
                        >
                          <TableCell className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                            <p>
                              {formatColombiaDateTime(movement.createdAtIso)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {movement.locationName} · {movement.userName}
                            </p>
                          </TableCell>
                          <TableCell className="px-4 py-3">
                            <MovementTypeBadge type={movement.type} />
                          </TableCell>
                          <TableCell className="max-w-60 px-4 py-3 whitespace-normal">
                            <p className="font-mono text-xs font-semibold text-slate-900">
                              {movement.itemSku}
                            </p>
                            <p className="truncate text-xs text-slate-600">
                              {movement.itemName}
                            </p>
                          </TableCell>
                          <TableCell className="px-4 py-3 text-xs">
                            {movement.referenceDoc ? (
                              <p className="font-mono font-medium text-slate-800">
                                {movement.referenceDoc}
                              </p>
                            ) : (
                              <p className="text-slate-400">—</p>
                            )}
                            {movement.lotBarcode ? (
                              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                {movement.lotBarcode}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell
                            className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${delta.className}`}
                          >
                            {delta.prefix}
                            {formatDecimalQuantity(
                              movement.quantity,
                              movement.itemUnitType
                            )}{" "}
                            <span className="font-sans text-[11px] font-normal text-slate-500">
                              {unitShort}
                            </span>
                          </TableCell>
                          <TableCell className="px-4 py-3 text-right text-xs tabular-nums">
                            <span className="text-slate-500">
                              {formatDecimalQuantity(
                                movement.previousStock,
                                movement.itemUnitType
                              )}
                            </span>
                            <span className="mx-1 text-slate-400">→</span>
                            <span className="font-semibold text-slate-900">
                              {formatDecimalQuantity(
                                movement.newStock,
                                movement.itemUnitType
                              )}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

export default function DashboardPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando panel general de planta Tubexcol...
        </div>
      }
    >
      <DashboardOperationalContent />
    </Suspense>
  );
}
