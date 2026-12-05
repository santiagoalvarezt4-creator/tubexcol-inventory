import { Suspense, type ReactElement } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeftRight,
  CheckCircle2,
  Lock,
  Package,
  ShieldCheck,
  Users,
  Warehouse,
} from "lucide-react";
import { RoleBadge } from "@/components/layout/role-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Role } from "@/generated/prisma/enums";
import { getRoleMetadata } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";

async function DashboardWelcomeContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const roleInfo = getRoleMetadata(user.role);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Panel General
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Bienvenido,{" "}
            <span className="font-medium text-slate-900">{user.name}</span>. Tu
            sesión corporativa está activa.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700">
          <CheckCircle2 className="text-primary size-4" />
          <span>Sesión activa</span>
          <RoleBadge role={user.role} />
        </div>
      </div>

      <section
        aria-label="Resumen de sesión y permisos"
        className="grid gap-4 md:grid-cols-3"
      >
        <Card className="rounded-lg border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="px-4 pb-1">
            <CardDescription className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Usuario autenticado
            </CardDescription>
            <CardTitle className="text-base font-semibold text-slate-900">
              {user.name}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="font-mono text-xs text-slate-600">{user.email}</p>
          </CardContent>
        </Card>

        <Card className="rounded-lg border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="px-4 pb-1">
            <CardDescription className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Perfil operativo
            </CardDescription>
            <div className="flex items-center gap-2 pt-0.5">
              <ShieldCheck className="text-primary size-4" />
              <CardTitle className="text-base font-semibold text-slate-900">
                {roleInfo.label}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="text-xs leading-relaxed text-slate-600">
              {roleInfo.scopeSummary}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-lg border border-slate-200 bg-white py-4 shadow-none ring-0">
          <CardHeader className="px-4 pb-1">
            <CardDescription className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Costos y valorización (COP)
            </CardDescription>
            <div className="flex items-center gap-2 pt-0.5">
              <Lock className="size-4 text-slate-600" />
              <CardTitle className="text-base font-semibold text-slate-900">
                {roleInfo.canViewCosts
                  ? "Acceso autorizado"
                  : "Acceso restringido"}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="px-4 pt-1">
            <p className="text-xs leading-relaxed text-slate-600">
              {roleInfo.costVisibilityLabel}
            </p>
          </CardContent>
        </Card>
      </section>

      <Card className="rounded-lg border border-slate-200 bg-white py-5 shadow-none ring-0">
        <CardHeader className="px-5 pb-3">
          <CardTitle className="text-base font-semibold text-slate-900">
            Módulos del sistema
          </CardTitle>
          <CardDescription className="text-sm text-slate-600">
            Los indicadores en tiempo real y tablas operativas se habilitarán en
            la siguiente etapa. Accesos disponibles para tu perfil:
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 px-5 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/dashboard/inventario"
            className="hover:border-primary/50 flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:bg-white"
          >
            <Package className="text-primary size-4" />
            <span className="text-sm font-semibold text-slate-900">
              Inventario
            </span>
            <span className="text-xs text-slate-600">
              Existencias PVC, stock mínimo y alertas por SKU.
            </span>
          </Link>

          <Link
            href="/dashboard/kardex"
            className="hover:border-primary/50 flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:bg-white"
          >
            <ArrowLeftRight className="text-primary size-4" />
            <span className="text-sm font-semibold text-slate-900">
              Movimientos Kardex
            </span>
            <span className="text-xs text-slate-600">
              Entradas, salidas, devoluciones, mermas y trazabilidad.
            </span>
          </Link>

          <Link
            href="/dashboard/catalogo"
            className="hover:border-primary/50 flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:bg-white"
          >
            <Warehouse className="text-primary size-4" />
            <span className="text-sm font-semibold text-slate-900">
              Terceros y Bodegas
            </span>
            <span className="text-xs text-slate-600">
              Clientes, proveedores, líneas de extrusión y ubicaciones.
            </span>
          </Link>

          {user.role === Role.ADMIN ? (
            <Link
              href="/dashboard/usuarios"
              className="hover:border-primary/50 flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:bg-white"
            >
              <Users className="text-primary size-4" />
              <span className="text-sm font-semibold text-slate-900">
                Usuarios
              </span>
              <span className="text-xs text-slate-600">
                Administración de cuentas, roles y estado activo.
              </span>
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

export default function DashboardPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Verificando sesión activa...
        </div>
      }
    >
      <DashboardWelcomeContent />
    </Suspense>
  );
}
