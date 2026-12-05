import { Suspense, type ReactElement } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { TubexcolLogo } from "@/components/brand/tubexcol-logo";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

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
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 rounded-md border border-slate-200 bg-white px-5 py-3.5">
            <TubexcolLogo width={210} priority />
          </div>
          <p className="text-sm font-medium text-slate-600">
            Sistema de Gestión de Inventarios y Kardex
          </p>
        </div>

        <Card className="rounded-md border border-slate-200 bg-white py-6 shadow-none ring-0">
          <CardHeader className="px-6 pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">
              Ingreso al sistema
            </CardTitle>
            <CardDescription className="text-sm text-slate-600">
              Autentícate con tu cuenta corporativa según tu rol operativo.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-6 pt-2">
            <Suspense fallback={<LoginForm sessionExpired={false} />}>
              <LoginFormWithParams searchParams={searchParams} />
            </Suspense>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-slate-500">
          Tubexcol S.A.S. · Planta de Tubería y Accesorios PVC · Colombia
        </p>
      </div>
    </main>
  );
}
