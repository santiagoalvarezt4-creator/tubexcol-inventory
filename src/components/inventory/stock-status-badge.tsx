import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { getStockStatus, type StockStatus } from "@/lib/inventory/constants";

export interface StockStatusBadgeProps {
  readonly currentStock: string | number;
  readonly minStock: string | number;
  readonly isCustomTube?: boolean;
  readonly active?: boolean;
}

const STATUS_DOTS: Readonly<
  Record<StockStatus, { readonly label: string; readonly dotClass: string }>
> = {
  OPTIMAL: {
    label: "Óptimo",
    dotClass: "bg-emerald-500",
  },
  LOW_STOCK: {
    label: "Stock Bajo",
    dotClass: "bg-amber-500",
  },
  OUT_OF_STOCK: {
    label: "Agotado",
    dotClass: "bg-red-500",
  },
};

export function StockStatusBadge({
  currentStock,
  minStock,
  isCustomTube = false,
  active = true,
}: StockStatusBadgeProps): ReactElement {
  if (!active) {
    return (
      <Badge
        variant="outline"
        className="border-slate-200 bg-slate-100 text-xs font-medium text-slate-500"
      >
        <span className="size-1.5 rounded-full bg-slate-400" />
        Descontinuado
      </Badge>
    );
  }

  const status = getStockStatus(currentStock, minStock);

  if (isCustomTube && status === "OUT_OF_STOCK") {
    return (
      <Badge
        variant="outline"
        className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
      >
        <span className="size-1.5 rounded-full bg-slate-400" />
        Bajo Pedido
      </Badge>
    );
  }

  const config = STATUS_DOTS[status];

  return (
    <Badge
      variant="outline"
      className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
    >
      <span className={`size-1.5 rounded-full ${config.dotClass}`} />
      {config.label}
    </Badge>
  );
}
