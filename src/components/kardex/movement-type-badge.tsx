import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { MovementType } from "@/generated/prisma/enums";
import { MOVEMENT_TYPE_LABELS } from "@/lib/inventory/constants";

export interface MovementTypeBadgeProps {
  readonly type: MovementType;
}

const MOVEMENT_BADGE_CLASSES: Readonly<Record<MovementType, string>> = {
  [MovementType.ENTRADA]:
    "rounded-md border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800",
  [MovementType.SALIDA]:
    "rounded-md border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-900",
  [MovementType.DEVOLUCION]:
    "rounded-md border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800",
  [MovementType.MERMA]:
    "rounded-md border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800",
  [MovementType.AJUSTE]:
    "rounded-md border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800",
};

export function MovementTypeBadge({
  type,
}: MovementTypeBadgeProps): ReactElement {
  return (
    <Badge variant="outline" className={MOVEMENT_BADGE_CLASSES[type]}>
      {MOVEMENT_TYPE_LABELS[type]}
    </Badge>
  );
}
