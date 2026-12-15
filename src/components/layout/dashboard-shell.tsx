"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import { Info } from "lucide-react";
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
  const canSeeAdminContractNotice =
    user.role === Role.ADMIN || user.role === Role.SUPERADMIN;
  const showRenewalNotice =
    canSeeAdminContractNotice &&
    (contract.status === ContractStatus.AVISO_RENOVACION ||
      contract.status === ContractStatus.SUSPENDIDO);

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

          {showRenewalNotice ? (
            <div
              role="status"
              className="flex items-center gap-2 border-b border-amber-200 bg-amber-50/70 px-4 py-1.5 text-xs text-amber-900 lg:px-6"
            >
              <Info className="size-3.5 shrink-0 text-amber-700" />
              <span>
                {contract.message?.trim()
                  ? contract.message.trim()
                  : "Recordatorio administrativo: renovación de soporte técnico y servicio en la nube disponible (operación de planta sin interrupciones)."}
                {expiryLabel ? ` · Vigencia soporte: ${expiryLabel}` : ""}
              </span>
            </div>
          ) : null}

          <main className="bg-background flex-1 p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </GuideModeProvider>
  );
}
