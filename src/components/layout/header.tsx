"use client";

import type { ReactElement } from "react";
import { HelpCircle, LogOut, Menu } from "lucide-react";
import { logoutAction } from "@/actions/auth.actions";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { SessionPayload } from "@/validations/auth.schema";
import { useGuideMode } from "./guide-mode-context";
import { RoleBadge } from "./role-badge";

export interface HeaderProps {
  readonly user: SessionPayload;
  readonly onOpenMobileMenu?: () => void;
}

export function Header({ user, onOpenMobileMenu }: HeaderProps): ReactElement {
  const { guideEnabled, toggleGuide } = useGuideMode();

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

      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={guideEnabled}
          aria-label="Activar o desactivar ayuda contextual"
          onClick={toggleGuide}
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors",
            guideEnabled
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          )}
        >
          <HelpCircle className="size-3.5" />
          <span>Guía: {guideEnabled ? "ON" : "OFF"}</span>
        </button>

        <Separator
          orientation="vertical"
          className="hidden h-5 bg-slate-200 sm:block"
        />

        <div className="flex items-center gap-2.5 text-right">
          <div className="hidden flex-col md:flex">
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
