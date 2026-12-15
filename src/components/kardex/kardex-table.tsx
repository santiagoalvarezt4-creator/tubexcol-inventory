"use client";

import { useMemo, useState, type ReactElement } from "react";
import {
  Download,
  FileSpreadsheet,
  FilterX,
  History,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { ManualAdjustmentDialog } from "@/components/kardex/manual-adjustment-dialog";
import { MovementTypeBadge } from "@/components/kardex/movement-type-badge";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { MovementType } from "@/generated/prisma/enums";
import { compareDecimalStrings } from "@/lib/decimal-string";
import {
  formatColombiaDateTime,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import {
  DEFAULT_WORLD_OFFICE_CONFIG,
  extractWorldOfficeExternalDoc,
  normalizeWorldOfficeThirdPartyId,
  resolveWorldOfficeMetaForMovement,
  type WorldOfficeRuntimeConfig,
} from "@/lib/integrations/world-office-format";
import {
  MOVEMENT_TYPE_LABELS,
  THIRD_PARTY_TYPE_LABELS,
  UNIT_TYPE_SHORT,
} from "@/lib/inventory/constants";
import type {
  CostAwareKardexMovementRow,
  KardexMovementRow,
  KardexPageData,
} from "@/lib/queries/kardex.queries";

export interface KardexTableProps {
  readonly data: KardexPageData;
  readonly worldOfficeConfig?: WorldOfficeRuntimeConfig;
  readonly canRegisterAdjustment: boolean;
  readonly canExportWorldOffice?: boolean;
}

const ALL_MOVEMENT_TYPES: readonly MovementType[] = [
  MovementType.ENTRADA_MP,
  MovementType.CONSUMO_PRODUCCION,
  MovementType.PRODUCCION_TERMINADA,
  MovementType.SCRAP_GENERADO,
  MovementType.RESERVA_BLOQUEADA,
  MovementType.LIBERACION_RESERVA,
  MovementType.VENTA_SALIDA,
  MovementType.DEVOLUCION_CLIENTE,
  MovementType.AJUSTE,
];

function escapeCsvCell(rawValue: string): string {
  const clean = rawValue.replace(/\r?\n/g, " ");
  if (clean.includes(";") || clean.includes('"')) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

function getDeltaInfo(movement: KardexMovementRow): {
  readonly prefix: string;
  readonly className: string;
} {
  const cmp = compareDecimalStrings(
    movement.newStock,
    movement.previousStock,
    3
  );
  if (
    movement.type === MovementType.RESERVA_BLOQUEADA ||
    movement.type === MovementType.LIBERACION_RESERVA ||
    cmp === 0
  ) {
    return { prefix: "", className: "text-slate-700" };
  }
  if (cmp > 0) {
    return { prefix: "+", className: "text-emerald-700" };
  }
  return { prefix: "-", className: "text-red-700" };
}

function buildCsvContent(rows: readonly KardexMovementRow[]): string {
  const headers = [
    "Fecha y Hora (Colombia)",
    "Tipo Movimiento",
    "Documento Ref.",
    "Orden Producción",
    "Orden Venta",
    "Código Lote",
    "SKU",
    "Ítem",
    "Unidad",
    "Bodega",
    "Tercero",
    "Cantidad",
    "Saldo Anterior",
    "Saldo Nuevo",
    "Responsable",
    "Observaciones",
  ];

  const lines = [headers.map(escapeCsvCell).join(";")];

  for (const row of rows) {
    const delta = getDeltaInfo(row);
    const signedQuantity = `${delta.prefix}${row.quantity.replace(".", ",")}`;
    const cells = [
      formatColombiaDateTime(row.createdAtIso),
      MOVEMENT_TYPE_LABELS[row.type],
      row.referenceDoc ?? "",
      row.productionOrder?.orderCode ?? "",
      row.saleOrder?.saleCode ?? "",
      row.lot?.lotBarcode ?? "",
      row.item.sku,
      row.item.name,
      UNIT_TYPE_SHORT[row.item.unitType],
      row.location.name,
      row.thirdParty?.name ?? "",
      signedQuantity,
      row.previousStock.replace(".", ","),
      row.newStock.replace(".", ","),
      row.user.name,
      row.notes ?? "",
    ];
    lines.push(cells.map(escapeCsvCell).join(";"));
  }

  // BOM UTF-8 para compatibilidad con tildes y eñes en Excel Colombia
  return `\uFEFF${lines.join("\r\n")}`;
}

const COLOMBIA_DDMMYYYY_FORMATTER = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function isCostAwareMovement(
  row: KardexMovementRow
): row is CostAwareKardexMovementRow {
  return "unitValueCop" in row && "totalValueCop" in row;
}

function buildWorldOfficeCsvContent(
  rows: readonly KardexMovementRow[],
  config: WorldOfficeRuntimeConfig
): string {
  const headers = [
    "Documento",
    "Prefijo",
    "Prefijo_Mensual",
    "Consecutivo",
    "Doc_Externo",
    "Fecha",
    "Tercero_ID",
    "Tercero_Nombre",
    "Codigo_Producto_SKU",
    "Descripcion_Producto",
    "Bodega",
    "Lote",
    "Cantidad",
    "Costo_Valor_Unitario_COP",
    "Total_COP",
    "Observaciones",
  ];

  const lines = [headers.map(escapeCsvCell).join(";")];

  for (const row of rows) {
    const delta = getDeltaInfo(row);
    const woMeta = resolveWorldOfficeMetaForMovement(
      row.type,
      row.createdAtIso,
      config
    );
    const consecutive =
      row.referenceDoc ??
      row.saleOrder?.saleCode ??
      row.productionOrder?.orderCode ??
      row.lot?.lotBarcode ??
      row.id.slice(0, 8).toUpperCase();

    const externalDoc =
      row.type === MovementType.ENTRADA_MP
        ? extractWorldOfficeExternalDoc(row.notes, consecutive)
        : consecutive;

    const thirdPartyId = normalizeWorldOfficeThirdPartyId(
      row.thirdParty?.documentNit
    );
    const thirdPartyName = row.thirdParty?.name ?? config.companyName;

    const signedQty = `${delta.prefix}${row.quantity.replace(".", ",")}`;
    const unitCop = isCostAwareMovement(row)
      ? row.unitValueCop.replace(".", ",")
      : "0,00";
    const totalCop = isCostAwareMovement(row)
      ? row.totalValueCop.replace(".", ",")
      : "0,00";

    const cells = [
      woMeta.documento,
      woMeta.prefijo,
      woMeta.prefijoMensual,
      consecutive,
      externalDoc,
      COLOMBIA_DDMMYYYY_FORMATTER.format(new Date(row.createdAtIso)),
      thirdPartyId,
      thirdPartyName,
      row.item.sku,
      row.item.name,
      woMeta.bodega,
      row.lot?.lotBarcode ?? "",
      signedQty,
      unitCop,
      totalCop,
      row.notes ?? "",
    ];
    lines.push(cells.map(escapeCsvCell).join(";"));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function KardexTable({
  data,
  worldOfficeConfig = DEFAULT_WORLD_OFFICE_CONFIG,
  canRegisterAdjustment,
  canExportWorldOffice = false,
}: KardexTableProps): ReactElement {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<string>("ALL");
  const [selectedItemId, setSelectedItemId] = useState<string>("ALL");

  const filteredMovements = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return data.movements.filter((movement) => {
      if (selectedType !== "ALL" && movement.type !== selectedType) {
        return false;
      }
      if (selectedItemId !== "ALL" && movement.item.id !== selectedItemId) {
        return false;
      }
      if (!query) {
        return true;
      }

      return (
        movement.item.sku.toLowerCase().includes(query) ||
        movement.item.name.toLowerCase().includes(query) ||
        (movement.referenceDoc?.toLowerCase().includes(query) ?? false) ||
        (movement.lot?.lotBarcode.toLowerCase().includes(query) ?? false) ||
        (movement.productionOrder?.orderCode.toLowerCase().includes(query) ??
          false) ||
        (movement.saleOrder?.saleCode.toLowerCase().includes(query) ?? false) ||
        (movement.thirdParty?.name.toLowerCase().includes(query) ?? false) ||
        movement.location.name.toLowerCase().includes(query) ||
        movement.user.name.toLowerCase().includes(query) ||
        (movement.notes?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [data.movements, searchQuery, selectedType, selectedItemId]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedType !== "ALL" ||
    selectedItemId !== "ALL";

  function clearFilters(): void {
    setSearchQuery("");
    setSelectedType("ALL");
    setSelectedItemId("ALL");
  }

  function handleExportCsv(): void {
    if (filteredMovements.length === 0) {
      toast.error("No hay movimientos filtrados para exportar.");
      return;
    }

    const csv = buildCsvContent(filteredMovements);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `kardex-tubexcol-${today}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    toast.success(
      `Kardex exportado (${formatInteger(filteredMovements.length)} registros en CSV para Excel).`
    );
  }

  function handleExportWorldOfficeCsv(): void {
    if (filteredMovements.length === 0) {
      toast.error("No hay movimientos filtrados para exportar.");
      return;
    }

    const csv = buildWorldOfficeCsvContent(
      filteredMovements,
      worldOfficeConfig
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `world-office-kardex-tubexcol-${today}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    toast.success(
      `Plantilla World Office exportada (${formatInteger(filteredMovements.length)} registros).`
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Movimientos Kardex (Auditable)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Registro histórico inmutable de entradas de materia prima, consumos
            de extrusión, lotes terminados, scrap, reservas, ventas,
            devoluciones y ajustes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={handleExportCsv}
            className="gap-2 border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
          >
            <Download className="h-4 w-4" />
            Exportar Kardex (CSV)
          </Button>

          {canExportWorldOffice && data.canViewCosts ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleExportWorldOfficeCsv}
              className="gap-2 border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Plantilla World Office (.CSV)
            </Button>
          ) : null}

          {canRegisterAdjustment ? (
            <ManualAdjustmentDialog
              items={data.items}
              locations={data.locations}
            />
          ) : null}
        </div>
      </header>

      <GuideHint text="Ejemplo: Filtra por VTA-..., OP-... o LOT-... para auditar saldos inmutables o descarga la Plantilla World Office (.CSV) para contabilidad." />

      <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0">
        <CardHeader className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-base font-semibold text-slate-900">
                Filtros de Auditoría
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-slate-500">
                Mostrando{" "}
                <span className="font-semibold text-slate-800 tabular-nums">
                  {formatInteger(filteredMovements.length)}
                </span>{" "}
                de{" "}
                <span className="font-semibold text-slate-800 tabular-nums">
                  {formatInteger(data.movements.length)}
                </span>{" "}
                movimientos recientes (total histórico:{" "}
                <span className="tabular-nums">
                  {formatInteger(data.totalRecords)}
                </span>
                ).
              </CardDescription>
            </div>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="gap-1.5 self-start text-xs text-slate-600 hover:text-slate-900 lg:self-auto"
              >
                <FilterX className="h-3.5 w-3.5" />
                Limpiar filtros
              </Button>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                placeholder="Buscar OP-..., VTA-..., RMR-..., LOT-... o SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
                aria-label="Buscar en Kardex por documento, lote o SKU"
              />
            </div>

            <div className="md:col-span-3">
              <Select value={selectedType} onValueChange={setSelectedType}>
                <SelectTrigger aria-label="Filtrar por tipo de movimiento">
                  <SelectValue placeholder="Tipo de movimiento" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos los tipos</SelectItem>
                  {ALL_MOVEMENT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {MOVEMENT_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-4">
              <Select value={selectedItemId} onValueChange={setSelectedItemId}>
                <SelectTrigger aria-label="Filtrar por ítem">
                  <SelectValue placeholder="Filtrar por ítem" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos los ítems</SelectItem>
                  {data.items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.sku} · {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredMovements.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <History className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No se encontraron movimientos con estos filtros
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ajusta el buscador o limpia los filtros para ver todo el
                historial.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 hover:bg-slate-50">
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Fecha / Hora
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Tipo
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Documento / Lote
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Ítem
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Bodega / Tercero
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Cantidad
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Saldo Físico
                    </TableHead>
                    <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      Responsable / Notas
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredMovements.map((movement) => {
                    const delta = getDeltaInfo(movement);
                    const unitShort = UNIT_TYPE_SHORT[movement.item.unitType];

                    return (
                      <TableRow
                        key={movement.id}
                        className="border-slate-200 align-top hover:bg-slate-50/80"
                      >
                        <TableCell className="px-4 py-3 text-xs whitespace-nowrap text-slate-600 tabular-nums">
                          {formatColombiaDateTime(movement.createdAtIso)}
                        </TableCell>

                        <TableCell className="px-4 py-3">
                          <MovementTypeBadge type={movement.type} />
                        </TableCell>

                        <TableCell className="px-4 py-3 text-xs">
                          <p className="font-mono font-semibold text-slate-900">
                            {movement.referenceDoc ??
                              movement.productionOrder?.orderCode ??
                              movement.saleOrder?.saleCode ??
                              "—"}
                          </p>
                          {movement.lot ? (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              Lote: {movement.lot.lotBarcode}
                            </p>
                          ) : null}
                          {movement.productionOrder &&
                          movement.referenceDoc !==
                            movement.productionOrder.orderCode ? (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              OP: {movement.productionOrder.orderCode}
                            </p>
                          ) : null}
                          {movement.saleOrder &&
                          movement.referenceDoc !==
                            movement.saleOrder.saleCode ? (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              Venta: {movement.saleOrder.saleCode}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell className="max-w-56 px-4 py-3 whitespace-normal">
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {movement.item.sku}
                          </p>
                          <p className="text-xs text-slate-700">
                            {movement.item.name}
                          </p>
                        </TableCell>

                        <TableCell className="max-w-48 px-4 py-3 text-xs whitespace-normal">
                          <p className="font-medium text-slate-800">
                            {movement.location.name}
                          </p>
                          {movement.thirdParty ? (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {movement.thirdParty.name} (
                              {
                                THIRD_PARTY_TYPE_LABELS[
                                  movement.thirdParty.type
                                ]
                              }
                              )
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell
                          className={`px-4 py-3 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${delta.className}`}
                        >
                          {delta.prefix}
                          {formatDecimalQuantity(
                            movement.quantity,
                            movement.item.unitType
                          )}{" "}
                          <span className="font-sans text-[11px] font-normal text-slate-500">
                            {unitShort}
                          </span>
                        </TableCell>

                        <TableCell className="px-4 py-3 text-right text-xs whitespace-nowrap tabular-nums">
                          <span className="text-slate-500">
                            {formatDecimalQuantity(
                              movement.previousStock,
                              movement.item.unitType
                            )}
                          </span>
                          <span className="mx-1 text-slate-400">→</span>
                          <span className="font-semibold text-slate-900">
                            {formatDecimalQuantity(
                              movement.newStock,
                              movement.item.unitType
                            )}
                          </span>
                        </TableCell>

                        <TableCell className="max-w-64 px-4 py-3 text-xs whitespace-normal">
                          <p className="font-medium text-slate-800">
                            {movement.user.name}
                          </p>
                          {movement.notes ? (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {movement.notes}
                            </p>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
