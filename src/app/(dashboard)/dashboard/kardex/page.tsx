import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { KardexTable } from "@/components/kardex/kardex-table";
import {
  canSubjectAccessPath,
  canSubjectViewCosts,
  subjectHasPermission,
} from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getKardexPageData } from "@/lib/queries/kardex.queries";

async function KardexPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/kardex")) {
    redirect("/dashboard");
  }

  const data = await getKardexPageData(user);

  const canRegisterAdjustment = subjectHasPermission(user, "KARDEX_AJUSTE");
  const canExportWorldOffice =
    subjectHasPermission(user, "KARDEX_EXPORTAR_WO") &&
    canSubjectViewCosts(user);

  return (
    <div className="mx-auto max-w-7xl">
      <KardexTable
        data={data}
        canRegisterAdjustment={canRegisterAdjustment}
        canExportWorldOffice={canExportWorldOffice}
      />
    </div>
  );
}

export default function KardexPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando historial auditable de Kardex...
        </div>
      }
    >
      <KardexPageContent />
    </Suspense>
  );
}
