import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { getStockStatus, type StockStatus } from "@/lib/inventory/constants";

export interface StockStatusBadgeProps {
  readonly currentStock: string | number;
  readonly minStock: string | number;
  readonly isCustomTube?: boolean;
}

const STATUS_STYLES: Readonly<
  Record<StockStatus, { readonly label: string; readonly className: string }>
> = {
  OPTIMAL: {
    label: "Óptimo",
    className:
      "rounded-md border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800",
  },
  LOW_STOCK: {
    label: "Stock Bajo",
    className:
      "rounded-md border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800",
  },
  OUT_OF_STOCK: {
    label: "Agotado",
    className:
      "rounded-md border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800",
  },
};

export function StockStatusBadge({
  currentStock,
  minStock,
  isCustomTube = false,
}: StockStatusBadgeProps): ReactElement {
  const status = getStockStatus(currentStock, minStock);

  if (isCustomTube && status === "OUT_OF_STOCK") {
    return (
      <Badge
        variant="outline"
        className="rounded-md border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
      >
        Bajo Pedido
      </Badge>
    );
  }

  const config = STATUS_STYLES[status];

  return (
    <Badge variant="outline" className={config.className}>
      {config.label}
    </Badge>
  );
}
