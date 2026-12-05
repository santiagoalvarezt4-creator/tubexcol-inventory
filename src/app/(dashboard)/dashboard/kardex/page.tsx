import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { KardexTable } from "@/components/kardex/kardex-table";
import { Role } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/session";
import { getKardexPageData } from "@/lib/queries/inventory.queries";

async function KardexPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const data = await getKardexPageData();
  const canRegisterMovement =
    user.role === Role.ADMIN || user.role === Role.BODEGUERO;

  return (
    <div className="mx-auto max-w-7xl">
      <KardexTable data={data} canRegisterMovement={canRegisterMovement} />
    </div>
  );
}

export default function KardexPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando historial de Kardex...
        </div>
      }
    >
      <KardexPageContent />
    </Suspense>
  );
}
