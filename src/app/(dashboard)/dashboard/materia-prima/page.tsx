import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { RawMaterialPanel } from "@/components/raw-material/raw-material-panel";
import { Role } from "@/generated/prisma/enums";
import { canRoleAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getRawMaterialPageData } from "@/lib/queries/raw-material.queries";

async function RawMaterialPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canRoleAccessPath(user.role, "/dashboard/materia-prima")) {
    redirect("/dashboard");
  }

  const data = await getRawMaterialPageData(user.role);
  const canCreateReceipt =
    user.role === Role.ADMIN ||
    user.role === Role.LOGISTICA ||
    user.role === Role.BODEGUERO;

  return (
    <div className="mx-auto max-w-7xl">
      <RawMaterialPanel
        data={data}
        userRole={user.role}
        canCreateReceipt={canCreateReceipt}
      />
    </div>
  );
}

export default function RawMaterialPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando recepciones de materia prima...
        </div>
      }
    >
      <RawMaterialPageContent />
    </Suspense>
  );
}
