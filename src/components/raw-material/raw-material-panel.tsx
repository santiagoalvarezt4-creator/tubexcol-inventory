"use client";

import { useMemo, useState, type ReactElement } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Inbox,
  Search,
  Warehouse,
} from "lucide-react";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { CreateReceiptDialog } from "@/components/raw-material/create-receipt-dialog";
import { ReceiptRowActions } from "@/components/raw-material/receipt-action-dialogs";
import { ReceiptStepTracker } from "@/components/raw-material/receipt-step-tracker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReceiptStatus, Role, UnitType } from "@/generated/prisma/enums";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import type {
  CostAwareReceiptRow,
  RawMaterialPageData,
  StandardReceiptRow,
} from "@/lib/queries/raw-material.queries";

const ALL_STATUSES = "__ALL__";

const UNIT_SHORT_LABEL: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Ud",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "Pza",
  [UnitType.GALON]: "Gal",
};

function isCostAwareReceipt(
  receipt: StandardReceiptRow | CostAwareReceiptRow
): receipt is CostAwareReceiptRow {
  return "unitCostCop" in receipt && "totalCostCop" in receipt;
}

function extractRejectionDetail(notes: string | null): string | null {
  if (!notes) {
    return null;
  }
  const parts = notes
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const rejectPart = [...parts]
    .reverse()
    .find((part) => part.toLowerCase().includes("rechaz"));
  return rejectPart ?? notes;
}

export interface RawMaterialPanelProps {
  readonly data: RawMaterialPageData;
  readonly userRole: Role;
  readonly canCreateReceipt: boolean;
  readonly canRejectReceipt?: boolean;
  readonly canApproveAccounting?: boolean;
}

