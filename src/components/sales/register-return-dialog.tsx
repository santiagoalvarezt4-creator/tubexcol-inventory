"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { registerSaleReturnAction } from "@/actions/sales.actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
} from "@/lib/decimal-string";
import { formatDecimalQuantity } from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  CommercialLocationOption,
  SaleOrderBaseRow,
  SaleOrderItemBaseRow,
} from "@/lib/queries/commercial.queries";

export interface ReturnableSaleTarget extends SaleOrderBaseRow {
  readonly items: readonly SaleOrderItemBaseRow[];
}

export interface RegisterReturnDialogProps {
  readonly saleOrder: ReturnableSaleTarget | null;
  readonly locations: readonly CommercialLocationOption[];
  readonly onClose: () => void;
}

function findPreferredLocationId(
  locations: readonly CommercialLocationOption[],
  isDefective: boolean
): string {
  if (isDefective) {
    const scrapZone = locations.find(
      (loc) =>
        loc.name.toLowerCase().includes("scrap") ||
        loc.name.toLowerCase().includes("reproceso")
    );
    if (scrapZone) {
      return scrapZone.id;
    }
  } else {
    const finishedWarehouse = locations.find((loc) =>
      loc.name.toLowerCase().includes("producto terminado")
    );
    if (finishedWarehouse) {
      return finishedWarehouse.id;
    }
  }
  return locations[0]?.id ?? "";
}

