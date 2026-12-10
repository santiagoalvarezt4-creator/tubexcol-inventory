import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { SalesPanel } from "@/components/sales/sales-panel";
import { Role } from "@/generated/prisma/enums";
import { canRoleAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getSalesPageData } from "@/lib/queries/commercial.queries";

async function SalesPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canRoleAccessPath(user.role, "/dashboard/ventas")) {
    redirect("/dashboard");
  }

  const data = await getSalesPageData(user.role);

  const canCreateSale =
    user.role === Role.ADMIN ||
    user.role === Role.VENTAS ||
    user.role === Role.LOGISTICA;

  const canAdvanceStatus =
    user.role === Role.ADMIN ||
    user.role === Role.LOGISTICA ||
    user.role === Role.BODEGUERO;

  const canRegisterReturn =
    user.role === Role.ADMIN ||
    user.role === Role.LOGISTICA ||
    user.role === Role.BODEGUERO;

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
