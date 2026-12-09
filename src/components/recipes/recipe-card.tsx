"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Loader2,
  Power,
  Recycle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { toggleRecipeActiveAction } from "@/actions/recipe.actions";
import { RecipeFormDialog } from "@/components/recipes/recipe-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ItemType, UnitType } from "@/generated/prisma/enums";
import {
  compareDecimalStrings,
  multiplyDecimalStrings,
  parseDecimalToScaled,
  subtractDecimalStrings,
} from "@/lib/decimal-string";
import { formatCop, formatDecimalQuantity } from "@/lib/format";
import type {
  CostAwareMaterialOption,
  CostAwareRecipeIngredientView,
  CostAwareRecipeView,
  RecipeOutputItemOption,
  StandardMaterialOption,
  StandardRecipeIngredientView,
  StandardRecipeView,
} from "@/lib/queries/recipe.queries";

const UNIT_SHORT: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Ud",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "Pza",
  [UnitType.GALON]: "Gal",
};

function isCostAwareRecipe(
  recipe: StandardRecipeView | CostAwareRecipeView
): recipe is CostAwareRecipeView {
  return "theoreticalUnitCostCop" in recipe;
}

function isCostAwareIngredient(
  ingredient: StandardRecipeIngredientView | CostAwareRecipeIngredientView
): ingredient is CostAwareRecipeIngredientView {
  return "lineCostPerUnitCop" in ingredient;
}

export interface RecipeCardProps {
  readonly recipe: StandardRecipeView | CostAwareRecipeView;
  readonly canViewCosts: boolean;
  readonly canCreateOrDuplicate: boolean;
  readonly canToggleStatus: boolean;
  readonly outputItems: readonly RecipeOutputItemOption[];
  readonly materialItems: readonly (
    StandardMaterialOption | CostAwareMaterialOption
  )[];
}