function RegisterReturnForm({
  saleOrder,
  locations,
  onClose,
}: {
  readonly saleOrder: ReturnableSaleTarget;
  readonly locations: readonly CommercialLocationOption[];
  readonly onClose: () => void;
}): ReactElement {
  const router = useRouter();
  const returnableLines = saleOrder.items.filter(
    (line) => compareDecimalStrings(line.remainingReturnable, "0", 3) > 0
  );

  const [saleOrderItemId, setSaleOrderItemId] = useState(
    returnableLines[0]?.id ?? ""
  );
  const [quantityReturned, setQuantityReturned] = useState("");
  const [isDefective, setIsDefective] = useState(false);
  const [locationId, setLocationId] = useState(() =>
    findPreferredLocationId(locations, false)
  );
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedLine =
    returnableLines.find((line) => line.id === saleOrderItemId) ?? null;

  const isIntegerUnit =
    selectedLine?.unitType === UnitType.UNIDAD ||
    selectedLine?.unitType === UnitType.PIEZA;

  const unitShort = selectedLine ? UNIT_TYPE_SHORT[selectedLine.unitType] : "";
  const normalizedQty = quantityReturned.trim().replace(",", ".");
  const parsedQty =
    normalizedQty.length > 0 ? parseDecimalToScaled(normalizedQty, 3) : null;
  const hasPositiveQty = parsedQty !== null && parsedQty > BigInt(0);

  const invalidFraction =
    Boolean(selectedLine) &&
    isIntegerUnit &&
    normalizedQty.length > 0 &&
    !/^\d+$/.test(normalizedQty);

  const exceedsReturnable =
    selectedLine !== null &&
    hasPositiveQty &&
    compareDecimalStrings(normalizedQty, selectedLine.remainingReturnable, 3) >
      0;

  function handleDefectiveToggle(nextDefective: boolean): void {
    setIsDefective(nextDefective);
    setLocationId(findPreferredLocationId(locations, nextDefective));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);

    if (!selectedLine) {
      setErrorMessage("Selecciona el producto devuelto por el cliente.");
      return;
    }
    if (!hasPositiveQty) {
      setErrorMessage("Ingresa una cantidad devuelta mayor a cero.");
      return;
    }
    if (invalidFraction) {
      setErrorMessage("La cantidad devuelta debe ser un número entero.");
      return;
    }
    if (exceedsReturnable) {
      setErrorMessage(
        "No puedes devolver una cantidad mayor a la pendiente por retornar."
      );
      return;
    }
    if (!locationId) {
      setErrorMessage("Selecciona la bodega donde reingresará la mercancía.");
      return;
    }
    if (notes.trim().length < 5) {
      setErrorMessage(
        "Describe brevemente el motivo de la devolución (mínimo 5 caracteres)."
      );
      return;
    }

    startTransition(async () => {
      const result = await registerSaleReturnAction({
        saleOrderId: saleOrder.id,
        saleOrderItemId: selectedLine.id,
        quantityReturned: normalizedQty,
        locationId,
        isDefective,
        notes: notes.trim(),
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      onClose();
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono font-semibold text-slate-900">
            {saleOrder.saleCode}
          </span>
          <span className="font-medium text-slate-700">
            {saleOrder.client.name}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="return-line">Producto devuelto</Label>
        <Select value={saleOrderItemId} onValueChange={setSaleOrderItemId}>
          <SelectTrigger id="return-line" className="w-full">
            <SelectValue placeholder="Selecciona la línea vendida..." />
          </SelectTrigger>
          <SelectContent>
            {returnableLines.map((line) => (
              <SelectItem key={line.id} value={line.id}>
                {line.sku} · {line.name} (Máx. retornable:{" "}
                {formatDecimalQuantity(line.remainingReturnable, line.unitType)}{" "}
                {UNIT_TYPE_SHORT[line.unitType]})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selectedLine ? (
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="rounded border border-slate-200 bg-white px-2.5 py-2">
            <p className="text-slate-500">Vendido</p>
            <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
              {formatDecimalQuantity(
                selectedLine.quantitySold,
                selectedLine.unitType
              )}{" "}
              {unitShort}
            </p>
          </div>
          <div className="rounded border border-slate-200 bg-white px-2.5 py-2">
            <p className="text-slate-500">Ya Devuelto</p>
            <p className="mt-0.5 font-semibold text-slate-700 tabular-nums">
              {formatDecimalQuantity(
                selectedLine.quantityReturned,
                selectedLine.unitType
              )}{" "}
              {unitShort}
            </p>
          </div>
          <div className="border-primary/30 bg-primary/5 rounded border px-2.5 py-2">
            <p className="text-primary">Máx. Retornable</p>
            <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
              {formatDecimalQuantity(
                selectedLine.remainingReturnable,
                selectedLine.unitType
              )}{" "}
              {unitShort}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="return-qty">
            Cantidad que devuelve {unitShort ? `(${unitShort})` : ""}
          </Label>
          <Input
            id="return-qty"
            type="text"
            inputMode={isIntegerUnit ? "numeric" : "decimal"}
            placeholder={isIntegerUnit ? "Ej. 5" : "Ej. 12.500"}
            value={quantityReturned}
            onChange={(e) => setQuantityReturned(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="return-location">Bodega de reingreso</Label>
          <Select value={locationId} onValueChange={setLocationId}>
            <SelectTrigger id="return-location" className="w-full">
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

      {/* Estado físico del material devuelto */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => handleDefectiveToggle(false)}
          className={`flex items-start gap-2 rounded-md border p-3 text-left text-xs transition-colors ${
            !isDefective
              ? "border-emerald-500 bg-emerald-50/70 text-emerald-950"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <CheckCircle2
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              !isDefective ? "text-emerald-600" : "text-slate-400"
            }`}
          />
          <div>
            <p className="font-semibold">Material Conforme (Buen estado)</p>
            <p className="mt-0.5 text-[11px] opacity-85">
              Crea lote EN ALMACÉN y vuelve a sumar al stock vendible.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleDefectiveToggle(true)}
          className={`flex items-start gap-2 rounded-md border p-3 text-left text-xs transition-colors ${
            isDefective
              ? "border-amber-500 bg-amber-50 text-amber-950"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <AlertTriangle
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              isDefective ? "text-amber-600" : "text-slate-400"
            }`}
          />
          <div>
            <p className="font-semibold">Dañado / Para Reproceso</p>
            <p className="mt-0.5 text-[11px] opacity-85">
              Crea lote DEFECTUOSO REPROCESO aislado (no se suma a stock libre).
            </p>
          </div>
        </button>
      </div>

      {exceedsReturnable ? (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          La cantidad ingresada supera el máximo retornable de esta venta.
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="return-notes">
          Motivo de la devolución (obligatorio)
        </Label>
        <Textarea
          id="return-notes"
          rows={2}
          placeholder="Ej. Sobrante de obra en perfecto estado / Tubos con campana fisurada en descargue."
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
          onClick={onClose}
          disabled={isPending}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={isPending || exceedsReturnable || invalidFraction}
          className="gap-2"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RotateCcw className="h-4 w-4" />
          )}
          Confirmar Devolución
        </Button>
      </DialogFooter>
    </form>
  );
}

export function RegisterReturnDialog({
  saleOrder,
  locations,
  onClose,
}: RegisterReturnDialogProps): ReactElement {
  return (
    <Dialog
      open={saleOrder !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <RotateCcw className="text-primary h-4 w-4" />
            Registrar Devolución de Cliente
          </DialogTitle>
          <DialogDescription>
            Toda devolución queda ligada al código de venta original, genera un
            lote nuevo trazable y se registra en el Kardex.
          </DialogDescription>
        </DialogHeader>

        {saleOrder ? (
          <RegisterReturnForm
            key={saleOrder.id}
            saleOrder={saleOrder}
            locations={locations}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
