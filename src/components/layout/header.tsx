"use client";

import type { ReactElement } from "react";
import { LogOut, Menu } from "lucide-react";
import { logoutAction } from "@/actions/auth.actions";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import type { SessionPayload } from "@/validations/auth.schema";
import { RoleBadge } from "./role-badge";

export interface HeaderProps {
  readonly user: SessionPayload;
  readonly onOpenMobileMenu?: () => void;
}

export function Header({ user, onOpenMobileMenu }: HeaderProps): ReactElement {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
      <div className="flex items-center gap-3">
        {onOpenMobileMenu ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menú de navegación"
            className="lg:hidden"
          >
            <Menu className="size-4" />
          </Button>
        ) : null}

        <div className="flex flex-col">
          <span className="text-sm font-semibold text-slate-900">
            Control de Inventarios y Kardex
          </span>
          <span className="hidden text-xs text-slate-500 sm:inline">
            Operación industrial PVC · Trazabilidad en tiempo real
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5 text-right">
          <div className="hidden flex-col sm:flex">
            <span className="text-sm leading-tight font-medium text-slate-900">
              {user.name}
            </span>
            <span className="text-xs leading-tight text-slate-500">
              {user.email}
            </span>
          </div>
          <RoleBadge role={user.role} />
        </div>

        <Separator orientation="vertical" className="h-6 bg-slate-200" />

        <form action={logoutAction}>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="cursor-pointer border-slate-300 text-slate-700 hover:bg-slate-50 hover:text-slate-900"
          >
            <LogOut className="size-3.5" />
            <span className="hidden sm:inline">Cerrar sesión</span>
          </Button>
        </form>
      </div>
    </header>
  );
}
