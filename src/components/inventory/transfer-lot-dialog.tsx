"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRightLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  updateLotPhysicalStateAction,
  type InventoryFieldErrors,
} from "@/actions/inventory.actions";
import { LotStatusBadge } from "@/components/inventory/lot-status-badge";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { LotStatus } from "@/generated/prisma/enums";
import { formatDecimalQuantity } from "@/lib/format";
import {
  LOT_ALLOWED_TRANSITIONS,
  LOT_STATUS_LABELS,
  UNIT_TYPE_SHORT,
} from "@/lib/inventory/constants";
import type {
  InventoryLotRow,
  LocationOption,
} from "@/lib/queries/inventory.queries";

export interface TransferLotDialogProps {
  readonly lot: InventoryLotRow;
  readonly locations: readonly LocationOption[];
}

export function TransferLotDialog({
  lot,
  locations,
}: TransferLotDialogProps): ReactElement {
  const router = useRouter();
  const allowedStatuses = LOT_ALLOWED_TRANSITIONS[lot.status];
  const isTerminal = allowedStatuses.length === 0;

  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [newStatus, setNewStatus] = useState<LotStatus>(lot.status);
  const [newLocationId, setNewLocationId] = useState<string>(lot.location.id);
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<InventoryFieldErrors>({});

  if (isTerminal) {
    return <span className="text-xs text-slate-400">Estado cerrado</span>;
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (nextOpen) {
      setNewStatus(lot.status);
      setNewLocationId(lot.location.id);
      setNotes("");
      setErrorMessage(null);
      setFieldErrors({});
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await updateLotPhysicalStateAction({
        lotId: lot.id,
        newStatus,
        newLocationId,
        notes,
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer rounded-md border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
        >
          <ArrowRightLeft className="size-3.5" />
          Mover / Cambiar Estado
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Mover o cambiar estado · {lot.lotBarcode}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Registra el cambio de ubicación o estado físico en el Kardex sin
            modificar el saldo físico total del ítem.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-slate-900">
              {lot.item.sku}
            </span>
            <LotStatusBadge status={lot.status} />
          </div>
          <p className="mt-1 font-medium text-slate-800">{lot.item.name}</p>
          <p className="mt-0.5 text-slate-600 tabular-nums">
            Cantidad del lote:{" "}
            <strong>
              {formatDecimalQuantity(lot.quantity, lot.item.unitType)}{" "}
              {UNIT_TYPE_SHORT[lot.item.unitType]}
            </strong>{" "}
            · Ubicación actual: <strong>{lot.location.name}</strong>
          </p>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="border-destructive/40 bg-destructive/5 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-xs"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor={`lot-status-${lot.id}`} className="text-slate-800">
              Nuevo estado físico
            </Label>
            <Select
              value={newStatus}
              onValueChange={(value) => {
                const matched = allowedStatuses.find((s) => s === value);
                if (matched) {
                  setNewStatus(matched);
                }
              }}
              disabled={isPending}
            >
              <SelectTrigger
                id={`lot-status-${lot.id}`}
                className="h-9 w-full bg-white"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {allowedStatuses.map((statusOption) => (
                  <SelectItem key={statusOption} value={statusOption}>
                    {LOT_STATUS_LABELS[statusOption]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`lot-loc-${lot.id}`} className="text-slate-800">
              Bodega / Ubicación destino
            </Label>
            <Select
              value={newLocationId}
              onValueChange={setNewLocationId}
              disabled={isPending}
            >
              <SelectTrigger
                id={`lot-loc-${lot.id}`}
                className="h-9 w-full bg-white"
                aria-invalid={Boolean(fieldErrors.newLocationId?.[0])}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`lot-notes-${lot.id}`} className="text-slate-800">
              Motivo o nota de traslado (opcional)
            </Label>
            <Textarea
              id={`lot-notes-${lot.id}`}
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Cargado en camión placa WXY-123 / Enviado a zona de reproceso por fisura en campana..."
              disabled={isPending}
              className="bg-white"
            />
          </div>

          <DialogFooter className="-mx-5 -mb-5 rounded-b-md border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
              className="cursor-pointer bg-white"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Actualizando...
                </>
              ) : (
                "Guardar cambio físico"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
