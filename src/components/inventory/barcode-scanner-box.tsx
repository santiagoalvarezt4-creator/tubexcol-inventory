"use client";

import { useMemo, useState, type ReactElement } from "react";
import {
  Barcode,
  Factory,
  MapPin,
  Package,
  ScanBarcode,
  SearchX,
  X,
} from "lucide-react";
import { BarcodeLabelDialog } from "@/components/brand/barcode-label-dialog";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
import { CameraBarcodeDialog } from "@/components/inventory/camera-barcode-dialog";
import { LotStatusBadge } from "@/components/inventory/lot-status-badge";
import { TransferLotDialog } from "@/components/inventory/transfer-lot-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDecimalQuantity } from "@/lib/format";
import {
  ITEM_TYPE_LABELS,
  LOT_STATUS_LABELS,
  UNIT_TYPE_SHORT,
} from "@/lib/inventory/constants";
import type {
  CostAwareInventoryItemRow,
  InventoryLotRow,
  LocationOption,
  StandardInventoryItemRow,
} from "@/lib/queries/inventory.queries";

type AnyItemRow = StandardInventoryItemRow | CostAwareInventoryItemRow;

export interface BarcodeScannerBoxProps {
  readonly items: readonly AnyItemRow[];
  readonly lots: readonly InventoryLotRow[];
  readonly locations: readonly LocationOption[];
  readonly canTransferLot: boolean;
}

type ScanMatch =
  | { readonly kind: "lot"; readonly lot: InventoryLotRow }
  | {
      readonly kind: "item";
      readonly item: AnyItemRow;
      readonly itemLots: readonly InventoryLotRow[];
    }
  | { readonly kind: "none" };

