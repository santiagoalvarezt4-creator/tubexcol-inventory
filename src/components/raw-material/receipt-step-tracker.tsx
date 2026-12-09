import type { ReactElement } from "react";
import { Check, ChevronRight, CircleDot, XCircle } from "lucide-react";
import { ReceiptStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

export interface ReceiptStepTrackerProps {
  readonly status: ReceiptStatus;
}

type StepState = "done" | "current" | "pending";

interface FlowStep {
  readonly number: number;
  readonly label: string;
  readonly state: StepState;
}

function getStepsForStatus(status: ReceiptStatus): readonly FlowStep[] {
  switch (status) {
    case ReceiptStatus.PENDIENTE_LOGISTICA:
      return [
        { number: 1, label: "Revisión Logística", state: "current" },
        { number: 2, label: "Validación Contabilidad", state: "pending" },
        { number: 3, label: "Cargado en Almacén", state: "pending" },
      ];
    case ReceiptStatus.PENDIENTE_CONTABILIDAD:
      return [
        { number: 1, label: "Revisión Logística", state: "done" },
        { number: 2, label: "Validación Contabilidad", state: "current" },
        { number: 3, label: "Cargado en Almacén", state: "pending" },
      ];
    case ReceiptStatus.APROBADO_ALMACEN:
      return [
        { number: 1, label: "Revisión Logística", state: "done" },
        { number: 2, label: "Validación Contabilidad", state: "done" },
        { number: 3, label: "Cargado en Almacén", state: "done" },
      ];
    case ReceiptStatus.RECHAZADO:
      return [];
  }
}

export function ReceiptStepTracker({
  status,
}: ReceiptStepTrackerProps): ReactElement {
  if (status === ReceiptStatus.RECHAZADO) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800">
        <XCircle className="size-3.5 shrink-0" />
        <span>Ingreso rechazado (sin cargo a almacén)</span>
      </div>
    );
  }

  const steps = getStepsForStatus(status);

  return (
    <ol
      aria-label="Flujo de aprobación de materia prima"
      className="flex flex-wrap items-center gap-1"
    >
      {steps.map((step, index) => (
        <li key={step.number} className="inline-flex items-center gap-1">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
              step.state === "done" &&
                "border-emerald-200 bg-emerald-50 text-emerald-800",
              step.state === "current" &&
                "border-primary/40 bg-accent text-accent-foreground font-semibold",
              step.state === "pending" &&
                "border-slate-200 bg-slate-50 text-slate-400"
            )}
          >
            {step.state === "done" ? (
              <Check className="size-3 shrink-0" />
            ) : step.state === "current" ? (
              <CircleDot className="size-3 shrink-0" />
            ) : null}
            <span>
              {step.number}. {step.label}
            </span>
          </span>

          {index < steps.length - 1 ? (
            <ChevronRight className="size-3 shrink-0 text-slate-300" />
          ) : null}
        </li>
      ))}
    </ol>
  );
}
