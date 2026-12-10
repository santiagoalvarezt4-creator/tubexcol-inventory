"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { createReservationAction } from "@/actions/reservation.actions";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
import { Badge } from "@/components/ui/badge";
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
import { UnitType } from "@/generated/prisma/enums";
import {
  compareDecimalStrings,
  parseDecimalToScaled,
  subtractDecimalStrings,
} from "@/lib/decimal-string";
import { formatDecimalQuantity } from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  CommercialClientOption,
  CommercialItemOption,
} from "@/lib/queries/commercial.queries";

export interface CreateReservationDialogProps {
  readonly items: readonly CommercialItemOption[];
  readonly clients: readonly CommercialClientOption[];
}

export function CreateReservationDialog({
  items,
  clients,
}: CreateReservationDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [itemId, setItemId] = useState("");
  const [clientId, setClientId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [commitmentDate, setCommitmentDate] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedItem = items.find((item) => item.id === itemId) ?? null;

  const isIntegerUnit =
    selectedItem?.unitType === UnitType.UNIDAD ||
    selectedItem?.unitType === UnitType.PIEZA;

  const unitShort = selectedItem ? UNIT_TYPE_SHORT[selectedItem.unitType] : "";

  const normalizedQty = quantity.trim().replace(",", ".");
  const parsedQtyScaled =
    normalizedQty.length > 0 ? parseDecimalToScaled(normalizedQty, 3) : null;
  const hasPositiveQty =
    parsedQtyScaled !== null && parsedQtyScaled > BigInt(0);

  const hasInvalidFraction =
    Boolean(selectedItem) &&
    isIntegerUnit &&
    normalizedQty.length > 0 &&
    !/^\d+$/.test(normalizedQty);

  const remainingAfterReserve =
    selectedItem && hasPositiveQty
      ? subtractDecimalStrings(selectedItem.availableStock, normalizedQty, 3)
      : null;

  const exceedsAvailable =
    selectedItem !== null &&
    hasPositiveQty &&
    compareDecimalStrings(normalizedQty, selectedItem.availableStock, 3) > 0;

  function resetForm(): void {
    setItemId("");
    setClientId("");
    setQuantity("");
    setCommitmentDate("");
    setNotes("");
    setErrorMessage(null);
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetForm();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);

    if (!itemId) {
      setErrorMessage("Selecciona el tubo o producto que deseas apartar.");
      return;
    }
    if (!clientId) {
      setErrorMessage("Selecciona el cliente dueño de la reserva.");
      return;
    }
    if (!hasPositiveQty) {
      setErrorMessage("Ingresa una cantidad válida mayor a cero.");
      return;
    }
    if (hasInvalidFraction) {
      setErrorMessage(
        "Para tubos o piezas la cantidad a reservar debe ser un número entero."
      );
      return;
    }
    if (exceedsAvailable) {
      setErrorMessage(
        "La cantidad solicitada supera el stock libre disponible en almacén."
      );
      return;
    }

    startTransition(async () => {
      const result = await createReservationAction({
        itemId,
        clientId,
        quantity: normalizedQty,
        commitmentDate: commitmentDate || undefined,
        notes: notes.trim() || undefined,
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
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" className="gap-2">
          <Plus className="h-4 w-4" />
          Nueva Reserva Bloqueada
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Lock className="text-primary h-4 w-4" />
            Crear Reserva Bloqueada para Cliente
          </DialogTitle>
          <DialogDescription>
            El stock apartado quedará bloqueado exclusivamente para este cliente
            y ningún otro vendedor ni producción podrá tomarlo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reserve-item">Producto / Tubo a apartar</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger id="reserve-item" className="w-full">
                <SelectValue placeholder="Selecciona un tubo o producto..." />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => {
                  const availLabel = formatDecimalQuantity(
                    item.availableStock,
                    item.unitType
                  );
                  return (
                    <SelectItem key={item.id} value={item.id}>
                      <span className="inline-flex items-center gap-2">
                        <PipeThumbnail
                          itemName={item.name}
                          sku={item.sku}
                          itemType={item.itemType}
                          size="sm"
                          className="size-6"
                        />
                        <span className="font-mono text-xs text-slate-500">
                          {item.sku}
                        </span>
                        <span>
                          · {item.name} — Libre: {availLabel}{" "}
                          {UNIT_TYPE_SHORT[item.unitType]}
                        </span>
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {selectedItem ? (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <PipeThumbnail
                    itemName={selectedItem.name}
                    sku={selectedItem.sku}
                    itemType={selectedItem.itemType}
                    size="sm"
                  />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      {selectedItem.name}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {selectedItem.sku}
                    </p>
                  </div>
                  {selectedItem.isCustomTube ? (
                    <Badge
                      variant="outline"
                      className="border-slate-200 bg-white text-[11px] text-slate-700"
                    >
                      Tubo Especial
                    </Badge>
                  ) : null}
                </div>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded border border-slate-200 bg-white px-2.5 py-2">
                  <p className="text-slate-500">Físico Total</p>
                  <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                    {formatDecimalQuantity(
                      selectedItem.currentStock,
                      selectedItem.unitType
                    )}{" "}
                    {unitShort}
                  </p>
                </div>
                <div className="rounded border border-amber-200 bg-amber-50/70 px-2.5 py-2">
                  <p className="text-amber-800">Ya Bloqueado</p>
                  <p className="mt-0.5 font-semibold text-amber-900 tabular-nums">
                    {formatDecimalQuantity(
                      selectedItem.reservedStock,
                      selectedItem.unitType
                    )}{" "}
                    {unitShort}
                  </p>
                </div>
                <div className="rounded border border-emerald-200 bg-emerald-50/70 px-2.5 py-2">
                  <p className="text-emerald-800">Disponible Libre</p>
                  <p className="mt-0.5 font-semibold text-emerald-900 tabular-nums">
                    {formatDecimalQuantity(
                      selectedItem.availableStock,
                      selectedItem.unitType
                    )}{" "}
                    {unitShort}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="reserve-client">Cliente</Label>
            <Select value={clientId} onValueChange={setClientId}>
              <SelectTrigger id="reserve-client" className="w-full">
                <SelectValue placeholder="Selecciona el cliente..." />
              </SelectTrigger>
              <SelectContent>
                {clients.map((client) => (
                  <SelectItem key={client.id} value={client.id}>
                    {client.name}
                    {client.documentNit ? ` · NIT ${client.documentNit}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reserve-quantity">
                Cantidad a bloquear {unitShort ? `(${unitShort})` : ""}
              </Label>
              <Input
                id="reserve-quantity"
                type="text"
                inputMode={isIntegerUnit ? "numeric" : "decimal"}
                placeholder={isIntegerUnit ? "Ej. 40" : "Ej. 25.500"}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reserve-commitment">
                Fecha compromiso entrega (opcional)
              </Label>
              <Input
                id="reserve-commitment"
                type="date"
                value={commitmentDate}
                onChange={(e) => setCommitmentDate(e.target.value)}
              />
            </div>
          </div>

          {selectedItem && hasPositiveQty ? (
            exceedsAvailable || hasInvalidFraction ? (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div>
                  {hasInvalidFraction ? (
                    <p className="font-medium">
                      Este producto se controla por unidades enteras. Ingresa un
                      valor sin decimales.
                    </p>
                  ) : (
                    <>
                      <p className="font-semibold">
                        Stock libre insuficiente para bloquear esta cantidad.
                      </p>
                      <p className="mt-0.5">
                        Solo hay{" "}
                        <span className="font-semibold tabular-nums">
                          {formatDecimalQuantity(
                            selectedItem.availableStock,
                            selectedItem.unitType
                          )}{" "}
                          {unitShort}
                        </span>{" "}
                        libres en bodega.
                      </p>
                    </>
                  )}
                </div>
              </div>
            ) : remainingAfterReserve !== null ? (
              <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <div>
                  <p className="font-semibold">
                    Stock suficiente para apartar.
                  </p>
                  <p className="mt-0.5">
                    Después de esta reserva quedarán{" "}
                    <span className="font-semibold tabular-nums">
                      {formatDecimalQuantity(
                        remainingAfterReserve,
                        selectedItem.unitType
                      )}{" "}
                      {unitShort}
                    </span>{" "}
                    libres para otros clientes.
                  </p>
                </div>
              </div>
            ) : null
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="reserve-notes">
              Observaciones / Obra o Pedido (opcional)
            </Label>
            <Textarea
              id="reserve-notes"
              rows={2}
              placeholder="Ej. Pedido obra Fase 2, camión recoge el viernes a las 8 a.m."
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
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending || exceedsAvailable || hasInvalidFraction}
              className="gap-2"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              Bloquear Stock
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
