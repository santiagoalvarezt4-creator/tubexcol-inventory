"use client";

import { useState, type ReactElement } from "react";
import { FileText, ReceiptText } from "lucide-react";
import { QuotationsPanel } from "@/components/sales/quotations-panel";
import { SalesPanel } from "@/components/sales/sales-panel";
import type { SalesPageData } from "@/lib/queries/commercial.queries";
import type { QuotationsData } from "@/lib/queries/quotation.queries";
import { cn } from "@/lib/utils";

export type SalesWorkspaceTab = "SALES" | "QUOTATIONS";

export interface SalesWorkspaceProps {
  readonly salesData: SalesPageData;
  readonly quotationsData: QuotationsData;
  readonly canCreateSale: boolean;
  readonly canAdvanceStatus: boolean;
  readonly canRegisterReturn: boolean;
  readonly initialTab?: SalesWorkspaceTab;
}

export function SalesWorkspace({
  salesData,
  quotationsData,
  canCreateSale,
  canAdvanceStatus,
  canRegisterReturn,
  initialTab = "SALES",
}: SalesWorkspaceProps): ReactElement {
  const [activeTab, setActiveTab] = useState<SalesWorkspaceTab>(initialTab);

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Secciones de Ventas y Cotizaciones"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "SALES"}
          onClick={() => setActiveTab("SALES")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
            activeTab === "SALES"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          )}
        >
          <ReceiptText className="size-4" />
          <span>Ventas y Despachos</span>
          <span
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
              activeTab === "SALES"
                ? "text-primary-foreground bg-white/20"
                : "bg-slate-100 text-slate-700"
            )}
          >
            {salesData.summary.totalOrders}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "QUOTATIONS"}
          onClick={() => setActiveTab("QUOTATIONS")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors",
            activeTab === "QUOTATIONS"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          )}
        >
          <FileText className="size-4" />
          <span>Cotizaciones</span>
          <span
            className={cn(
              "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
              activeTab === "QUOTATIONS"
                ? "text-primary-foreground bg-white/20"
                : "bg-slate-100 text-slate-700"
            )}
          >
            {quotationsData.quotations.length}
          </span>
        </button>
      </div>

      {activeTab === "SALES" ? (
        <SalesPanel
          data={salesData}
          canCreateSale={canCreateSale}
          canAdvanceStatus={canAdvanceStatus}
          canRegisterReturn={canRegisterReturn}
        />
      ) : (
        <QuotationsPanel
          data={quotationsData}
          clients={salesData.clients}
          items={salesData.sellableItems}
          canManageQuotations={canCreateSale}
        />
      )}
    </div>
  );
}
