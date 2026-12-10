import type { ReactElement } from "react";
import {
  CheckCircle2,
  Clock,
  PackageCheck,
  RotateCcw,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SaleOrderStatus } from "@/generated/prisma/enums";

export interface SaleStatusBadgeProps {
  readonly status: SaleOrderStatus;
}

export function SaleStatusBadge({
  status,
}: SaleStatusBadgeProps): ReactElement {
  switch (status) {
    case SaleOrderStatus.PENDIENTE_PRODUCCION:
      return (
        <Badge
          variant="outline"
          className="border-amber-300 bg-amber-50 text-amber-900"
        >
          <Clock className="mr-1 h-3 w-3" />
          Pendiente Producción
        </Badge>
      );
    case SaleOrderStatus.LISTO_ALMACEN:
      return (
        <Badge
          variant="outline"
          className="border-sky-300 bg-sky-50 text-sky-900"
        >
          <PackageCheck className="mr-1 h-3 w-3" />
          Listo en Almacén
        </Badge>
      );
    case SaleOrderStatus.EN_TRANSPORTE:
      return (
        <Badge
          variant="outline"
          className="border-indigo-300 bg-indigo-50 text-indigo-900"
        >
          <Truck className="mr-1 h-3 w-3" />
          En Transporte
        </Badge>
      );
    case SaleOrderStatus.ENTREGADO:
      return (
        <Badge
          variant="outline"
          className="border-emerald-300 bg-emerald-50 text-emerald-900"
        >
          <CheckCircle2 className="mr-1 h-3 w-3" />
          Entregado
        </Badge>
      );
    case SaleOrderStatus.DEVOLUCION_PARCIAL:
      return (
        <Badge
          variant="outline"
          className="border-orange-300 bg-orange-50 text-orange-900"
        >
          <RotateCcw className="mr-1 h-3 w-3" />
          Devolución Parcial
        </Badge>
      );
    case SaleOrderStatus.DEVOLUCION_TOTAL:
      return (
        <Badge
          variant="outline"
          className="border-red-300 bg-red-50 text-red-900"
        >
          <RotateCcw className="mr-1 h-3 w-3" />
          Devolución Total
        </Badge>
      );
  }
}
