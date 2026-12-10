"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { registerManualAdjustmentAction } from "@/actions/kardex.actions";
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
  KardexItemOption,
  KardexLocationOption,
} from "@/lib/queries/kardex.queries";

export interface ManualAdjustmentDialogProps {
  readonly items: readonly KardexItemOption[];
  readonly locations: readonly KardexLocationOption[];
}

export function ManualAdjustmentDialog({
  items,
  locations,
}: ManualAdjustmentDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [itemId, setItemId] = useState("");
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [countedStock, setCountedStock] = useState("");
  const [referenceDoc, setReferenceDoc] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedItem = items.find((item) => item.id === itemId) ?? null;
  const isIntegerUnit =
    selectedItem?.unitType === UnitType.UNIDAD ||
    selectedItem?.unitType === UnitType.PIEZA;
  const unitShort = selectedItem ? UNIT_TYPE_SHORT[selectedItem.unitType] : "";

  const normalizedCount = countedStock.trim().replace(",", ".");
  const parsedCountScaled =
    normalizedCount.length > 0
      ? parseDecimalToScaled(normalizedCount, 3)
      : null;
  const isValidNonNegative =
    parsedCountScaled !== null && parsedCountScaled >= BigInt(0);

  const hasInvalidFraction =
    Boolean(selectedItem) &&
    isIntegerUnit &&
    normalizedCount.length > 0 &&
    !/^\d+$/.test(normalizedCount);

  const belowReserved =
    selectedItem !== null &&
    isValidNonNegative &&
    compareDecimalStrings(normalizedCount, selectedItem.reservedStock, 3) < 0;

  const delta =
    selectedItem && isValidNonNegative
      ? subtractDecimalStrings(normalizedCount, selectedItem.currentStock, 3)
      : null;

  const deltaCompare =
    delta !== null ? compareDecimalStrings(delta, "0", 3) : 0;
  const isZeroDiff =
    selectedItem !== null && isValidNonNegative && deltaCompare === 0;

  function resetForm(): void {
    setItemId("");
    setLocationId(locations[0]?.id ?? "");
    setCountedStock("");
    setReferenceDoc("");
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

    if (!selectedItem) {
      setErrorMessage("Selecciona el ítem a ajustar.");
      return;
    }
    if (!locationId) {
      setErrorMessage("Selecciona la bodega donde se realizó el conteo.");
      return;
    }
    if (!isValidNonNegative) {
      setErrorMessage("Ingresa una cantidad válida mayor o igual a cero.");
      return;
    }
    if (hasInvalidFraction) {
      setErrorMessage(
        "Para tubos o piezas el conteo físico debe ser un número entero."
      );
      return;
    }
    if (belowReserved) {
      setErrorMessage(
        "El conteo no puede ser menor al stock reservado bloqueado."
      );
      return;
    }
    if (isZeroDiff) {
      setErrorMessage(
        "El conteo ingresado es igual al saldo actual; no hay diferencia para ajustar."
      );
      return;
    }
    if (notes.trim().length < 5) {
      setErrorMessage(
        "Debes escribir una justificación de auditoría (mínimo 5 caracteres)."
      );
      return;
    }

    startTransition(async () => {
      const result = await registerManualAdjustmentAction({
        itemId: selectedItem.id,
        locationId,
        countedStock: normalizedCount,
        referenceDoc: referenceDoc.trim() || undefined,
        notes: notes.trim(),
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
          <ClipboardCheck className="h-4 w-4" />
          Registrar Ajuste Físico
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <ClipboardCheck className="text-primary h-4 w-4" />
            Ajuste de Inventario Físico (Auditoría)
          </DialogTitle>
          <DialogDescription>
            Registra la diferencia de un conteo físico como movimiento inmutable{" "}
            <span className="font-mono font-semibold">AJUSTE</span> en el
            Kardex. Acción exclusiva de Gerencia (ADMIN).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="adj-item">Ítem (Materia Prima o Producto)</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger id="adj-item" className="w-full">
                <SelectValue placeholder="Selecciona un ítem..." />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.sku} · {item.name} (Saldo:{" "}
                    {formatDecimalQuantity(item.currentStock, item.unitType)}{" "}
                    {UNIT_TYPE_SHORT[item.unitType]})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedItem ? (
            <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="rounded border border-slate-200 bg-white px-2.5 py-2">
                <p className="text-slate-500">Saldo Actual</p>
                <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {formatDecimalQuantity(
                    selectedItem.currentStock,
                    selectedItem.unitType
                  )}{" "}
                  {unitShort}
                </p>
              </div>
              <div className="rounded border border-amber-200 bg-amber-50/70 px-2.5 py-2">
                <p className="text-amber-800">Reservado (Mín.)</p>
                <p className="mt-0.5 font-semibold text-amber-900 tabular-nums">
                  {formatDecimalQuantity(
                    selectedItem.reservedStock,
                    selectedItem.unitType
                  )}{" "}
                  {unitShort}
                </p>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50/70 px-2.5 py-2">
                <p className="text-emerald-800">Libre Actual</p>
                <p className="mt-0.5 font-semibold text-emerald-900 tabular-nums">
                  {formatDecimalQuantity(
                    selectedItem.availableStock,
                    selectedItem.unitType
                  )}{" "}
                  {unitShort}
                </p>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="adj-count">
                Conteo Físico Real {unitShort ? `(${unitShort})` : ""}
              </Label>
              <Input
                id="adj-count"
                type="text"
                inputMode={isIntegerUnit ? "numeric" : "decimal"}
                placeholder={isIntegerUnit ? "Ej. 145" : "Ej. 1250.500"}
                value={countedStock}
                onChange={(e) => setCountedStock(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adj-location">Bodega del Conteo</Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger id="adj-location" className="w-full">
                  <SelectValue placeholder="Selecciona bodega..." />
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
          </div>

          {selectedItem && isValidNonNegative ? (
            hasInvalidFraction || belowReserved || isZeroDiff ? (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div>
                  {hasInvalidFraction ? (
                    <p className="font-medium">
                      Este ítem exige cantidades enteras sin decimales.
                    </p>
                  ) : belowReserved ? (
                    <p className="font-medium">
                      El conteo ({normalizedCount} {unitShort}) es inferior al
                      stock reservado bloqueado (
                      {formatDecimalQuantity(
                        selectedItem.reservedStock,
                        selectedItem.unitType
                      )}{" "}
                      {unitShort}). Libera las reservas antes de ajustar.
                    </p>
                  ) : (
                    <p className="font-medium">
                      El conteo coincide con el saldo en sistema; no hay
                      diferencia para ajustar.
                    </p>
                  )}
                </div>
              </div>
            ) : delta !== null ? (
              <div className="flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <div>
                  <p className="font-semibold">
                    Diferencia detectada:{" "}
                    <span className="font-mono tabular-nums">
                      {deltaCompare > 0 ? "+" : ""}
                      {formatDecimalQuantity(delta, selectedItem.unitType)}{" "}
                      {unitShort}
                    </span>{" "}
                    ({deltaCompare > 0 ? "Sobrante" : "Faltante"})
                  </p>
                  <p className="mt-0.5 text-sky-800">
                    El saldo físico cambiará de{" "}
                    <span className="font-semibold tabular-nums">
                      {formatDecimalQuantity(
                        selectedItem.currentStock,
                        selectedItem.unitType
                      )}
                    </span>{" "}
                    a{" "}
                    <span className="font-semibold tabular-nums">
                      {formatDecimalQuantity(
                        normalizedCount,
                        selectedItem.unitType
                      )}{" "}
                      {unitShort}
                    </span>
                    .
                  </p>
                </div>
              </div>
            ) : null
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="adj-doc">
              Acta / Documento de Auditoría (opcional)
            </Label>
            <Input
              id="adj-doc"
              type="text"
              placeholder="Ej. AUD-2026-12-01"
              value={referenceDoc}
              onChange={(e) => setReferenceDoc(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-notes">
              Motivo / Justificación de Auditoría (obligatorio)
            </Label>
            <Textarea
              id="adj-notes"
              rows={2}
              placeholder="Ej. Conteo cíclico mensual en estantería B3; se hallaron 2 tubos adicionales sin rotular."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              required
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
              disabled={
                isPending || hasInvalidFraction || belowReserved || isZeroDiff
              }
              className="gap-2"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ClipboardCheck className="h-4 w-4" />
              )}
              Confirmar Ajuste en Kardex
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
