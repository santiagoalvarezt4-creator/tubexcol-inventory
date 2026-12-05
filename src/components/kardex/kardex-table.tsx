"use client";

import { useMemo, useState, type ReactElement } from "react";
import { ArrowRight, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { MovementTypeBadge } from "@/components/kardex/movement-type-badge";
import { RegisterMovementDialog } from "@/components/kardex/register-movement-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MovementType } from "@/generated/prisma/enums";
import { formatColombiaDateTime, formatInteger } from "@/lib/format";
import {
  MOVEMENT_TYPE_LABELS,
  THIRD_PARTY_TYPE_LABELS,
} from "@/lib/inventory/constants";
import type { KardexPageData } from "@/lib/queries/inventory.queries";

const ALL_FILTER = "__ALL__";

const MOVEMENT_TYPE_OPTIONS: readonly MovementType[] = [
  MovementType.ENTRADA,
  MovementType.SALIDA,
  MovementType.DEVOLUCION,
  MovementType.MERMA,
  MovementType.AJUSTE,
];

export interface KardexTableProps {
  readonly data: KardexPageData;
  readonly canRegisterMovement: boolean;
}

export function KardexTable({
  data,
  canRegisterMovement,
}: KardexTableProps): ReactElement {
  const [selectedType, setSelectedType] = useState<string>(ALL_FILTER);
  const [selectedProductId, setSelectedProductId] =
    useState<string>(ALL_FILTER);

  const filteredMovements = useMemo(() => {
    return data.movements.filter((movement) => {
      if (selectedType !== ALL_FILTER && movement.type !== selectedType) {
        return false;
      }

      if (
        selectedProductId !== ALL_FILTER &&
        movement.product.id !== selectedProductId
      ) {
        return false;
      }

      return true;
    });
  }, [data.movements, selectedType, selectedProductId]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Movimientos Kardex
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Registro histórico inmutable de entradas, salidas, devoluciones,
            mermas y ajustes de inventario.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canRegisterMovement ? (
            <RegisterMovementDialog
              products={data.products}
              locations={data.locations}
              thirdParties={data.thirdParties}
              triggerLabel="Nuevo Movimiento"
              triggerVariant="default"
            />
          ) : null}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="text-primary size-4" />
            <span>
              Kardex inmutable auditable · Orden cronológico descendente
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={selectedType} onValueChange={setSelectedType}>
              <SelectTrigger
                aria-label="Filtrar por tipo de movimiento"
                className="h-9 w-full bg-white sm:w-48"
              >
                <SelectValue placeholder="Todos los tipos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_FILTER}>Todos los tipos</SelectItem>
                {MOVEMENT_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {MOVEMENT_TYPE_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={selectedProductId}
              onValueChange={setSelectedProductId}
            >
              <SelectTrigger
                aria-label="Filtrar por producto"
                className="h-9 w-full bg-white sm:w-72"
              >
                <SelectValue placeholder="Todos los productos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_FILTER}>Todos los productos</SelectItem>
                {data.products.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    <span className="font-mono text-xs">{product.sku}</span>
                    <span> — {product.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Fecha y hora
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Doc. Ref.
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Tipo
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Producto
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Bodega / Ubicación
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Tercero
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Cantidad
              </TableHead>
              <TableHead className="px-4 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Stock Anterior → Nuevo
              </TableHead>
              <TableHead className="px-4 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Responsable
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {filteredMovements.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="py-12 text-center text-slate-500"
                >
                  <div className="flex flex-col items-center gap-2">
                    <FileSpreadsheet className="size-6 text-slate-400" />
                    <p className="text-sm font-medium text-slate-700">
                      No hay movimientos de Kardex para los filtros aplicados.
                    </p>
                    <p className="text-xs text-slate-500">
                      Selecciona otro tipo de movimiento o producto.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredMovements.map((movement) => {
                const delta = movement.newStock - movement.previousStock;
                const isIncrease = delta >= 0;
                const signedQuantity = isIncrease
                  ? `+${formatInteger(movement.quantity)}`
                  : `-${formatInteger(movement.quantity)}`;

                return (
                  <TableRow
                    key={movement.id}
                    className="border-slate-200 hover:bg-slate-50/80"
                  >
                    <TableCell className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                      {formatColombiaDateTime(movement.createdAtIso)}
                    </TableCell>

                    <TableCell className="px-4 py-3">
                      <span className="font-mono text-xs font-medium text-slate-900">
                        {movement.referenceDoc ?? "—"}
                      </span>
                      {movement.notes ? (
                        <p
                          title={movement.notes}
                          className="mt-0.5 max-w-44 truncate text-[11px] text-slate-500"
                        >
                          {movement.notes}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell className="px-4 py-3">
                      <MovementTypeBadge type={movement.type} />
                    </TableCell>

                    <TableCell className="max-w-xs px-4 py-3 whitespace-normal">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {movement.product.sku}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-700">
                        {movement.product.name}
                      </p>
                    </TableCell>

                    <TableCell className="px-4 py-3 text-xs text-slate-700">
                      {movement.location.name}
                    </TableCell>

                    <TableCell className="px-4 py-3 text-xs text-slate-700">
                      {movement.thirdParty ? (
                        <div>
                          <p className="font-medium text-slate-800">
                            {movement.thirdParty.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {THIRD_PARTY_TYPE_LABELS[movement.thirdParty.type]}
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </TableCell>

                    <TableCell
                      className={
                        isIncrease
                          ? "px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums"
                          : "px-4 py-3 text-right font-mono text-xs font-semibold text-red-700 tabular-nums"
                      }
                    >
                      {signedQuantity}
                    </TableCell>

                    <TableCell className="px-4 py-3 text-right text-xs tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span className="text-slate-500">
                          {formatInteger(movement.previousStock)}
                        </span>
                        <ArrowRight className="size-3 text-slate-400" />
                        <span className="font-semibold text-slate-900">
                          {formatInteger(movement.newStock)}
                        </span>
                      </span>
                    </TableCell>

                    <TableCell className="px-4 py-3 text-xs text-slate-700">
                      {movement.user.name}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            Mostrando{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(filteredMovements.length)}
            </strong>{" "}
            de{" "}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.movements.length)}
            </strong>{" "}
            movimientos
          </span>
          <span>Zona horaria: América/Bogotá (COT)</span>
        </div>
      </div>
    </div>
  );
}
