"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import type { SessionPayload } from "@/validations/auth.schema";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

export interface DashboardShellProps {
  readonly user: SessionPayload;
  readonly children: ReactNode;
}

export function DashboardShell({
  user,
  children,
}: DashboardShellProps): ReactElement {
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar
        userRole={user.role}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        <Header user={user} onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <main className="flex-1 bg-slate-50 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
