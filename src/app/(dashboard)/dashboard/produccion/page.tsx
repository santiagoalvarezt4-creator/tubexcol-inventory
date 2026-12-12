import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { ProductionPanel } from "@/components/production/production-panel";
import { canSubjectAccessPath, subjectHasPermission } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getProductionPageData } from "@/lib/queries/production.queries";

async function ProductionPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/produccion")) {
    redirect("/dashboard");
  }

  const data = await getProductionPageData();
  const canCreateOrder = subjectHasPermission(user, "PROD_CREAR_OP");
  const canReportShift = subjectHasPermission(user, "PROD_REPORTAR_TURNO");

  return (
    <div className="mx-auto max-w-7xl">
      <ProductionPanel
        data={data}
        canCreateOrder={canCreateOrder}
        canReportShift={canReportShift}
      />
    </div>
  );
}

export default function ProductionPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando órdenes de producción y estado de máquinas...
        </div>
      }
    >
      <ProductionPageContent />
    </Suspense>
  );
}
