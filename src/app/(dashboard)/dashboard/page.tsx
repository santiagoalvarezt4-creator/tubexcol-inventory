import { Suspense, type ReactElement } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  Package,
} from "lucide-react";
import { StockStatusBadge } from "@/components/inventory/stock-status-badge";
import { MovementTypeBadge } from "@/components/kardex/movement-type-badge";
import { RegisterMovementDialog } from "@/components/kardex/register-movement-dialog";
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
import { MovementType } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/session";
import { formatColombiaDateTime, formatCop, formatInteger } from "@/lib/format";
import { UNIT_TYPE_LABELS } from "@/lib/inventory/constants";
import { getDashboardPageData } from "@/lib/queries/dashboard.queries";

async function DashboardOperationalContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const data = await getDashboardPageData(user.role);
  const canRegisterMovement = data.quickActionOptions !== null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Panel General de Bodega
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Hola,{" "}
            <span className="font-medium text-slate-900">{user.name}</span>.
            Consulta existencias, alertas de reposición y movimientos de planta
            al instante.
          </p>
        </div>

        {canRegisterMovement && data.quickActionOptions ? (
          <div className="flex flex-wrap items-center gap-3">
            <RegisterMovementDialog
              products={data.quickActionOptions.products}
              locations={data.quickActionOptions.locations}
              thirdParties={data.quickActionOptions.thirdParties}
              defaultType={MovementType.ENTRADA}
              triggerLabel="Registrar Entrada"
              triggerIcon="plus"
              triggerVariant="default"
              triggerClassName="h-11 rounded-md px-5 text-sm font-semibold"
            />

            <RegisterMovementDialog
              products={data.quickActionOptions.products}
              locations={data.quickActionOptions.locations}
              thirdParties={data.quickActionOptions.thirdParties}
              defaultType={MovementType.SALIDA}
              triggerLabel="Registrar Salida"
              triggerIcon="minus"
              triggerVariant="outline"
              triggerClassName="h-11 rounded-md border-slate-300 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            />
          </div>
        ) : null}
      </header>

      <section
        aria-label="Indicadores principales de inventario"
        className={
          data.canViewCosts
            ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            : "grid gap-4 sm:grid-cols-3"
        }
      >
        <Card className="rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
            <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Referencias activas
            </CardDescription>
            <Package className="text-primary size-4" />
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatInteger(data.totalActiveProducts)}
            </p>
            <Link
              href="/dashboard/inventario"
              className="text-primary hover:text-primary-hover mt-2 inline-flex items-center gap-1 text-xs font-medium"
            >
              Ver catálogo completo
              <ArrowRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>

        <Card
          className={
            data.lowStockCount > 0
              ? "rounded-md border border-amber-300 bg-white py-4 shadow-none ring-0"
              : "rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0"
          }
        >
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
            <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Productos con stock bajo
            </CardDescription>
            <AlertTriangle
              className={
                data.lowStockCount > 0
                  ? "size-4 text-amber-600"
                  : "size-4 text-slate-400"
              }
            />
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <div className="flex items-baseline gap-2">
              <p
                className={
                  data.lowStockCount > 0
                    ? "text-3xl font-bold tracking-tight text-amber-700 tabular-nums"
                    : "text-3xl font-bold tracking-tight text-slate-900 tabular-nums"
                }
              >
                {formatInteger(data.lowStockCount)}
              </p>
              {data.outOfStockCount > 0 ? (
                <span className="text-xs font-semibold text-red-700">
                  ({formatInteger(data.outOfStockCount)} agotados)
                </span>
              ) : null}
            </div>
            <Link
              href="/dashboard/inventario?estado=ALERTS"
              className="text-primary hover:text-primary-hover mt-2 inline-flex items-center gap-1 text-xs font-medium"
            >
              Ver productos por reponer
              <ArrowRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>

        <Card className="rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
            <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Movimientos hoy
            </CardDescription>
            <ArrowLeftRight className="text-primary size-4" />
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatInteger(data.movementsTodayCount)}
            </p>
            <Link
              href="/dashboard/kardex"
              className="text-primary hover:text-primary-hover mt-2 inline-flex items-center gap-1 text-xs font-medium"
            >
              Abrir historial Kardex
              <ArrowRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>

        {data.canViewCosts ? (
          <Card className="rounded-md border border-slate-200 bg-white py-4 shadow-none ring-0">
            <CardHeader className="flex flex-row items-center justify-between px-4 pb-1">
              <CardDescription className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Valor total del inventario
              </CardDescription>
              <CircleDollarSign className="text-primary size-4" />
            </CardHeader>
            <CardContent className="px-4 pt-1">
              <p className="text-primary text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                {formatCop(data.totalValuationCop)}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Valorización en pesos colombianos (COP)
              </p>
            </CardContent>
          </Card>
        ) : null}
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0 xl:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <CardTitle className="text-base font-semibold text-slate-900">
                Alertas de Reposición
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-slate-600">
                Tubería y accesorios por debajo del stock mínimo o agotados.
              </CardDescription>
            </div>
            <Link
              href="/dashboard/inventario?estado=ALERTS"
              className="text-primary hover:text-primary-hover shrink-0 text-xs font-medium"
            >
              Ver todos
            </Link>
          </CardHeader>

          <CardContent className="p-0">
            {data.alertProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                <CheckCircle2 className="size-6 text-emerald-600" />
                <p className="text-sm font-medium text-slate-800">
                  Sin alertas de reposición
                </p>
                <p className="text-xs text-slate-500">
                  Todas las referencias tienen existencias por encima de su
                  stock mínimo.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {data.alertProducts.map((product) => (
                  <li
                    key={product.id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {product.sku}
                        </span>
                        <StockStatusBadge
                          currentStock={product.currentStock}
                          minStock={product.minStock}
                        />
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-slate-900">
                        {product.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {product.categoryName} ·{" "}
                        {UNIT_TYPE_LABELS[product.unitType]}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <div className="text-right tabular-nums">
                        <p className="text-sm font-bold text-slate-900">
                          {formatInteger(product.currentStock)}{" "}
                          <span className="text-xs font-normal text-slate-500">
                            / mín. {formatInteger(product.minStock)}
                          </span>
                        </p>
                        <p className="text-[11px] text-amber-700">
                          Faltan{" "}
                          {formatInteger(
                            Math.max(0, product.minStock - product.currentStock)
                          )}{" "}
                          para mínimo
                        </p>
                      </div>

                      {canRegisterMovement && data.quickActionOptions ? (
                        <RegisterMovementDialog
                          products={data.quickActionOptions.products}
                          locations={data.quickActionOptions.locations}
                          thirdParties={data.quickActionOptions.thirdParties}
                          defaultProductId={product.id}
                          defaultType={MovementType.ENTRADA}
                          triggerLabel="Reponer"
                          triggerIcon="plus"
                          triggerVariant="outline"
                          triggerClassName="h-8 px-2.5 text-xs font-semibold"
                        />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0 xl:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <CardTitle className="text-base font-semibold text-slate-900">
                Últimos 5 Movimientos en Planta
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-slate-600">
                Actividad más reciente registrada en el Kardex de bodega.
              </CardDescription>
            </div>
            <Link
              href="/dashboard/kardex"
              className="text-primary hover:text-primary-hover shrink-0 text-xs font-medium"
            >
              Ver Kardex
            </Link>
          </CardHeader>

          <CardContent className="p-0">
            {data.recentMovements.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                Aún no hay movimientos registrados en el Kardex.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 hover:bg-slate-50">
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Fecha
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Tipo
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Producto
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Cant.
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Saldo
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentMovements.map((movement) => {
                    const isIncrease =
                      movement.newStock - movement.previousStock >= 0;
                    const signedQty = isIncrease
                      ? `+${formatInteger(movement.quantity)}`
                      : `-${formatInteger(movement.quantity)}`;

                    return (
                      <TableRow
                        key={movement.id}
                        className="border-slate-200 hover:bg-slate-50/80"
                      >
                        <TableCell className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                          <p>{formatColombiaDateTime(movement.createdAtIso)}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {movement.locationName}
                          </p>
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <MovementTypeBadge type={movement.type} />
                        </TableCell>
                        <TableCell className="max-w-52 px-4 py-3 whitespace-normal">
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {movement.productSku}
                          </p>
                          <p className="truncate text-xs text-slate-600">
                            {movement.productName}
                          </p>
                        </TableCell>
                        <TableCell
                          className={
                            isIncrease
                              ? "px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums"
                              : "px-4 py-3 text-right font-mono text-xs font-semibold text-red-700 tabular-nums"
                          }
                        >
                          {signedQty}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right text-xs tabular-nums">
                          <span className="text-slate-500">
                            {formatInteger(movement.previousStock)}
                          </span>
                          <span className="mx-1 text-slate-400">→</span>
                          <span className="font-semibold text-slate-900">
                            {formatInteger(movement.newStock)}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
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
          Cargando panel operativo de bodega...
        </div>
      }
    >
      <DashboardOperationalContent />
    </Suspense>
  );
}
