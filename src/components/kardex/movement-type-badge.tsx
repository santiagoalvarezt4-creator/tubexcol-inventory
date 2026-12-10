import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { MovementType } from "@/generated/prisma/enums";
import { MOVEMENT_TYPE_LABELS } from "@/lib/inventory/constants";

export interface MovementTypeBadgeProps {
  readonly type: MovementType;
}

const MOVEMENT_STYLES: Readonly<Record<MovementType, string>> = {
  [MovementType.ENTRADA_MP]:
    "rounded-md border-emerald-200 bg-emerald-50 text-emerald-900",
  [MovementType.CONSUMO_PRODUCCION]:
    "rounded-md border-amber-200 bg-amber-50 text-amber-900",
  [MovementType.PRODUCCION_TERMINADA]:
    "rounded-md border-sky-200 bg-sky-50 text-sky-900",
  [MovementType.SCRAP_GENERADO]:
    "rounded-md border-orange-200 bg-orange-50 text-orange-900",
  [MovementType.RESERVA_BLOQUEADA]:
    "rounded-md border-indigo-200 bg-indigo-50 text-indigo-900",
  [MovementType.LIBERACION_RESERVA]:
    "rounded-md border-slate-300 bg-slate-100 text-slate-800",
  [MovementType.VENTA_SALIDA]:
    "rounded-md border-red-200 bg-red-50 text-red-900",
  [MovementType.DEVOLUCION_CLIENTE]:
    "rounded-md border-teal-200 bg-teal-50 text-teal-900",
  [MovementType.AJUSTE]:
    "rounded-md border-purple-200 bg-purple-50 text-purple-900",
};

export function MovementTypeBadge({
  type,
}: MovementTypeBadgeProps): ReactElement {
  return (
    <Badge
      variant="outline"
      className={`px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${MOVEMENT_STYLES[type]}`}
    >
      {MOVEMENT_TYPE_LABELS[type]}
    </Badge>
  );
}
