import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { RecipesPanel } from "@/components/recipes/recipes-panel";
import { Role } from "@/generated/prisma/enums";
import { canRoleAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getRecipePageData } from "@/lib/queries/recipe.queries";

async function RecipesPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canRoleAccessPath(user.role, "/dashboard/recetas")) {
    redirect("/dashboard");
  }

  const data = await getRecipePageData(user.role);
  // Únicamente Ingeniería y Producción formula o modifica recetas; Gerencia y Contabilidad auditan costos
  const canCreateOrDuplicate = user.role === Role.PRODUCCION;
  const canToggleStatus = user.role === Role.PRODUCCION;

  return (
    <div className="mx-auto max-w-7xl">
      <RecipesPanel
        data={data}
        canCreateOrDuplicate={canCreateOrDuplicate}
        canToggleStatus={canToggleStatus}
      />
    </div>
  );
}

export default function RecipesPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando recetas y formulación...
        </div>
      }
    >
      <RecipesPageContent />
    </Suspense>
  );
}
