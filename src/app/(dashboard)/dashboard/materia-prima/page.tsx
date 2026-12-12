import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { RawMaterialPanel } from "@/components/raw-material/raw-material-panel";
import { canSubjectAccessPath, subjectHasPermission } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getRawMaterialPageData } from "@/lib/queries/raw-material.queries";

async function RawMaterialPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/materia-prima")) {
    redirect("/dashboard");
  }

  const data = await getRawMaterialPageData(user);
  const canCreateReceipt = subjectHasPermission(user, "MP_REGISTRAR");
  const canRejectReceipt = subjectHasPermission(user, "MP_RECHAZAR");
  const canApproveAccounting = subjectHasPermission(user, "MP_APROBAR_COSTO");

  return (
    <div className="mx-auto max-w-7xl">
      <RawMaterialPanel
        data={data}
        userRole={user.role}
        canCreateReceipt={canCreateReceipt}
        canRejectReceipt={canRejectReceipt}
        canApproveAccounting={canApproveAccounting}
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
