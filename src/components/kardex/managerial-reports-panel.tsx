"use client";

import { useState, type ReactElement } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { TubexcolLogo } from "@/components/brand/tubexcol-logo";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UnitType } from "@/generated/prisma/enums";
import {
  formatColombiaDateTime,
  formatCop,
  formatDecimalQuantity,
  formatInteger,
} from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type { ManagerialReportsData } from "@/lib/queries/reports.queries";

type ReportTypeKey = "EXTRUDER_YIELD" | "OP_COSTS" | "CLIENT_VOLUME";

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, " ").trim();
  if (safe.includes(";") || safe.includes('"')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function downloadExcelCsv(
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly string[])[]
): void {
  const lines = [
    headers.map(escapeCsvCell).join(";"),
    ...rows.map((r) => r.map(escapeCsvCell).join(";")),
  ];
  const csvContent = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export interface ManagerialReportsPanelProps {
  readonly data: ManagerialReportsData;
}

export function ManagerialReportsPanel({
  data,
}: ManagerialReportsPanelProps): ReactElement {
  const [selectedReport, setSelectedReport] =
    useState<ReportTypeKey>("EXTRUDER_YIELD");

  const activeReport: ReportTypeKey =
    selectedReport === "OP_COSTS" && !data.canViewCosts
      ? "EXTRUDER_YIELD"
      : selectedReport;

  const reportTitles: Readonly<Record<ReportTypeKey, string>> = {
    EXTRUDER_YIELD: "Rendimiento y Porcentaje de Scrap por Extrusora",
    OP_COSTS: "Costos Reales por Orden de Producción (OP)",
    CLIENT_VOLUME: "Historial Comercial y Volumen por Cliente",
  };

  function handleExportCsv(): void {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    if (activeReport === "EXTRUDER_YIELD") {
      downloadExcelCsv(
        `tubexcol-rendimiento-extrusoras-${today}.csv`,
        [
          "Maquina",
          "Nombre",
          "Ordenes_Totales",
          "Ordenes_Finalizadas",
          "Unidades_Producidas",
          "Peso_Conforme_Est_Kg",
          "Scrap_Kg",
          "Porcentaje_Scrap",
        ],
        data.extruderYields.map((row) => [
          row.machineCode,
          row.machineName,
          String(row.totalOrders),
          String(row.finishedOrders),
          row.totalUnitsProduced.replace(".", ","),
          row.estimatedGoodKg.replace(".", ","),
          row.totalScrapKg.replace(".", ","),
          row.scrapPercentage.replace(".", ","),
        ])
      );
      toast.success("Reporte de extrusoras exportado en CSV para Excel.");
      return;
    }

    if (activeReport === "OP_COSTS" && data.canViewCosts) {
      downloadExcelCsv(
        `tubexcol-costos-ordenes-op-${today}.csv`,
        [
          "Orden_OP",
          "Estado",
          "Maquina",
          "Receta",
          "SKU",
          "Producto",
          "Producido",
          "Scrap_Kg",
          "Costo_Real_MP_COP",
          "Costo_Unitario_COP",
        ],
        data.productionOrderCosts.map((row) => [
          row.orderCode,
          row.status,
          row.machineCode,
          row.recipeCode,
          row.itemSku,
          row.itemName,
          row.producedQuantity.replace(".", ","),
          row.scrapQuantityKg.replace(".", ","),
          row.realMaterialCostCop.replace(".", ","),
          row.realUnitCostCop.replace(".", ","),
        ])
      );
      toast.success("Reporte de costos reales por OP exportado en CSV.");
      return;
    }

    const headers = data.canViewSalePrices
      ? [
          "Cliente",
          "NIT",
          "Pedidos",
          "Unidades_Vendidas",
          "Unidades_Devueltas",
          "Volumen_Neto",
          "Facturado_Neto_COP",
        ]
      : [
          "Cliente",
          "NIT",
          "Pedidos",
          "Unidades_Vendidas",
          "Unidades_Devueltas",
          "Volumen_Neto",
        ];

    downloadExcelCsv(
      `tubexcol-volumen-clientes-${today}.csv`,
      headers,
      data.clientVolumes.map((row) => {
        const base = [
          row.clientName,
          row.documentNit ?? "",
          String(row.ordersCount),
          row.totalUnitsSold.replace(".", ","),
          row.totalUnitsReturned.replace(".", ","),
          row.netUnits.replace(".", ","),
        ];
        if (data.canViewSalePrices) {
          base.push((row.totalInvoicedCop ?? "0.00").replace(".", ","));
        }
        return base;
      })
    );
    toast.success("Reporte comercial por cliente exportado en CSV.");
  }

  return (
    <div className="space-y-5">
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #tubexcol-report-print-area,
          #tubexcol-report-print-area * {
            visibility: visible !important;
          }
          #tubexcol-report-print-area {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            background: #ffffff !important;
            padding: 20px !important;
            border: none !important;
          }
        }
      `}</style>

      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedReport("EXTRUDER_YIELD")}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeReport === "EXTRUDER_YIELD"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Rendimiento y Scrap por Extrusora
          </button>

          {data.canViewCosts ? (
            <button
              type="button"
              onClick={() => setSelectedReport("OP_COSTS")}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeReport === "OP_COSTS"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Costos Reales por OP
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setSelectedReport("CLIENT_VOLUME")}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeReport === "CLIENT_VOLUME"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Historial Comercial por Cliente
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="gap-1.5 border-slate-300 text-xs"
          >
            <Download className="size-3.5" />
            Descargar .CSV (Excel)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="gap-1.5 border-slate-300 text-xs"
          >
            <Printer className="size-3.5" />
            Imprimir / PDF
          </Button>
        </div>
      </div>

      <GuideHint text="Ejemplo: Selecciona uno de los reportes gerenciales para descargarlo en CSV compatible con Excel o imprimirlo en formato limpio PDF." />

      <div
        id="tubexcol-report-print-area"
        className="rounded-md border border-slate-200 bg-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <div className="hidden print:mb-2 print:block">
              <TubexcolLogo width={140} />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {reportTitles[activeReport]}
            </h3>
            <p className="text-xs text-slate-500">
              Tubexcol S.A.S. · Datos consolidados en tiempo real
            </p>
          </div>
        </div>

        {activeReport === "EXTRUDER_YIELD" ? (
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="px-4">Máquina</TableHead>
                <TableHead className="px-4 text-right">Órdenes</TableHead>
                <TableHead className="px-4 text-right">Finalizadas</TableHead>
                <TableHead className="px-4 text-right">
                  Unidades Buenas
                </TableHead>
                <TableHead className="px-4 text-right">
                  Peso Conforme Est. (Kg)
                </TableHead>
                <TableHead className="px-4 text-right">Scrap (Kg)</TableHead>
                <TableHead className="px-4 text-right">% Scrap</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.extruderYields.map((row) => (
                <TableRow key={row.machineId}>
                  <TableCell className="px-4 py-3">
                    <p className="font-mono text-xs font-bold text-slate-900">
                      {row.machineCode}
                    </p>
                    <p className="text-xs text-slate-500">{row.machineName}</p>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatInteger(row.totalOrders)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatInteger(row.finishedOrders)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {formatDecimalQuantity(
                      row.totalUnitsProduced,
                      UnitType.UNIDAD
                    )}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatDecimalQuantity(row.estimatedGoodKg, UnitType.KG)} Kg
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs text-amber-800 tabular-nums">
                    {formatDecimalQuantity(row.totalScrapKg, UnitType.KG)} Kg
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {row.scrapPercentage} %
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : activeReport === "OP_COSTS" && data.canViewCosts ? (
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="px-4">Orden OP / Fecha</TableHead>
                <TableHead className="px-4">Máquina / Receta</TableHead>
                <TableHead className="px-4">Producto</TableHead>
                <TableHead className="px-4 text-right">Producido</TableHead>
                <TableHead className="px-4 text-right">Scrap (Kg)</TableHead>
                <TableHead className="px-4 text-right">
                  Costo MP Real (COP)
                </TableHead>
                <TableHead className="px-4 text-right">
                  Costo Unit. Real (COP)
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.productionOrderCosts.map((row) => (
                <TableRow key={row.orderId}>
                  <TableCell className="px-4 py-3">
                    <p className="font-mono text-xs font-semibold text-slate-900">
                      {row.orderCode}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatColombiaDateTime(row.createdAtIso)}
                    </p>
                  </TableCell>
                  <TableCell className="px-4 py-3 font-mono text-xs text-slate-700">
                    {row.machineCode} · {row.recipeCode}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-xs">
                    <p className="font-medium text-slate-900">{row.itemName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {row.itemSku}
                    </p>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatDecimalQuantity(row.producedQuantity, row.unitType)}{" "}
                    {UNIT_TYPE_SHORT[row.unitType]}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatDecimalQuantity(row.scrapQuantityKg, UnitType.KG)} Kg
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {formatCop(row.realMaterialCostCop)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {formatCop(row.realUnitCostCop)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="px-4">Cliente / NIT</TableHead>
                <TableHead className="px-4 text-right">Pedidos</TableHead>
                <TableHead className="px-4 text-right">
                  Volumen Vendido
                </TableHead>
                <TableHead className="px-4 text-right">Devoluciones</TableHead>
                <TableHead className="px-4 text-right">Volumen Neto</TableHead>
                {data.canViewSalePrices ? (
                  <TableHead className="px-4 text-right">
                    Facturado Neto (COP)
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.clientVolumes.map((row) => (
                <TableRow key={row.clientId}>
                  <TableCell className="px-4 py-3">
                    <p className="text-sm font-medium text-slate-900">
                      {row.clientName}
                    </p>
                    {row.documentNit ? (
                      <p className="font-mono text-[11px] text-slate-500">
                        NIT {row.documentNit}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatInteger(row.ordersCount)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {formatDecimalQuantity(row.totalUnitsSold, UnitType.UNIDAD)}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs text-orange-700 tabular-nums">
                    {formatDecimalQuantity(
                      row.totalUnitsReturned,
                      UnitType.UNIDAD
                    )}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {formatDecimalQuantity(row.netUnits, UnitType.UNIDAD)}
                  </TableCell>
                  {data.canViewSalePrices ? (
                    <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatCop(row.totalInvoicedCop ?? "0.00")}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
