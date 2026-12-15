"use client";

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Copy,
  Factory,
  Loader2,
  Play,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { startProductionOrderAction } from "@/actions/production.actions";
import { BarcodeLabelDialog } from "@/components/brand/barcode-label-dialog";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { CompleteOrderDialog } from "@/components/production/complete-order-dialog";
import { CreateOrderDialog } from "@/components/production/create-order-dialog";
import { MachineStatusCards } from "@/components/production/machine-status-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ProductionOrderStatus, UnitType } from "@/generated/prisma/enums";
import {
  formatColombiaDateTime,
  formatColombiaShortDateTime,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import { LOT_STATUS_LABELS, UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  ProductionOrderRowView,
  ProductionPageData,
} from "@/lib/queries/production.queries";
import { cn } from "@/lib/utils";

type StatusTab = "ALL" | "EN_PROCESO" | "PROGRAMADA" | "FINALIZADA";

const ORDER_STATUS_BADGE: Readonly<
  Record<
    ProductionOrderStatus,
    { readonly label: string; readonly className: string }
  >
> = {
  [ProductionOrderStatus.EN_PROCESO]: {
    label: "En Curso",
    className:
      "border-primary bg-primary text-primary-foreground rounded-md px-2 py-0.5 text-[11px] font-semibold",
  },
  [ProductionOrderStatus.PROGRAMADA]: {
    label: "Programada",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 rounded-md px-2 py-0.5 text-[11px] font-semibold",
  },
  [ProductionOrderStatus.FINALIZADA]: {
    label: "Finalizada",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-2 py-0.5 text-[11px] font-semibold",
  },
  [ProductionOrderStatus.CANCELADA]: {
    label: "Cancelada",
    className:
      "border-slate-300 bg-slate-100 text-slate-600 rounded-md px-2 py-0.5 text-[11px] font-semibold",
  },
};

export interface ProductionPanelProps {
  readonly data: ProductionPageData;
  readonly canCreateOrder: boolean;
  readonly canReportShift: boolean;
}

export function ProductionPanel({
  data,
  canCreateOrder,
  canReportShift,
}: ProductionPanelProps): ReactElement {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<StatusTab>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [startingOrderId, setStartingOrderId] = useState<string | null>(null);
  const [isStarting, startTransition] = useTransition();
  const [nowMs, setNowMs] = useState<number>(() =>
    new Date(data.serverNowIso).getTime()
  );

  useEffect(() => {
    const syncTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      window.clearInterval(syncTimer);
    };
  }, []);

  const busyMachineIds = useMemo(
    () =>
      new Set(
        data.machines
          .filter((machine) => machine.activeOrder !== null)
          .map((machine) => machine.id)
      ),
    [data.machines]
  );

  const counts = useMemo(() => {
    let inProgress = 0;
    let scheduled = 0;
    let finished = 0;

    for (const order of data.orders) {
      if (order.status === ProductionOrderStatus.EN_PROCESO) {
        inProgress += 1;
      } else if (order.status === ProductionOrderStatus.PROGRAMADA) {
        scheduled += 1;
      } else if (order.status === ProductionOrderStatus.FINALIZADA) {
        finished += 1;
      }
    }

    return {
      all: data.orders.length,
      inProgress,
      scheduled,
      finished,
    };
  }, [data.orders]);

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return data.orders.filter((order) => {
      if (activeTab !== "ALL" && order.status !== activeTab) {
        return false;
      }

      if (query.length > 0) {
        const matchesCode = order.orderCode.toLowerCase().includes(query);
        const matchesItem =
          order.item.sku.toLowerCase().includes(query) ||
          order.item.name.toLowerCase().includes(query);
        const matchesMachine = order.machine.code.toLowerCase().includes(query);
        const matchesLot = order.lots.some((lot) =>
          lot.lotBarcode.toLowerCase().includes(query)
        );
        if (!matchesCode && !matchesItem && !matchesMachine && !matchesLot) {
          return false;
        }
      }

      return true;
    });
  }, [data.orders, activeTab, searchQuery]);

  function handleStartOrder(order: ProductionOrderRowView): void {
    setStartingOrderId(order.id);
    startTransition(async () => {
      const result = await startProductionOrderAction({ orderId: order.id });
      setStartingOrderId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
  }

  async function handleCopyBarcode(barcode: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(barcode);
      toast.success(`Código de barras ${barcode} copiado.`);
    } catch {
      toast.error("No fue posible copiar el código al portapapeles.");
    }
  }

  const tabs: readonly {
    readonly key: StatusTab;
    readonly label: string;
    readonly count: number;
  }[] = [
      { key: "ALL", label: "Todas", count: counts.all },
      { key: "EN_PROCESO", label: "En Curso", count: counts.inProgress },
      { key: "PROGRAMADA", label: "Programadas", count: counts.scheduled },
      { key: "FINALIZADA", label: "Finalizadas", count: counts.finished },
    ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Producción y Máquinas Extrusoras
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Control de corridas por línea de extrusión, consumo automático de
            recetas, registro de Scrap y lotes con código de barras.
          </p>
        </div>

        {canCreateOrder ? (
          <CreateOrderDialog
            formulatedItems={data.formulatedItems}
            machines={data.machines}
          />
        ) : null}
      </header>

      <GuideHint text="Ejemplo: Inicia una orden OP en una extrusora disponible para generar su lote con código de barras; al cerrar turno reporta tubos buenos y Kg de Scrap." />

      <MachineStatusCards machines={data.machines} referenceNowMs={nowMs} />

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filtrar órdenes por estado"
            className="flex flex-wrap items-center gap-1.5"
          >
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-sm px-1.5 py-0.5 text-[10px] tabular-nums",
                      isSelected
                        ? "text-primary-foreground bg-white/20"
                        : "bg-slate-200 text-slate-700"
                    )}
                  >
                    {formatInteger(tab.count)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Buscar OP, SKU, máquina o lote..."
              aria-label="Buscar órdenes de producción"
              className="h-9 bg-white pl-8"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Orden OP / Estado
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Tubo y Receta
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Máquina
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Planeado / Real
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Scrap (Kg)
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Compromiso
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Lote / Código Barras
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Acción
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {filteredOrders.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-12 text-center text-slate-500"
                >
                  <div className="flex flex-col items-center gap-2">
                    <Factory className="size-6 text-slate-400" />
                    <p className="text-sm font-medium text-slate-700">
                      No hay órdenes de producción en esta vista.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredOrders.map((order) => {
                const statusBadge = ORDER_STATUS_BADGE[order.status];
                const machineBusy = busyMachineIds.has(order.machine.id);
                const isThisStarting =
                  isStarting && startingOrderId === order.id;
                const isActiveSlaOrder =
                  order.status === ProductionOrderStatus.EN_PROCESO ||
                  order.status === ProductionOrderStatus.PROGRAMADA;
                const isCommitmentOverdue =
                  isActiveSlaOrder &&
                  order.commitmentDateIso !== null &&
                  new Date(order.commitmentDateIso).getTime() < nowMs;

                return (
                  <TableRow
                    key={order.id}
                    className="border-slate-200 hover:bg-slate-50/80"
                  >
                    <TableCell className="px-4 py-3.5 align-top">
                      <p className="font-mono text-xs font-bold text-slate-900">
                        {order.orderCode}
                      </p>
                      <div className="mt-1">
                        <Badge
                          variant="outline"
                          className={statusBadge.className}
                        >
                          {statusBadge.label}
                        </Badge>
                      </div>
                    </TableCell>

                    <TableCell className="max-w-xs px-4 py-3.5 align-top whitespace-normal">
                      <p className="text-sm font-medium text-slate-900">
                        {order.item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        <span className="font-mono text-[11px] text-slate-500">
                          {order.item.sku}
                        </span>{" "}
                        · Receta{" "}
                        <span className="font-mono font-medium text-slate-800">
                          {order.recipe.code}
                        </span>
                      </p>
                    </TableCell>

                    <TableCell className="px-4 py-3.5 align-top">
                      <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                        {order.machine.code}
                      </span>
                    </TableCell>

                    <TableCell className="px-4 py-3.5 text-right align-top text-xs tabular-nums">
                      <p className="font-semibold text-slate-900">
                        {formatDecimalQuantity(
                          order.producedQuantity,
                          order.item.unitType
                        )}{" "}
                        <span className="font-normal text-slate-500">
                          /{" "}
                          {formatDecimalQuantity(
                            order.targetQuantity,
                            order.item.unitType
                          )}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Real / Meta
                      </p>
                    </TableCell>

                    <TableCell className="px-4 py-3.5 text-right align-top font-mono text-xs font-medium text-slate-800 tabular-nums">
                      {formatDecimalQuantity(
                        order.scrapQuantityKg,
                        UnitType.KG
                      )}{" "}
                      Kg
                    </TableCell>

                    <TableCell className="px-4 py-3.5 align-top text-xs text-slate-600 tabular-nums">
                      {!order.commitmentDateIso ? (
                        "—"
                      ) : isCommitmentOverdue ? (
                        <Badge
                          variant="outline"
                          className="inline-flex items-center gap-1 rounded-md border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-red-700 tabular-nums"
                        >
                          <AlertTriangle className="size-3 shrink-0 text-red-600" />
                          Atrasada · venció{" "}
                          {formatColombiaShortDateTime(order.commitmentDateIso)}
                        </Badge>
                      ) : (
                        formatColombiaDateTime(order.commitmentDateIso)
                      )}
                    </TableCell>

                    <TableCell className="px-4 py-3.5 align-top">
                      {order.primaryLotBarcode ? (
                        (() => {
                          const primaryLot =
                            order.lots.find(
                              (lot) =>
                                lot.lotBarcode === order.primaryLotBarcode
                            ) ?? order.lots[0];
                          const qtyToPrint =
                            primaryLot?.quantity ??
                            (order.status === ProductionOrderStatus.FINALIZADA
                              ? order.producedQuantity
                              : order.targetQuantity);
                          return (
                            <div className="flex flex-col items-start gap-1.5">
                              <div className="flex items-center gap-1">
                                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-800">
                                  <Barcode className="text-primary size-3" />
                                  {order.primaryLotBarcode}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => {
                                    if (order.primaryLotBarcode) {
                                      void handleCopyBarcode(
                                        order.primaryLotBarcode
                                      );
                                    }
                                  }}
                                  aria-label={`Copiar código ${order.primaryLotBarcode}`}
                                  className="cursor-pointer text-slate-500 hover:text-slate-900"
                                >
                                  <Copy className="size-3.5" />
                                </Button>
                              </div>
                              <BarcodeLabelDialog
                                triggerLabel="Etiqueta / Barras"
                                triggerSize="xs"
                                label={{
                                  barcodeValue: order.primaryLotBarcode,
                                  title: order.item.name,
                                  sku: order.item.sku,
                                  quantityLabel: `${formatDecimalQuantity(qtyToPrint, order.item.unitType)} ${UNIT_TYPE_SHORT[order.item.unitType]}`,
                                  statusLabel: primaryLot
                                    ? LOT_STATUS_LABELS[primaryLot.status]
                                    : statusBadge.label,
                                  locationLabel:
                                    primaryLot?.locationName ??
                                    `Máquina ${order.machine.code}`,
                                  referenceLabel: `${order.orderCode} (${order.machine.code})`,
                                  dateIso: order.createdAtIso,
                                }}
                              />
                            </div>
                          );
                        })()
                      ) : (
                        <span className="text-xs text-slate-400">
                          Se genera al iniciar
                        </span>
                      )}
                    </TableCell>

                    <TableCell className="px-4 py-3.5 text-right align-top">
                      {order.status === ProductionOrderStatus.PROGRAMADA &&
                        canReportShift ? (
                        <div className="flex flex-col items-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isStarting || machineBusy}
                            onClick={() => handleStartOrder(order)}
                            className="border-primary/40 text-primary hover:bg-accent h-8 cursor-pointer rounded-md bg-white px-3 text-xs font-semibold"
                          >
                            {isThisStarting ? (
                              <>
                                <Loader2 className="size-3.5 animate-spin" />
                                Iniciando...
                              </>
                            ) : (
                              <>
                                <Play className="size-3.5" />
                                Iniciar en Máquina
                              </>
                            )}
                          </Button>
                          {machineBusy ? (
                            <span className="text-[10px] text-amber-700">
                              {order.machine.code} está ocupada
                            </span>
                          ) : null}
                        </div>
                      ) : order.status === ProductionOrderStatus.EN_PROCESO &&
                        canReportShift ? (
                        <CompleteOrderDialog
                          order={order}
                          locations={data.locations}
                          scrapItemLabel={data.scrapItemLabel}
                        />
                      ) : order.status === ProductionOrderStatus.FINALIZADA ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="size-3.5" />
                          Liquidada
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Solo consulta
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            Mostrando{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(filteredOrders.length)}
            </strong>{" "}
            de{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.orders.length)}
            </strong>{" "}
            órdenes de producción
          </span>
          <span>
            Regla de planta: máximo 1 orden EN_PROCESO simultánea por extrusora
          </span>
        </div>
      </div>
    </div>
  );
}
