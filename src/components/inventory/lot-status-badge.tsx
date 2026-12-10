import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { LotStatus } from "@/generated/prisma/enums";
import { LOT_STATUS_LABELS } from "@/lib/inventory/constants";

export interface LotStatusBadgeProps {
  readonly status: LotStatus;
}

const LOT_STATUS_CLASSES: Readonly<Record<LotStatus, string>> = {
  [LotStatus.EN_PRODUCCION]:
    "rounded-md border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-900",
  [LotStatus.EN_ALMACEN]:
    "rounded-md border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800",
  [LotStatus.EN_TRANSPORTE]:
    "rounded-md border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800",
  [LotStatus.DEFECTUOSO_REPROCESO]:
    "rounded-md border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800",
  [LotStatus.DESPACHADO]:
    "rounded-md border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700",
};

export function LotStatusBadge({ status }: LotStatusBadgeProps): ReactElement {
  return (
    <Badge variant="outline" className={LOT_STATUS_CLASSES[status]}>
      {LOT_STATUS_LABELS[status]}
    </Badge>
  );
}
