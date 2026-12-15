"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import {
  completeMaintenanceLogAction,
  createMaintenanceLogAction,
} from "@/actions/plant-ops.actions";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import { MaintenanceStatus, MaintenanceType } from "@/generated/prisma/enums";
import { formatColombiaDateTime } from "@/lib/format";
import type {
  MachineMaintenanceLogRow,
  MachineMaintenanceSummary,
} from "@/lib/queries/plant-ops.queries";

const TYPE_LABELS: Readonly<Record<MaintenanceType, string>> = {
  [MaintenanceType.PREVENTIVO]: "Preventivo",
  [MaintenanceType.CORRECTIVO]: "Correctivo",
  [MaintenanceType.PARADA_TURNO]: "Parada de Turno",
};

export interface MaintenancePanelProps {
  readonly machineSummaries: readonly MachineMaintenanceSummary[];
  readonly maintenanceLogs: readonly MachineMaintenanceLogRow[];
  readonly canManageMaintenance: boolean;
}

export function MaintenancePanel({
  machineSummaries,
  maintenanceLogs,
  canManageMaintenance,
}: MaintenancePanelProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [machineId, setMachineId] = useState(
    machineSummaries[0]?.machineId ?? ""
  );
  const [type, setType] = useState<MaintenanceType>(MaintenanceType.PREVENTIVO);
  const [machineHours, setMachineHours] = useState("");
  const [technicianName, setTechnicianName] = useState("");
  const [status, setStatus] = useState<MaintenanceStatus>(
    MaintenanceStatus.PROGRAMADO
  );
  const [scheduledAt, setScheduledAt] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm(): void {
    setMachineId(machineSummaries[0]?.machineId ?? "");
    setType(MaintenanceType.PREVENTIVO);
    setMachineHours("");
    setTechnicianName("");
    setStatus(MaintenanceStatus.PROGRAMADO);
    setScheduledAt("");
    setDescription("");
    setFormError(null);
  }

  function handleCreate(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);

    startTransition(async () => {
      const result = await createMaintenanceLogAction({
        machineId,
        type,
        machineHours,
        technicianName,
        status,
        scheduledAt,
        description,
      });

      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      setOpen(false);
      resetForm();
      router.refresh();
    });
  }

  function handleComplete(logId: string): void {
    setCompletingId(logId);
    startTransition(async () => {
      const result = await completeMaintenanceLogAction({
        maintenanceId: logId,
      });
      setCompletingId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Mantenimiento Preventivo y Paradas de Extrusoras
          </h2>
          <p className="text-xs text-slate-500">
            Seguimiento de horas acumuladas, revisiones preventivas y novedades
            técnicas por línea de extrusión.
          </p>
        </div>

        {canManageMaintenance ? (
          <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
              setOpen(nextOpen);
              if (!nextOpen) {
                resetForm();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button type="button" className="gap-1.5">
                <Plus className="size-4" />
                Registrar Mantenimiento
              </Button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-slate-900">
                  <Wrench className="text-primary size-4" />
                  Registrar Mantenimiento o Parada
                </DialogTitle>
                <DialogDescription>
                  Documenta mantenimientos preventivos, correctivos o paradas de
                  turno con horómetro actualizado.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreate} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="maint-machine">Extrusora</Label>
                    <Select value={machineId} onValueChange={setMachineId}>
                      <SelectTrigger id="maint-machine" className="w-full">
                        <SelectValue placeholder="Selecciona máquina..." />
                      </SelectTrigger>
                      <SelectContent>
                        {machineSummaries.map((m) => (
                          <SelectItem key={m.machineId} value={m.machineId}>
                            {m.code} · {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="maint-type">Tipo de intervención</Label>
                    <Select
                      value={type}
                      onValueChange={(v) => {
                        if (
                          v === MaintenanceType.PREVENTIVO ||
                          v === MaintenanceType.CORRECTIVO ||
                          v === MaintenanceType.PARADA_TURNO
                        ) {
                          setType(v);
                        }
                      }}
                    >
                      <SelectTrigger id="maint-type" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={MaintenanceType.PREVENTIVO}>
                          Preventivo
                        </SelectItem>
                        <SelectItem value={MaintenanceType.CORRECTIVO}>
                          Correctivo
                        </SelectItem>
                        <SelectItem value={MaintenanceType.PARADA_TURNO}>
                          Parada de Turno
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="maint-hours">Horas máquina</Label>
                    <Input
                      id="maint-hours"
                      type="text"
                      inputMode="decimal"
                      placeholder="2000.0"
                      value={machineHours}
                      onChange={(e) => setMachineHours(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="maint-date">Fecha programada</Label>
                    <Input
                      id="maint-date"
                      type="date"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="maint-status">Estado</Label>
                    <Select
                      value={status}
                      onValueChange={(v) => {
                        if (
                          v === MaintenanceStatus.PROGRAMADO ||
                          v === MaintenanceStatus.COMPLETADO
                        ) {
                          setStatus(v);
                        }
                      }}
                    >
                      <SelectTrigger id="maint-status" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={MaintenanceStatus.PROGRAMADO}>
                          Programado
                        </SelectItem>
                        <SelectItem value={MaintenanceStatus.COMPLETADO}>
                          Completado
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="maint-tech">Técnico / Responsable</Label>
                  <Input
                    id="maint-tech"
                    type="text"
                    placeholder="Ej. Ing. Mauricio Rojas"
                    value={technicianName}
                    onChange={(e) => setTechnicianName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="maint-desc">Descripción de actividad</Label>
                  <Textarea
                    id="maint-desc"
                    rows={3}
                    placeholder="Detalle del trabajo realizado o planificado en resistencias, husillos, caja reductora o halador..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    required
                  />
                </div>

                {formError ? (
                  <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {formError}
                  </p>
                ) : null}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOpen(false)}
                    disabled={isPending}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="gap-1.5"
                  >
                    {isPending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : null}
                    Guardar Registro
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>

      <GuideHint text="Ejemplo: Registra las horas acumuladas y mantenimientos preventivos de EXT-01 y EXT-02; cuando supere 500 h o tenga un servicio programado verás un aviso discreto." />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {machineSummaries.map((machine) => (
          <div
            key={machine.machineId}
            className="flex flex-col justify-between gap-2 rounded-md border border-slate-200 bg-white p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-slate-900">
                  {machine.code}
                </p>
                <p className="text-sm font-medium text-slate-800">
                  {machine.name}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  Horómetro
                </p>
                <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {machine.latestHours} h
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
              <span className="text-slate-500">
                Último preventivo:{" "}
                {machine.lastCompletedPreventiveIso
                  ? formatColombiaDateTime(machine.lastCompletedPreventiveIso)
                  : "Sin registro"}
              </span>

              {machine.needsPreventiveReview && machine.alertLabel ? (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-800"
                >
                  <AlertTriangle className="mr-1 size-3" />
                  {machine.alertLabel}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-[11px] font-medium text-emerald-800"
                >
                  Al día
                </Badge>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4">Máquina</TableHead>
              <TableHead className="px-4">Tipo</TableHead>
              <TableHead className="px-4 text-right">Horas</TableHead>
              <TableHead className="px-4">Actividad / Técnico</TableHead>
              <TableHead className="px-4">Fecha</TableHead>
              <TableHead className="px-4">Estado</TableHead>
              <TableHead className="px-4 text-right">Acción</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {maintenanceLogs.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-10 text-center text-sm text-slate-500"
                >
                  Sin mantenimientos ni paradas registradas.
                </TableCell>
              </TableRow>
            ) : (
              maintenanceLogs.map((log) => {
                const rowBusy = isPending && completingId === log.id;
                return (
                  <TableRow key={log.id}>
                    <TableCell className="px-4 py-3 align-top font-mono text-xs font-semibold text-slate-900">
                      {log.machineCode}
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top text-xs font-medium text-slate-700">
                      {TYPE_LABELS[log.type]}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right align-top font-mono text-xs tabular-nums">
                      {log.machineHours} h
                    </TableCell>
                    <TableCell className="max-w-md px-4 py-3 align-top text-xs whitespace-normal">
                      <p className="text-slate-900">{log.description}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Responsable: {log.technicianName}
                      </p>
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top text-xs text-slate-600 tabular-nums">
                      {formatColombiaDateTime(
                        log.completedAtIso ?? log.scheduledAtIso
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top">
                      {log.status === MaintenanceStatus.COMPLETADO ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-xs text-emerald-800"
                        >
                          Completado
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-amber-200 bg-amber-50 text-xs text-amber-800"
                        >
                          Programado
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right align-top">
                      {log.status === MaintenanceStatus.PROGRAMADO &&
                      canManageMaintenance ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={rowBusy}
                          onClick={() => handleComplete(log.id)}
                          className="h-8 gap-1 text-xs"
                        >
                          {rowBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="size-3.5" />
                          )}
                          Completar
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
