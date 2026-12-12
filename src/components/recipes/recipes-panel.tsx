"use client";

import { useMemo, useState, type ReactElement } from "react";
import {
  FlaskConical,
  Layers,
  Recycle,
  Search,
  TrendingDown,
} from "lucide-react";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { RecipeCard } from "@/components/recipes/recipe-card";
import { RecipeFormDialog } from "@/components/recipes/recipe-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  compareDecimalStrings,
  subtractDecimalStrings,
} from "@/lib/decimal-string";
import { formatCop, formatInteger } from "@/lib/format";
import type {
  CostAwareRecipeView,
  RecipeOutputItemOption,
  RecipePageData,
  StandardRecipeView,
} from "@/lib/queries/recipe.queries";

const ALL_PRODUCTS = "__ALL__";

type AnyRecipeView = StandardRecipeView | CostAwareRecipeView;

function isCostAwareRecipe(
  recipe: AnyRecipeView
): recipe is CostAwareRecipeView {
  return "theoreticalUnitCostCop" in recipe;
}

interface ProductRecipeGroup {
  readonly outputItem: RecipeOutputItemOption;
  readonly recipes: AnyRecipeView[];
  readonly maxSavingsPerUnitCop: string | null;
}

export interface RecipesPanelProps {
  readonly data: RecipePageData;
  readonly canCreateOrDuplicate: boolean;
  readonly canToggleStatus: boolean;
}

