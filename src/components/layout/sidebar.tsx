"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BookmarkCheck,
  Factory,
  FlaskConical,
  LayoutDashboard,
  Package,
  ReceiptText,
  Scale,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import { TubexcolLogo } from "@/components/brand/tubexcol-logo";
import { Role } from "@/generated/prisma/enums";
import type { AppPermission } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import { getNavSectionsForUser, type NavIconKey } from "./nav-items";

const ICON_BY_KEY: Readonly<Record<NavIconKey, LucideIcon>> = {
  dashboard: LayoutDashboard,
  rawMaterial: Scale,
  recipes: FlaskConical,
  production: Factory,
  inventory: Package,
  reservations: BookmarkCheck,
  sales: ReceiptText,
  kardex: ArrowLeftRight,
  catalog: Warehouse,
  users: Users,
};

export interface SidebarProps {
  readonly userRole: Role;
  readonly permissions?: readonly AppPermission[];
  readonly hasCustomPermissions?: boolean;
  readonly mobileOpen?: boolean;
  readonly onCloseMobile?: () => void;
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({
  userRole,
  permissions,
  hasCustomPermissions = false,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps): ReactElement {
  const pathname = usePathname();
  const sections = getNavSectionsForUser({
    role: userRole,
    permissions,
    hasCustomPermissions,
  });

  const navContent = (
    <div className="bg-sidebar text-sidebar-foreground flex h-full flex-col">
      <div className="border-sidebar-border flex items-center justify-between gap-2 border-b px-5 py-5">
        <Link
          href="/dashboard"
          onClick={onCloseMobile}
          aria-label="Tubexcol · Ir al Panel General"
          className="focus-visible:outline-sidebar-ring block rounded-md bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <TubexcolLogo width={156} priority />
        </Link>

        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar menú"
            className="text-sidebar-foreground hover:bg-sidebar-accent focus-visible:outline-sidebar-ring flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 lg:hidden"
          >
            <X className="size-5" />
          </button>
        ) : null}
      </div>

      <nav
        aria-label="Navegación principal"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-6"
      >
        {sections.map((section, sectionIndex) => (
          <div
            key={section.title ?? sectionIndex}
            className={cn(
              sectionIndex > 0 && "border-sidebar-border border-t pt-5"
            )}
          >
            {section.title ? (
              <p className="text-sidebar-muted-foreground px-3 pb-2 text-[11px] font-semibold tracking-wider uppercase">
                {section.title}
              </p>
            ) : null}

            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = ICON_BY_KEY[item.icon];
                const active = isRouteActive(pathname, item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onCloseMobile}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "focus-visible:outline-sidebar-ring flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      active
                        ? "bg-sidebar-accent text-white"
                        : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-white"
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        active
                          ? "text-primary"
                          : "text-sidebar-muted-foreground"
                      )}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-sidebar-border border-t px-5 py-4">
        <p className="text-sidebar-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
          Tubexcol S.A.S.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="border-sidebar-border bg-sidebar fixed inset-y-0 left-0 z-30 hidden w-64 border-r lg:block">
        {navContent}
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú principal"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="border-sidebar-border bg-sidebar relative z-10 w-64 max-w-[80vw] border-r">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
