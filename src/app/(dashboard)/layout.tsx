import { Suspense, type ReactElement, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getCurrentUser, getSystemContractState } from "@/lib/auth/session";

export interface DashboardLayoutProps {
  readonly children: ReactNode;
}

async function AuthenticatedDashboardShell({
  children,
}: DashboardLayoutProps): Promise<ReactElement> {
  const [user, contract] = await Promise.all([
    getCurrentUser(),
    getSystemContractState(),
  ]);

  if (!user) {
    redirect("/login?expired=1");
  }

  return (
    <DashboardShell user={user} contract={contract}>
      {children}
    </DashboardShell>
  );
}

function DashboardShellFallback(): ReactElement {
  return (
    <div className="flex min-h-screen bg-slate-50">
      <div className="border-sidebar-border bg-sidebar hidden w-64 border-r lg:block" />
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b border-slate-200 bg-white" />
        <div className="flex-1 p-6 text-sm text-slate-500">
          Cargando espacio de trabajo...
        </div>
      </div>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: DashboardLayoutProps): ReactElement {
  return (
    <Suspense fallback={<DashboardShellFallback />}>
      <AuthenticatedDashboardShell>{children}</AuthenticatedDashboardShell>
    </Suspense>
  );
}
