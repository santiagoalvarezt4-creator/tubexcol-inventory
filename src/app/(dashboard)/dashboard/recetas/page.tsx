import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { RecipesPanel } from "@/components/recipes/recipes-panel";
import { canSubjectAccessPath, subjectHasPermission } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getRecipePageData } from "@/lib/queries/recipe.queries";

async function RecipesPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/recetas")) {
    redirect("/dashboard");
  }

  const data = await getRecipePageData(user);
  const canManageRecipes = subjectHasPermission(user, "PROD_GESTIONAR_RECETAS");

  return (
    <div className="mx-auto max-w-7xl">
      <RecipesPanel
        data={data}
        canCreateOrDuplicate={canManageRecipes}
        canToggleStatus={canManageRecipes}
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
