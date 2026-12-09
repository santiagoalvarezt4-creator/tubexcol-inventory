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
  Copy,
  Loader2,
  Plus,
  Recycle,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  createRecipeAction,
  duplicateRecipeAction,
  type RecipeFieldErrors,
} from "@/actions/recipe.actions";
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
import { ItemType, UnitType } from "@/generated/prisma/enums";
import {
  multiplyDecimalStrings,
  parseDecimalToScaled,
  sumDecimalStrings,
} from "@/lib/decimal-string";
import { formatCop, formatDecimalQuantity } from "@/lib/format";
import type {
  CostAwareMaterialOption,
  CostAwareRecipeView,
  RecipeOutputItemOption,
  StandardMaterialOption,
  StandardRecipeView,
} from "@/lib/queries/recipe.queries";

interface IngredientDraftRow {
  readonly rowKey: string;
  readonly materialItemId: string;
  readonly quantityRequired: string;
}

const UNIT_SHORT: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Ud",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "Pza",
  [UnitType.GALON]: "Gal",
};

function isCostAwareMaterial(
  material: StandardMaterialOption | CostAwareMaterialOption
): material is CostAwareMaterialOption {
  return "unitCostCop" in material;
}

export interface RecipeFormDialogProps {
  readonly mode: "create" | "duplicate";
  readonly outputItems: readonly RecipeOutputItemOption[];
  readonly materialItems: readonly (
    StandardMaterialOption | CostAwareMaterialOption
  )[];
  readonly canViewCosts: boolean;
  readonly sourceRecipe?: StandardRecipeView | CostAwareRecipeView;
}

function buildInitialRows(
  mode: "create" | "duplicate",
  materialItems: readonly StandardMaterialOption[],
  sourceRecipe?: StandardRecipeView | CostAwareRecipeView
): IngredientDraftRow[] {
  if (mode === "duplicate" && sourceRecipe) {
    return sourceRecipe.ingredients.map((ing, index) => ({
      rowKey: `dup-${index}-${ing.materialItemId}`,
      materialItemId: ing.materialItemId,
      quantityRequired: ing.quantityRequired,
    }));
  }

  return [
    {
      rowKey: "row-1",
      materialItemId: materialItems[0]?.id ?? "",
      quantityRequired: "",
    },
  ];
}

