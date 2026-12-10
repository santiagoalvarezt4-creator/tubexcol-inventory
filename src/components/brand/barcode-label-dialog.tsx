"use client";

import { useMemo, useState, type ReactElement } from "react";
import { Barcode, Copy, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { encodeCode128B } from "@/lib/barcode/code128";
import { formatColombiaDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface BarcodeLabelData {
  readonly barcodeValue: string;
  readonly title: string;
  readonly sku: string;
  readonly quantityLabel?: string;
  readonly statusLabel?: string;
  readonly locationLabel?: string;
  readonly referenceLabel?: string;
  readonly dateIso?: string;
}

export interface BarcodeLabelDialogProps {
  readonly label: BarcodeLabelData;
  readonly triggerLabel?: string;
  readonly triggerSize?: "sm" | "xs";
  readonly triggerClassName?: string;
}

export function BarcodeLabelDialog({
  label,
  triggerLabel = "Etiqueta / Barras",
  triggerSize = "sm",
  triggerClassName,
}: BarcodeLabelDialogProps): ReactElement {
  const [open, setOpen] = useState(false);

  const encoded = useMemo(
    () => encodeCode128B(label.barcodeValue),
    [label.barcodeValue]
  );

  async function handleCopyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(label.barcodeValue);
      toast.success(`Código ${label.barcodeValue} copiado.`);
    } catch {
      toast.error("No fue posible copiar el código al portapapeles.");
    }
  }

  function handlePrintLabel(): void {
    if (typeof window === "undefined") {
      return;
    }

    document.body.classList.add("tubexcol-print-label-active");

    const cleanup = (): void => {
      document.body.classList.remove("tubexcol-print-label-active");
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size={triggerSize === "xs" ? "xs" : "sm"}
          className={cn(
            "cursor-pointer gap-1.5 rounded-md border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
            triggerClassName
          )}
        >
          <Barcode className="text-primary size-3.5" />
          <span>{triggerLabel}</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Barcode className="text-primary size-4" />
            Etiqueta Industrial de Trazabilidad
          </DialogTitle>
          <DialogDescription>
            Código de barras estándar{" "}
            <span className="font-mono">Code-128</span> listo para impresión
            térmica o láser en planta.
          </DialogDescription>
        </DialogHeader>

        {/* Área imprimible aislada */}
        <div className="tubexcol-printable-label rounded-md border-2 border-slate-900 bg-white p-4 text-slate-900">
          <div className="flex items-center justify-between gap-2 border-b-2 border-slate-900 pb-2">
            <div>
              <p className="text-xs font-black tracking-[0.16em] text-slate-900 uppercase">
                TUBEXCOL · TRAZABILIDAD INDUSTRIAL
              </p>
              <p className="text-[10px] font-medium tracking-wide text-slate-600 uppercase">
                Tubería y Accesorios PVC · Colombia
              </p>
            </div>
            <span className="border-primary bg-primary text-primary-foreground rounded-xs border px-2 py-0.5 font-mono text-[10px] font-bold">
              CODE-128
            </span>
          </div>

          {/* Código de barras SVG vectorial */}
          <div className="my-3 flex flex-col items-center rounded-sm border border-slate-200 bg-white px-3 py-3">
            <svg
              role="img"
              aria-label={`Código de barras Code-128: ${encoded.encodedText}`}
              viewBox={`0 0 ${encoded.totalModules} 64`}
              preserveAspectRatio="none"
              className="h-20 w-full max-w-md"
            >
              <rect
                x={0}
                y={0}
                width={encoded.totalModules}
                height={64}
                className="fill-white"
              />
              {encoded.bars.map((bar) => (
                <rect
                  key={`${bar.x}-${bar.width}`}
                  x={bar.x}
                  y={2}
                  width={bar.width}
                  height={60}
                  className="fill-slate-950"
                />
              ))}
            </svg>
            <p className="mt-2 font-mono text-sm font-bold tracking-[0.18em] text-slate-950">
              {encoded.encodedText}
            </p>
          </div>

          {/* Ficha estructurada del producto / lote */}
          <div className="space-y-2 border-t border-slate-300 pt-2.5 text-xs">
            <div>
              <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                Producto / Material
              </p>
              <p className="text-sm leading-snug font-bold text-slate-950">
                {label.title}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2">
              <div>
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  SKU
                </p>
                <p className="font-mono font-semibold text-slate-900">
                  {label.sku}
                </p>
              </div>

              {label.quantityLabel ? (
                <div className="text-right">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Cantidad
                  </p>
                  <p className="text-sm font-bold text-slate-950 tabular-nums">
                    {label.quantityLabel}
                  </p>
                </div>
              ) : null}

              {label.statusLabel ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Estado Físico
                  </p>
                  <p className="font-semibold text-slate-900">
                    {label.statusLabel}
                  </p>
                </div>
              ) : null}

              {label.locationLabel ? (
                <div className="text-right">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Bodega / Línea
                  </p>
                  <p className="font-semibold text-slate-900">
                    {label.locationLabel}
                  </p>
                </div>
              ) : null}

              {label.referenceLabel ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Origen / Ref.
                  </p>
                  <p className="font-mono font-semibold text-slate-900">
                    {label.referenceLabel}
                  </p>
                </div>
              ) : null}

              {label.dateIso ? (
                <div className="text-right">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Fecha
                  </p>
                  <p className="font-mono text-[11px] font-medium text-slate-700 tabular-nums">
                    {formatColombiaDateTime(label.dateIso)}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <DialogFooter className="print:hidden">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleCopyCode()}
            className="gap-1.5"
          >
            <Copy className="size-3.5" />
            Copiar Código
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            Cerrar
          </Button>
          <Button type="button" onClick={handlePrintLabel} className="gap-1.5">
            <Printer className="size-4" />
            Imprimir Etiqueta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
