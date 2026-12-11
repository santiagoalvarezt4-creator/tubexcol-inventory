"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createSaleOrderAction } from "@/actions/sales.actions";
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
import { UnitType } from "@/generated/prisma/enums";
import {
  compareDecimalStrings,
  divideDecimalStrings,
  multiplyDecimalStrings,
  parseDecimalToScaled,
  subtractDecimalStrings,
  sumDecimalStrings,
} from "@/lib/decimal-string";
import { formatCop, formatDecimalQuantity } from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  CommercialClientOption,
  CommercialItemOption,
} from "@/lib/queries/commercial.queries";

export interface CreateSaleDialogProps {
  readonly clients: readonly CommercialClientOption[];
  readonly items: readonly CommercialItemOption[];
  readonly canViewPrices: boolean;
}

interface DraftSaleLine {
  readonly key: string;
  readonly itemId: string;
  readonly quantitySold: string;
  readonly unitPrice: string;
}

function createEmptyLine(index: number): DraftSaleLine {
  return {
    key: `line-${index}-${Date.now()}`,
    itemId: "",
    quantitySold: "",
    unitPrice: "",
  };
}

function summarizeRawMaterialCheck(
  item: CommercialItemOption,
  missingQty: string
): string {
  const recipe = item.activeRecipe;
  if (!recipe || recipe.ingredients.length === 0) {
    return "Sin receta activa: Ingeniería asignará fórmula en planta.";
  }

  const batchFactor = divideDecimalStrings(
    missingQty,
    recipe.outputQuantity,
    3,
    3
  );
  if (!batchFactor) {
    return `Receta activa ${recipe.code} disponible para producción.`;
  }

  const missingMaterials: string[] = [];
  for (const ing of recipe.ingredients) {
    const required = multiplyDecimalStrings(
      batchFactor,
      ing.quantityRequired,
      3,
      3,
      3
    );
    if (
      required &&
      compareDecimalStrings(required, ing.availableStock, 3) > 0
    ) {
      missingMaterials.push(ing.name);
    }
  }

  if (missingMaterials.length === 0) {
    return `Materia prima suficiente en almacén (receta ${recipe.code}).`;
  }

  const preview = missingMaterials.slice(0, 2).join(", ");
  return `Falta materia prima en almacén (${preview} · receta ${recipe.code}).`;
}

