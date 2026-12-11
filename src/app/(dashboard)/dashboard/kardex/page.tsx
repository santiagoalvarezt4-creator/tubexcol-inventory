import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { KardexTable } from "@/components/kardex/kardex-table";
import { Role } from "@/generated/prisma/enums";
import { canRoleAccessPath, canRoleViewCosts } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getKardexPageData } from "@/lib/queries/kardex.queries";

async function KardexPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canRoleAccessPath(user.role, "/dashboard/kardex")) {
    redirect("/dashboard");
  }

  const data = await getKardexPageData(user.role);

  // Regla estricta (AGENTS.md §3): únicamente ADMIN registra ajustes manuales de inventario
  const canRegisterAdjustment = user.role === Role.ADMIN;
  const canExportWorldOffice = canRoleViewCosts(user.role);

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
