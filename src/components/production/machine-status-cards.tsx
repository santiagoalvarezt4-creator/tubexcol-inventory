import type { ReactElement } from "react";
import { AlertTriangle, Barcode, Calendar } from "lucide-react";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
import { Badge } from "@/components/ui/badge";
import { UnitType } from "@/generated/prisma/enums";
import { parseDecimalToScaled } from "@/lib/decimal-string";
import {
  formatColombiaDateTime,
  formatColombiaShortDateTime,
  formatDecimalQuantity,
} from "@/lib/format";
import type { MachineStatusCardView } from "@/lib/queries/production.queries";

const UNIT_SHORT: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "tubos",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "pzas",
  [UnitType.GALON]: "gal",
};

function computeProgressPercent(produced: string, target: string): number {
  const prodScaled = parseDecimalToScaled(produced, 3);
  const targScaled = parseDecimalToScaled(target, 3);
  if (!prodScaled || !targScaled || targScaled <= BigInt(0)) {
    return 0;
  }
  const pct = (prodScaled * BigInt(100)) / targScaled;
  if (pct <= BigInt(0)) {
    return 0;
  }
  if (pct >= BigInt(100)) {
    return 100;
  }
  return Number(pct);
}

export interface MachineStatusCardsProps {
  readonly machines: readonly MachineStatusCardView[];
  readonly referenceNowMs: number;
}

export function MachineStatusCards({
  machines,
  referenceNowMs,
}: MachineStatusCardsProps): ReactElement {
  return (
    <section
      aria-label="Estado en vivo de máquinas extrusoras"
      className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {machines.map((machine) => {
        const active = machine.activeOrder;
        // El avance físico depende estrictamente de producción real reportada (nunca del reloj).
        const progressPercent = active
          ? computeProgressPercent(
              active.producedQuantity,
              active.targetQuantity
            )
          : 0;
        const isCommitmentOverdue =
          active?.commitmentDateIso !== null &&
          active?.commitmentDateIso !== undefined &&
          new Date(active.commitmentDateIso).getTime() < referenceNowMs;

        return (
          <div
            key={machine.id}
            className={
              active
                ? "border-primary/40 flex flex-col justify-between rounded-md border bg-white p-4"
                : "flex flex-col justify-between rounded-md border border-slate-200 bg-white p-4"
            }
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold tracking-wider text-slate-500 uppercase">
                  {machine.code}
                </p>
                <h2 className="text-base font-semibold text-slate-900">
                  {machine.name}
                </h2>
              </div>

              {active ? (
                <Badge
                  variant="outline"
                  className="border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800"
                >
                  <span className="bg-primary size-1.5 rounded-full" />
                  Produciendo
                </Badge>
              ) : !machine.active ? (
                <Badge
                  variant="outline"
                  className="border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
                >
                  <span className="size-1.5 rounded-full bg-slate-400" />
                  Inactiva
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Libre
                </Badge>
              )}
            </div>

            {active ? (
              <div className="mt-4 space-y-3 rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PipeThumbnail
                      itemName={active.itemName}
                      sku={active.itemSku}
                      size="md"
                    />
                    <div>
                      <p className="font-mono text-xs font-bold text-slate-900">
                        {active.orderCode} · {active.itemSku}
                      </p>
                      <p className="text-sm font-semibold text-slate-900">
                        {active.itemName}
                      </p>
                      <p className="text-xs text-slate-600">
                        Receta:{" "}
                        <span className="font-mono font-medium">
                          {active.recipeCode}
                        </span>{" "}
                        — {active.recipeName}
                      </p>
                    </div>
                  </div>

                  {active.lotBarcode ? (
                    <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-medium text-slate-800">
                      <Barcode className="text-primary size-3.5" />
                      {active.lotBarcode}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Avance del turno
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatDecimalQuantity(
                        active.producedQuantity,
                        active.unitType
                      )}{" "}
                      /{" "}
                      {formatDecimalQuantity(
                        active.targetQuantity,
                        active.unitType
                      )}{" "}
                      {UNIT_SHORT[active.unitType]} ({progressPercent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-200">
                    <div
                      className="bg-primary h-full transition-all"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>Operador: {active.operatorName}</span>
                  {active.commitmentDateIso ? (
                    isCommitmentOverdue ? (
                      <Badge
                        variant="outline"
                        className="inline-flex items-center gap-1 rounded-md border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 tabular-nums"
                      >
                        <AlertTriangle className="size-3 shrink-0 text-red-600" />
                        Atrasada · venció{" "}
                        {formatColombiaShortDateTime(active.commitmentDateIso)}
                      </Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="size-3 text-slate-400" />
                        Compromiso:{" "}
                        {formatColombiaDateTime(active.commitmentDateIso)}
                      </span>
                    )
                  ) : null}
                </div>
              </div>
            ) : !machine.active ? (
              <div className="mt-4 rounded-md border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center">
                <p className="text-sm font-medium text-slate-600">
                  Extrusora inactiva (mantenimiento / fuera de línea)
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Actívala desde la pestaña Mantenimiento Máquinas para volver a
                  programar órdenes.
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-md border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Extrusora disponible para iniciar nueva corrida
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Asigna una orden programada y pulsa &ldquo;Iniciar en
                  Máquina&rdquo;.
                </p>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
