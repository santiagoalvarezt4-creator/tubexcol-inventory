"use client";

import {
  useMemo,
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Recycle,
} from "lucide-react";
import { toast } from "sonner";
import {
  completeProductionOrderAction,
  type ProductionFieldErrors,
} from "@/actions/production.actions";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { UnitType } from "@/generated/prisma/enums";
import {
  compareDecimalStrings,
  divideDecimalStrings,
  multiplyDecimalStrings,
  parseDecimalToScaled,
  subtractDecimalStrings,
  sumDecimalStrings,
} from "@/lib/decimal-string";
import { formatDecimalQuantity } from "@/lib/format";
import type {
  ProductionLocationOption,
  ProductionOrderRowView,
} from "@/lib/queries/production.queries";

const UNIT_SHORT: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Ud",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "Pza",
  [UnitType.GALON]: "Gal",
};

export interface CompleteOrderDialogProps {
  readonly order: ProductionOrderRowView;
  readonly locations: readonly ProductionLocationOption[];
  readonly scrapItemLabel: string | null;
}

export function CompleteOrderDialog({
  order,
  locations,
  scrapItemLabel,
}: CompleteOrderDialogProps): ReactElement {
  const router = useRouter();
  const defaultFinishedLocation =
    locations.find((l) => l.name === "Bodega Producto Terminado")?.id ??
    locations[0]?.id ??
    "";
  const defaultScrapLocation =
    locations.find((l) => l.name === "Zona Scrap / Reproceso")?.id ??
    locations[0]?.id ??
    "";

  const initialProduced =
    order.item.unitType === UnitType.UNIDAD ||
    order.item.unitType === UnitType.PIEZA
      ? (order.targetQuantity.split(".")[0] ?? order.targetQuantity)
      : order.targetQuantity;

  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [producedQuantity, setProducedQuantity] =
    useState<string>(initialProduced);
  const [scrapQuantityKg, setScrapQuantityKg] = useState<string>("0");
  const [targetLocationId, setTargetLocationId] = useState<string>(
    defaultFinishedLocation
  );
  const [scrapLocationId, setScrapLocationId] =
    useState<string>(defaultScrapLocation);
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ProductionFieldErrors>({});

  const consumptionPreview = useMemo(() => {
    const prodScaled = parseDecimalToScaled(producedQuantity, 3);
    const scrapScaled = parseDecimalToScaled(scrapQuantityKg || "0", 3);
    if (
      prodScaled === null ||
      prodScaled <= BigInt(0) ||
      scrapScaled === null ||
      scrapScaled < BigInt(0)
    ) {
      return null;
    }

    const goodFactor = divideDecimalStrings(
      producedQuantity,
      order.recipe.outputQuantity,
      3,
      6
    );
    if (!goodFactor) {
      return null;
    }

    const totalRecipeKgScaled =
      parseDecimalToScaled(order.recipe.totalWeightKg, 3) ?? BigInt(0);
    const scrapFactor =
      scrapScaled > BigInt(0) && totalRecipeKgScaled > BigInt(0)
        ? (divideDecimalStrings(
            scrapQuantityKg || "0",
            order.recipe.totalWeightKg,
            3,
            6
          ) ?? "0.000000")
        : "0.000000";

    const effectiveKgFactor = sumDecimalStrings([goodFactor, scrapFactor], 6);

    let shortageCount = 0;
    const rows = order.recipe.ingredients.map((ing) => {
      const factor =
        ing.unitType === UnitType.KG ? effectiveKgFactor : goodFactor;
      const toDeduct =
        multiplyDecimalStrings(ing.quantityRequired, factor, 3, 6, 3) ??
        "0.000";
      const enough =
        compareDecimalStrings(ing.availableStock, toDeduct, 3) >= 0;

      if (!enough) {
        shortageCount += 1;
      }

      const shortage = enough
        ? null
        : (subtractDecimalStrings(toDeduct, ing.availableStock, 3) ?? "0.000");

      return {
        ...ing,
        toDeduct,
        shortage,
      };
    });

    const totalDeductedKg = sumDecimalStrings(
      rows
        .filter((row) => row.unitType === UnitType.KG)
        .map((row) => row.toDeduct),
      3
    );

    return {
      rows,
      shortageCount,
      totalDeductedKg,
      hasScrap: scrapScaled > BigInt(0),
    };
  }, [producedQuantity, scrapQuantityKg, order.recipe]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await completeProductionOrderAction({
        orderId: order.id,
        producedQuantity,
        scrapQuantityKg: scrapQuantityKg.trim() || "0",
        targetLocationId,
        scrapLocationId,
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
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          className="h-8 cursor-pointer rounded-md px-3 text-xs font-semibold"
        >
          <ClipboardCheck className="size-3.5" />
          Cerrar Turno y Enviar a Almacén
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Cierre de turno · {order.orderCode} ({order.machine.code})
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Producto:{" "}
            <strong className="text-slate-900">
              {order.item.sku} — {order.item.name}
            </strong>{" "}
            · Receta <span className="font-mono">{order.recipe.code}</span>. Al
            confirmar se descuenta materia prima, se carga el lote bueno en
            almacén y se registra el Scrap.
          </DialogDescription>
        </DialogHeader>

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
          <div className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label
                htmlFor={`close-prod-${order.id}`}
                className="text-xs font-semibold text-slate-900"
              >
                1. ¿Cuántos tubos buenos van para Almacén?
              </Label>
              <Input
                id={`close-prod-${order.id}`}
                type="text"
                inputMode="decimal"
                required
                value={producedQuantity}
                onChange={(event) => setProducedQuantity(event.target.value)}
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.producedQuantity?.[0])}
                className="h-9 bg-white text-right text-sm font-semibold tabular-nums"
              />
              <p className="text-[11px] text-slate-500">
                Meta planeada:{" "}
                <strong className="tabular-nums">
                  {formatDecimalQuantity(
                    order.targetQuantity,
                    order.item.unitType
                  )}
                </strong>{" "}
                {UNIT_SHORT[order.item.unitType]}
              </p>
              {fieldErrors.producedQuantity?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.producedQuantity[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor={`close-loc-${order.id}`}
                className="text-xs font-semibold text-slate-900"
              >
                Bodega destino (tubos conformes)
              </Label>
              <Select
                value={targetLocationId}
                onValueChange={setTargetLocationId}
                disabled={isPending}
              >
                <SelectTrigger
                  id={`close-loc-${order.id}`}
                  className="h-9 w-full bg-white"
                >
                  <SelectValue placeholder="Selecciona bodega" />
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

          <div className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label
                htmlFor={`close-scrap-${order.id}`}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-900"
              >
                <Recycle className="size-3.5 text-teal-600" />
                2. ¿Cuántos Kg de Scrap salieron?
              </Label>
              <Input
                id={`close-scrap-${order.id}`}
                type="text"
                inputMode="decimal"
                value={scrapQuantityKg}
                onChange={(event) => setScrapQuantityKg(event.target.value)}
                placeholder="0"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.scrapQuantityKg?.[0])}
                className="h-9 bg-white text-right text-sm font-semibold tabular-nums"
              />
              <p className="text-[11px] text-slate-500">
                {scrapItemLabel
                  ? `Se sumará como reutilizable a ${scrapItemLabel}`
                  : "Ingresa 0 si no hubo desperdicio"}
              </p>
              {fieldErrors.scrapQuantityKg?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.scrapQuantityKg[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor={`close-scrap-loc-${order.id}`}
                className="text-xs font-semibold text-slate-900"
              >
                Ubicación del lote de Scrap
              </Label>
              <Select
                value={scrapLocationId}
                onValueChange={setScrapLocationId}
                disabled={isPending}
              >
                <SelectTrigger
                  id={`close-scrap-loc-${order.id}`}
                  className="h-9 w-full bg-white"
                >
                  <SelectValue placeholder="Zona Scrap" />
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

          <div className="rounded-md border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                Vista previa: Materia prima a descontar automáticamente
              </p>
              {consumptionPreview ? (
                <span className="text-xs font-semibold text-slate-900 tabular-nums">
                  Total mezcla:{" "}
                  {formatDecimalQuantity(
                    consumptionPreview.totalDeductedKg,
                    UnitType.KG
                  )}{" "}
                  Kg
                </span>
              ) : null}
            </div>

            {consumptionPreview ? (
              <>
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                      <TableHead className="px-3.5 text-[11px] font-semibold text-slate-600 uppercase">
                        Material
                      </TableHead>
                      <TableHead className="px-3 text-right text-[11px] font-semibold text-slate-600 uppercase">
                        A descontar
                      </TableHead>
                      <TableHead className="px-3 text-right text-[11px] font-semibold text-slate-600 uppercase">
                        Disponible
                      </TableHead>
                      <TableHead className="px-3.5 text-right text-[11px] font-semibold text-slate-600 uppercase">
                        Estado
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {consumptionPreview.rows.map((row) => {
                      const unitLabel = UNIT_SHORT[row.unitType];
                      return (
                        <TableRow
                          key={row.materialItemId}
                          className="border-slate-200"
                        >
                          <TableCell className="px-3.5 py-2 text-xs">
                            <span className="font-medium text-slate-900">
                              {row.materialName}
                            </span>
                            <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                              {row.materialSku}
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-2 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            -{formatDecimalQuantity(row.toDeduct, row.unitType)}{" "}
                            {unitLabel}
                          </TableCell>
                          <TableCell className="px-3 py-2 text-right text-xs text-slate-700 tabular-nums">
                            {formatDecimalQuantity(
                              row.availableStock,
                              row.unitType
                            )}{" "}
                            {unitLabel}
                          </TableCell>
                          <TableCell className="px-3.5 py-2 text-right text-xs tabular-nums">
                            {row.shortage ? (
                              <span className="font-semibold text-red-700">
                                Faltan{" "}
                                {formatDecimalQuantity(
                                  row.shortage,
                                  row.unitType
                                )}{" "}
                                {unitLabel}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="size-3" />
                                Alcanza
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                {consumptionPreview.shortageCount > 0 ? (
                  <div className="flex items-center gap-2 border-t border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>
                      No hay stock disponible suficiente para descontar{" "}
                      {consumptionPreview.shortageCount}{" "}
                      {consumptionPreview.shortageCount === 1
                        ? "material"
                        : "materiales"}
                      . Registra primero la recepción de materia prima.
                    </span>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="px-3.5 py-4 text-xs text-slate-500">
                Ingresa una cantidad válida de tubos buenos para calcular el
                descuento exacto de insumos.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor={`close-notes-${order.id}`}
              className="text-slate-800"
            >
              Observaciones de cierre (opcional)
            </Label>
            <Textarea
              id={`close-notes-${order.id}`}
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Espesor de pared dentro de norma NTC, purga de arranque enviada a molino..."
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
              disabled={
                isPending ||
                !consumptionPreview ||
                consumptionPreview.shortageCount > 0
              }
              className="cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Liquidando turno...
                </>
              ) : (
                "Confirmar cierre y cargar a almacén"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
