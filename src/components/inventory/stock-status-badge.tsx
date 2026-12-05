import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { getStockStatus, type StockStatus } from "@/lib/inventory/constants";

export interface StockStatusBadgeProps {
  readonly currentStock: number;
  readonly minStock: number;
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
}: StockStatusBadgeProps): ReactElement {
  const status = getStockStatus(currentStock, minStock);
  const config = STATUS_STYLES[status];

  return (
    <Badge variant="outline" className={config.className}>
      {config.label}
    </Badge>
  );
}
