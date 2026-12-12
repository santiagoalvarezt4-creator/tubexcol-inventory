"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { ContractStatus, Role } from "@/generated/prisma/enums";
import type {
  AuthenticatedUser,
  SystemContractState,
} from "@/lib/auth/session";
import { GuideModeProvider } from "./guide-mode-context";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

export interface DashboardShellProps {
  readonly user: AuthenticatedUser;
  readonly contract: SystemContractState;
  readonly children: ReactNode;
}

function formatShortExpiry(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(iso));
}

export function DashboardShell({
  user,
  contract,
  children,
}: DashboardShellProps): ReactElement {
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const expiryLabel = formatShortExpiry(contract.expiresAtIso);

  return (
    <GuideModeProvider>
      <div className="bg-background flex min-h-screen">
        <Sidebar
          userRole={user.role}
          permissions={user.permissions}
          hasCustomPermissions={user.hasCustomPermissions}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
          <Header
            user={user}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />

          {contract.status === ContractStatus.AVISO_RENOVACION ? (
            <div
              role="status"
              className="flex items-center gap-2 border-b border-amber-200 bg-amber-50/80 px-4 py-1.5 text-xs text-amber-900 lg:px-6"
            >
              <AlertTriangle className="size-3.5 shrink-0 text-amber-700" />
              <span>
                {contract.message?.trim()
                  ? contract.message.trim()
                  : "Aviso de licencia: el contrato de soporte del sistema está próximo a renovación."}
                {expiryLabel ? ` · Vigencia: ${expiryLabel}` : ""}
              </span>
            </div>
          ) : contract.status === ContractStatus.SUSPENDIDO ? (
            <div
              role="alert"
              className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs font-medium text-red-900 lg:px-6"
            >
              <ShieldAlert className="size-3.5 shrink-0 text-red-700" />
              <span>
                {contract.message?.trim()
                  ? `Licencia suspendida (solo consulta): ${contract.message.trim()}`
                  : "Licencia suspendida: el sistema opera en modo consulta. Contacta a Soporte para renovar y habilitar registros."}
                {user.role === Role.SUPERADMIN
                  ? " (Tu sesión SUPERADMIN conserva escritura habilitada)."
                  : ""}
              </span>
            </div>
          ) : null}

          <main className="bg-background flex-1 p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </GuideModeProvider>
  );
}
