"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  Barcode,
  Boxes,
  Copy,
  Layers,
  Lock,
  PackageSearch,
  Ruler,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { deleteCatalogItemAction } from "@/actions/catalog.actions";
import { toggleItemActiveAction } from "@/actions/inventory.actions";
import { BarcodeLabelDialog } from "@/components/brand/barcode-label-dialog";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
import { BarcodeScannerBox } from "@/components/inventory/barcode-scanner-box";
import { CreateItemDialog } from "@/components/inventory/create-item-dialog";
import { LotStatusBadge } from "@/components/inventory/lot-status-badge";
import { StockStatusBadge } from "@/components/inventory/stock-status-badge";
import { TransferLotDialog } from "@/components/inventory/transfer-lot-dialog";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { Badge } from "@/components/ui/badge";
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
import { ItemType, LotStatus } from "@/generated/prisma/enums";
import { parseDecimalToScaled } from "@/lib/decimal-string";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import {
  getStockStatus,
  ITEM_TYPE_LABELS,
  LOT_STATUS_LABELS,
  UNIT_TYPE_SHORT,
  type StockStatus,
} from "@/lib/inventory/constants";
import type {
  CostAwareInventoryItemRow,
  InventoryPageData,
  StandardInventoryItemRow,
} from "@/lib/queries/inventory.queries";
import { cn } from "@/lib/utils";

export type InventoryTabKey = "CATALOG" | "LOTS";
export type StockFilterValue = "ALL" | "ALERTS" | StockStatus;
export type CatalogActiveFilterValue = "ACTIVE" | "DISCONTINUED" | "ALL";
export type ItemTypeFilterValue =
  | "ALL"
  | "FINISHED_TUBES"
  | "CUSTOM_TUBES"
  | "RAW_MATERIALS"
  | "SCRAP"
  | "CONSUMABLES";

const ALL_CATEGORIES = "__ALL__";
const ALL_LOT_STATUSES = "__ALL__";

function isCostAwareItem(
  item: StandardInventoryItemRow | CostAwareInventoryItemRow
): item is CostAwareInventoryItemRow {
  return "unitCostCop" in item && "totalValueCop" in item;
}

export interface InventoryWorkspaceProps {
  readonly data: InventoryPageData;
  readonly canCreateItem: boolean;
  readonly canTransferLot: boolean;
  readonly canToggleItemActive?: boolean;
  readonly canDeleteItem?: boolean;
  readonly initialTab?: InventoryTabKey;
  readonly initialStockFilter?: StockFilterValue;
}

