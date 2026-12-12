"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Loader2,
  PackageCheck,
  ReceiptText,
  RotateCcw,
  ScanBarcode,
  Search,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { advanceSaleStatusAction } from "@/actions/sales.actions";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { CreateSaleDialog } from "@/components/sales/create-sale-dialog";
import {
  RegisterReturnDialog,
  type ReturnableSaleTarget,
} from "@/components/sales/register-return-dialog";
import { SaleStatusBadge } from "@/components/sales/sale-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SaleOrderStatus } from "@/generated/prisma/enums";
import { compareDecimalStrings } from "@/lib/decimal-string";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
} from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  SaleOrderWithoutPricesRow,
  SaleOrderWithPricesRow,
  SalesPageData,
} from "@/lib/queries/commercial.queries";

export type SalesTabKey =
  | "ALL"
  | "PENDIENTE_PRODUCCION"
  | "LISTO_ALMACEN"
  | "EN_TRANSPORTE"
  | "ENTREGADO"
  | "RETURNS";

export interface SalesPanelProps {
  readonly data: SalesPageData;
  readonly canCreateSale: boolean;
  readonly canAdvanceStatus: boolean;
  readonly canRegisterReturn: boolean;
}

type AnySaleOrderRow = SaleOrderWithPricesRow | SaleOrderWithoutPricesRow;

interface NextStepConfig {
  readonly nextStatus:
    | typeof SaleOrderStatus.LISTO_ALMACEN
    | typeof SaleOrderStatus.EN_TRANSPORTE
    | typeof SaleOrderStatus.ENTREGADO;
  readonly label: string;
}

