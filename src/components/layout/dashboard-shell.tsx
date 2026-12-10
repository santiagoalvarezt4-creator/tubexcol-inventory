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
    <div className="bg-background flex min-h-screen">
      <Sidebar
        userRole={user.role}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        <Header user={user} onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <main className="bg-background flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
