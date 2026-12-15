"use client";

import { useState, type ReactElement } from "react";
import Link from "next/link";
import { BarChart3, ClipboardCheck, Factory, Wrench } from "lucide-react";
import { MaintenancePanel } from "@/components/production/maintenance-panel";
import { ProductionPanel } from "@/components/production/production-panel";
import { QualityPanel } from "@/components/production/quality-panel";
import { Button } from "@/components/ui/button";
import type { PlantOpsData } from "@/lib/queries/plant-ops.queries";
import type { ProductionPageData } from "@/lib/queries/production.queries";
import { cn } from "@/lib/utils";

export type ProductionWorkspaceTab = "ORDERS" | "QUALITY" | "MAINTENANCE";

export interface ProductionWorkspaceProps {
  readonly productionData: ProductionPageData;
  readonly plantOpsData: PlantOpsData;
  readonly canCreateOrder: boolean;
  readonly canReportShift: boolean;
  readonly canManageMachines?: boolean;
  readonly canViewReportsLink?: boolean;
  readonly initialTab?: ProductionWorkspaceTab;
}

export function ProductionWorkspace({
  productionData,
  plantOpsData,
  canCreateOrder,
  canReportShift,
  canManageMachines = false,
  canViewReportsLink = false,
  initialTab = "ORDERS",
}: ProductionWorkspaceProps): ReactElement {
  const [activeTab, setActiveTab] =
    useState<ProductionWorkspaceTab>(initialTab);

  const pendingPreventiveCount = plantOpsData.machineSummaries.filter(
    (m) => m.needsPreventiveReview
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div
          role="tablist"
          aria-label="Secciones de Producción, Calidad y Mantenimiento"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ORDERS"}
            onClick={() => setActiveTab("ORDERS")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
              activeTab === "ORDERS"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            )}
          >
            <Factory className="size-4" />
            <span>Órdenes y Máquinas</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "QUALITY"}
            onClick={() => setActiveTab("QUALITY")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
              activeTab === "QUALITY"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            )}
          >
            <ClipboardCheck className="size-4" />
            <span>Calidad NTC</span>
            <span
              className={cn(
                "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
                activeTab === "QUALITY"
                  ? "text-primary-foreground bg-white/20"
                  : "bg-slate-100 text-slate-700"
              )}
            >
              {plantOpsData.inspections.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "MAINTENANCE"}
            onClick={() => setActiveTab("MAINTENANCE")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
              activeTab === "MAINTENANCE"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            )}
          >
            <Wrench className="size-4" />
            <span>Mantenimiento Máquinas</span>
            {pendingPreventiveCount > 0 ? (
              <span
                className={cn(
                  "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
                  activeTab === "MAINTENANCE"
                    ? "text-primary-foreground bg-white/20"
                    : "bg-amber-100 text-amber-800"
                )}
              >
                {pendingPreventiveCount}
              </span>
            ) : null}
          </button>
        </div>

        {canViewReportsLink ? (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="gap-1.5 border-slate-300 text-xs text-slate-700"
          >
            <Link href="/dashboard/kardex?tab=reports">
              <BarChart3 className="size-3.5" />
              Reportes Gerenciales
            </Link>
          </Button>
        ) : null}
      </div>

      {activeTab === "ORDERS" ? (
        <ProductionPanel
          data={productionData}
          canCreateOrder={canCreateOrder}
          canReportShift={canReportShift}
        />
      ) : activeTab === "QUALITY" ? (
        <QualityPanel
          inspections={plantOpsData.inspections}
          lots={plantOpsData.inspectableLots}
          orders={plantOpsData.inspectableOrders}
          canRecordInspection={canCreateOrder || canReportShift}
        />
      ) : (
        <MaintenancePanel
          machineSummaries={plantOpsData.machineSummaries}
          maintenanceLogs={plantOpsData.maintenanceLogs}
          canManageMaintenance={canCreateOrder || canReportShift}
          canManageMachines={canManageMachines}
        />
      )}
    </div>
  );
}