function getNextStepForStatus(status: SaleOrderStatus): NextStepConfig | null {
  switch (status) {
    case SaleOrderStatus.PENDIENTE_PRODUCCION:
      return {
        nextStatus: SaleOrderStatus.LISTO_ALMACEN,
        label: "Alistar en Almacén",
      };
    case SaleOrderStatus.LISTO_ALMACEN:
      return {
        nextStatus: SaleOrderStatus.EN_TRANSPORTE,
        label: "Despachar a Transporte",
      };
    case SaleOrderStatus.EN_TRANSPORTE:
      return {
        nextStatus: SaleOrderStatus.ENTREGADO,
        label: "Confirmar Entrega",
      };
    default:
      return null;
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

function hasOrderTotal(
  order: AnySaleOrderRow
): order is SaleOrderWithPricesRow {
  return "orderTotalCop" in order;
}

export function SalesPanel({
  data,
  canCreateSale,
  canAdvanceStatus,
  canRegisterReturn,
}: SalesPanelProps): ReactElement {
  const router = useRouter();
  const [saleCodeLookup, setSaleCodeLookup] = useState("");
  const [activeTab, setActiveTab] = useState<SalesTabKey>("ALL");
  const [tableSearch, setTableSearch] = useState("");
  const [returnTarget, setReturnTarget] = useState<ReturnableSaleTarget | null>(
    null
  );
  const [advancingOrderId, setAdvancingOrderId] = useState<string | null>(null);
  const [isAdvancing, startAdvanceTransition] = useTransition();

  const orders: readonly AnySaleOrderRow[] = data.orders;

  // Búsqueda instantánea por Código de Venta (VTA-...) para devoluciones rápidas
  const lookupNormalized = saleCodeLookup.trim().toUpperCase();
  const lookupMatches = useMemo(() => {
    if (lookupNormalized.length < 3) {
      return [];
    }
    const exact = orders.find(
      (order) => order.saleCode.toUpperCase() === lookupNormalized
    );
    if (exact) {
      return [exact];
    }
    return orders
      .filter((order) =>
        order.saleCode.toUpperCase().includes(lookupNormalized)
      )
      .slice(0, 3);
  }, [orders, lookupNormalized]);

  const filteredOrders = useMemo(() => {
    const query = tableSearch.trim().toLowerCase();
    return orders.filter((order) => {
      if (activeTab === "RETURNS") {
        if (
          order.status !== SaleOrderStatus.DEVOLUCION_PARCIAL &&
          order.status !== SaleOrderStatus.DEVOLUCION_TOTAL
        ) {
          return false;
        }
      } else if (activeTab !== "ALL" && order.status !== activeTab) {
        return false;
      }

      if (!query) {
        return true;
      }
      const matchesCode = order.saleCode.toLowerCase().includes(query);
      const matchesClient =
        order.client.name.toLowerCase().includes(query) ||
        (order.client.documentNit?.toLowerCase().includes(query) ?? false);
      const matchesItem = order.items.some(
        (line) =>
          line.sku.toLowerCase().includes(query) ||
          line.name.toLowerCase().includes(query)
      );
      return matchesCode || matchesClient || matchesItem;
    });
  }, [orders, activeTab, tableSearch]);

  function handleAdvanceStatus(
    order: AnySaleOrderRow,
    nextStep: NextStepConfig
  ): void {
    setAdvancingOrderId(order.id);
    startAdvanceTransition(async () => {
      const result = await advanceSaleStatusAction({
        saleOrderId: order.id,
        nextStatus: nextStep.nextStatus,
      });

      setAdvancingOrderId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
  }

  const tabs: readonly {
    readonly key: SalesTabKey;
    readonly label: string;
    readonly count: number;
  }[] = [
    { key: "ALL", label: "Todas", count: data.summary.totalOrders },
    {
      key: "PENDIENTE_PRODUCCION",
      label: "Pendiente Producción",
      count: data.summary.pendingProductionCount,
    },
    {
      key: "LISTO_ALMACEN",
      label: "Listo en Almacén",
      count: data.summary.readyWarehouseCount,
    },
    {
      key: "EN_TRANSPORTE",
      label: "En Transporte",
      count: data.summary.inTransitCount,
    },
    {
      key: "ENTREGADO",
      label: "Entregado",
      count: data.summary.deliveredCount,
    },
    {
      key: "RETURNS",
      label: "Con Devolución",
      count: data.summary.withReturnsCount,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Ventas, Despachos y Devoluciones
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Control de órdenes de venta con código único{" "}
            <span className="font-mono text-xs font-semibold text-slate-700">
              VTA-AAAA-NNNN
            </span>
            , fechas compromiso de entrega y trazabilidad de devoluciones.
          </p>
        </div>

        {canCreateSale ? (
          <CreateSaleDialog
            clients={data.clients}
            items={data.sellableItems}
            canViewPrices={data.canViewPrices}
          />
        ) : null}
      </div>

      <GuideHint text="Ejemplo: Si vendes 2.000 tubos y hay 120 en bodega, se alistan los 120 por FIFO y se crea automáticamente una OP por los 1.880 faltantes." />

      {/* Buscador destacado por Código de Venta (VTA-...) para devoluciones rápidas */}
      <Card className="border-primary/30 bg-white shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-slate-900">
            <ScanBarcode className="text-primary h-4 w-4" />
            Buscador Rápido por Código de Venta (Devoluciones y Seguimiento)
          </CardTitle>
          <CardDescription>
            Cuando un cliente regrese mercancía, digita o escanea el código de
            venta (ej. <span className="font-mono">VTA-2026-0001</span>) para
            registrar la devolución ligada al pedido original.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative max-w-xl">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Escribe o escanea código VTA-2026-0001..."
              value={saleCodeLookup}
              onChange={(e) => setSaleCodeLookup(e.target.value)}
              className="h-10 pr-9 pl-9 font-mono text-sm uppercase"
              aria-label="Buscar orden de venta por código VTA"
            />
            {saleCodeLookup.length > 0 ? (
              <button
                type="button"
                onClick={() => setSaleCodeLookup("")}
                aria-label="Limpiar búsqueda de código de venta"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {lookupNormalized.length >= 3 ? (
            lookupMatches.length === 0 ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                No se encontró ninguna venta que coincida con{" "}
                <span className="font-mono font-semibold text-slate-900">
                  {lookupNormalized}
                </span>
                .
              </div>
            ) : (
              <div className="space-y-2.5">
                {lookupMatches.map((match) => (
                  <div
                    key={match.id}
                    className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">
                          {match.saleCode}
                        </span>
                        <SaleStatusBadge status={match.status} />
                        <span className="text-xs text-slate-500">
                          · {match.client.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        {match.items.map((line) => (
                          <div key={line.id}>
                            <span className="tabular-nums">
                              <span className="font-mono text-slate-500">
                                {line.sku}
                              </span>{" "}
                              ×{" "}
                              <strong>
                                {formatDecimalQuantity(
                                  line.quantitySold,
                                  line.unitType
                                )}
                              </strong>{" "}
                              {UNIT_TYPE_SHORT[line.unitType]}
                              {compareDecimalStrings(
                                line.quantityReturned,
                                "0",
                                3
                              ) > 0 ? (
                                <span className="ml-1 text-orange-700">
                                  (Devuelto:{" "}
                                  {formatDecimalQuantity(
                                    line.quantityReturned,
                                    line.unitType
                                  )}
                                  )
                                </span>
                              ) : null}
                            </span>
                            {line.fulfillmentSplitLabel ? (
                              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                {line.fulfillmentSplitLabel}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {canRegisterReturn && match.hasReturnableItems ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          className="gap-1.5"
                          onClick={() => setReturnTarget(match)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Registrar Devolución
                        </Button>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-slate-300 bg-white text-slate-600"
                        >
                          {match.status === SaleOrderStatus.DEVOLUCION_TOTAL
                            ? "Devuelta en su totalidad"
                            : match.status ===
                                SaleOrderStatus.PENDIENTE_PRODUCCION
                              ? "Aún en producción"
                              : "Sin acción de devolución"}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </CardContent>
      </Card>

      {/* Resumen operativo compacto */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              Listos en Almacén
            </CardTitle>
            <PackageCheck className="h-4 w-4 text-sky-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {data.summary.readyWarehouseCount}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              En Transporte
            </CardTitle>
            <Truck className="h-4 w-4 text-indigo-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {data.summary.inTransitCount}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              Entregados
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {data.summary.deliveredCount}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              Con Devolución
            </CardTitle>
            <RotateCcw className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {data.summary.withReturnsCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pestañas e Historial de Ventas */}
      <Card className="border-slate-200 shadow-none">
        <CardHeader className="border-b border-slate-200 pb-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div
              role="tablist"
              aria-label="Filtrar ventas por estado"
              className="flex flex-wrap gap-1.5"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                        isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full xl:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                placeholder="Filtrar por cliente, SKU o VTA-..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="pl-8"
                aria-label="Filtrar tabla de ventas"
              />
            </div>
          </div>
          <CardDescription className="sr-only">
            Historial de órdenes de venta y despachos
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {filteredOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <ReceiptText className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No hay órdenes de venta en esta vista
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Selecciona otra pestaña o registra una nueva venta.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                    <TableHead className="w-40">Código / Fecha</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Detalle de Productos</TableHead>
                    {data.canViewPrices ? (
                      <TableHead className="text-right">Total (COP)</TableHead>
                    ) : null}
                    <TableHead>Fecha Compromiso</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.map((order) => {
                    const nextStep = getNextStepForStatus(order.status);
                    const isRowAdvancing =
                      isAdvancing && advancingOrderId === order.id;

                    return (
                      <TableRow key={order.id}>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {order.saleCode}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {formatColombiaDateTime(order.createdAtIso)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Por: {order.createdBy.name}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="font-medium text-slate-900">
                            {order.client.name}
                          </div>
                          {order.client.documentNit ? (
                            <div className="text-xs text-slate-500">
                              NIT {order.client.documentNit}
                            </div>
                          ) : null}
                          {order.notes ? (
                            <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                              {order.notes}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell>
                          <ul className="space-y-1 text-xs">
                            {order.items.map((line) => {
                              const hasReturns =
                                compareDecimalStrings(
                                  line.quantityReturned,
                                  "0",
                                  3
                                ) > 0;
                              return (
                                <li key={line.id} className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-[11px] text-slate-500">
                                      {line.sku}
                                    </span>
                                    <span className="text-slate-800">
                                      {line.name}
                                    </span>
                                    <span className="font-semibold text-slate-900 tabular-nums">
                                      ×{" "}
                                      {formatDecimalQuantity(
                                        line.quantitySold,
                                        line.unitType
                                      )}{" "}
                                      {UNIT_TYPE_SHORT[line.unitType]}
                                    </span>
                                    {hasReturns ? (
                                      <Badge
                                        variant="outline"
                                        className="border-orange-200 bg-orange-50 px-1.5 py-0 text-[10px] text-orange-800"
                                      >
                                        Dev:{" "}
                                        {formatDecimalQuantity(
                                          line.quantityReturned,
                                          line.unitType
                                        )}
                                      </Badge>
                                    ) : null}
                                  </div>
                                  {line.fulfillmentSplitLabel ? (
                                    <p className="text-xs text-slate-600 tabular-nums">
                                      {line.fulfillmentSplitLabel}
                                    </p>
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        </TableCell>

                        {data.canViewPrices && hasOrderTotal(order) ? (
                          <TableCell className="text-right font-semibold text-slate-900 tabular-nums">
                            {formatCop(order.orderTotalCop)}
                          </TableCell>
                        ) : null}

                        <TableCell>
                          {order.commitmentDateIso ? (
                            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                              <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                              {formatShortDate(order.commitmentDateIso)}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Sin fecha
                            </span>
                          )}
                        </TableCell>

                        <TableCell>
                          <SaleStatusBadge status={order.status} />
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            {canAdvanceStatus && nextStep ? (
                              <Button
                                type="button"
                                size="sm"
                                className="gap-1.5"
                                disabled={isRowAdvancing}
                                onClick={() =>
                                  handleAdvanceStatus(order, nextStep)
                                }
                              >
                                {isRowAdvancing ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <ArrowRight className="h-3.5 w-3.5" />
                                )}
                                {nextStep.label}
                              </Button>
                            ) : null}

                            {canRegisterReturn && order.hasReturnableItems ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-100"
                                onClick={() => setReturnTarget(order)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Devolución
                              </Button>
                            ) : null}
                          </div>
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

      <RegisterReturnDialog
        saleOrder={returnTarget}
        locations={data.locations}
        onClose={() => setReturnTarget(null)}
      />
    </div>
  );
}
