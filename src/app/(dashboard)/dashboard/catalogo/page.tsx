import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { CatalogPanel } from "@/components/catalog/catalog-panel";
import { Role } from "@/generated/prisma/enums";
import {
  canSubjectAccessPath,
  subjectHasAnyPermission,
  subjectHasPermission,
} from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getCatalogPageData } from "@/lib/queries/admin.queries";

async function CatalogPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const canImportByRole =
    user.role === Role.SUPERADMIN ||
    user.role === Role.ADMIN ||
    user.role === Role.CONTABILIDAD ||
    user.role === Role.BODEGUERO;

  const canImportWorldOfficeCatalog =
    canImportByRole &&
    subjectHasAnyPermission(user, [
      "CATALOGO_GESTIONAR",
      "KARDEX_EXPORTAR_WO",
      "INV_CREAR_ITEM",
    ]);

  if (
    !canSubjectAccessPath(user, "/dashboard/catalogo") &&
    !canImportWorldOfficeCatalog
  ) {
    redirect("/dashboard");
  }

  const data = await getCatalogPageData();

  const hasCatalogPerm = subjectHasPermission(user, "CATALOGO_GESTIONAR");
  const isAdminOrSuper =
    user.role === Role.ADMIN || user.role === Role.SUPERADMIN;

  const canManageThirdParties =
    hasCatalogPerm &&
    (isAdminOrSuper ||
      user.role === Role.LOGISTICA ||
      user.role === Role.VENTAS ||
      user.hasCustomPermissions);

  const canManageMachines =
    hasCatalogPerm &&
    (isAdminOrSuper ||
      user.role === Role.PRODUCCION ||
      user.hasCustomPermissions);

  const canManageAdminCatalogs =
    hasCatalogPerm && (isAdminOrSuper || user.hasCustomPermissions);

  const defaultTab =
    user.role === Role.PRODUCCION ? "MACHINES" : "THIRD_PARTIES";

  return (
    <div className="mx-auto max-w-7xl">
      <CatalogPanel
        data={data}
        canManageThirdParties={canManageThirdParties}
        allowInternalProduction={isAdminOrSuper}
        canManageMachines={canManageMachines}
        canManageAdminCatalogs={canManageAdminCatalogs}
        canImportWorldOfficeCatalog={canImportWorldOfficeCatalog}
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
