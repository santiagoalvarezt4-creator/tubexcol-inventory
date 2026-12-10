import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { ReservationsPanel } from "@/components/reservations/reservations-panel";
import { Role } from "@/generated/prisma/enums";
import { canRoleAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getReservationsPageData } from "@/lib/queries/commercial.queries";

async function ReservationsPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canRoleAccessPath(user.role, "/dashboard/reservas")) {
    redirect("/dashboard");
  }

  const data = await getReservationsPageData();

  const canCreateReservation =
    user.role === Role.ADMIN ||
    user.role === Role.VENTAS ||
    user.role === Role.BODEGUERO ||
    user.role === Role.LOGISTICA;

  const canDispatchReservation =
    user.role === Role.ADMIN ||
    user.role === Role.BODEGUERO ||
    user.role === Role.LOGISTICA;

  const canCancelReservation =
    user.role === Role.ADMIN ||
    user.role === Role.VENTAS ||
    user.role === Role.BODEGUERO ||
    user.role === Role.LOGISTICA;

  return (
    <div className="mx-auto max-w-7xl">
      <ReservationsPanel
        data={data}
        canCreateReservation={canCreateReservation}
        canDispatchReservation={canDispatchReservation}
        canCancelReservation={canCancelReservation}
      />
    </div>
  );
}

export default function ReservationsPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando reservas bloqueadas de clientes...
        </div>
      }
    >
      <ReservationsPageContent />
    </Suspense>
  );
}
