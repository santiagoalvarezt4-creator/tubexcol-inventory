import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { MovementType } from "@/generated/prisma/enums";
import { MOVEMENT_TYPE_LABELS } from "@/lib/inventory/constants";

export interface MovementTypeBadgeProps {
  readonly type: MovementType;
}

const MOVEMENT_DOTS: Readonly<Record<MovementType, string>> = {
  [MovementType.ENTRADA_MP]: "bg-emerald-500",
  [MovementType.CONSUMO_PRODUCCION]: "bg-amber-500",
  [MovementType.PRODUCCION_TERMINADA]: "bg-sky-500",
  [MovementType.SCRAP_GENERADO]: "bg-orange-500",
  [MovementType.RESERVA_BLOQUEADA]: "bg-primary",
  [MovementType.LIBERACION_RESERVA]: "bg-slate-400",
  [MovementType.VENTA_SALIDA]: "bg-red-500",
  [MovementType.DEVOLUCION_CLIENTE]: "bg-teal-500",
  [MovementType.AJUSTE]: "bg-slate-600",
};

export function MovementTypeBadge({
  type,
}: MovementTypeBadgeProps): ReactElement {
  return (
    <Badge
      variant="outline"
      className="border-slate-200 bg-slate-50 text-[11px] font-medium whitespace-nowrap text-slate-700"
    >
      <span className={`size-1.5 rounded-full ${MOVEMENT_DOTS[type]}`} />
      {MOVEMENT_TYPE_LABELS[type]}
    </Badge>
  );
}
