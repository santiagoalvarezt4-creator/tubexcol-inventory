"use client";

import { useEffect, type ReactElement } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface DashboardErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

export default function DashboardError({
  error,
  reset,
}: DashboardErrorProps): ReactElement {
  useEffect(() => {
    console.error("Dashboard runtime error:", error.message);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-16">
      <div className="w-full rounded-md border border-slate-200 bg-white p-8 text-center">
        <div className="mb-4 flex justify-center">
          <Badge
            variant="outline"
            className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
          >
            <span className="size-1.5 rounded-full bg-red-500" />
            Conexión interrumpida
          </Badge>
        </div>

        <h1 className="text-lg font-semibold tracking-tight text-slate-900">
          No se pudo obtener respuesta de la base de datos
        </h1>

        {error.digest ? (
          <p className="mt-2 font-mono text-xs text-slate-400">
            Ref: {error.digest}
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button
            type="button"
            onClick={() => reset()}
            className="h-10 cursor-pointer gap-2 rounded-md px-5 text-xs font-semibold tracking-wider uppercase"
          >
            <RefreshCw className="size-4" />
            Reintentar
          </Button>

          <Button
            asChild
            variant="outline"
            className="h-10 rounded-md border-slate-200 bg-white px-4 text-xs font-semibold tracking-wider text-slate-700 uppercase hover:bg-slate-50"
          >
            <Link href="/dashboard">Volver al inicio</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
