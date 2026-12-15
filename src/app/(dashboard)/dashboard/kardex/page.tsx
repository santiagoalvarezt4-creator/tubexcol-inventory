import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import {
  KardexWorkspace,
  type KardexWorkspaceTab,
} from "@/components/kardex/kardex-workspace";
import { Role } from "@/generated/prisma/enums";
import {
  canSubjectAccessPath,
  canSubjectViewCosts,
  subjectHasPermission,
} from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getWorldOfficeConfig } from "@/lib/integrations/world-office";
import { getKardexPageData } from "@/lib/queries/kardex.queries";
import {
  getManagerialReportsData,
  getWorldOfficeSyncData,
} from "@/lib/queries/reports.queries";

export interface KardexPageProps {
  readonly searchParams: Promise<{ readonly tab?: string }>;
}

function parseTab(
  raw: string | undefined,
  defaultTab: KardexWorkspaceTab
): KardexWorkspaceTab {
  const upper = raw?.toUpperCase();
  if (upper === "WORLD_OFFICE") {
    return "WORLD_OFFICE";
  }
  if (upper === "REPORTS") {
    return "REPORTS";
  }
  if (upper === "MOVEMENTS") {
    return "MOVEMENTS";
  }
  return defaultTab;
}

async function KardexPageContent({
  searchParams,
}: KardexPageProps): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const canAccessKardexOrReports =
    canSubjectAccessPath(user, "/dashboard/kardex") ||
    user.role === Role.PRODUCCION;

  if (!canAccessKardexOrReports) {
    redirect("/dashboard");
  }

  const canRegisterAdjustment = subjectHasPermission(user, "KARDEX_AJUSTE");
  const canExportWorldOffice =
    subjectHasPermission(user, "KARDEX_EXPORTAR_WO") &&
    canSubjectViewCosts(user);

  const canViewWorldOffice =
    canSubjectViewCosts(user) &&
    (user.role === Role.CONTABILIDAD ||
      user.role === Role.ADMIN ||
      user.role === Role.SUPERADMIN ||
      subjectHasPermission(user, "KARDEX_EXPORTAR_WO"));

  const canViewReports =
    user.role === Role.ADMIN ||
    user.role === Role.CONTABILIDAD ||
    user.role === Role.PRODUCCION ||
    user.role === Role.SUPERADMIN;

  const [params, kardexData, worldOfficeData, reportsData] = await Promise.all([
    searchParams,
    getKardexPageData(user),
    canViewWorldOffice ? getWorldOfficeSyncData() : Promise.resolve(null),
    canViewReports ? getManagerialReportsData(user) : Promise.resolve(null),
  ]);

  const worldOfficeConfig = getWorldOfficeConfig();

  const defaultTab: KardexWorkspaceTab =
    user.role === Role.PRODUCCION && !subjectHasPermission(user, "KARDEX_VER")
      ? "REPORTS"
      : "MOVEMENTS";

  return (
    <div className="mx-auto max-w-7xl">
      <KardexWorkspace
        kardexData={kardexData}
        worldOfficeData={worldOfficeData}
        worldOfficeConfig={worldOfficeConfig}
        reportsData={reportsData}
        canRegisterAdjustment={canRegisterAdjustment}
        canExportWorldOffice={canExportWorldOffice}
        initialTab={parseTab(params.tab, defaultTab)}
      />
    </div>
  );
}

export default function KardexPage({
  searchParams,
}: KardexPageProps): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando historial auditable de Kardex, World Office y reportes...
        </div>
      }
    >
      <KardexPageContent searchParams={searchParams} />
    </Suspense>
  );
}
