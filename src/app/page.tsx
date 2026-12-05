import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";

async function HomeRedirect(): Promise<never> {
  const user = await getCurrentUser();
  redirect(user ? "/dashboard" : "/login");
}

export default function HomePage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
          Cargando Tubexcol...
        </div>
      }
    >
      <HomeRedirect />
    </Suspense>
  );
}
