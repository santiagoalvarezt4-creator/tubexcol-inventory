"use client";

import type { ReactElement } from "react";
import { Printer } from "lucide-react";
import { TubexcolLogo } from "@/components/brand/tubexcol-logo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
} from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  QuotationWithoutPricesRow,
  QuotationWithPricesRow,
} from "@/lib/queries/quotation.queries";

type AnyQuotationRow = QuotationWithPricesRow | QuotationWithoutPricesRow;

function hasQuotationPrices(
  quotation: AnyQuotationRow
): quotation is QuotationWithPricesRow {
  return "subtotalCop" in quotation;
}

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(iso));
}

export interface PrintQuotationDialogProps {
  readonly quotation: AnyQuotationRow | null;
  readonly onClose: () => void;
}

export function PrintQuotationDialog({
  quotation,
  onClose,
}: PrintQuotationDialogProps): ReactElement | null {
  if (!quotation) {
    return null;
  }

  const withPrices = hasQuotationPrices(quotation);

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="print:hidden">
          <DialogTitle className="text-slate-900">
            Vista Imprimible · {quotation.quotationCode}
          </DialogTitle>
          <DialogDescription>
            Usa &quot;Imprimir / Guardar PDF&quot; para entregar la cotización
            formal al cliente.
          </DialogDescription>
        </DialogHeader>

        <style>{`
          @media print {
            body * {
              visibility: hidden !important;
            }
            #tubexcol-quotation-print-area,
            #tubexcol-quotation-print-area * {
              visibility: visible !important;
            }
            #tubexcol-quotation-print-area {
              position: fixed !important;
              inset: 0 !important;
              width: 100% !important;
              background: #ffffff !important;
              padding: 24px !important;
              border: none !important;
            }
          }
        `}</style>

        <article
          id="tubexcol-quotation-print-area"
          className="space-y-6 rounded-md border border-slate-200 bg-white p-6 text-slate-900"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <TubexcolLogo width={160} />
              <p className="text-xs text-slate-500">
                Tubexcol S.A.S. · Fabricación y Comercialización de Tubería PVC
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Cotización Comercial
              </p>
              <p className="font-mono text-lg font-bold text-slate-900">
                {quotation.quotationCode}
              </p>
              <p className="text-xs text-slate-500">
                Fecha: {formatColombiaDateTime(quotation.createdAtIso)}
              </p>
              {quotation.validUntilIso ? (
                <p className="text-xs font-medium text-slate-700">
                  Válida hasta: {formatShortDate(quotation.validUntilIso)}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold tracking-wide text-slate-500 uppercase">
                Cliente
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                {quotation.client.name}
              </p>
              {quotation.client.documentNit ? (
                <p className="text-slate-600">
                  NIT: {quotation.client.documentNit}
                </p>
              ) : null}
              {quotation.client.contactPhone ? (
                <p className="text-slate-600">
                  Tel: {quotation.client.contactPhone}
                </p>
              ) : null}
            </div>
            <div className="sm:text-right">
              <p className="font-semibold tracking-wide text-slate-500 uppercase">
                Asesor Comercial
              </p>
              <p className="mt-0.5 text-sm font-medium text-slate-900">
                {quotation.createdBy.name}
              </p>
              <p className="text-slate-500">Estado: {quotation.status}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                  <th className="px-3 py-2.5">SKU</th>
                  <th className="px-3 py-2.5">Descripción</th>
                  <th className="px-3 py-2.5 text-right">Cantidad</th>
                  {withPrices ? (
                    <>
                      <th className="px-3 py-2.5 text-right">Vlr. Unit COP</th>
                      <th className="px-3 py-2.5 text-right">Subtotal COP</th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {quotation.items.map((line) => (
                  <tr key={line.id}>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                      {line.sku}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {line.name}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatDecimalQuantity(line.quantity, line.unitType)}{" "}
                      {UNIT_TYPE_SHORT[line.unitType]}
                    </td>
                    {withPrices && "unitPriceCop" in line ? (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatCop(line.unitPriceCop)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatCop(line.lineTotalCop)}
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {withPrices ? (
            <div className="flex justify-end">
              <div className="w-full max-w-xs space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span className="font-mono font-medium text-slate-900">
                    {formatCop(quotation.subtotalCop)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>IVA (19%):</span>
                  <span className="font-mono font-medium text-slate-900">
                    {formatCop(quotation.ivaCop)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                  <span>Total COP:</span>
                  <span className="font-mono">
                    {formatCop(quotation.totalWithIvaCop)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {quotation.notes ? (
            <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                Condiciones y observaciones:
              </p>
              <p className="mt-1 whitespace-pre-wrap">{quotation.notes}</p>
            </div>
          ) : null}

          <p className="border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500">
            Documento comercial generado por Tubexcol ERP · Sujeto a
            disponibilidad y programación de planta al confirmar pedido.
          </p>
        </article>

        <DialogFooter className="print:hidden">
          <Button type="button" variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            type="button"
            onClick={() => window.print()}
            className="gap-1.5"
          >
            <Printer className="size-4" />
            Imprimir / Guardar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
