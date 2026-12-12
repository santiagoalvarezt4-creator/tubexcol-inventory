import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import { getRoleMetadata } from "@/lib/auth/roles";

export interface RoleBadgeProps {
  readonly role: Role;
}

const ROLE_DOT_CLASSES: Readonly<Record<Role, string>> = {
  [Role.SUPERADMIN]: "bg-indigo-600",
  [Role.ADMIN]: "bg-slate-900",
  [Role.PRODUCCION]: "bg-primary",
  [Role.OPERARIO_MAQUINA]: "bg-cyan-600",
  [Role.LOGISTICA]: "bg-sky-500",
  [Role.CONTABILIDAD]: "bg-emerald-500",
  [Role.BODEGUERO]: "bg-amber-500",
  [Role.VENTAS]: "bg-teal-500",
};

export function RoleBadge({ role }: RoleBadgeProps): ReactElement {
  const metadata = getRoleMetadata(role);

  return (
    <Badge
      variant="outline"
      className="border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
    >
      <span className={`size-1.5 rounded-full ${ROLE_DOT_CLASSES[role]}`} />
      {metadata.label}
    </Badge>
  );
}