export function BarcodeScannerBox({
  items,
  lots,
  locations,
  canTransferLot,
}: BarcodeScannerBoxProps): ReactElement {
  const [scanInput, setScanInput] = useState<string>("");
  const normalized = scanInput.trim().toUpperCase();

  const match = useMemo<ScanMatch | null>(() => {
    if (normalized.length < 3) {
      return null;
    }

    const exactLot = lots.find(
      (lot) => lot.lotBarcode.toUpperCase() === normalized
    );
    if (exactLot) {
      return { kind: "lot", lot: exactLot };
    }

    const exactItem = items.find(
      (item) =>
        item.barcode.toUpperCase() === normalized ||
        item.sku.toUpperCase() === normalized
    );
    if (exactItem) {
      return {
        kind: "item",
        item: exactItem,
        itemLots: lots.filter((lot) => lot.item.id === exactItem.id),
      };
    }

    const partialLot = lots.find((lot) =>
      lot.lotBarcode.toUpperCase().includes(normalized)
    );
    if (partialLot) {
      return { kind: "lot", lot: partialLot };
    }

    const partialItem = items.find(
      (item) =>
        item.barcode.toUpperCase().includes(normalized) ||
        item.sku.toUpperCase().includes(normalized)
    );
    if (partialItem) {
      return {
        kind: "item",
        item: partialItem,
        itemLots: lots.filter((lot) => lot.item.id === partialItem.id),
      };
    }

    return { kind: "none" };
  }, [normalized, items, lots]);

  return (
    <section
      aria-label="Lector rápido de código de barras"
      className="rounded-md border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-2.5">
          <div className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-md">
            <ScanBarcode className="size-5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wide text-slate-900 uppercase">
              Lector rápido de Código de Barras
            </p>
            <p className="text-[11px] text-slate-500">
              Escanea o digita un lote (ej.{" "}
              <span className="font-mono">LOT-SAN3-2026-0010</span>) o un ítem
              (ej. <span className="font-mono">TBX-TUB-SAN-3-6M</span>)
            </p>
          </div>
        </div>

        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1">
            <Barcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={scanInput}
              onChange={(event) => setScanInput(event.target.value)}
              placeholder="Escanea código de barras del lote o SKU del producto..."
              aria-label="Escanear o digitar código de barras de lote o producto"
              className="h-10 bg-slate-50 pr-9 pl-9 font-mono text-sm uppercase focus-visible:bg-white"
            />
            {scanInput.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setScanInput("")}
                aria-label="Limpiar búsqueda por código de barras"
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
              >
                <X className="size-4" />
              </Button>
            ) : null}
          </div>

          <CameraBarcodeDialog
            onDetected={(detectedCode) => setScanInput(detectedCode)}
          />
        </div>
      </div>

      {match?.kind === "lot" ? (
        <div className="border-primary/40 bg-accent/40 mt-3.5 rounded-md border p-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="flex items-start gap-3.5">
              <PipeThumbnail
                itemName={match.lot.item.name}
                sku={match.lot.item.sku}
                itemType={match.lot.item.itemType}
                size="lg"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="border-slate-300 bg-white font-mono text-xs font-bold text-slate-900"
                  >
                    LOTE: {match.lot.lotBarcode}
                  </Badge>
                  <LotStatusBadge status={match.lot.status} />
                  {match.lot.item.isCustomTube ? (
                    <Badge
                      variant="outline"
                      className="rounded-md border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      Tubo Especial
                    </Badge>
                  ) : null}
                </div>

                <h3 className="text-base font-semibold text-slate-900">
                  {match.lot.item.name}
                </h3>
                <p className="text-xs text-slate-600">
                  SKU:{" "}
                  <strong className="font-mono text-slate-900">
                    {match.lot.item.sku}
                  </strong>{" "}
                  · Cantidad en este lote:{" "}
                  <strong className="text-slate-900 tabular-nums">
                    {formatDecimalQuantity(
                      match.lot.quantity,
                      match.lot.item.unitType
                    )}{" "}
                    {UNIT_TYPE_SHORT[match.lot.item.unitType]}
                  </strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                <p className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  <MapPin className="size-3" />
                  Bodega exacta
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {match.lot.location.name}
                </p>
              </div>

              <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                <p className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  <Factory className="size-3" />
                  Origen
                </p>
                <p className="mt-0.5 font-mono font-semibold text-slate-900">
                  {match.lot.productionOrder
                    ? `${match.lot.productionOrder.orderCode} (${match.lot.productionOrder.machineCode})`
                    : "Recepción MP / Almacén"}
                </p>
              </div>

              <div className="rounded-md border border-slate-200 bg-white px-3 py-2 tabular-nums">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  Disponible ítem
                </p>
                <p className="mt-0.5 font-bold text-emerald-700">
                  {formatDecimalQuantity(
                    match.lot.item.availableStock,
                    match.lot.item.unitType
                  )}{" "}
                  {UNIT_TYPE_SHORT[match.lot.item.unitType]}
                </p>
              </div>

              <BarcodeLabelDialog
                triggerLabel="Etiqueta / Barras"
                triggerSize="sm"
                label={{
                  barcodeValue: match.lot.lotBarcode,
                  title: match.lot.item.name,
                  sku: match.lot.item.sku,
                  quantityLabel: `${formatDecimalQuantity(match.lot.quantity, match.lot.item.unitType)} ${UNIT_TYPE_SHORT[match.lot.item.unitType]}`,
                  statusLabel: LOT_STATUS_LABELS[match.lot.status],
                  locationLabel: match.lot.location.name,
                  referenceLabel: match.lot.productionOrder
                    ? `${match.lot.productionOrder.orderCode} (${match.lot.productionOrder.machineCode})`
                    : "Recepción MP / Almacén",
                  dateIso: match.lot.updatedAtIso,
                }}
              />

              {canTransferLot ? (
                <TransferLotDialog lot={match.lot} locations={locations} />
              ) : null}
            </div>
          </div>
        </div>
      ) : match?.kind === "item" ? (
        <div className="border-primary/40 bg-accent/40 mt-3.5 rounded-md border p-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="flex items-start gap-3.5">
              <PipeThumbnail
                categoryName={match.item.category.name}
                itemName={match.item.name}
                sku={match.item.sku}
                itemType={match.item.itemType}
                size="lg"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="border-slate-300 bg-white font-mono text-xs font-bold text-slate-900"
                  >
                    <Package className="size-3" />
                    ÍTEM: {match.item.barcode}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="rounded-md border-slate-200 bg-white text-[11px] font-medium text-slate-700"
                  >
                    {ITEM_TYPE_LABELS[match.item.itemType]}
                  </Badge>
                  {match.item.isCustomTube ? (
                    <Badge
                      variant="outline"
                      className="rounded-md border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      Tubo Especial
                    </Badge>
                  ) : null}
                  {!match.item.active ? (
                    <Badge
                      variant="outline"
                      className="rounded-md border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500"
                    >
                      Descontinuado
                    </Badge>
                  ) : null}
                </div>

                <h3 className="text-base font-semibold text-slate-900">
                  {match.item.name}
                </h3>
                <p className="text-xs text-slate-600">
                  SKU:{" "}
                  <strong className="font-mono text-slate-900">
                    {match.item.sku}
                  </strong>{" "}
                  · Categoría: {match.item.category.name}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  Stock Físico
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {formatDecimalQuantity(
                    match.item.currentStock,
                    match.item.unitType
                  )}{" "}
                  {UNIT_TYPE_SHORT[match.item.unitType]}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  Reservado
                </p>
                <p className="mt-0.5 font-semibold text-amber-700">
                  {formatDecimalQuantity(
                    match.item.reservedStock,
                    match.item.unitType
                  )}{" "}
                  {UNIT_TYPE_SHORT[match.item.unitType]}
                </p>
              </div>
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2">
                <p className="text-[10px] font-semibold tracking-wide text-emerald-700 uppercase">
                  Disponible Real
                </p>
                <p className="mt-0.5 font-bold text-emerald-900">
                  {formatDecimalQuantity(
                    match.item.availableStock,
                    match.item.unitType
                  )}{" "}
                  {UNIT_TYPE_SHORT[match.item.unitType]}
                </p>
              </div>

              <BarcodeLabelDialog
                triggerLabel="Etiqueta / Barras"
                triggerSize="sm"
                label={{
                  barcodeValue: match.item.barcode,
                  title: match.item.name,
                  sku: match.item.sku,
                  quantityLabel: `${formatDecimalQuantity(match.item.availableStock, match.item.unitType)} ${UNIT_TYPE_SHORT[match.item.unitType]} disp.`,
                  statusLabel: ITEM_TYPE_LABELS[match.item.itemType],
                  locationLabel: match.item.category.name,
                }}
              />
            </div>
          </div>

          {match.itemLots.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3">
              <span className="text-[11px] font-semibold text-slate-600">
                Lotes trazables ({match.itemLots.length}):
              </span>
              {match.itemLots.map((lot) => (
                <div
                  key={lot.id}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px]"
                >
                  <span className="font-mono font-semibold text-slate-900">
                    {lot.lotBarcode}
                  </span>
                  <LotStatusBadge status={lot.status} />
                  <span className="text-slate-600">
                    {lot.location.name} (
                    {formatDecimalQuantity(lot.quantity, lot.item.unitType)}{" "}
                    {UNIT_TYPE_SHORT[lot.item.unitType]})
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : match?.kind === "none" ? (
        <div className="mt-3 flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <SearchX className="size-4 shrink-0 text-slate-400" />
          <span>
            No se encontró ningún ítem ni lote con el código{" "}
            <strong className="font-mono text-slate-900">{normalized}</strong>.
          </span>
        </div>
      ) : null}
    </section>
  );
}