export function RawMaterialPanel({
  data,
  userRole,
  canCreateReceipt,
  canRejectReceipt,
  canApproveAccounting,
}: RawMaterialPanelProps): ReactElement {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUSES);

  const pendingAccountingTotal =
    data.pendingAccountingCount + data.pendingLogisticsCount;

  const approvedCount = useMemo(
    () =>
      data.receipts.filter((r) => r.status === ReceiptStatus.APROBADO_ALMACEN)
        .length,
    [data.receipts]
  );

  const filteredReceipts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return data.receipts.filter((receipt) => {
      if (statusFilter !== ALL_STATUSES) {
        if (
          statusFilter === ReceiptStatus.PENDIENTE_CONTABILIDAD &&
          receipt.status !== ReceiptStatus.PENDIENTE_CONTABILIDAD &&
          receipt.status !== ReceiptStatus.PENDIENTE_LOGISTICA
        ) {
          return false;
        } else if (
          statusFilter !== ReceiptStatus.PENDIENTE_CONTABILIDAD &&
          receipt.status !== statusFilter
        ) {
          return false;
        }
      }

      if (query.length > 0) {
        const matchesCode = receipt.receiptCode.toLowerCase().includes(query);
        const matchesItem =
          receipt.item.sku.toLowerCase().includes(query) ||
          receipt.item.name.toLowerCase().includes(query);
        const matchesSupplier = receipt.supplier.name
          .toLowerCase()
          .includes(query);
        const matchesNotes =
          receipt.notes?.toLowerCase().includes(query) ?? false;

        if (!matchesCode && !matchesItem && !matchesSupplier && !matchesNotes) {
          return false;
        }
      }

      return true;
    });
  }, [data.receipts, searchQuery, statusFilter]);

  const totalColumns = data.canViewCosts ? 7 : 6;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Recepción de Materia Prima
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Recepción visual por remisión en muelle (Logística), validación de
            costo en factura (Contabilidad) e ingreso automático con lote al
            almacén.
          </p>
        </div>

        {canCreateReceipt ? (
          <CreateReceiptDialog
            items={data.rawMaterialItems}
            suppliers={data.suppliers}
            userRole={userRole}
          />
        ) : null}
      </header>

      <GuideHint text="Ejemplo: Logística registra los Kg de la remisión del proveedor → Contabilidad valida el costo de factura y el lote entra automáticamente a Almacén." />

      <section
        aria-label="Resumen de materia prima"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-md border border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Kg Totales de Resina/MP en Almacén
            </p>
            <Warehouse className="text-primary size-4" />
          </div>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatDecimalQuantity(data.totalRawMaterialKg, UnitType.KG)}{" "}
            <span className="text-base font-medium text-slate-500">Kg</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Resina, aditivos, compuestos y scrap molido disponibles
          </p>
        </div>

        <div
          className={
            pendingAccountingTotal > 0
              ? "border-primary/40 rounded-md border bg-white px-4 py-4"
              : "rounded-md border border-slate-200 bg-white px-4 py-4"
          }
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Pendientes por Validación Contabilidad
            </p>
            <ClipboardCheck className="text-primary size-4" />
          </div>
          <p
            className={
              pendingAccountingTotal > 0
                ? "text-primary mt-1.5 text-3xl font-bold tracking-tight tabular-nums"
                : "mt-1.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums"
            }
          >
            {formatInteger(pendingAccountingTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Listos para validar factura COP e ingresar a almacén
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Cargados en Almacén
            </p>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatInteger(approvedCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ingresos aprobados con lote y registro en Kardex
          </p>
        </div>
      </section>

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Buscar por código RMR, material, proveedor o remisión..."
              aria-label="Buscar recepciones de materia prima"
              className="h-9 bg-white pl-8"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              aria-label="Filtrar por estado de recepción"
              className="h-9 w-full bg-white md:w-60"
            >
              <SelectValue placeholder="Todos los estados" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_STATUSES}>Todos los estados</SelectItem>
              <SelectItem value={ReceiptStatus.PENDIENTE_CONTABILIDAD}>
                Pendiente Contabilidad
              </SelectItem>
              <SelectItem value={ReceiptStatus.APROBADO_ALMACEN}>
                Cargado en Almacén
              </SelectItem>
              <SelectItem value={ReceiptStatus.RECHAZADO}>Rechazado</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Recepción / Fecha
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Materia Prima y Proveedor
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Cantidad
              </TableHead>
              {data.canViewCosts ? (
                <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Costo Unit. / Total (COP)
                </TableHead>
              ) : null}
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Flujo de Aprobación
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Responsables
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Acción
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {filteredReceipts.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={totalColumns}
                  className="py-12 text-center text-slate-500"
                >
                  <div className="flex flex-col items-center gap-2">
                    <Inbox className="size-6 text-slate-400" />
                    <p className="text-sm font-medium text-slate-700">
                      No hay recepciones de materia prima con los filtros
                      actuales.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredReceipts.map((receipt) => {
                const rejectionDetail =
                  receipt.status === ReceiptStatus.RECHAZADO
                    ? extractRejectionDetail(receipt.notes)
                    : null;

                return (
                  <TableRow
                    key={receipt.id}
                    className="border-slate-200 hover:bg-slate-50/80"
                  >
                    <TableCell className="px-4 py-3.5 align-top">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {receipt.receiptCode}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {formatColombiaDateTime(receipt.createdAtIso)}
                      </p>
                    </TableCell>

                    <TableCell className="max-w-xs px-4 py-3.5 align-top whitespace-normal">
                      <p className="text-sm font-medium text-slate-900">
                        {receipt.item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        <span className="font-mono text-[11px] text-slate-500">
                          {receipt.item.sku}
                        </span>{" "}
                        · {receipt.supplier.name}
                      </p>
                      {receipt.notes ? (
                        <p className="mt-1 text-[11px] leading-snug wrap-break-word whitespace-normal text-slate-500">
                          {receipt.notes}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell className="px-4 py-3.5 text-right align-top font-semibold text-slate-900 tabular-nums">
                      {formatDecimalQuantity(
                        receipt.quantity,
                        receipt.item.unitType
                      )}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        {UNIT_SHORT_LABEL[receipt.item.unitType]}
                      </span>
                    </TableCell>

                    {data.canViewCosts && isCostAwareReceipt(receipt) ? (
                      <TableCell className="px-4 py-3.5 text-right align-top tabular-nums">
                        {receipt.unitCostCop === "0.00" ? (
                          <span className="text-xs text-slate-400">
                            Por validar
                          </span>
                        ) : (
                          <div>
                            <p className="text-xs font-medium text-slate-800">
                              {formatCop(receipt.unitCostCop)} /{" "}
                              {UNIT_SHORT_LABEL[receipt.item.unitType]}
                            </p>
                            <p className="mt-0.5 text-xs font-semibold text-slate-900">
                              {formatCop(receipt.totalCostCop)}
                            </p>
                          </div>
                        )}
                      </TableCell>
                    ) : null}

                    <TableCell className="max-w-sm px-4 py-3.5 align-top whitespace-normal">
                      <ReceiptStepTracker status={receipt.status} />
                      {rejectionDetail ? (
                        <p className="mt-1 text-xs leading-snug wrap-break-word whitespace-normal text-red-700">
                          {rejectionDetail}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell className="px-4 py-3.5 align-top text-xs text-slate-600">
                      <p>
                        <span className="text-slate-400">Recibió:</span>{" "}
                        {receipt.receivedBy.name}
                      </p>
                      {receipt.validatedBy ? (
                        <p className="mt-0.5">
                          <span className="text-slate-400">Validó:</span>{" "}
                          {receipt.validatedBy.name}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell className="px-4 py-3.5 text-right align-top">
                      <ReceiptRowActions
                        receipt={receipt}
                        userRole={userRole}
                        locations={data.locations}
                        allowReject={canRejectReceipt}
                        allowApproveAccounting={canApproveAccounting}
                      />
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
              {formatInteger(filteredReceipts.length)}
            </strong>{" "}
            de{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.receipts.length)}
            </strong>{" "}
            recepciones
          </span>
          <span>
            Flujo directo: Recepción en Muelle → Contabilidad → Almacén (Kardex
            ENTRADA_MP)
          </span>
        </div>
      </div>
    </div>
  );
}
