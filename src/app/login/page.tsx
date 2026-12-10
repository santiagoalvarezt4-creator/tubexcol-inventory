import { Suspense, type ReactElement } from "react";
import {
  ArrowRight,
  Boxes,
  Factory,
  Scale,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { TubexcolLogo } from "@/components/brand/tubexcol-logo";

export interface LoginPageProps {
  readonly searchParams: Promise<{ readonly expired?: string }>;
}

const PLANT_FLOW_STEPS: readonly {
  readonly step: string;
  readonly title: string;
  readonly detail: string;
  readonly icon: "scale" | "factory" | "boxes" | "sales";
}[] = [
  {
    step: "01",
    title: "Materia Prima en Kg",
    detail:
      "Báscula, control Logística y validación de costos en Contabilidad.",
    icon: "scale",
  },
  {
    step: "02",
    title: "Extrusión por Máquina",
    detail: "Recetas con resina virgen o Scrap y liquidación exacta de turnos.",
    icon: "factory",
  },
  {
    step: "03",
    title: "Almacén y Lotes Code-128",
    detail: "Estados físicos separados, ubicación exacta y lectura de barras.",
    icon: "boxes",
  },
  {
    step: "04",
    title: "Reservas y Ventas",
    detail: "Stock bloqueado por cliente, despachos y devoluciones ligadas.",
    icon: "sales",
  },
];

const PRODUCT_LINES: readonly string[] = [
  "Presión",
  "Conduit",
  "Sanitaria",
  "Ventilación",
  "Coextruida",
  "SCH 40",
];

function FlowIcon({
  kind,
}: {
  readonly kind: "scale" | "factory" | "boxes" | "sales";
}): ReactElement {
  switch (kind) {
    case "scale":
      return <Scale className="text-primary size-4" />;
    case "factory":
      return <Factory className="text-primary size-4" />;
    case "boxes":
      return <Boxes className="text-primary size-4" />;
    case "sales":
      return <ShoppingCart className="text-primary size-4" />;
  }
}

async function LoginFormWithParams({
  searchParams,
}: LoginPageProps): Promise<ReactElement> {
  const params = await searchParams;
  return <LoginForm sessionExpired={params.expired === "1"} />;
}

export default function LoginPage({
  searchParams,
}: LoginPageProps): ReactElement {
  return (
    <main className="grid min-h-screen flex-1 bg-white lg:grid-cols-12">
      {/* Columna izquierda industrial (escritorio) */}
      <section
        aria-label="Identidad operativa Tubexcol"
        className="bg-sidebar text-sidebar-foreground border-sidebar-border hidden flex-col justify-between border-r p-10 lg:col-span-6 lg:flex xl:col-span-7 xl:p-14"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="inline-flex items-center rounded-md bg-white px-4 py-2.5">
            <TubexcolLogo width={185} priority />
          </div>
          <span className="border-sidebar-border bg-sidebar-accent text-sidebar-muted-foreground inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-[11px] font-semibold tracking-wider uppercase">
            <ShieldCheck className="text-primary size-3.5" />
            ERP Planta · Colombia
          </span>
        </div>

        <div className="my-auto max-w-2xl space-y-8 py-10">
          <div className="space-y-4">
            <div className="bg-primary h-1 w-14 rounded-xs" />
            <h1 className="text-3xl leading-tight font-bold tracking-tight text-white xl:text-4xl">
              CONTROL INTEGRAL DE PLANTA, INVENTARIO Y TRAZABILIDAD PVC
            </h1>
            <p className="text-sidebar-muted-foreground max-w-xl text-sm leading-relaxed xl:text-base">
              Plataforma operativa unificada para recepción de resinas,
              formulación de recetas, líneas de extrusión, bodega de producto
              terminado, reservas bloqueadas y Kardex inmutable.
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-sidebar-muted-foreground flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase">
              <span>Materia Prima en Kg</span>
              <ArrowRight className="text-primary size-3" />
              <span>Extrusión por Máquina</span>
              <ArrowRight className="text-primary size-3" />
              <span>Almacén y Lotes</span>
              <ArrowRight className="text-primary size-3" />
              <span>Reservas y Ventas</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PLANT_FLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="border-sidebar-border bg-sidebar-accent/70 rounded-md border p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                      <FlowIcon kind={item.icon} />
                      {item.title}
                    </span>
                    <span className="text-sidebar-muted-foreground font-mono text-[11px]">
                      {item.step}
                    </span>
                  </div>
                  <p className="text-sidebar-muted-foreground mt-2 text-xs leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border-sidebar-border border-t pt-5">
          <p className="text-sidebar-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
            Líneas de Fabricación Tubexcol
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {PRODUCT_LINES.map((line, index) => (
              <span
                key={line}
                className="inline-flex items-center gap-2 text-xs font-medium text-white/90"
              >
                {line}
                {index < PRODUCT_LINES.length - 1 ? (
                  <span className="text-primary" aria-hidden="true">
                    ·
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Columna derecha: formulario limpio sobre blanco */}
      <section className="flex flex-col justify-between bg-white px-6 py-8 sm:px-10 lg:col-span-6 lg:px-12 xl:col-span-5">
        <div className="lg:hidden">
          <div className="bg-sidebar flex items-center justify-between rounded-md px-4 py-3">
            <div className="rounded bg-white px-3 py-1.5">
              <TubexcolLogo width={140} priority />
            </div>
            <span className="text-sidebar-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
              ERP Planta
            </span>
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-8">
          <div className="mb-6 space-y-1.5">
            <p className="text-primary text-xs font-semibold tracking-wider uppercase">
              Acceso Corporativo
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Inicia sesión en planta
            </h2>
            <p className="text-sm text-slate-600">
              Ingresa con tu correo y contraseña corporativa. El sistema
              habilitará únicamente los módulos de tu rol.
            </p>
          </div>

          <Suspense fallback={<LoginForm sessionExpired={false} />}>
            <LoginFormWithParams searchParams={searchParams} />
          </Suspense>
        </div>

        <footer className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
          Tubexcol S.A.S. · Tubería y Accesorios PVC · Colombia
        </footer>
      </section>
    </main>
  );
}
