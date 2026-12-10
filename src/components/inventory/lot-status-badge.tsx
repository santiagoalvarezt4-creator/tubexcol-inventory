import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { LotStatus } from "@/generated/prisma/enums";
import { LOT_STATUS_LABELS } from "@/lib/inventory/constants";

export interface LotStatusBadgeProps {
  readonly status: LotStatus;
}

const LOT_STATUS_DOTS: Readonly<Record<LotStatus, string>> = {
  [LotStatus.EN_PRODUCCION]: "bg-sky-500",
  [LotStatus.EN_ALMACEN]: "bg-emerald-500",
  [LotStatus.EN_TRANSPORTE]: "bg-amber-500",
  [LotStatus.DEFECTUOSO_REPROCESO]: "bg-red-500",
  [LotStatus.DESPACHADO]: "bg-slate-400",
};

export function LotStatusBadge({ status }: LotStatusBadgeProps): ReactElement {
  return (
    <Badge
      variant="outline"
      className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
    >
      <span className={`size-1.5 rounded-full ${LOT_STATUS_DOTS[status]}`} />
      {LOT_STATUS_LABELS[status]}
    </Badge>
  );
}
