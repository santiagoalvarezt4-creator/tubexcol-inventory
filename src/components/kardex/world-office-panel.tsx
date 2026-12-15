"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { retryWorldOfficeSyncAction } from "@/actions/world-office.actions";
import { GuideHint } from "@/components/layout/guide-mode-context";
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
import {
  WorldOfficeDocType,
  WorldOfficeSyncStatus,
} from "@/generated/prisma/enums";
import { formatColombiaDateTime, formatInteger } from "@/lib/format";
import {
  DEFAULT_WORLD_OFFICE_CONFIG,
  type WorldOfficeRuntimeConfig,
} from "@/lib/integrations/world-office-format";
import type { WorldOfficeSyncData } from "@/lib/queries/reports.queries";

const SYNC_STATUS_BADGE: Readonly<
  Record<
    WorldOfficeSyncStatus,
    { readonly label: string; readonly dotClass: string }
  >
> = {
  [WorldOfficeSyncStatus.PENDIENTE]: {
    label: "Pendiente",
    dotClass: "bg-amber-500",
  },
  [WorldOfficeSyncStatus.SINCRONIZADO]: {
    label: "Sincronizado",
    dotClass: "bg-emerald-500",
  },
  [WorldOfficeSyncStatus.ERROR]: {
    label: "Con Error",
    dotClass: "bg-red-500",
  },
};

export interface WorldOfficePanelProps {
  readonly data: WorldOfficeSyncData;
  readonly config?: WorldOfficeRuntimeConfig;
}

export function WorldOfficePanel({
  data,
  config = DEFAULT_WORLD_OFFICE_CONFIG,
}: WorldOfficePanelProps): ReactElement {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | WorldOfficeSyncStatus
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.records.filter((record) => {
      if (statusFilter !== "ALL" && record.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        record.referenceCode.toLowerCase().includes(q) ||
        record.documentType.toLowerCase().includes(q) ||
        (record.externalDocNumber?.toLowerCase().includes(q) ?? false) ||
        record.summaryLabel.toLowerCase().includes(q)
      );
    });
  }, [data.records, statusFilter, searchQuery]);

  function handleRetry(recordId: string): void {
    setRetryingId(recordId);
    startTransition(async () => {
      const result = await retryWorldOfficeSyncAction({ recordId });
      setRetryingId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Puente Contable World Office (Cola Automática)
        </h2>
        <p className="text-xs text-slate-500">
          Parametrizado para {config.companyName} · Bodega{" "}
          <span className="font-medium text-slate-700">
            {config.defaultWarehouse}
          </span>{" "}
          ({config.prefixes[WorldOfficeDocType.COMPRA_MP]} /{" "}
          {config.prefixes[WorldOfficeDocType.PRODUCCION]} /{" "}
          {config.prefixes[WorldOfficeDocType.VENTA]} /{" "}
          {config.prefixes[WorldOfficeDocType.DEVOLUCION]}).
        </p>
      </div>

      <GuideHint text="Ejemplo: El agente local instalado en la oficina consulta esta cola cada 30 segundos; si algún envío falla, corrige el dato y pulsa 'Reintentar'." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Pendientes en Cola
            </p>
            <Clock className="size-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {formatInteger(data.pendingCount)}
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Sincronizados
            </p>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {formatInteger(data.syncedCount)}
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Con Error
            </p>
            <AlertCircle className="size-4 text-red-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
            {formatInteger(data.errorCount)}
          </p>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "ALL", label: "Todos" },
                { key: WorldOfficeSyncStatus.PENDIENTE, label: "Pendientes" },
                {
                  key: WorldOfficeSyncStatus.SINCRONIZADO,
                  label: "Sincronizados",
                },
                { key: WorldOfficeSyncStatus.ERROR, label: "Con Error" },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStatusFilter(pill.key)}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === pill.key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              placeholder="Buscar RMR, OP, VTA o WO..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-8"
              aria-label="Buscar documentos World Office"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4">Tipo / Referencia</TableHead>
              <TableHead className="px-4">Resumen Contable</TableHead>
              <TableHead className="px-4">Estado</TableHead>
              <TableHead className="px-4">Doc. World Office</TableHead>
              <TableHead className="px-4">Fecha</TableHead>
              <TableHead className="px-4 text-right">Acción</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-10 text-center text-sm text-slate-500"
                >
                  No hay registros en la cola de World Office con estos filtros.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((record) => {
                const badge = SYNC_STATUS_BADGE[record.status];
                const rowBusy = isPending && retryingId === record.id;
                return (
                  <TableRow key={record.id}>
                    <TableCell className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {record.referenceCode}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {config.documents[record.documentType]} (
                        {config.prefixes[record.documentType]})
                      </p>
                    </TableCell>
                    <TableCell className="max-w-sm px-4 py-3 align-top text-xs whitespace-normal text-slate-700">
                      <p>{record.summaryLabel}</p>
                      {record.errorMessage ? (
                        <p className="mt-1 text-xs wrap-break-word whitespace-normal text-red-700">
                          Error: {record.errorMessage}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top">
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
                    <TableCell className="px-4 py-3 align-top font-mono text-xs text-slate-700">
                      {record.externalDocNumber ?? "—"}
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top text-xs text-slate-600 tabular-nums">
                      {formatColombiaDateTime(
                        record.syncedAtIso ?? record.createdAtIso
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right align-top">
                      {record.status === WorldOfficeSyncStatus.ERROR ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={rowBusy}
                          onClick={() => handleRetry(record.id)}
                          className="h-8 gap-1.5 border-slate-300 text-xs"
                        >
                          {rowBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="size-3.5" />
                          )}
                          Reintentar
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