export function RecipesPanel({
  data,
  canCreateOrDuplicate,
  canToggleStatus,
}: RecipesPanelProps): ReactElement {
  const [selectedOutputId, setSelectedOutputId] =
    useState<string>(ALL_PRODUCTS);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "ALL">("ACTIVE");

  const productGroups = useMemo<readonly ProductRecipeGroup[]>(() => {
    const query = searchQuery.trim().toLowerCase();
    const groupsMap = new Map<string, ProductRecipeGroup>();

    for (const recipe of data.recipes) {
      if (statusFilter === "ACTIVE" && !recipe.active) {
        continue;
      }

      if (
        selectedOutputId !== ALL_PRODUCTS &&
        recipe.outputItemId !== selectedOutputId
      ) {
        continue;
      }

      if (query.length > 0) {
        const matchesRecipe =
          recipe.code.toLowerCase().includes(query) ||
          recipe.name.toLowerCase().includes(query) ||
          recipe.outputItem.sku.toLowerCase().includes(query) ||
          recipe.outputItem.name.toLowerCase().includes(query);
        if (!matchesRecipe) {
          continue;
        }
      }

      const existing = groupsMap.get(recipe.outputItemId);
      if (existing) {
        existing.recipes.push(recipe);
      } else {
        groupsMap.set(recipe.outputItemId, {
          outputItem: recipe.outputItem,
          recipes: [recipe],
          maxSavingsPerUnitCop: null,
        });
      }
    }

    const result: ProductRecipeGroup[] = [];
    for (const group of groupsMap.values()) {
      let maxSavingsPerUnitCop: string | null = null;

      if (data.canViewCosts && group.recipes.length >= 2) {
        const costRecipes = group.recipes.filter(
          (r): r is CostAwareRecipeView => r.active && isCostAwareRecipe(r)
        );
        if (costRecipes.length >= 2) {
          let minCost = costRecipes[0].theoreticalUnitCostCop;
          let maxCost = costRecipes[0].theoreticalUnitCostCop;

          for (const rec of costRecipes) {
            if (
              compareDecimalStrings(rec.theoreticalUnitCostCop, minCost, 2) < 0
            ) {
              minCost = rec.theoreticalUnitCostCop;
            }
            if (
              compareDecimalStrings(rec.theoreticalUnitCostCop, maxCost, 2) > 0
            ) {
              maxCost = rec.theoreticalUnitCostCop;
            }
          }

          if (compareDecimalStrings(maxCost, minCost, 2) > 0) {
            maxSavingsPerUnitCop = subtractDecimalStrings(maxCost, minCost, 2);
          }
        }
      }

      result.push({
        outputItem: group.outputItem,
        recipes: group.recipes,
        maxSavingsPerUnitCop,
      });
    }

    return result.sort((a, b) =>
      a.outputItem.name.localeCompare(b.outputItem.name, "es-CO")
    );
  }, [
    data.recipes,
    data.canViewCosts,
    selectedOutputId,
    searchQuery,
    statusFilter,
  ]);

  const formulatedProductsCount = useMemo(() => {
    const ids = new Set(
      data.recipes.filter((r) => r.active).map((r) => r.outputItemId)
    );
    return ids.size;
  }, [data.recipes]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Recetas y Formulación con Scrap
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compara fórmulas alternativas por tubo (100% resina virgen vs.
            mezcla con Scrap) y simula los kilogramos requeridos antes de
            producir.
          </p>
        </div>

        {canCreateOrDuplicate ? (
          <RecipeFormDialog
            mode="create"
            outputItems={data.outputItems}
            materialItems={data.materialItems}
            canViewCosts={data.canViewCosts}
          />
        ) : null}
      </header>

      <GuideHint text="Ejemplo: Escribe una meta en el simulador de lote de cualquier fórmula para verificar al instante si alcanzan los Kg de materia prima en bodega." />

      <section
        aria-label="Resumen de formulación"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-md border border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Fórmulas activas
            </p>
            <FlaskConical className="text-primary size-4" />
          </div>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatInteger(data.totalActiveRecipes)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Disponibles para asignar a órdenes de extrusión
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Fórmulas con Scrap
            </p>
            <Recycle className="size-4 text-teal-600" />
          </div>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-teal-700 tabular-nums">
            {formatInteger(data.recipesWithScrapCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Incorporan PVC molido recuperado para reducir consumo virgen
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Tubos formulados
            </p>
            <Layers className="text-primary size-4" />
          </div>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatInteger(formulatedProductsCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Productos terminados con al menos una receta activa
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Buscar receta por código, nombre o SKU..."
            aria-label="Buscar recetas"
            className="h-9 bg-white pl-8"
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={selectedOutputId} onValueChange={setSelectedOutputId}>
            <SelectTrigger
              aria-label="Filtrar por producto terminado"
              className="h-9 w-full bg-white sm:w-72"
            >
              <SelectValue placeholder="Todos los productos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PRODUCTS}>
                Todos los tubos formulados
              </SelectItem>
              {data.outputItems.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  <span className="font-mono text-xs">{item.sku}</span>
                  <span> — {item.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(value) => {
              if (value === "ACTIVE" || value === "ALL") {
                setStatusFilter(value);
              }
            }}
          >
            <SelectTrigger
              aria-label="Filtrar por estado de receta"
              className="h-9 w-full bg-white sm:w-44"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ACTIVE">Solo activas</SelectItem>
              <SelectItem value="ALL">Activas e inactivas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {productGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-6 py-12 text-center">
          <FlaskConical className="size-7 text-slate-400" />
          <p className="text-sm font-semibold text-slate-800">
            No se encontraron recetas para los filtros seleccionados.
          </p>
          <p className="text-xs text-slate-500">
            Selecciona otro tubo o crea una nueva fórmula con el botón superior.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {productGroups.map((group) => (
            <section
              key={group.outputItem.id}
              aria-label={`Recetas de ${group.outputItem.name}`}
              className="space-y-3"
            >
              <div className="flex flex-col justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3.5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3.5">
                  <PipeThumbnail
                    categoryName={group.outputItem.categoryName}
                    itemName={group.outputItem.name}
                    sku={group.outputItem.sku}
                    size="md"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {group.outputItem.sku}
                      </span>
                      <Badge
                        variant="outline"
                        className="rounded-md border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {group.outputItem.categoryName}
                      </Badge>
                      <span className="text-xs text-slate-500">
                        {group.recipes.length}{" "}
                        {group.recipes.length === 1
                          ? "fórmula"
                          : "fórmulas comparables"}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-slate-900">
                      {group.outputItem.name}
                    </h2>
                  </div>
                </div>

                {data.canViewCosts && group.maxSavingsPerUnitCop ? (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 tabular-nums">
                    <TrendingDown className="size-3.5 shrink-0 text-emerald-700" />
                    <span>
                      Diferencia entre fórmulas:{" "}
                      <strong>{formatCop(group.maxSavingsPerUnitCop)}</strong> /
                      tubo
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="grid gap-4 xl:grid-cols-2">
                {group.recipes.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    canViewCosts={data.canViewCosts}
                    canCreateOrDuplicate={canCreateOrDuplicate}
                    canToggleStatus={canToggleStatus}
                    outputItems={data.outputItems}
                    materialItems={data.materialItems}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