export function CreateSaleDialog({
  clients,
  items,
  canViewPrices,
}: CreateSaleDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState("");
  const [commitmentDate, setCommitmentDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<readonly DraftSaleLine[]>([
    createEmptyLine(1),
  ]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const itemsById = new Map<string, CommercialItemOption>(
    items.map((item) => [item.id, item])
  );

  function resetForm(): void {
    setClientId("");
    setCommitmentDate("");
    setNotes("");
    setLines([createEmptyLine(1)]);
    setErrorMessage(null);
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetForm();
    }
  }

  function addLine(): void {
    setLines((prev) => [...prev, createEmptyLine(prev.length + 1)]);
  }

  function removeLine(key: string): void {
    setLines((prev) =>
      prev.length <= 1 ? prev : prev.filter((line) => line.key !== key)
    );
  }

  function updateLine(
    key: string,
    patch: Partial<Omit<DraftSaleLine, "key">>
  ): void {
    setLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line))
    );
  }

  const lineDiagnostics = lines.map((line) => {
    const item = itemsById.get(line.itemId) ?? null;
    const normalizedQty = line.quantitySold.trim().replace(",", ".");
    const normalizedPrice = line.unitPrice.trim().replace(",", ".");
    const isIntegerUnit =
      item?.unitType === UnitType.UNIDAD || item?.unitType === UnitType.PIEZA;

    const parsedQty =
      normalizedQty.length > 0 ? parseDecimalToScaled(normalizedQty, 3) : null;
    const validPositiveQty = parsedQty !== null && parsedQty > BigInt(0);

    const invalidFraction =
      Boolean(item) &&
      isIntegerUnit &&
      normalizedQty.length > 0 &&
      !/^\d+$/.test(normalizedQty);

    const safeAvailable =
      item && compareDecimalStrings(item.availableStock, "0", 3) > 0
        ? item.availableStock
        : "0.000";

    const exceedsStock =
      item !== null &&
      validPositiveQty &&
      compareDecimalStrings(normalizedQty, safeAvailable, 3) > 0;

    const missingQty =
      exceedsStock && item
        ? subtractDecimalStrings(normalizedQty, safeAvailable, 3)
        : null;

    const rawMaterialPhrase =
      exceedsStock && item && missingQty
        ? summarizeRawMaterialCheck(item, missingQty)
        : null;

    const lineSubtotal =
      canViewPrices && validPositiveQty && normalizedPrice.length > 0
        ? multiplyDecimalStrings(normalizedQty, normalizedPrice, 3, 2, 2)
        : null;

    return {
      line,
      item,
      normalizedQty,
      normalizedPrice,
      isIntegerUnit,
      validPositiveQty,
      invalidFraction,
      safeAvailable,
      exceedsStock,
      missingQty,
      rawMaterialPhrase,
      lineSubtotal,
    };
  });

  const hasFractionConflict = lineDiagnostics.some((d) => d.invalidFraction);

  const estimatedOrderTotal = canViewPrices
    ? sumDecimalStrings(
        lineDiagnostics
          .map((d) => d.lineSubtotal)
          .filter((v): v is string => v !== null),
        2
      )
    : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);

    if (!clientId) {
      setErrorMessage("Selecciona el cliente de la venta.");
      return;
    }

    const usedItemIds = new Set<string>();
    for (const diag of lineDiagnostics) {
      if (!diag.item) {
        setErrorMessage("Selecciona el producto en todas las líneas.");
        return;
      }
      if (usedItemIds.has(diag.item.id)) {
        setErrorMessage(
          `El producto ${diag.item.sku} está repetido en dos líneas. Unifícalo en una sola.`
        );
        return;
      }
      usedItemIds.add(diag.item.id);

      if (!diag.validPositiveQty) {
        setErrorMessage(
          `Ingresa una cantidad mayor a cero para ${diag.item.sku}.`
        );
        return;
      }
      if (diag.invalidFraction) {
        setErrorMessage(
          `La cantidad de ${diag.item.sku} debe ser un número entero.`
        );
        return;
      }
    }

    startTransition(async () => {
      const result = await createSaleOrderAction({
        clientId,
        commitmentDate: commitmentDate || undefined,
        pendingProduction: false,
        notes: notes.trim() || undefined,
        items: lineDiagnostics.map((diag) => ({
          itemId: diag.line.itemId,
          quantitySold: diag.normalizedQty,
          unitPrice: canViewPrices ? diag.normalizedPrice || "0.00" : "0.00",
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
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" className="gap-2">
          <Plus className="h-4 w-4" />
          Nueva Venta / Despacho
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <ShoppingCart className="text-primary h-4 w-4" />
            Registrar Nueva Venta o Despacho
          </DialogTitle>
          <DialogDescription>
            Genera un código único <span className="font-mono">VTA-...</span>{" "}
            para seguimiento de entrega y control de devoluciones.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sale-client">Cliente</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger id="sale-client" className="w-full">
                  <SelectValue placeholder="Selecciona un cliente..." />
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

            <div className="space-y-1.5">
              <Label htmlFor="sale-commitment">
                Fecha compromiso entrega (opcional)
              </Label>
              <Input
                id="sale-commitment"
                type="date"
                value={commitmentDate}
                onChange={(e) => setCommitmentDate(e.target.value)}
              />
            </div>
          </div>

          {/* Líneas de productos */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold text-slate-900">
                Productos del pedido
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLine}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar línea
              </Button>
            </div>

            <div className="space-y-3">
              {lineDiagnostics.map((diag, idx) => {
                const unitShort = diag.item
                  ? UNIT_TYPE_SHORT[diag.item.unitType]
                  : "";
                return (
                  <div
                    key={diag.line.key}
                    className="rounded-md border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2">
                      <span className="text-xs font-medium text-slate-500">
                        Línea {idx + 1}
                      </span>
                      {lines.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeLine(diag.line.key)}
                          className="h-7 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                          Quitar
                        </Button>
                      ) : null}
                    </div>

                    <div
                      className={`grid grid-cols-1 gap-3 ${
                        canViewPrices ? "sm:grid-cols-12" : "sm:grid-cols-10"
                      }`}
                    >
                      <div
                        className={
                          canViewPrices ? "sm:col-span-6" : "sm:col-span-7"
                        }
                      >
                        <Label
                          htmlFor={`sale-item-${diag.line.key}`}
                          className="text-xs"
                        >
                          Producto
                        </Label>
                        <Select
                          value={diag.line.itemId}
                          onValueChange={(value) =>
                            updateLine(diag.line.key, { itemId: value })
                          }
                        >
                          <SelectTrigger
                            id={`sale-item-${diag.line.key}`}
                            className="mt-1 w-full"
                          >
                            <SelectValue placeholder="Selecciona tubo o accesorio..." />
                          </SelectTrigger>
                          <SelectContent>
                            {items.map((item) => (
                              <SelectItem key={item.id} value={item.id}>
                                <span className="inline-flex items-center gap-2">
                                  <PipeThumbnail
                                    itemName={item.name}
                                    sku={item.sku}
                                    itemType={item.itemType}
                                    size="sm"
                                    className="size-6"
                                  />
                                  <span>
                                    {item.sku} · {item.name} (Libre:{" "}
                                    {formatDecimalQuantity(
                                      item.availableStock,
                                      item.unitType
                                    )}{" "}
                                    {UNIT_TYPE_SHORT[item.unitType]})
                                  </span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div
                        className={
                          canViewPrices ? "sm:col-span-3" : "sm:col-span-3"
                        }
                      >
                        <Label
                          htmlFor={`sale-qty-${diag.line.key}`}
                          className="text-xs"
                        >
                          Cantidad {unitShort ? `(${unitShort})` : ""}
                        </Label>
                        <Input
                          id={`sale-qty-${diag.line.key}`}
                          type="text"
                          inputMode={diag.isIntegerUnit ? "numeric" : "decimal"}
                          placeholder={diag.isIntegerUnit ? "Ej. 20" : "10.000"}
                          value={diag.line.quantitySold}
                          onChange={(e) =>
                            updateLine(diag.line.key, {
                              quantitySold: e.target.value,
                            })
                          }
                          className="mt-1"
                          required
                        />
                      </div>

                      {canViewPrices ? (
                        <div className="sm:col-span-3">
                          <Label
                            htmlFor={`sale-price-${diag.line.key}`}
                            className="text-xs"
                          >
                            Precio Unit. (COP)
                          </Label>
                          <Input
                            id={`sale-price-${diag.line.key}`}
                            type="text"
                            inputMode="decimal"
                            placeholder="Ej. 48500"
                            value={diag.line.unitPrice}
                            onChange={(e) =>
                              updateLine(diag.line.key, {
                                unitPrice: e.target.value,
                              })
                            }
                            className="mt-1"
                          />
                        </div>
                      ) : null}
                    </div>

                    {diag.item ? (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                        <div className="flex items-center gap-2.5">
                          <PipeThumbnail
                            itemName={diag.item.name}
                            sku={diag.item.sku}
                            itemType={diag.item.itemType}
                            size="sm"
                          />
                          <span className="text-slate-500">
                            Libre en bodega:{" "}
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {formatDecimalQuantity(
                                diag.safeAvailable,
                                diag.item.unitType
                              )}{" "}
                              {unitShort}
                            </span>
                          </span>
                        </div>
                        {canViewPrices && diag.lineSubtotal !== null ? (
                          <span className="font-medium text-slate-700 tabular-nums">
                            Subtotal: {formatCop(diag.lineSubtotal)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {diag.exceedsStock &&
                    diag.item &&
                    diag.missingQty &&
                    diag.rawMaterialPhrase ? (
                      <div className="mt-2 text-xs leading-snug text-slate-600">
                        <p className="font-medium text-slate-800">
                          Se tomarán{" "}
                          {formatDecimalQuantity(
                            diag.safeAvailable,
                            diag.item.unitType
                          )}{" "}
                          {unitShort} de bodega y se creará orden de producción
                          por{" "}
                          {formatDecimalQuantity(
                            diag.missingQty,
                            diag.item.unitType
                          )}{" "}
                          {unitShort} faltantes.
                        </p>
                        <p className="text-slate-500">
                          {diag.rawMaterialPhrase}
                        </p>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {canViewPrices && estimatedOrderTotal !== null ? (
            <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm">
              <span className="font-medium text-slate-700">
                Valor Total Estimado (COP)
              </span>
              <span className="text-base font-semibold text-slate-900 tabular-nums">
                {formatCop(estimatedOrderTotal)}
              </span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="sale-notes">
              Observaciones / Dirección de obra o remisión (opcional)
            </Label>
            <Textarea
              id="sale-notes"
              rows={2}
              placeholder="Ej. Despacho en camión propio, entregar en portería norte."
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
              disabled={isPending || hasFractionConflict}
              className="gap-2"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShoppingCart className="h-4 w-4" />
              )}
              Registrar Venta
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
