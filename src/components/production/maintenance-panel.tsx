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
  Cpu,
  Loader2,
  Plus,
  Power,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import {
  completeMaintenanceLogAction,
  createMachineAction,
  createMaintenanceLogAction,
  toggleMachineActiveAction,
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
  readonly canManageMachines?: boolean;
}

export function MaintenancePanel({
  machineSummaries,
  maintenanceLogs,
  canManageMaintenance,
  canManageMachines = false,
}: MaintenancePanelProps): ReactElement {
  const router = useRouter();
  const activeMachines = machineSummaries.filter((m) => m.active);

  const [open, setOpen] = useState(false);
  const [machineId, setMachineId] = useState(
    activeMachines[0]?.machineId ?? ""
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

  const [machineDialogOpen, setMachineDialogOpen] = useState(false);
  const [newMachineCode, setNewMachineCode] = useState("");
  const [newMachineName, setNewMachineName] = useState("");
  const [newMachineNotes, setNewMachineNotes] = useState("");
  const [machineFormError, setMachineFormError] = useState<string | null>(null);
  const [togglingMachineId, setTogglingMachineId] = useState<string | null>(
    null
  );

  const [isPending, startTransition] = useTransition();

  function resetForm(): void {
    setMachineId(activeMachines[0]?.machineId ?? "");
    setType(MaintenanceType.PREVENTIVO);
    setMachineHours("");
    setTechnicianName("");
    setStatus(MaintenanceStatus.PROGRAMADO);
    setScheduledAt("");
    setDescription("");
    setFormError(null);
  }

  function resetMachineForm(): void {
    setNewMachineCode("");
    setNewMachineName("");
    setNewMachineNotes("");
    setMachineFormError(null);
  }

  function handleCreateMachine(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMachineFormError(null);

    startTransition(async () => {
      const result = await createMachineAction({
        code: newMachineCode,
        name: newMachineName,
        technicalNotes: newMachineNotes,
      });

      if (!result.ok) {
        setMachineFormError(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      setMachineDialogOpen(false);
      resetMachineForm();
      router.refresh();
    });
  }

  function handleToggleMachine(machine: MachineMaintenanceSummary): void {
    setTogglingMachineId(machine.machineId);
    startTransition(async () => {
      const result = await toggleMachineActiveAction({
        machineId: machine.machineId,
        active: !machine.active,
      });
      setTogglingMachineId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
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

        <div className="flex flex-wrap items-center gap-2">
          {canManageMachines ? (
            <Dialog
              open={machineDialogOpen}
              onOpenChange={(nextOpen) => {
                setMachineDialogOpen(nextOpen);
                if (!nextOpen) {
                  resetMachineForm();
                }
              }}
            >
              <DialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="cursor-pointer gap-1.5 border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                >
                  <Plus className="size-4" />
                  Nueva Extrusora
                </Button>
              </DialogTrigger>

              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-slate-900">
                    <Cpu className="text-primary size-4" />
                    Registrar Nueva Extrusora
                  </DialogTitle>
                  <DialogDescription>
                    Quedará habilitada de inmediato para programar órdenes y
                    registrar mantenimientos.
                  </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleCreateMachine} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="new-ext-code">Código único</Label>
                    <Input
                      id="new-ext-code"
                      type="text"
                      placeholder="Ej. EXT-03"
                      value={newMachineCode}
                      onChange={(e) =>
                        setNewMachineCode(e.target.value.toUpperCase())
                      }
                      className="font-mono uppercase"
                      disabled={isPending}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="new-ext-name">Nombre descriptivo</Label>
                    <Input
                      id="new-ext-name"
                      type="text"
                      placeholder="Ej. Extrusora Línea 3"
                      value={newMachineName}
                      onChange={(e) => setNewMachineName(e.target.value)}
                      disabled={isPending}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="new-ext-notes">
                      Observación / Capacidad (opcional)
                    </Label>
                    <Input
                      id="new-ext-notes"
                      type="text"
                      placeholder="Ej. 220 kg/h · Tubería Conduit y SCH 40"
                      value={newMachineNotes}
                      onChange={(e) => setNewMachineNotes(e.target.value)}
                      disabled={isPending}
                    />
                  </div>

                  {machineFormError ? (
                    <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {machineFormError}
                    </p>
                  ) : null}

                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setMachineDialogOpen(false)}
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
                      Guardar Extrusora
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          ) : null}

          {canManageMaintenance ? (
            <Dialog
              open={open}
              onOpenChange={(nextOpen) => {
                setOpen(nextOpen);
                if (nextOpen) {
                  if (!activeMachines.some((m) => m.machineId === machineId)) {
                    setMachineId(activeMachines[0]?.machineId ?? "");
                  }
                } else {
                  resetForm();
                }
              }}
            >
              <DialogTrigger asChild>
                <Button
                  type="button"
                  disabled={activeMachines.length === 0}
                  className="cursor-pointer gap-1.5"
                >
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
                    Documenta mantenimientos preventivos, correctivos o paradas
                    de turno con horómetro actualizado.
                  </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="maint-machine">Extrusora activa</Label>
                      <Select value={machineId} onValueChange={setMachineId}>
                        <SelectTrigger id="maint-machine" className="w-full">
                          <SelectValue placeholder="Selecciona máquina..." />
                        </SelectTrigger>
                        <SelectContent>
                          {activeMachines.map((m) => (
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
      </div>

      <GuideHint text="Ejemplo: Registra las horas acumuladas y mantenimientos preventivos de cada extrusora activa; cuando supere 500 h o tenga un servicio programado verás un aviso discreto." />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {machineSummaries.map((machine) => {
          const isToggling =
            isPending && togglingMachineId === machine.machineId;
          const blockedByActiveOrder =
            machine.active && machine.hasRunningOrder;

          return (
            <div
              key={machine.machineId}
              className={
                machine.active
                  ? "flex flex-col justify-between gap-2 rounded-md border border-slate-200 bg-white p-4"
                  : "flex flex-col justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-4"
              }
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-mono text-xs font-bold text-slate-900">
                      {machine.code}
                    </p>
                    {machine.active ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[10px] font-medium text-emerald-800"
                      >
                        Activa
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="border-slate-300 bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-600"
                      >
                        Inactiva
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-slate-800">
                    {machine.name}
                  </p>
                </div>
                <div className="shrink-0 text-right">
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

                <div className="flex flex-wrap items-center gap-1.5">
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

                  {canManageMachines ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={isToggling || blockedByActiveOrder}
                      title={
                        blockedByActiveOrder
                          ? "Finaliza la orden EN PROCESO antes de desactivar esta extrusora"
                          : undefined
                      }
                      onClick={() => handleToggleMachine(machine)}
                      className="cursor-pointer gap-1 border-slate-300 bg-white text-[11px] text-slate-700 hover:bg-slate-50"
                    >
                      {isToggling ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Power className="size-3" />
                      )}
                      {machine.active
                        ? blockedByActiveOrder
                          ? "En Producción"
                          : "Desactivar"
                        : "Activar"}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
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
