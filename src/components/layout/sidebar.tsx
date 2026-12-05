"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Boxes,
  LayoutDashboard,
  Package,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Role } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { getNavItemsForRole, type NavIconKey } from "./nav-items";

const ICON_BY_KEY: Readonly<Record<NavIconKey, LucideIcon>> = {
  dashboard: LayoutDashboard,
  inventory: Package,
  kardex: ArrowLeftRight,
  catalog: Warehouse,
  users: Users,
};

export interface SidebarProps {
  readonly userRole: Role;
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
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps): ReactElement {
  const pathname = usePathname();
  const navItems = getNavItemsForRole(userRole);

  const navContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
        <Link
          href="/dashboard"
          onClick={onCloseMobile}
          className="focus-visible:outline-ring flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md">
            <Boxes className="size-4" />
          </span>
          <span className="flex flex-col">
            <span className="text-sm leading-tight font-semibold tracking-tight text-slate-900">
              Tubexcol
            </span>
            <span className="text-[11px] leading-tight text-slate-500">
              Inventario y Kardex
            </span>
          </span>
        </Link>

        {onCloseMobile ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onCloseMobile}
            aria-label="Cerrar menú de navegación"
            className="lg:hidden"
          >
            <X className="size-4" />
          </Button>
        ) : null}
      </div>

      <nav
        aria-label="Navegación principal"
        className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
      >
        <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          Operación
        </p>
        {navItems.map((item) => {
          const Icon = ICON_BY_KEY[item.icon];
          const active = isRouteActive(pathname, item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              aria-current={active ? "page" : undefined}
              className={cn(
                "focus-visible:outline-ring flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-transparent text-slate-700 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <Icon
                className={cn(
                  "size-4 shrink-0",
                  active ? "text-primary-foreground" : "text-slate-500"
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 px-4 py-3">
        <p className="text-xs font-medium text-slate-700">Tubexcol S.A.S.</p>
        <p className="text-[11px] text-slate-500">
          Planta PVC · Colombia (COP)
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">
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
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] border-r border-slate-200 bg-white">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
