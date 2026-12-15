import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import {
  SalesWorkspace,
  type SalesWorkspaceTab,
} from "@/components/sales/sales-workspace";
import { canSubjectAccessPath, subjectHasPermission } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getSalesPageData } from "@/lib/queries/commercial.queries";
import { getQuotationsData } from "@/lib/queries/quotation.queries";

export interface SalesPageProps {
  readonly searchParams: Promise<{ readonly tab?: string }>;
}

function parseTab(raw?: string): SalesWorkspaceTab {
  return raw?.toUpperCase() === "QUOTATIONS" ? "QUOTATIONS" : "SALES";
}

async function SalesPageContent({
  searchParams,
}: SalesPageProps): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/ventas")) {
    redirect("/dashboard");
  }

  const [params, salesData, quotationsData] = await Promise.all([
    searchParams,
    getSalesPageData(user),
    getQuotationsData(user),
  ]);

  const canCreateSale = subjectHasPermission(user, "VENTAS_CREAR");
  const canAdvanceStatus = subjectHasPermission(user, "VENTAS_DESPACHAR");
  const canRegisterReturn = subjectHasPermission(user, "VENTAS_CREAR");

  return (
    <div className="mx-auto max-w-7xl">
      <SalesWorkspace
        salesData={salesData}
        quotationsData={quotationsData}
        canCreateSale={canCreateSale}
        canAdvanceStatus={canAdvanceStatus}
        canRegisterReturn={canRegisterReturn}
        initialTab={parseTab(params.tab)}
      />
    </div>
  );
}

export default function SalesPage({
  searchParams,
}: SalesPageProps): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando ventas, cotizaciones y devoluciones...
        </div>
      }
    >
      <SalesPageContent searchParams={searchParams} />
    </Suspense>
  );
}
