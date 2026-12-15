"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightCircle,
  Check,
  FileText,
  Loader2,
  Printer,
  Search,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  convertQuotationToSaleAction,
  updateQuotationStatusAction,
} from "@/actions/quotation.actions";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { CreateQuotationDialog } from "@/components/sales/create-quotation-dialog";
import { PrintQuotationDialog } from "@/components/sales/print-quotation-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { QuotationStatus } from "@/generated/prisma/enums";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
} from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  CommercialClientOption,
  CommercialItemOption,
} from "@/lib/queries/commercial.queries";
import type {
  QuotationsData,
  QuotationWithoutPricesRow,
  QuotationWithPricesRow,
} from "@/lib/queries/quotation.queries";

type AnyQuotationRow = QuotationWithPricesRow | QuotationWithoutPricesRow;

function hasQuotationTotal(q: AnyQuotationRow): q is QuotationWithPricesRow {
  return "totalWithIvaCop" in q;
}

const QUOTATION_STATUS_BADGE: Readonly<
  Record<QuotationStatus, { readonly label: string; readonly dotClass: string }>
> = {
  [QuotationStatus.BORRADOR]: {
    label: "Borrador",
    dotClass: "bg-slate-400",
  },
  [QuotationStatus.ENVIADA]: {
    label: "Enviada",
    dotClass: "bg-sky-500",
  },
  [QuotationStatus.APROBADA]: {
    label: "Aprobada",
    dotClass: "bg-emerald-500",
  },
  [QuotationStatus.RECHAZADA]: {
    label: "Rechazada",
    dotClass: "bg-red-500",
  },
  [QuotationStatus.CONVERTIDA]: {
    label: "Convertida en Venta",
    dotClass: "bg-primary",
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

export interface QuotationsPanelProps {
  readonly data: QuotationsData;
  readonly clients: readonly CommercialClientOption[];
  readonly items: readonly CommercialItemOption[];
  readonly canManageQuotations: boolean;
}

export function QuotationsPanel({
  data,
  clients,
  items,
  canManageQuotations,
}: QuotationsPanelProps): ReactElement {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<"ALL" | QuotationStatus>(
    "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [printTarget, setPrintTarget] = useState<AnyQuotationRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const quotations: readonly AnyQuotationRow[] = data.quotations;

  const filteredQuotations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return quotations.filter((q) => {
      if (statusFilter !== "ALL" && q.status !== statusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        q.quotationCode.toLowerCase().includes(query) ||
        q.client.name.toLowerCase().includes(query) ||
        (q.convertedSaleCode?.toLowerCase().includes(query) ?? false) ||
        q.items.some(
          (l) =>
            l.sku.toLowerCase().includes(query) ||
            l.name.toLowerCase().includes(query)
        )
      );
    });
  }, [quotations, statusFilter, searchQuery]);

  function handleChangeStatus(
    quotationId: string,
    nextStatus:
      | typeof QuotationStatus.ENVIADA
      | typeof QuotationStatus.APROBADA
      | typeof QuotationStatus.RECHAZADA
  ): void {
    setBusyId(quotationId);
    startTransition(async () => {
      const result = await updateQuotationStatusAction({
        quotationId,
        nextStatus,
      });
      setBusyId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  function handleConvertToSale(quotationId: string): void {
    setBusyId(quotationId);
    startTransition(async () => {
      const result = await convertQuotationToSaleAction({ quotationId });
      setBusyId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  const filterPills: readonly {
    readonly key: "ALL" | QuotationStatus;
    readonly label: string;
  }[] = [
    { key: "ALL", label: "Todas" },
    { key: QuotationStatus.APROBADA, label: "Aprobadas" },
    { key: QuotationStatus.ENVIADA, label: "Enviadas" },
    { key: QuotationStatus.BORRADOR, label: "Borrador" },
    { key: QuotationStatus.CONVERTIDA, label: "Convertidas" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Cotizaciones Comerciales (COT)
          </h2>
          <p className="text-xs text-slate-500">
            Genera propuestas formales imprimibles y convierte cotizaciones
            aprobadas en Ventas (VTA) con asignación FIFO y OP automática.
          </p>
        </div>

        {canManageQuotations ? (
          <CreateQuotationDialog
            clients={clients}
            items={items}
            canViewPrices={data.canViewPrices}
          />
        ) : null}
      </div>

      <GuideHint text="Ejemplo: Crea una cotización COT, imprímela en PDF para el cliente y al aprobarla pulsa 'Convertir en Venta' para despachar FIFO y crear OP del faltante." />

      <Card className="border-slate-200 shadow-none">
        <CardHeader className="border-b border-slate-200 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {filterPills.map((pill) => {
                const isActive = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setStatusFilter(pill.key)}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                placeholder="Buscar COT-..., cliente o SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
                aria-label="Buscar cotizaciones"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredQuotations.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <FileText className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No hay cotizaciones en esta vista.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                    <TableHead>Código / Fecha</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Detalle de Productos</TableHead>
                    {data.canViewPrices ? (
                      <TableHead className="text-right">
                        Total c/IVA (COP)
                      </TableHead>
                    ) : null}
                    <TableHead>Vigencia</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredQuotations.map((q) => {
                    const badge = QUOTATION_STATUS_BADGE[q.status];
                    const rowBusy = isPending && busyId === q.id;
                    return (
                      <TableRow key={q.id}>
                        <TableCell>
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {q.quotationCode}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {formatColombiaDateTime(q.createdAtIso)}
                          </p>
                          {q.convertedSaleCode ? (
                            <p className="text-primary mt-0.5 font-mono text-[11px] font-semibold">
                              → {q.convertedSaleCode}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell>
                          <p className="font-medium text-slate-900">
                            {q.client.name}
                          </p>
                          {q.client.documentNit ? (
                            <p className="text-xs text-slate-500">
                              NIT {q.client.documentNit}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell>
                          <ul className="space-y-0.5 text-xs">
                            {q.items.map((line) => (
                              <li key={line.id} className="tabular-nums">
                                <span className="font-mono text-[11px] text-slate-500">
                                  {line.sku}
                                </span>{" "}
                                <span className="text-slate-800">
                                  {line.name}
                                </span>{" "}
                                <strong className="text-slate-900">
                                  ×{" "}
                                  {formatDecimalQuantity(
                                    line.quantity,
                                    line.unitType
                                  )}{" "}
                                  {UNIT_TYPE_SHORT[line.unitType]}
                                </strong>
                              </li>
                            ))}
                          </ul>
                        </TableCell>

                        {data.canViewPrices && hasQuotationTotal(q) ? (
                          <TableCell className="text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {formatCop(q.totalWithIvaCop)}
                          </TableCell>
                        ) : null}

                        <TableCell className="text-xs text-slate-600 tabular-nums">
                          {q.validUntilIso
                            ? formatShortDate(q.validUntilIso)
                            : "Sin fecha"}
                        </TableCell>

                        <TableCell>
                          <Badge
                            variant="outline"
                            className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
                          >
                            <span
                              className={`size-1.5 rounded-full ${badge.dotClass}`}
                            />
                            {badge.label}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setPrintTarget(q)}
                              className="h-8 gap-1 border-slate-300 text-xs"
                            >
                              <Printer className="size-3.5" />
                              PDF
                            </Button>

                            {canManageQuotations &&
                            (q.status === QuotationStatus.BORRADOR ||
                              q.status === QuotationStatus.ENVIADA) ? (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={rowBusy}
                                  onClick={() =>
                                    handleChangeStatus(
                                      q.id,
                                      QuotationStatus.APROBADA
                                    )
                                  }
                                  className="h-8 gap-1 border-emerald-200 text-xs text-emerald-800 hover:bg-emerald-50"
                                >
                                  {rowBusy ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : (
                                    <Check className="size-3.5" />
                                  )}
                                  Aprobar
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={rowBusy}
                                  onClick={() =>
                                    handleChangeStatus(
                                      q.id,
                                      QuotationStatus.RECHAZADA
                                    )
                                  }
                                  className="h-8 gap-1 text-xs text-red-700 hover:bg-red-50"
                                >
                                  <XCircle className="size-3.5" />
                                  Rechazar
                                </Button>
                              </>
                            ) : null}

                            {canManageQuotations &&
                            q.status === QuotationStatus.APROBADA ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={rowBusy}
                                onClick={() => handleConvertToSale(q.id)}
                                className="h-8 gap-1.5 text-xs"
                              >
                                {rowBusy ? (
                                  <Loader2 className="size-3.5 animate-spin" />
                                ) : (
                                  <ArrowRightCircle className="size-3.5" />
                                )}
                                Convertir en Venta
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

      <PrintQuotationDialog
        quotation={printTarget}
        onClose={() => setPrintTarget(null)}
      />
    </div>
  );
}
