import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import { getRoleMetadata } from "@/lib/auth/roles";

export interface RoleBadgeProps {
  readonly role: Role;
}

const ROLE_BADGE_CLASSES: Readonly<Record<Role, string>> = {
  [Role.ADMIN]:
    "border-primary bg-primary text-primary-foreground rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide",
  [Role.CONTABILIDAD]:
    "border-emerald-300 bg-emerald-50 text-emerald-900 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide",
  [Role.LOGISTICA]:
    "border-sky-300 bg-sky-50 text-sky-900 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide",
  [Role.PRODUCCION]:
    "border-amber-300 bg-amber-50 text-amber-900 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide",
  [Role.BODEGUERO]:
    "border-slate-300 bg-slate-100 text-slate-800 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide",
  [Role.VENTAS]:
    "border-slate-300 bg-white text-slate-700 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide",
};

export function RoleBadge({ role }: RoleBadgeProps): ReactElement {
  const metadata = getRoleMetadata(role);

  return (
    <Badge variant="outline" className={ROLE_BADGE_CLASSES[role]}>
      {metadata.shortLabel}
    </Badge>
  );
}
