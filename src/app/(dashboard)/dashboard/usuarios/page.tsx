import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import { UsersPanel } from "@/components/users/users-panel";
import { canSubjectAccessPath } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { getUsersPageData } from "@/lib/queries/admin.queries";

async function UsersPageContent(): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  if (!canSubjectAccessPath(user, "/dashboard/usuarios")) {
    redirect("/dashboard");
  }

  const data = await getUsersPageData();

  return (
    <div className="mx-auto max-w-7xl">
      <UsersPanel
        data={data}
        currentUserId={user.userId}
        currentUserRole={user.role}
      />
    </div>
  );
}

export default function UsersPage(): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando administración de empleados y roles...
        </div>
      }
    >
      <UsersPageContent />
    </Suspense>
  );
}
