import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import {
  InventoryWorkspace,
  type InventoryTabKey,
  type StockFilterValue,
} from "@/components/inventory/inventory-workspace";
import { Role } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/session";
import { getInventoryPageData } from "@/lib/queries/inventory.queries";

export interface InventoryPageProps {
  readonly searchParams: Promise<{
    readonly estado?: string;
    readonly tab?: string;
  }>;
}

function parseStockFilter(rawValue?: string): StockFilterValue {
  switch (rawValue) {
    case "ALERTS":
    case "OPTIMAL":
    case "LOW_STOCK":
    case "OUT_OF_STOCK":
      return rawValue;
    default:
      return "ALL";
  }
}

function parseTab(rawValue?: string): InventoryTabKey {
  return rawValue?.toUpperCase() === "LOTS" ? "LOTS" : "CATALOG";
}

async function InventoryPageContent({
  searchParams,
}: InventoryPageProps): Promise<ReactElement> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?expired=1");
  }

  const [params, data] = await Promise.all([
    searchParams,
    getInventoryPageData(user.role),
  ]);

  const canCreateItem =
    user.role === Role.PRODUCCION || user.role === Role.BODEGUERO;

  const canTransferLot =
    user.role === Role.BODEGUERO || user.role === Role.LOGISTICA;

  const canToggleItemActive =
    user.role === Role.ADMIN ||
    user.role === Role.PRODUCCION ||
    user.role === Role.BODEGUERO;

  return (
    <div className="mx-auto max-w-7xl">
      <InventoryWorkspace
        data={data}
        canCreateItem={canCreateItem}
        canTransferLot={canTransferLot}
        canToggleItemActive={canToggleItemActive}
        initialTab={parseTab(params.tab)}
        initialStockFilter={parseStockFilter(params.estado)}
      />
    </div>
  );
}

export default function InventoryPage({
  searchParams,
}: InventoryPageProps): ReactElement {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Cargando inventario unificado y lotes físicos...
        </div>
      }
    >
      <InventoryPageContent searchParams={searchParams} />
    </Suspense>
  );
}
