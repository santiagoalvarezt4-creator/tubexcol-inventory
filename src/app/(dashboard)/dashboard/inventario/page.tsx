import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";
import {
  InventoryTable,
  type StockFilterValue,
} from "@/components/inventory/inventory-table";
import { Role } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/session";
import { getInventoryPageData } from "@/lib/queries/inventory.queries";

export interface InventoryPageProps {
  readonly searchParams: Promise<{ readonly estado?: string }>;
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

  const canCreateProduct = user.role === Role.ADMIN;
  const canRegisterMovement =
    user.role === Role.ADMIN || user.role === Role.BODEGUERO;
  const initialStockFilter = parseStockFilter(params.estado);

  return (
    <div className="mx-auto max-w-7xl">
      <InventoryTable
        data={data}
        canCreateProduct={canCreateProduct}
        canRegisterMovement={canRegisterMovement}
        initialStockFilter={initialStockFilter}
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
          Cargando catálogo de inventario...
        </div>
      }
    >
      <InventoryPageContent searchParams={searchParams} />
    </Suspense>
  );
}
