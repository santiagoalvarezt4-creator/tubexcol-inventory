"use client";

import { useMemo, useState, type ReactElement } from "react";
import { PackageSearch, Search } from "lucide-react";
import { CreateProductDialog } from "@/components/inventory/create-product-dialog";
import { StockStatusBadge } from "@/components/inventory/stock-status-badge";
import { RegisterMovementDialog } from "@/components/kardex/register-movement-dialog";
import { Input } from "@/components/ui/input";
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
import { formatCop, formatInteger } from "@/lib/format";
import {
  getStockStatus,
  UNIT_TYPE_LABELS,
  type StockStatus,
} from "@/lib/inventory/constants";
import type {
  AdminInventoryProductRow,
  InventoryPageData,
  ProductSelectOption,
  StandardInventoryProductRow,
} from "@/lib/queries/inventory.queries";

export type StockFilterValue = "ALL" | "ALERTS" | StockStatus;

const ALL_CATEGORIES = "__ALL__";

export interface InventoryTableProps {
  readonly data: InventoryPageData;
  readonly canCreateProduct: boolean;
  readonly canRegisterMovement: boolean;
  readonly initialStockFilter?: StockFilterValue;
}

function isAdminProduct(
  product: StandardInventoryProductRow | AdminInventoryProductRow
): product is AdminInventoryProductRow {
  return "unitCostCop" in product && "totalValueCop" in product;
}