export function RecipeCard({
  recipe,
  canViewCosts,
  canCreateOrDuplicate,
  canToggleStatus,
  outputItems,
  materialItems,
}: RecipeCardProps): ReactElement {
  const router = useRouter();
  const [simulatedUnits, setSimulatedUnits] = useState<string>("100");
  const [isToggling, startToggleTransition] = useTransition();

  const simulation = useMemo(() => {
    const parsedBatch = parseDecimalToScaled(simulatedUnits, 0);
    const validBatch =
      parsedBatch !== null && parsedBatch > BigInt(0)
        ? parsedBatch.toString()
        : null;

    if (!validBatch) {
      return null;
    }

    const totalBatchKg = multiplyDecimalStrings(
      recipe.totalWeightPerUnitKg,
      validBatch,
      3,
      0,
      3
    );

    const totalBatchCostCop =
      canViewCosts && isCostAwareRecipe(recipe)
        ? multiplyDecimalStrings(
            recipe.theoreticalUnitCostCop,
            validBatch,
            2,
            0,
            2
          )
        : null;

    let missingCount = 0;
    const byIngredientId = new Map<
      string,
      { readonly needed: string; readonly shortage: string | null }
    >();

    for (const ing of recipe.ingredients) {
      const needed =
        multiplyDecimalStrings(ing.quantityPerUnit, validBatch, 3, 0, 3) ??
        "0.000";
      const hasEnough =
        compareDecimalStrings(ing.availableStock, needed, 3) >= 0;

      if (!hasEnough) {
        missingCount += 1;
      }

      const shortage = hasEnough
        ? null
        : (subtractDecimalStrings(needed, ing.availableStock, 3) ?? "0.000");

      byIngredientId.set(ing.id, { needed, shortage });
    }

    return {
      batchUnits: validBatch,
      totalBatchKg: totalBatchKg ?? "0.000",
      totalBatchCostCop,
      missingCount,
      byIngredientId,
    };
  }, [recipe, simulatedUnits, canViewCosts]);

  function handleToggleActive(): void {
    startToggleTransition(async () => {
      const result = await toggleRecipeActiveAction({
        recipeId: recipe.id,
        active: !recipe.active,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
  }

  return (
    <article
      className={
        recipe.active
          ? "flex flex-col rounded-md border border-slate-200 bg-white"
          : "flex flex-col rounded-md border border-slate-200 bg-slate-50/70 opacity-85"
      }
    >
      <div className="border-b border-slate-200 px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-slate-900">
              {recipe.code}
            </span>

            <Badge
              variant="outline"
              className={
                recipe.active
                  ? "rounded-md border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
                  : "rounded-md border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              }
            >
              {recipe.active ? "Activa" : "Inactiva"}
            </Badge>

            {recipe.hasScrap ? (
              <Badge
                variant="outline"
                className="rounded-md border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800"
              >
                <Recycle className="size-3" />
                {recipe.scrapPercent.replace(".", ",")}% Scrap
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-primary/30 bg-accent text-accent-foreground rounded-md px-2 py-0.5 text-[11px] font-medium"
              >
                <Sparkles className="size-3" />
                100% Virgen
              </Badge>
            )}
          </div>

          <span className="text-[11px] text-slate-500 tabular-nums">
            {recipe.productionOrdersCount} órdenes históricas
          </span>
        </div>

        <h3 className="mt-2 text-base font-semibold text-slate-900">
          {recipe.name}
        </h3>
        {recipe.notes ? (
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {recipe.notes}
          </p>
        ) : null}
      </div>

      <div
        className={
          canViewCosts && isCostAwareRecipe(recipe)
            ? "grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50"
            : "grid grid-cols-2 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50"
        }
      >
        <div className="px-4 py-2.5">
          <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
            Peso por tubo
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
            {formatDecimalQuantity(recipe.totalWeightPerUnitKg, UnitType.KG)} Kg
          </p>
        </div>

        <div className="px-4 py-2.5">
          <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
            Porcentaje Scrap
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
            {recipe.scrapPercent.replace(".", ",")} %
          </p>
        </div>

        {canViewCosts && isCostAwareRecipe(recipe) ? (
          <div className="px-4 py-2.5">
            <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
              Costo teórico / tubo
            </p>
            <p className="text-primary mt-0.5 text-sm font-bold tabular-nums">
              {formatCop(recipe.theoreticalUnitCostCop)}
            </p>
          </div>
        ) : null}
      </div>

      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-col gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="text-primary size-4 shrink-0" />
            <Label
              htmlFor={`sim-${recipe.id}`}
              className="text-xs font-semibold text-slate-800"
            >
              ¿Cuántos tubos planeo fabricar?
            </Label>
          </div>

          <div className="flex items-center gap-2">
            <Input
              id={`sim-${recipe.id}`}
              type="number"
              min={1}
              step={1}
              value={simulatedUnits}
              onChange={(event) => setSimulatedUnits(event.target.value)}
              className="h-8 w-28 bg-white text-right text-sm font-semibold tabular-nums"
            />
            <span className="text-xs text-slate-500">tubos</span>
          </div>
        </div>

        {simulation ? (
          <div
            className={
              simulation.missingCount === 0
                ? "mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
                : "mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
            }
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              {simulation.missingCount === 0 ? (
                <>
                  <CheckCircle2 className="size-3.5 shrink-0 text-emerald-700" />
                  Stock disponible suficiente para {simulation.batchUnits} tubos
                </>
              ) : (
                <>
                  <AlertTriangle className="size-3.5 shrink-0 text-amber-700" />
                  Falta materia prima en {simulation.missingCount}{" "}
                  {simulation.missingCount === 1
                    ? "ingrediente"
                    : "ingredientes"}
                </>
              )}
            </span>

            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span>
                Total mezcla:{" "}
                <strong>
                  {formatDecimalQuantity(simulation.totalBatchKg, UnitType.KG)}{" "}
                  Kg
                </strong>
              </span>
              {canViewCosts && simulation.totalBatchCostCop !== null ? (
                <span>
                  Costo lote:{" "}
                  <strong>{formatCop(simulation.totalBatchCostCop)}</strong>
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex-1 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                Ingrediente
              </TableHead>
              <TableHead className="px-3 text-right text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                Por tubo
              </TableHead>
              <TableHead className="px-3 text-right text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                % Mezcla
              </TableHead>
              <TableHead className="px-3 text-right text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                Lote ({simulation?.batchUnits ?? "—"})
              </TableHead>
              <TableHead className="px-3 text-right text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                Bodega
              </TableHead>
              {canViewCosts ? (
                <TableHead className="px-4 text-right text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                  Costo / tubo
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {recipe.ingredients.map((ing) => {
              const simRow = simulation?.byIngredientId.get(ing.id);
              const unitLabel = UNIT_SHORT[ing.unitType];
              const isScrap = ing.materialType === ItemType.SCRAP;

              return (
                <TableRow
                  key={ing.id}
                  className="border-slate-200 hover:bg-slate-50/70"
                >
                  <TableCell className="px-4 py-2.5 whitespace-normal">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-slate-900">
                        {ing.materialName}
                      </span>
                      {isScrap ? (
                        <Badge
                          variant="outline"
                          className="rounded-md border-teal-200 bg-teal-50 px-1.5 py-0 text-[10px] font-semibold text-teal-800"
                        >
                          Scrap Reutilizable
                        </Badge>
                      ) : null}
                    </div>
                    <p className="font-mono text-[10px] text-slate-500">
                      {ing.materialSku}
                    </p>
                  </TableCell>

                  <TableCell className="px-3 py-2.5 text-right text-xs font-medium text-slate-900 tabular-nums">
                    {formatDecimalQuantity(ing.quantityPerUnit, ing.unitType)}{" "}
                    <span className="text-slate-500">{unitLabel}</span>
                  </TableCell>

                  <TableCell className="px-3 py-2.5 text-right text-xs text-slate-700 tabular-nums">
                    {ing.mixPercent
                      ? `${ing.mixPercent.replace(".", ",")}%`
                      : "—"}
                  </TableCell>

                  <TableCell className="px-3 py-2.5 text-right text-xs font-semibold text-slate-900 tabular-nums">
                    {simRow ? (
                      <>
                        {formatDecimalQuantity(simRow.needed, ing.unitType)}{" "}
                        <span className="font-normal text-slate-500">
                          {unitLabel}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </TableCell>

                  <TableCell className="px-3 py-2.5 text-right text-xs tabular-nums">
                    <p className="text-slate-700">
                      {formatDecimalQuantity(ing.availableStock, ing.unitType)}{" "}
                      {unitLabel}
                    </p>
                    {simRow ? (
                      simRow.shortage ? (
                        <p className="text-[11px] font-semibold text-red-700">
                          Faltan{" "}
                          {formatDecimalQuantity(simRow.shortage, ing.unitType)}{" "}
                          {unitLabel}
                        </p>
                      ) : (
                        <p className="text-[11px] font-medium text-emerald-700">
                          Alcanza
                        </p>
                      )
                    ) : null}
                  </TableCell>

                  {canViewCosts && isCostAwareIngredient(ing) ? (
                    <TableCell className="px-4 py-2.5 text-right text-xs font-medium text-slate-800 tabular-nums">
                      {formatCop(ing.lineCostPerUnitCop)}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {canCreateOrDuplicate ? (
            <RecipeFormDialog
              mode="duplicate"
              sourceRecipe={recipe}
              outputItems={outputItems}
              materialItems={materialItems}
              canViewCosts={canViewCosts}
            />
          ) : null}
        </div>

        {canToggleStatus ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isToggling}
            onClick={handleToggleActive}
            className="h-8 cursor-pointer rounded-md px-2.5 text-xs text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
          >
            {isToggling ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Power className="size-3.5" />
            )}
            {recipe.active ? "Desactivar" : "Reactivar"}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
