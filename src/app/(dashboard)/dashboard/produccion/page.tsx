import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import {
  ProductionWorkspace,
  type ProductionWorkspaceTab,
} from "@/components/production/production-workspace";
import { Role } from "@/generated/prisma/enums";
import {
  canSubjectAccessPath,
  subjectHasAnyPermission,
  subjectHasPermission,
} from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getPlantOpsData } from "@/lib/queries/plant-ops.queries";
import { getProductionPageData } from "@/lib/queries/production.queries";

export interface ProductionPageProps {
  readonly searchParams: Promise<{ readonly tab?: string }>;
}

function parseTab(raw?: string): ProductionWorkspaceTab {
  const upper = raw?.toUpperCase();
  if (upper === "QUALITY") {
    return "QUALITY";
  }
  if (upper === "MAINTENANCE") {
    return "MAINTENANCE";
  }
  return "ORDERS";
}

async function ProductionPageContent({
  searchParams,
}: ProductionPageProps): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/produccion")) {
    redirect("/dashboard");
  }

  const [params, productionData, plantOpsData] = await Promise.all([
    searchParams,
    getProductionPageData(),
    getPlantOpsData(),
  ]);

  const canCreateOrder = subjectHasPermission(user, "PROD_CREAR_OP");
  const canReportShift = subjectHasPermission(user, "PROD_REPORTAR_TURNO");
  const isMachineManagerRole =
    user.role === Role.PRODUCCION ||
    user.role === Role.ADMIN ||
    user.role === Role.SUPERADMIN;
  const canManageMachines =
    isMachineManagerRole &&
    subjectHasAnyPermission(user, ["CATALOGO_GESTIONAR", "PROD_CREAR_OP"]);
  const canViewReportsLink = isMachineManagerRole;

  return (
    <div className="mx-auto max-w-7xl">
      <ProductionWorkspace
        productionData={productionData}
        plantOpsData={plantOpsData}
        canCreateOrder={canCreateOrder}
        canReportShift={canReportShift}
        canManageMachines={canManageMachines}
        canViewReportsLink={canViewReportsLink}
        initialTab={parseTab(params.tab)}
      />
    </div>
  );
}

export default function ProductionPage({
  searchParams,
}: ProductionPageProps): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando producción, calidad NTC y mantenimiento de máquinas...
        </div>
      }
    >
      <ProductionPageContent searchParams={searchParams} />
    </Suspense>
  );
}
