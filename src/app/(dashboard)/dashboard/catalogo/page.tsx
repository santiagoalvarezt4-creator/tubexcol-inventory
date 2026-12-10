import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { CatalogPanel } from "@/components/catalog/catalog-panel";
import { Role } from "@/generated/prisma/enums";
import { canRoleAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getCatalogPageData } from "@/lib/queries/admin.queries";

async function CatalogPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canRoleAccessPath(user.role, "/dashboard/catalogo")) {
    redirect("/dashboard");
  }

  const data = await getCatalogPageData();

  const canManageThirdParties =
    user.role === Role.ADMIN ||
    user.role === Role.LOGISTICA ||
    user.role === Role.VENTAS;

  const canManageMachines =
    user.role === Role.ADMIN || user.role === Role.PRODUCCION;

  const canManageAdminCatalogs = user.role === Role.ADMIN;

  const defaultTab =
    user.role === Role.PRODUCCION ? "MACHINES" : "THIRD_PARTIES";

  return (
    <div className="mx-auto max-w-7xl">
      <CatalogPanel
        data={data}
        canManageThirdParties={canManageThirdParties}
        allowInternalProduction={user.role === Role.ADMIN}
        canManageMachines={canManageMachines}
        canManageAdminCatalogs={canManageAdminCatalogs}
        defaultTab={defaultTab}
      />
    </div>
  );
}

export default function CatalogPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando catálogo operativo y terceros...
        </div>
      }
    >
      <CatalogPageContent />
    </Suspense>
  );
}