export function InventoryTable({
  data,
  canCreateProduct,
  canRegisterMovement,
  initialStockFilter = "ALL",
}: InventoryTableProps): ReactElement {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategoryId, setSelectedCategoryId] =
    useState<string>(ALL_CATEGORIES);
  const [stockFilter, setStockFilter] =
    useState<StockFilterValue>(initialStockFilter);

  const productOptions: readonly ProductSelectOption[] = useMemo(
    () =>
      data.products
        .filter((product) => product.active)
        .map((product) => ({
          id: product.id,
          sku: product.sku,
          name: product.name,
          currentStock: product.currentStock,
          unitType: product.unitType,
        })),
    [data.products]
  );

  const summary = useMemo(() => {
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const product of data.products) {
      const status = getStockStatus(product.currentStock, product.minStock);
      if (status === "LOW_STOCK") {
        lowStockCount += 1;
      } else if (status === "OUT_OF_STOCK") {
        outOfStockCount += 1;
      }
    }

    return {
      totalSkus: data.products.length,
      lowStockCount,
      outOfStockCount,
    };
  }, [data.products]);

  const filteredProducts = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return data.products.filter((product) => {
      if (
        selectedCategoryId !== ALL_CATEGORIES &&
        product.category.id !== selectedCategoryId
      ) {
        return false;
      }

      if (stockFilter === "ALERTS") {
        const status = getStockStatus(product.currentStock, product.minStock);
        if (status === "OPTIMAL") {
          return false;
        }
      } else if (stockFilter !== "ALL") {
        const status = getStockStatus(product.currentStock, product.minStock);
        if (status !== stockFilter) {
          return false;
        }
      }

      if (normalizedQuery.length > 0) {
        const matchesSku = product.sku.toLowerCase().includes(normalizedQuery);
        const matchesName = product.name
          .toLowerCase()
          .includes(normalizedQuery);
        const matchesDiameter =
          product.diameter?.toLowerCase().includes(normalizedQuery) ?? false;
        if (!matchesSku && !matchesName && !matchesDiameter) {
          return false;
        }
      }

      return true;
    });
  }, [data.products, searchQuery, selectedCategoryId, stockFilter]);

  const columnCount = data.canViewCosts ? 9 : 7;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Catálogo de Inventario
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Existencias en tiempo real de tubería, accesorios y químicos PVC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRegisterMovement ? (
            <RegisterMovementDialog
              products={productOptions}
              locations={data.locations}
              thirdParties={data.thirdParties}
              triggerLabel="Registrar Movimiento"
              triggerVariant={canCreateProduct ? "outline" : "default"}
            />
          ) : null}

          {canCreateProduct ? (
            <CreateProductDialog categories={data.categories} />
          ) : null}
        </div>
      </div>

      <section
        aria-label="Resumen de inventario"
        className={
          data.canViewCosts
            ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            : "grid gap-3 sm:grid-cols-3"
        }
      >
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            SKUs registrados
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInteger(summary.totalSkus)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            En stock bajo
          </p>
          <p className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">
            {formatInteger(summary.lowStockCount)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Agotados
          </p>
          <p className="mt-1 text-2xl font-semibold text-red-700 tabular-nums">
            {formatInteger(summary.outOfStockCount)}
          </p>
        </div>

        {data.canViewCosts ? (
          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Valorización total (COP)
            </p>
            <p className="text-primary mt-1 text-2xl font-semibold tabular-nums">
              {formatCop(data.totalValuationCop)}
            </p>
          </div>
        ) : null}
      </section>

      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Buscar por SKU, nombre o diámetro..."
              aria-label="Buscar producto por SKU o nombre"
              className="h-9 bg-white pl-8"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select
              value={selectedCategoryId}
              onValueChange={setSelectedCategoryId}
            >
              <SelectTrigger
                aria-label="Filtrar por categoría"
                className="h-9 w-full bg-white sm:w-52"
              >
                <SelectValue placeholder="Todas las categorías" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_CATEGORIES}>
                  Todas las categorías
                </SelectItem>
                {data.categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={stockFilter}
              onValueChange={(value) => {
                if (
                  value === "ALL" ||
                  value === "ALERTS" ||
                  value === "OPTIMAL" ||
                  value === "LOW_STOCK" ||
                  value === "OUT_OF_STOCK"
                ) {
                  setStockFilter(value);
                }
              }}
            >
              <SelectTrigger
                aria-label="Filtrar por estado de stock"
                className="h-9 w-full bg-white sm:w-52"
              >
                <SelectValue placeholder="Estado de stock" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los estados</SelectItem>
                <SelectItem value="ALERTS">Alertas (Bajo y Agotado)</SelectItem>
                <SelectItem value="OPTIMAL">Óptimo</SelectItem>
                <SelectItem value="LOW_STOCK">Stock Bajo</SelectItem>
                <SelectItem value="OUT_OF_STOCK">Agotado</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                SKU
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Producto
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Categoría
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Diámetro / Unidad
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Stock Actual
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Stock Mín.
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Estado
              </TableHead>
              {data.canViewCosts ? (
                <>
                  <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                    Costo Unitario (COP)
                  </TableHead>
                  <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                    Valor Total en Bodega (COP)
                  </TableHead>
                </>
              ) : null}
            </TableRow>
          </TableHeader>

          <TableBody>
            {filteredProducts.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columnCount}
                  className="py-12 text-center text-slate-500"
                >
                  <div className="flex flex-col items-center gap-2">
                    <PackageSearch className="size-6 text-slate-400" />
                    <p className="text-sm font-medium text-slate-700">
                      No se encontraron productos con los filtros aplicados.
                    </p>
                    <p className="text-xs text-slate-500">
                      Ajusta la búsqueda, categoría o estado de stock.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredProducts.map((product) => (
                <TableRow
                  key={product.id}
                  className="border-slate-200 hover:bg-slate-50/80"
                >
                  <TableCell className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                    {product.sku}
                  </TableCell>
                  <TableCell className="max-w-xs px-4 py-3 whitespace-normal">
                    <p className="font-medium text-slate-900">{product.name}</p>
                    {product.description ? (
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                        {product.description}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-xs text-slate-700">
                    {product.category.name}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-xs text-slate-700">
                    <span className="font-medium text-slate-800">
                      {product.diameter ?? "—"}
                    </span>
                    <span className="text-slate-400"> · </span>
                    <span>{UNIT_TYPE_LABELS[product.unitType]}</span>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {formatInteger(product.currentStock)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right text-slate-600 tabular-nums">
                    {formatInteger(product.minStock)}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <StockStatusBadge
                      currentStock={product.currentStock}
                      minStock={product.minStock}
                    />
                  </TableCell>
                  {data.canViewCosts && isAdminProduct(product) ? (
                    <>
                      <TableCell className="px-4 py-3 text-right font-medium text-slate-800 tabular-nums">
                        {formatCop(product.unitCostCop)}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                        {formatCop(product.totalValueCop)}
                      </TableCell>
                    </>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            Mostrando{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(filteredProducts.length)}
            </strong>{" "}
            de{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.products.length)}
            </strong>{" "}
            productos
          </span>
          <span>Valores en unidades físicas · Moneda: COP (es-CO)</span>
        </div>
      </div>
    </div>
  );
}
