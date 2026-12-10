import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { SaleOrderStatus } from "@/generated/prisma/enums";

export interface SaleStatusBadgeProps {
  readonly status: SaleOrderStatus;
}

const SALE_STATUS_CONFIG: Readonly<
  Record<SaleOrderStatus, { readonly label: string; readonly dotClass: string }>
> = {
  [SaleOrderStatus.PENDIENTE_PRODUCCION]: {
    label: "Pendiente Producción",
    dotClass: "bg-amber-500",
  },
  [SaleOrderStatus.LISTO_ALMACEN]: {
    label: "Listo en Almacén",
    dotClass: "bg-sky-500",
  },
  [SaleOrderStatus.EN_TRANSPORTE]: {
    label: "En Transporte",
    dotClass: "bg-primary",
  },
  [SaleOrderStatus.ENTREGADO]: {
    label: "Entregado",
    dotClass: "bg-emerald-500",
  },
  [SaleOrderStatus.DEVOLUCION_PARCIAL]: {
    label: "Devolución Parcial",
    dotClass: "bg-orange-500",
  },
  [SaleOrderStatus.DEVOLUCION_TOTAL]: {
    label: "Devolución Total",
    dotClass: "bg-red-500",
  },
};

export function SaleStatusBadge({
  status,
}: SaleStatusBadgeProps): ReactElement {
  const cfg = SALE_STATUS_CONFIG[status];
  return (
    <Badge
      variant="outline"
      className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
    >
      <span className={`size-1.5 rounded-full ${cfg.dotClass}`} />
      {cfg.label}
    </Badge>
  );
}