export function InventoryWorkspace({
  data,
  canCreateItem,
  canTransferLot,
  canToggleItemActive = false,
  canDeleteItem = false,
  initialTab = "CATALOG",
  initialStockFilter = "ALL",
}: InventoryWorkspaceProps): ReactElement {
  const router = useRouter();
  const [isToggling, startToggleTransition] = useTransition();
  const [pendingToggleId, setPendingToggleId] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [itemToDelete, setItemToDelete] = useState<
    StandardInventoryItemRow | CostAwareInventoryItemRow | null
  >(null);
  const [activeTab, setActiveTab] = useState<InventoryTabKey>(initialTab);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeStatusFilter, setActiveStatusFilter] =
    useState<CatalogActiveFilterValue>("ACTIVE");
  const [typeFilter, setTypeFilter] = useState<ItemTypeFilterValue>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_CATEGORIES);
  const [stockFilter, setStockFilter] =
    useState<StockFilterValue>(initialStockFilter);
  const [lotStatusFilter, setLotStatusFilter] =
    useState<string>(ALL_LOT_STATUSES);
  const [lotSearchQuery, setLotSearchQuery] = useState<string>("");

  const kpis = useMemo(() => {
    let lowOrOutCount = 0;
    let reservedItemsCount = 0;

    for (const item of data.items) {
      if (!item.active) {
        continue;
      }
      const status = getStockStatus(item.currentStock, item.minStock);
      if (!item.isCustomTube && status !== "OPTIMAL") {
        lowOrOutCount += 1;
      }
      const reservedScaled =
        parseDecimalToScaled(item.reservedStock, 3) ?? BigInt(0);
      if (reservedScaled > BigInt(0)) {
        reservedItemsCount += 1;
      }
    }

    const warehouseLotsCount = data.lots.filter(
      (lot) => lot.status === LotStatus.EN_ALMACEN
    ).length;

    return {
      totalItems: data.activeItemsCount,
      lowOrOutCount,
      reservedItemsCount,
      warehouseLotsCount,
    };
  }, [data.activeItemsCount, data.items, data.lots]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return data.items.filter((item) => {
      if (activeStatusFilter === "ACTIVE" && !item.active) {
        return false;
      }
      if (activeStatusFilter === "DISCONTINUED" && item.active) {
        return false;
      }

      if (typeFilter === "FINISHED_TUBES") {
        if (
          item.itemType !== ItemType.PRODUCTO_TERMINADO &&
          item.itemType !== ItemType.SEMI_ELABORADO
        ) {
          return false;
        }
      } else if (typeFilter === "CUSTOM_TUBES") {
        if (!item.isCustomTube) {
          return false;
        }
      } else if (typeFilter === "RAW_MATERIALS") {
        if (
          item.itemType !== ItemType.MATERIA_PRIMA &&
          item.itemType !== ItemType.COMPUESTO
        ) {
          return false;
        }
      } else if (typeFilter === "SCRAP") {
        if (item.itemType !== ItemType.SCRAP) {
          return false;
        }
      } else if (typeFilter === "CONSUMABLES") {
        if (item.itemType !== ItemType.INSUMO_CONSUMIBLE) {
          return false;
        }
      }

      if (
        categoryFilter !== ALL_CATEGORIES &&
        item.category.id !== categoryFilter
      ) {
        return false;
      }

      if (stockFilter !== "ALL") {
        const status = getStockStatus(item.currentStock, item.minStock);
        if (stockFilter === "ALERTS") {
          if (item.isCustomTube || status === "OPTIMAL") {
            return false;
          }
        } else if (status !== stockFilter) {
          return false;
        }
      }

      if (query.length > 0) {
        const matchesSku = item.sku.toLowerCase().includes(query);
        const matchesBarcode = item.barcode.toLowerCase().includes(query);
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesDiameter =
          item.diameter?.toLowerCase().includes(query) ?? false;
        if (
          !matchesSku &&
          !matchesBarcode &&
          !matchesName &&
          !matchesDiameter
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    data.items,
    activeStatusFilter,
    typeFilter,
    categoryFilter,
    stockFilter,
    searchQuery,
  ]);

  const filteredLots = useMemo(() => {
    const query = lotSearchQuery.trim().toLowerCase();

    return data.lots.filter((lot) => {
      if (
        lotStatusFilter !== ALL_LOT_STATUSES &&
        lot.status !== lotStatusFilter
      ) {
        return false;
      }

      if (query.length > 0) {
        const matchesLotBarcode = lot.lotBarcode.toLowerCase().includes(query);
        const matchesItem =
          lot.item.sku.toLowerCase().includes(query) ||
          lot.item.name.toLowerCase().includes(query);
        const matchesLocation = lot.location.name.toLowerCase().includes(query);
        const matchesOp =
          lot.productionOrder?.orderCode.toLowerCase().includes(query) ?? false;
        if (
          !matchesLotBarcode &&
          !matchesItem &&
          !matchesLocation &&
          !matchesOp
        ) {
          return false;
        }
      }

      return true;
    });
  }, [data.lots, lotStatusFilter, lotSearchQuery]);

  async function handleCopyCode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Código ${code} copiado.`);
    } catch {
      toast.error("No fue posible copiar el código.");
    }
  }

  function handleToggleItemActive(
    item: StandardInventoryItemRow | CostAwareInventoryItemRow
  ): void {
    setPendingToggleId(item.id);
    startToggleTransition(async () => {
      const result = await toggleItemActiveAction({
        itemId: item.id,
        active: !item.active,
      });
      setPendingToggleId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  function handleConfirmDeleteItem(): void {
    if (!itemToDelete) {
      return;
    }
    const target = itemToDelete;
    startDeleteTransition(async () => {
      const result = await deleteCatalogItemAction({ itemId: target.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setItemToDelete(null);
      toast.success(result.message);
      router.refresh();
    });
  }

  const itemColumns = data.canViewCosts ? 9 : 7;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Inventario Unificado y Lotes Físicos
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Control de stock físico total, reservas bloqueadas, disponible real
            para venta y trazabilidad por código de barras.
          </p>
        </div>

        {canCreateItem ? (
          <CreateItemDialog
            categories={data.categories}
            canViewCosts={data.canViewCosts}
          />
        ) : null}
      </header>

      <GuideHint text="Ejemplo: Escanea un lote o pulsa 'Cámara' para ubicar su bodega exacta, imprimir su etiqueta Code-128 o mover su estado físico." />

      <BarcodeScannerBox
        items={data.items}
        lots={data.lots}
        locations={data.locations}
        canTransferLot={canTransferLot}
      />

      <section
        aria-label="Indicadores de inventario"
        className={
          data.canViewCosts
            ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            : "grid gap-4 sm:grid-cols-3"
        }
      >
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Referencias en catálogo
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatInteger(kpis.totalItems)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Tubos, accesorios, materias primas y scrap
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Alertas de stock bajo
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {formatInteger(kpis.lowOrOutCount)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Referencias estándar por reponer
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Lotes en almacén / Reservas
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatInteger(kpis.warehouseLotsCount)}{" "}
            <span className="text-sm font-medium text-slate-500">
              lotes · {formatInteger(kpis.reservedItemsCount)} con reserva
            </span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Trazables por código de barras
          </p>
        </div>

        {data.canViewCosts ? (
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Valorización total (COP)
            </p>
            <p className="text-primary mt-1 text-2xl font-bold tabular-nums">
              {formatCop(data.totalValuationCop)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Solo visible para Administración y Contabilidad
            </p>
          </div>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("CATALOG")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
            activeTab === "CATALOG"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          )}
        >
          <Boxes className="size-4" />
          <span>Catálogo y Stock Disponible</span>
          <span
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
              activeTab === "CATALOG"
                ? "text-primary-foreground bg-white/20"
                : "bg-slate-100 text-slate-700"
            )}
          >
            {formatInteger(data.activeItemsCount)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("LOTS")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
            activeTab === "LOTS"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          )}
        >
          <Layers className="size-4" />
          <span>Lotes y Estados Físicos</span>
          <span
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
              activeTab === "LOTS"
                ? "text-primary-foreground bg-white/20"
                : "bg-slate-100 text-slate-700"
            )}
          >
            {formatInteger(data.lots.length)}
          </span>
        </button>
      </div>

      {activeTab === "CATALOG" ? (
        <div className="rounded-md border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Buscar SKU, código, nombre o diámetro..."
                aria-label="Buscar ítems en el catálogo"
                className="h-9 bg-white pl-8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={activeStatusFilter}
                onValueChange={(value) => {
                  if (
                    value === "ACTIVE" ||
                    value === "DISCONTINUED" ||
                    value === "ALL"
                  ) {
                    setActiveStatusFilter(value);
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Filtrar por vigencia en catálogo"
                  className="h-9 w-38 bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Activos</SelectItem>
                  <SelectItem value="DISCONTINUED">Descontinuados</SelectItem>
                  <SelectItem value="ALL">Todos</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={typeFilter}
                onValueChange={(value) => {
                  if (
                    value === "ALL" ||
                    value === "FINISHED_TUBES" ||
                    value === "CUSTOM_TUBES" ||
                    value === "RAW_MATERIALS" ||
                    value === "SCRAP" ||
                    value === "CONSUMABLES"
                  ) {
                    setTypeFilter(value);
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Filtrar por tipo de ítem"
                  className="h-9 w-48 bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos los tipos</SelectItem>
                  <SelectItem value="FINISHED_TUBES">
                    Tubos Terminados
                  </SelectItem>
                  <SelectItem value="CUSTOM_TUBES">Tubos Especiales</SelectItem>
                  <SelectItem value="RAW_MATERIALS">
                    Materias Primas (Kg)
                  </SelectItem>
                  <SelectItem value="SCRAP">Scrap / Reproceso</SelectItem>
                  <SelectItem value="CONSUMABLES">
                    Insumos y Soldaduras
                  </SelectItem>
                </SelectContent>
              </Select>

              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger
                  aria-label="Filtrar por categoría"
                  className="h-9 w-52 bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_CATEGORIES}>
                    Todas las categorías
                  </SelectItem>
                  {data.categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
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
                  aria-label="Filtrar por alerta de stock"
                  className="h-9 w-48 bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos los estados</SelectItem>
                  <SelectItem value="ALERTS">
                    Alertas (Bajo / Agotado)
                  </SelectItem>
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
                  SKU / Código Barras
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Ítem y Categoría
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Tipo / Medida
                </TableHead>
                <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Stock Físico Total
                </TableHead>
                <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Reservado (Bloqueado)
                </TableHead>
                <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Disponible Real
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Estado
                </TableHead>
                {data.canViewCosts ? (
                  <>
                    <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Costo Unit. (COP)
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Valor Total (COP)
                    </TableHead>
                  </>
                ) : null}
              </TableRow>
            </TableHeader>

            <TableBody>
              {filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={itemColumns}
                    className="py-12 text-center text-slate-500"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <PackageSearch className="size-6 text-slate-400" />
                      <p className="text-sm font-medium text-slate-700">
                        No se encontraron ítems con los filtros seleccionados.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredItems.map((item) => {
                  const unitShort = UNIT_TYPE_SHORT[item.unitType];
                  const hasReserved =
                    (parseDecimalToScaled(item.reservedStock, 3) ?? BigInt(0)) >
                    BigInt(0);

                  return (
                    <TableRow
                      key={item.id}
                      className={cn(
                        "border-slate-200 hover:bg-slate-50/80",
                        !item.active && "bg-slate-50/60 opacity-75"
                      )}
                    >
                      <TableCell className="px-4 py-3 align-top">
                        <p className="font-mono text-xs font-bold text-slate-900">
                          {item.sku}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1">
                          <span className="font-mono text-[11px] text-slate-500">
                            {item.barcode}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => void handleCopyCode(item.barcode)}
                            aria-label={`Copiar código ${item.barcode}`}
                            className="size-5 cursor-pointer text-slate-400 hover:text-slate-700"
                          >
                            <Copy className="size-3" />
                          </Button>
                        </div>
                      </TableCell>

                      <TableCell className="max-w-xs px-4 py-3.5 align-top whitespace-normal">
                        <div className="flex items-start gap-3">
                          <PipeThumbnail
                            categoryName={item.category.name}
                            itemName={item.name}
                            sku={item.sku}
                            itemType={item.itemType}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-medium text-slate-900">
                                {item.name}
                              </span>
                              {item.isCustomTube ? (
                                <Badge
                                  variant="outline"
                                  className="rounded-md border-slate-200 bg-slate-50 px-1.5 py-0 text-[10px] font-medium text-slate-700"
                                >
                                  <Ruler className="size-2.5" />
                                  Tubo Especial
                                </Badge>
                              ) : null}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {item.category.name}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="px-4 py-3 align-top text-xs text-slate-700">
                        <p className="font-medium text-slate-800">
                          {ITEM_TYPE_LABELS[item.itemType]}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {item.diameter ? `Ø ${item.diameter}` : ""}
                          {item.lengthMeters ? ` · ${item.lengthMeters} m` : ""}
                          {!item.diameter && !item.lengthMeters
                            ? `Unidad: ${unitShort}`
                            : ` · ${unitShort}`}
                        </p>
                      </TableCell>

                      <TableCell className="px-4 py-3 text-right align-top text-sm font-semibold text-slate-900 tabular-nums">
                        {formatDecimalQuantity(
                          item.currentStock,
                          item.unitType
                        )}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          {unitShort}
                        </span>
                        <p className="mt-0.5 text-[10px] font-normal text-slate-400">
                          Mín:{" "}
                          {formatDecimalQuantity(item.minStock, item.unitType)}
                        </p>
                      </TableCell>

                      <TableCell className="px-4 py-3 text-right align-top text-sm tabular-nums">
                        {hasReserved ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Lock className="size-3" />
                            {formatDecimalQuantity(
                              item.reservedStock,
                              item.unitType
                            )}{" "}
                            <span className="text-xs font-normal">
                              {unitShort}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </TableCell>

                      <TableCell className="px-4 py-3 text-right align-top text-sm font-bold text-emerald-800 tabular-nums">
                        {formatDecimalQuantity(
                          item.availableStock,
                          item.unitType
                        )}{" "}
                        <span className="text-xs font-medium text-emerald-700">
                          {unitShort}
                        </span>
                      </TableCell>

                      <TableCell className="px-4 py-3 align-top">
                        <StockStatusBadge
                          currentStock={item.currentStock}
                          minStock={item.minStock}
                          isCustomTube={item.isCustomTube}
                          active={item.active}
                        />
                        {canToggleItemActive ||
                        (canDeleteItem && item.canDeleteSafely) ? (
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            {canToggleItemActive ? (
                              <button
                                type="button"
                                disabled={
                                  isToggling && pendingToggleId === item.id
                                }
                                onClick={() => handleToggleItemActive(item)}
                                className={cn(
                                  "cursor-pointer text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                                  item.active
                                    ? "text-slate-500 hover:text-amber-700 hover:underline"
                                    : "text-primary hover:underline"
                                )}
                              >
                                {isToggling && pendingToggleId === item.id
                                  ? "Procesando..."
                                  : item.active
                                    ? "Desactivar"
                                    : "Reactivar"}
                              </button>
                            ) : null}
                            {canToggleItemActive &&
                            canDeleteItem &&
                            item.canDeleteSafely ? (
                              <span
                                aria-hidden="true"
                                className="text-[11px] text-slate-300"
                              >
                                ·
                              </span>
                            ) : null}
                            {canDeleteItem && item.canDeleteSafely ? (
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setItemToDelete(item)}
                                className="cursor-pointer text-[11px] font-medium text-red-700 transition-colors hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Eliminar
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </TableCell>

                      {data.canViewCosts && isCostAwareItem(item) ? (
                        <>
                          <TableCell className="px-4 py-3 text-right align-top text-xs font-medium text-slate-800 tabular-nums">
                            {formatCop(item.unitCostCop)}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-right align-top text-xs font-semibold text-slate-900 tabular-nums">
                            {formatCop(item.totalValueCop)}
                          </TableCell>
                        </>
                      ) : null}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <span>
              Mostrando{" "}
              <strong className="font-semibold text-slate-900 tabular-nums">
                {formatInteger(filteredItems.length)}
              </strong>{" "}
              de{" "}
              <strong className="font-semibold text-slate-900 tabular-nums">
                {formatInteger(data.items.length)}
              </strong>{" "}
              ítems
            </span>
            <span>Disponible Real = Stock Físico Total − Reservado</span>
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center md:justify-between">
            <div className="relative w-full md:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={lotSearchQuery}
                onChange={(event) => setLotSearchQuery(event.target.value)}
                placeholder="Buscar lote, SKU, bodega u orden OP..."
                aria-label="Buscar lotes físicos"
                className="h-9 bg-white pl-8"
              />
            </div>

            <Select value={lotStatusFilter} onValueChange={setLotStatusFilter}>
              <SelectTrigger
                aria-label="Filtrar lotes por estado físico"
                className="h-9 w-full bg-white md:w-60"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_LOT_STATUSES}>
                  Todos los estados físicos
                </SelectItem>
                <SelectItem value={LotStatus.EN_PRODUCCION}>
                  {LOT_STATUS_LABELS[LotStatus.EN_PRODUCCION]}
                </SelectItem>
                <SelectItem value={LotStatus.EN_ALMACEN}>
                  {LOT_STATUS_LABELS[LotStatus.EN_ALMACEN]}
                </SelectItem>
                <SelectItem value={LotStatus.EN_TRANSPORTE}>
                  {LOT_STATUS_LABELS[LotStatus.EN_TRANSPORTE]}
                </SelectItem>
                <SelectItem value={LotStatus.DEFECTUOSO_REPROCESO}>
                  {LOT_STATUS_LABELS[LotStatus.DEFECTUOSO_REPROCESO]}
                </SelectItem>
                <SelectItem value={LotStatus.DESPACHADO}>
                  {LOT_STATUS_LABELS[LotStatus.DESPACHADO]}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Código de Barras Lote
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Producto / Material
                </TableHead>
                <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Cantidad
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Estado Físico
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Bodega Actual
                </TableHead>
                <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Orden de Origen
                </TableHead>
                <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Acción
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {filteredLots.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="py-12 text-center text-slate-500"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <Layers className="size-6 text-slate-400" />
                      <p className="text-sm font-medium text-slate-700">
                        No se encontraron lotes con los filtros seleccionados.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredLots.map((lot) => (
                  <TableRow
                    key={lot.id}
                    className="border-slate-200 hover:bg-slate-50/80"
                  >
                    <TableCell className="px-4 py-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-900">
                          <Barcode className="text-primary size-3.5" />
                          {lot.lotBarcode}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => void handleCopyCode(lot.lotBarcode)}
                          aria-label={`Copiar código ${lot.lotBarcode}`}
                          className="cursor-pointer text-slate-400 hover:text-slate-700"
                        >
                          <Copy className="size-3.5" />
                        </Button>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                        Act: {formatColombiaDateTime(lot.updatedAtIso)}
                      </p>
                    </TableCell>

                    <TableCell className="max-w-xs px-4 py-3.5 align-top whitespace-normal">
                      <div className="flex items-start gap-3">
                        <PipeThumbnail
                          itemName={lot.item.name}
                          sku={lot.item.sku}
                          itemType={lot.item.itemType}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            {lot.item.name}
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            {lot.item.sku}
                          </p>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="px-4 py-3 text-right align-top text-sm font-semibold text-slate-900 tabular-nums">
                      {formatDecimalQuantity(lot.quantity, lot.item.unitType)}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        {UNIT_TYPE_SHORT[lot.item.unitType]}
                      </span>
                    </TableCell>

                    <TableCell className="px-4 py-3 align-top">
                      <LotStatusBadge status={lot.status} />
                    </TableCell>

                    <TableCell className="px-4 py-3 align-top text-xs font-medium text-slate-800">
                      {lot.location.name}
                    </TableCell>

                    <TableCell className="px-4 py-3 align-top text-xs text-slate-700">
                      {lot.productionOrder ? (
                        <span className="font-mono font-semibold text-slate-900">
                          {lot.productionOrder.orderCode}{" "}
                          <span className="font-normal text-slate-500">
                            ({lot.productionOrder.machineCode})
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-500">Recepción MP</span>
                      )}
                    </TableCell>

                    <TableCell className="px-4 py-3 text-right align-top">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <BarcodeLabelDialog
                          triggerLabel="Etiqueta / Barras"
                          triggerSize="xs"
                          label={{
                            barcodeValue: lot.lotBarcode,
                            title: lot.item.name,
                            sku: lot.item.sku,
                            quantityLabel: `${formatDecimalQuantity(lot.quantity, lot.item.unitType)} ${UNIT_TYPE_SHORT[lot.item.unitType]}`,
                            statusLabel: LOT_STATUS_LABELS[lot.status],
                            locationLabel: lot.location.name,
                            referenceLabel: lot.productionOrder
                              ? `${lot.productionOrder.orderCode} (${lot.productionOrder.machineCode})`
                              : "Recepción MP / Almacén",
                            dateIso: lot.updatedAtIso,
                          }}
                        />
                        {canTransferLot ? (
                          <TransferLotDialog
                            lot={lot}
                            locations={data.locations}
                          />
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <span>
              Mostrando{" "}
              <strong className="font-semibold text-slate-900 tabular-nums">
                {formatInteger(filteredLots.length)}
              </strong>{" "}
              de{" "}
              <strong className="font-semibold text-slate-900 tabular-nums">
                {formatInteger(data.lots.length)}
              </strong>{" "}
              lotes físicos
            </span>
            <span>
              Solo lotes en estado EN_ALMACEN son vendibles o reservables
            </span>
          </div>
        </div>
      )}

      <Dialog
        open={itemToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setItemToDelete(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base text-slate-900">
              Eliminar ítem sin historial
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              {itemToDelete
                ? `Se eliminará definitivamente ${itemToDelete.sku} — ${itemToDelete.name}. Esta acción solo está disponible porque no registra stock ni movimientos.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeleting}
              onClick={() => setItemToDelete(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isDeleting}
              onClick={handleConfirmDeleteItem}
              className="bg-red-700 text-white hover:bg-red-800"
            >
              {isDeleting ? "Eliminando..." : "Confirmar eliminación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
