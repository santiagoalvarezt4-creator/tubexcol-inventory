"use client";

import { useState, type ReactElement } from "react";
import { ArrowLeftRight, BarChart3, Cable } from "lucide-react";
import { KardexTable } from "@/components/kardex/kardex-table";
import { ManagerialReportsPanel } from "@/components/kardex/managerial-reports-panel";
import { WorldOfficePanel } from "@/components/kardex/world-office-panel";
import {
  DEFAULT_WORLD_OFFICE_CONFIG,
  type WorldOfficeRuntimeConfig,
} from "@/lib/integrations/world-office-format";
import type { KardexPageData } from "@/lib/queries/kardex.queries";
import type {
  ManagerialReportsData,
  WorldOfficeSyncData,
} from "@/lib/queries/reports.queries";
import { cn } from "@/lib/utils";

export type KardexWorkspaceTab = "MOVEMENTS" | "WORLD_OFFICE" | "REPORTS";

export interface KardexWorkspaceProps {
  readonly kardexData: KardexPageData;
  readonly worldOfficeData: WorldOfficeSyncData | null;
  readonly worldOfficeConfig?: WorldOfficeRuntimeConfig;
  readonly reportsData: ManagerialReportsData | null;
  readonly canRegisterAdjustment: boolean;
  readonly canExportWorldOffice: boolean;
  readonly initialTab?: KardexWorkspaceTab;
}

export function KardexWorkspace({
  kardexData,
  worldOfficeData,
  worldOfficeConfig = DEFAULT_WORLD_OFFICE_CONFIG,
  reportsData,
  canRegisterAdjustment,
  canExportWorldOffice,
  initialTab = "MOVEMENTS",
}: KardexWorkspaceProps): ReactElement {
  const resolvedInitial: KardexWorkspaceTab =
    initialTab === "WORLD_OFFICE" && worldOfficeData
      ? "WORLD_OFFICE"
      : initialTab === "REPORTS" && reportsData
        ? "REPORTS"
        : "MOVEMENTS";

  const [activeTab, setActiveTab] =
    useState<KardexWorkspaceTab>(resolvedInitial);

  const showTabBar = Boolean(worldOfficeData || reportsData);

  return (
    <div className="space-y-6">
      {showTabBar ? (
        <div
          role="tablist"
          aria-label="Secciones de Kardex, World Office y Reportes"
          className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "MOVEMENTS"}
            onClick={() => setActiveTab("MOVEMENTS")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
              activeTab === "MOVEMENTS"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            )}
          >
            <ArrowLeftRight className="size-4" />
            <span>Movimientos Kardex</span>
          </button>

          {worldOfficeData ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "WORLD_OFFICE"}
              onClick={() => setActiveTab("WORLD_OFFICE")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
                activeTab === "WORLD_OFFICE"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              <Cable className="size-4" />
              <span>Puente World Office</span>
              {worldOfficeData.pendingCount + worldOfficeData.errorCount > 0 ? (
                <span
                  className={cn(
                    "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
                    activeTab === "WORLD_OFFICE"
                      ? "text-primary-foreground bg-white/20"
                      : worldOfficeData.errorCount > 0
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-800"
                  )}
                >
                  {worldOfficeData.pendingCount + worldOfficeData.errorCount}
                </span>
              ) : null}
            </button>
          ) : null}

          {reportsData ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "REPORTS"}
              onClick={() => setActiveTab("REPORTS")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
                activeTab === "REPORTS"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              <BarChart3 className="size-4" />
              <span>Reportes Gerenciales</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {activeTab === "WORLD_OFFICE" && worldOfficeData ? (
        <WorldOfficePanel data={worldOfficeData} config={worldOfficeConfig} />
      ) : activeTab === "REPORTS" && reportsData ? (
        <ManagerialReportsPanel data={reportsData} />
      ) : (
        <KardexTable
          data={kardexData}
          worldOfficeConfig={worldOfficeConfig}
          canRegisterAdjustment={canRegisterAdjustment}
          canExportWorldOffice={canExportWorldOffice}
        />
      )}
    </div>
  );
}
