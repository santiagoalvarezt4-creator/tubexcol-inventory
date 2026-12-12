import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { SalesPanel } from "@/components/sales/sales-panel";
import { canSubjectAccessPath, subjectHasPermission } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getSalesPageData } from "@/lib/queries/commercial.queries";

async function SalesPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/ventas")) {
    redirect("/dashboard");
  }

  const data = await getSalesPageData(user);

  const canCreateSale = subjectHasPermission(user, "VENTAS_CREAR");
  const canAdvanceStatus = subjectHasPermission(user, "VENTAS_DESPACHAR");
  const canRegisterReturn = subjectHasPermission(user, "VENTAS_CREAR");

  return (
    <div className="mx-auto max-w-7xl">
      <SalesPanel
        data={data}
        canCreateSale={canCreateSale}
        canAdvanceStatus={canAdvanceStatus}
        canRegisterReturn={canRegisterReturn}
      />
    </div>
  );
}

export default function SalesPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando ventas, despachos y devoluciones...
        </div>
      }
    >
      <SalesPageContent />
    </Suspense>
  );
}
