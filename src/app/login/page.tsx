import { Suspense, type ReactElement } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { TubexcolLogo } from "@/components/brand/tubexcol-logo";

export interface LoginPageProps {
  readonly searchParams: Promise<{ readonly expired?: string }>;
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
      {/* Panel izquierdo: identidad industrial sobria (#11151C) */}
      <section
        aria-label="Tubexcol Planta e Industria"
        className="bg-sidebar text-sidebar-foreground border-sidebar-border relative hidden flex-col justify-between overflow-hidden border-r p-12 lg:col-span-6 lg:flex xl:p-16"
      >
        <div className="relative z-10">
          <div className="inline-flex rounded-md bg-white px-4 py-2.5">
            <TubexcolLogo width={180} priority />
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-lg space-y-6">
          <div className="bg-primary h-1 w-12" />
          <h1 className="text-4xl leading-[1.08] font-bold tracking-tight text-white xl:text-5xl">
            PLANTA &amp; TRAZABILIDAD INDUSTRIAL
          </h1>
        </div>

        {/* Trazo geométrico técnico minimalista de sección de tubería PVC */}
        <svg
          aria-hidden="true"
          viewBox="0 0 520 520"
          fill="none"
          className="text-sidebar-border pointer-events-none absolute -right-20 -bottom-20 size-[440px] opacity-80"
        >
          <circle
            cx="320"
            cy="320"
            r="230"
            stroke="currentColor"
            strokeWidth="1.25"
          />
          <circle
            cx="320"
            cy="320"
            r="182"
            stroke="currentColor"
            strokeWidth="1.25"
            className="text-primary/50"
          />
          <circle
            cx="320"
            cy="320"
            r="134"
            stroke="currentColor"
            strokeWidth="1.25"
          />
          <circle
            cx="320"
            cy="320"
            r="86"
            stroke="currentColor"
            strokeWidth="1.25"
          />
          <line
            x1="40"
            y1="320"
            x2="520"
            y2="320"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 6"
          />
          <line
            x1="320"
            y1="40"
            x2="320"
            y2="520"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 6"
          />
        </svg>

        <p className="text-sidebar-muted-foreground relative z-10 text-xs font-semibold tracking-wider uppercase">
          TUBEXCOL S.A.S. · CONTROL DE OPERACIONES
        </p>
      </section>

      {/* Panel derecho: superficie blanca limpia (#FFFFFF) */}
      <section className="flex flex-col justify-between bg-white p-8 sm:p-12 lg:col-span-6">
        <div className="lg:hidden">
          <div className="bg-sidebar inline-flex rounded-md px-3.5 py-2">
            <div className="rounded bg-white px-2.5 py-1.5">
              <TubexcolLogo width={132} priority />
            </div>
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-[380px] space-y-8 py-10">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Iniciar sesión
          </h2>

          <Suspense fallback={<LoginForm sessionExpired={false} />}>
            <LoginFormWithParams searchParams={searchParams} />
          </Suspense>
        </div>

        <p className="text-center text-xs font-medium tracking-wider text-slate-400 uppercase lg:text-right">
          Tubexcol · Colombia
        </p>
      </section>
    </main>
  );
}
