"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createQuotationAction } from "@/actions/quotation.actions";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { QuotationStatus } from "@/generated/prisma/enums";
import {
  formatScaledToDecimal,
  parseDecimalToScaled,
} from "@/lib/decimal-string";
import { formatCop } from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  CommercialClientOption,
  CommercialItemOption,
} from "@/lib/queries/commercial.queries";

interface QuotationDraftLine {
  readonly key: number;
  readonly itemId: string;
  readonly quantity: string;
  readonly unitPrice: string;
}

export interface CreateQuotationDialogProps {
  readonly clients: readonly CommercialClientOption[];
  readonly items: readonly CommercialItemOption[];
  readonly canViewPrices: boolean;
}

export function CreateQuotationDialog({
  clients,
  items,
  canViewPrices,
}: CreateQuotationDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [status, setStatus] = useState<
    | typeof QuotationStatus.BORRADOR
    | typeof QuotationStatus.ENVIADA
    | typeof QuotationStatus.APROBADA
  >(QuotationStatus.ENVIADA);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<QuotationDraftLine[]>([
    { key: 1, itemId: "", quantity: "", unitPrice: "" },
  ]);
  const [nextKey, setNextKey] = useState(2);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const itemById = new Map(items.map((item) => [item.id, item]));

  function resetForm(): void {
    setClientId("");
    setValidUntil("");
    setStatus(QuotationStatus.ENVIADA);
    setNotes("");
    setLines([{ key: 1, itemId: "", quantity: "", unitPrice: "" }]);
    setNextKey(2);
    setErrorMessage(null);
  }

  function handleAddLine(): void {
    setLines((prev) => [
      ...prev,
      { key: nextKey, itemId: "", quantity: "", unitPrice: "" },
    ]);
    setNextKey((k) => k + 1);
  }

  function handleRemoveLine(key: number): void {
    setLines((prev) =>
      prev.length <= 1 ? prev : prev.filter((l) => l.key !== key)
    );
  }

  function updateLine(
    key: number,
    patch: Partial<Omit<QuotationDraftLine, "key">>
  ): void {
    setLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line))
    );
  }

  // Cálculo exacto en BigInt para vista previa de subtotal + IVA 19%
  let subtotalCents = BigInt(0);
  if (canViewPrices) {
    for (const line of lines) {
      const qtyScaled = parseDecimalToScaled(line.quantity, 3);
      const priceCents = parseDecimalToScaled(line.unitPrice || "0", 2);
      if (qtyScaled !== null && qtyScaled > BigInt(0) && priceCents !== null) {
        subtotalCents += (qtyScaled * priceCents + BigInt(500)) / BigInt(1000);
      }
    }
  }
  const ivaCents = (subtotalCents * BigInt(19) + BigInt(50)) / BigInt(100);
  const totalWithIvaCents = subtotalCents + ivaCents;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);

    if (!clientId) {
      setErrorMessage("Selecciona un cliente antes de guardar.");
      return;
    }

    const validLines = lines.filter((l) => l.itemId && l.quantity.trim());
    if (validLines.length === 0) {
      setErrorMessage("Agrega al menos un producto con cantidad.");
      return;
    }

    startTransition(async () => {
      const result = await createQuotationAction({
        clientId,
        validUntil,
        status,
        notes,
        items: validLines.map((line) => ({
          itemId: line.itemId,
          quantity: line.quantity,
          unitPrice: canViewPrices ? line.unitPrice || "0" : "0",
        })),
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      setOpen(false);
      resetForm();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          resetForm();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" className="gap-2">
          <FilePlus2 className="h-4 w-4" />
          Nueva Cotización
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <FilePlus2 className="text-primary h-4 w-4" />
            Nueva Cotización Comercial (COT)
          </DialogTitle>
          <DialogDescription>
            Genera una propuesta formal para el cliente; una vez aprobada podrás
            convertirla en orden de venta (VTA) con un clic.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="quote-client">Cliente</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger id="quote-client" className="w-full">
                  <SelectValue placeholder="Selecciona un cliente..." />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.documentNit ? ` · NIT ${c.documentNit}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quote-valid-until">Vigencia hasta</Label>
              <Input
                id="quote-valid-until"
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5 sm:max-w-xs">
            <Label htmlFor="quote-status">Estado inicial</Label>
            <Select
              value={status}
              onValueChange={(value) => {
                if (
                  value === QuotationStatus.BORRADOR ||
                  value === QuotationStatus.ENVIADA ||
                  value === QuotationStatus.APROBADA
                ) {
                  setStatus(value);
                }
              }}
            >
              <SelectTrigger id="quote-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={QuotationStatus.BORRADOR}>
                  Borrador
                </SelectItem>
                <SelectItem value={QuotationStatus.ENVIADA}>Enviada</SelectItem>
                <SelectItem value={QuotationStatus.APROBADA}>
                  Aprobada por Cliente
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label>Productos cotizados</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddLine}
                className="h-7 gap-1 border-slate-300 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar línea
              </Button>
            </div>

            <div className="space-y-2.5">
              {lines.map((line, index) => {
                const selectedItem = itemById.get(line.itemId);
                return (
                  <div
                    key={line.key}
                    className="rounded-md border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="space-y-1 sm:col-span-6">
                        <Label
                          htmlFor={`quote-item-${line.key}`}
                          className="text-xs text-slate-600"
                        >
                          Producto #{index + 1}
                        </Label>
                        <div className="flex items-center gap-2">
                          {selectedItem ? (
                            <PipeThumbnail
                              itemName={selectedItem.name}
                              sku={selectedItem.sku}
                              itemType={selectedItem.itemType}
                              size="sm"
                            />
                          ) : null}
                          <Select
                            value={line.itemId}
                            onValueChange={(val) =>
                              updateLine(line.key, { itemId: val })
                            }
                          >
                            <SelectTrigger
                              id={`quote-item-${line.key}`}
                              className="w-full bg-white"
                            >
                              <SelectValue placeholder="Selecciona un tubo o producto..." />
                            </SelectTrigger>
                            <SelectContent>
                              {items.map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                  {item.sku} · {item.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div
                        className={
                          canViewPrices
                            ? "space-y-1 sm:col-span-2"
                            : "space-y-1 sm:col-span-5"
                        }
                      >
                        <Label
                          htmlFor={`quote-qty-${line.key}`}
                          className="text-xs text-slate-600"
                        >
                          Cant.
                          {selectedItem
                            ? ` (${UNIT_TYPE_SHORT[selectedItem.unitType]})`
                            : ""}
                        </Label>
                        <Input
                          id={`quote-qty-${line.key}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="0"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.key, { quantity: e.target.value })
                          }
                          className="bg-white tabular-nums"
                          required
                        />
                      </div>

                      {canViewPrices ? (
                        <div className="space-y-1 sm:col-span-3">
                          <Label
                            htmlFor={`quote-price-${line.key}`}
                            className="text-xs text-slate-600"
                          >
                            Precio Unit. COP
                          </Label>
                          <Input
                            id={`quote-price-${line.key}`}
                            type="text"
                            inputMode="decimal"
                            placeholder="0"
                            value={line.unitPrice}
                            onChange={(e) =>
                              updateLine(line.key, {
                                unitPrice: e.target.value,
                              })
                            }
                            className="bg-white tabular-nums"
                          />
                        </div>
                      ) : null}

                      <div className="flex items-end justify-end sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={lines.length <= 1}
                          onClick={() => handleRemoveLine(line.key)}
                          aria-label={`Eliminar línea ${index + 1}`}
                          className="h-9 w-9 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {canViewPrices ? (
            <div className="flex flex-wrap items-center justify-end gap-5 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs tabular-nums">
              <span className="text-slate-600">
                Subtotal:{" "}
                <strong className="text-slate-900">
                  {formatCop(formatScaledToDecimal(subtotalCents, 2))}
                </strong>
              </span>
              <span className="text-slate-600">
                IVA (19%):{" "}
                <strong className="text-slate-900">
                  {formatCop(formatScaledToDecimal(ivaCents, 2))}
                </strong>
              </span>
              <span className="text-sm font-semibold text-slate-900">
                Total: {formatCop(formatScaledToDecimal(totalWithIvaCents, 2))}
              </span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="quote-notes">
              Condiciones comerciales / notas (opcional)
            </Label>
            <Textarea
              id="quote-notes"
              rows={2}
              placeholder="Ej. Tiempo de entrega 5 días hábiles, pago a 30 días, flete incluido en Sabana..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Guardar Cotización
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