export function RecipeFormDialog({
  mode,
  outputItems,
  materialItems,
  canViewCosts,
  sourceRecipe,
}: RecipeFormDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();

  const defaultCode =
    mode === "duplicate" && sourceRecipe ? `${sourceRecipe.code}-VAR` : "";
  const defaultName =
    mode === "duplicate" && sourceRecipe
      ? `${sourceRecipe.name} (Variante)`
      : "";
  const defaultOutputId =
    mode === "duplicate" && sourceRecipe
      ? sourceRecipe.outputItemId
      : (outputItems[0]?.id ?? "");

  const [code, setCode] = useState<string>(defaultCode);
  const [name, setName] = useState<string>(defaultName);
  const [outputItemId, setOutputItemId] = useState<string>(defaultOutputId);
  const [outputQuantity, setOutputQuantity] = useState<string>(
    mode === "duplicate" && sourceRecipe ? sourceRecipe.outputQuantity : "1"
  );
  const [notes, setNotes] = useState<string>(
    mode === "duplicate" && sourceRecipe ? (sourceRecipe.notes ?? "") : ""
  );
  const [rows, setRows] = useState<IngredientDraftRow[]>(() =>
    buildInitialRows(mode, materialItems, sourceRecipe)
  );
  const [nextKeySeq, setNextKeySeq] = useState<number>(10);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<RecipeFieldErrors>({});

  const materialById = useMemo(
    () => new Map(materialItems.map((item) => [item.id, item])),
    [materialItems]
  );

  const liveSummary = useMemo(() => {
    const kgValues: string[] = [];
    const scrapKgValues: string[] = [];
    const costValues: string[] = [];

    for (const row of rows) {
      const material = materialById.get(row.materialItemId);
      if (!material) {
        continue;
      }

      const scaledQty = parseDecimalToScaled(row.quantityRequired, 3);
      if (scaledQty === null || scaledQty <= BigInt(0)) {
        continue;
      }

      if (material.unitType === UnitType.KG) {
        kgValues.push(row.quantityRequired);
        if (material.itemType === ItemType.SCRAP) {
          scrapKgValues.push(row.quantityRequired);
        }
      }

      if (canViewCosts && isCostAwareMaterial(material)) {
        const lineCost = multiplyDecimalStrings(
          row.quantityRequired,
          material.unitCostCop,
          3,
          2,
          2
        );
        if (lineCost !== null) {
          costValues.push(lineCost);
        }
      }
    }

    const totalKg = sumDecimalStrings(kgValues, 3);
    const totalScrapKg = sumDecimalStrings(scrapKgValues, 3);
    const totalKgScaled = parseDecimalToScaled(totalKg, 3) ?? BigInt(0);
    const scrapKgScaled = parseDecimalToScaled(totalScrapKg, 3) ?? BigInt(0);

    let scrapPercent = "0.0";
    if (totalKgScaled > BigInt(0) && scrapKgScaled > BigInt(0)) {
      const scaledTenths = (scrapKgScaled * BigInt(1000)) / totalKgScaled;
      const whole = scaledTenths / BigInt(10);
      const tenth = scaledTenths % BigInt(10);
      scrapPercent = `${whole.toString()}.${tenth.toString()}`;
    }

    const estimatedCostCop = canViewCosts
      ? sumDecimalStrings(costValues, 2)
      : null;

    return {
      totalKg,
      scrapPercent,
      estimatedCostCop,
    };
  }, [rows, materialById, canViewCosts]);

  function resetForm(): void {
    setCode(defaultCode);
    setName(defaultName);
    setOutputItemId(defaultOutputId);
    setOutputQuantity(
      mode === "duplicate" && sourceRecipe ? sourceRecipe.outputQuantity : "1"
    );
    setNotes(
      mode === "duplicate" && sourceRecipe ? (sourceRecipe.notes ?? "") : ""
    );
    setRows(buildInitialRows(mode, materialItems, sourceRecipe));
    setErrorMessage(null);
    setFieldErrors({});
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (nextOpen) {
      resetForm();
    }
  }

  function handleAddRow(): void {
    const usedIds = new Set(rows.map((r) => r.materialItemId));
    const nextMaterial =
      materialItems.find((item) => !usedIds.has(item.id)) ?? materialItems[0];

    setRows((prev) => [
      ...prev,
      {
        rowKey: `row-${nextKeySeq}`,
        materialItemId: nextMaterial?.id ?? "",
        quantityRequired: "",
      },
    ]);
    setNextKeySeq((seq) => seq + 1);
  }

  function handleRemoveRow(rowKey: string): void {
    setRows((prev) => prev.filter((row) => row.rowKey !== rowKey));
  }

  function handleUpdateRow(
    rowKey: string,
    field: "materialItemId" | "quantityRequired",
    value: string
  ): void {
    setRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey ? { ...row, [field]: value } : row
      )
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const ingredientsPayload = rows.map((row) => ({
      materialItemId: row.materialItemId,
      quantityRequired: row.quantityRequired,
    }));

    startTransition(async () => {
      const result =
        mode === "duplicate" && sourceRecipe
          ? await duplicateRecipeAction({
              sourceRecipeId: sourceRecipe.id,
              code,
              name,
              notes,
              ingredients: ingredientsPayload,
            })
          : await createRecipeAction({
              code,
              name,
              outputItemId,
              outputQuantity,
              notes,
              ingredients: ingredientsPayload,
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

  const isDuplicate = mode === "duplicate";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {isDuplicate ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 cursor-pointer rounded-md border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <Copy className="size-3.5" />
            Crear Variante (Duplicar)
          </Button>
        ) : (
          <Button
            type="button"
            disabled={outputItems.length === 0 || materialItems.length === 0}
            className="h-10 cursor-pointer rounded-md px-4 text-sm font-semibold"
          >
            <Plus className="size-4" />
            Nueva Receta
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            {isDuplicate && sourceRecipe
              ? `Crear variante desde ${sourceRecipe.code}`
              : "Crear nueva receta de extrusión"}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            {isDuplicate && sourceRecipe
              ? `Ajusta las proporciones de resina, aditivos o Scrap para ${sourceRecipe.outputItem.name} sin alterar la fórmula original.`
              : "Define los kilogramos exactos de materia prima y/o Scrap necesarios para fabricar una unidad base."}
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
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor={`recipe-code-${mode}`} className="text-slate-800">
                Código de fórmula
              </Label>
              <Input
                id={`recipe-code-${mode}`}
                required
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="Ej. REC-PRE2-V1"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.code?.[0])}
                className="h-9 bg-white font-mono uppercase"
              />
              {fieldErrors.code?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.code[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`recipe-name-${mode}`} className="text-slate-800">
                Nombre descriptivo
              </Label>
              <Input
                id={`recipe-name-${mode}`}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ej. Fórmula Estándar 100% Resina Virgen"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name?.[0])}
                className="h-9 bg-white"
              />
              {fieldErrors.name?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.name[0]}
                </p>
              ) : null}
            </div>
          </div>

          {!isDuplicate ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="recipe-output-item" className="text-slate-800">
                  Producto terminado (Tubo)
                </Label>
                <Select
                  value={outputItemId}
                  onValueChange={setOutputItemId}
                  disabled={isPending}
                >
                  <SelectTrigger
                    id="recipe-output-item"
                    className="h-9 w-full bg-white"
                  >
                    <SelectValue placeholder="Selecciona el tubo" />
                  </SelectTrigger>
                  <SelectContent>
                    {outputItems.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        <span className="font-mono text-xs">{item.sku}</span>
                        <span> — {item.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recipe-output-qty" className="text-slate-800">
                  Cantidad base producida
                </Label>
                <Input
                  id="recipe-output-qty"
                  type="text"
                  inputMode="decimal"
                  required
                  value={outputQuantity}
                  onChange={(event) => setOutputQuantity(event.target.value)}
                  placeholder="1"
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.outputQuantity?.[0])}
                  className="h-9 bg-white text-right tabular-nums"
                />
                {fieldErrors.outputQuantity?.[0] ? (
                  <p className="text-destructive text-xs">
                    {fieldErrors.outputQuantity[0]}
                  </p>
                ) : null}
              </div>
            </div>
          ) : sourceRecipe ? (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Producto destino:{" "}
              <strong className="font-mono text-slate-900">
                {sourceRecipe.outputItem.sku}
              </strong>{" "}
              — {sourceRecipe.outputItem.name} (base:{" "}
              <strong className="tabular-nums">
                {formatDecimalQuantity(
                  sourceRecipe.outputQuantity,
                  sourceRecipe.outputItem.unitType
                )}
              </strong>{" "}
              {UNIT_SHORT[sourceRecipe.outputItem.unitType]})
            </div>
          ) : null}

          <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                  Ingredientes de la mezcla
                </p>
                <p className="text-[11px] text-slate-500">
                  Indica los kilogramos exactos de cada materia prima o Scrap
                  reutilizable.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={handleAddRow}
                className="h-8 cursor-pointer rounded-md border-slate-300 bg-white px-2.5 text-xs font-medium"
              >
                <Plus className="size-3.5" />
                Agregar ingrediente
              </Button>
            </div>

            <div className="space-y-2">
              {rows.map((row, index) => {
                const mat = materialById.get(row.materialItemId);
                const isScrap = mat?.itemType === ItemType.SCRAP;
                const unitLabel = mat ? UNIT_SHORT[mat.unitType] : "Kg";

                return (
                  <div
                    key={row.rowKey}
                    className="grid grid-cols-12 items-center gap-2 rounded-md border border-slate-200 bg-white p-2"
                  >
                    <div className="col-span-12 sm:col-span-7">
                      <Select
                        value={row.materialItemId}
                        onValueChange={(value) =>
                          handleUpdateRow(row.rowKey, "materialItemId", value)
                        }
                        disabled={isPending}
                      >
                        <SelectTrigger
                          aria-label={`Ingrediente ${index + 1}`}
                          className="h-8 w-full bg-white text-xs"
                        >
                          <SelectValue placeholder="Selecciona materia prima" />
                        </SelectTrigger>
                        <SelectContent>
                          {materialItems.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              <span className="font-mono text-[11px]">
                                {item.sku}
                              </span>
                              <span> — {item.name}</span>
                              {item.itemType === ItemType.SCRAP ? (
                                <span className="ml-1 font-semibold text-teal-700">
                                  [Scrap]
                                </span>
                              ) : null}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="col-span-9 sm:col-span-4">
                      <div className="relative flex items-center">
                        <Input
                          type="text"
                          inputMode="decimal"
                          required
                          value={row.quantityRequired}
                          onChange={(event) =>
                            handleUpdateRow(
                              row.rowKey,
                              "quantityRequired",
                              event.target.value
                            )
                          }
                          placeholder="0.000"
                          aria-label={`Cantidad ingrediente ${index + 1} en ${unitLabel}`}
                          disabled={isPending}
                          className="h-8 bg-white pr-10 text-right text-xs tabular-nums"
                        />
                        <span className="pointer-events-none absolute right-2.5 text-[11px] font-medium text-slate-500">
                          {unitLabel}
                        </span>
                      </div>
                    </div>

                    <div className="col-span-3 flex items-center justify-end gap-1 sm:col-span-1">
                      {isScrap ? (
                        <Recycle
                          aria-label="Scrap reutilizable"
                          className="size-3.5 text-teal-600"
                        />
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        disabled={isPending || rows.length <= 1}
                        onClick={() => handleRemoveRow(row.rowKey)}
                        aria-label="Quitar ingrediente"
                        className="cursor-pointer text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-slate-600">
                  Peso total mezcla:{" "}
                  <strong className="text-slate-900 tabular-nums">
                    {formatDecimalQuantity(liveSummary.totalKg, UnitType.KG)} Kg
                  </strong>
                </span>
                <span className="text-slate-600">
                  Participación Scrap:{" "}
                  <strong className="text-teal-700 tabular-nums">
                    {liveSummary.scrapPercent.replace(".", ",")} %
                  </strong>
                </span>
              </div>

              {canViewCosts && liveSummary.estimatedCostCop !== null ? (
                <span className="text-slate-600">
                  Costo estimado fórmula:{" "}
                  <strong className="text-primary tabular-nums">
                    {formatCop(liveSummary.estimatedCostCop)}
                  </strong>
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`recipe-notes-${mode}`} className="text-slate-800">
              Notas técnicas o proveedor (opcional)
            </Label>
            <Textarea
              id={`recipe-notes-${mode}`}
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Ajuste por cambio de proveedor de resina o uso de scrap limpio de arranque..."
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
                  Guardando fórmula...
                </>
              ) : isDuplicate ? (
                "Guardar variante"
              ) : (
                "Crear receta"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
