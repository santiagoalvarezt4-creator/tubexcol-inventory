"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  Loader2,
  Lock,
  LockOpen,
  PackageCheck,
  Search,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { manageReservationAction } from "@/actions/reservation.actions";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { CreateReservationDialog } from "@/components/reservations/create-reservation-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReservationStatus } from "@/generated/prisma/enums";
import { formatColombiaDateTime, formatDecimalQuantity } from "@/lib/format";
import { UNIT_TYPE_SHORT } from "@/lib/inventory/constants";
import type {
  ReservationRow,
  ReservationsPageData,
} from "@/lib/queries/commercial.queries";

export type ReservationTabKey =
  "ACTIVA_BLOQUEADA" | "DESPACHADA" | "CANCELADA" | "ALL";

export interface ReservationsPanelProps {
  readonly data: ReservationsPageData;
  readonly canCreateReservation: boolean;
  readonly canDispatchReservation: boolean;
  readonly canCancelReservation: boolean;
}

interface PendingConfirmAction {
  readonly reservation: ReservationRow;
  readonly action: "DESPACHAR" | "CANCELAR";
}

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(iso));
}

function ReservationStatusBadge({
  status,
}: {
  readonly status: ReservationStatus;
}): ReactElement {
  switch (status) {
    case ReservationStatus.ACTIVA_BLOQUEADA:
      return (
        <Badge
          variant="outline"
          className="border-amber-300 bg-amber-50 text-amber-900"
        >
          <Lock className="mr-1 h-3 w-3" />
          Activa · Bloqueada
        </Badge>
      );
    case ReservationStatus.DESPACHADA:
      return (
        <Badge
          variant="outline"
          className="border-emerald-300 bg-emerald-50 text-emerald-900"
        >
          <CheckCircle2 className="mr-1 h-3 w-3" />
          Despachada
        </Badge>
      );
    case ReservationStatus.CANCELADA:
      return (
        <Badge
          variant="outline"
          className="border-slate-300 bg-slate-100 text-slate-700"
        >
          <LockOpen className="mr-1 h-3 w-3" />
          Liberada
        </Badge>
      );
  }
}

export function ReservationsPanel({
  data,
  canCreateReservation,
  canDispatchReservation,
  canCancelReservation,
}: ReservationsPanelProps): ReactElement {
  const router = useRouter();
  const [activeTab, setActiveTab] =
    useState<ReservationTabKey>("ACTIVA_BLOQUEADA");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmState, setConfirmState] = useState<PendingConfirmAction | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const filteredReservations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.reservations.filter((res) => {
      if (activeTab !== "ALL" && res.status !== activeTab) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        res.reservationCode.toLowerCase().includes(query) ||
        res.client.name.toLowerCase().includes(query) ||
        (res.client.documentNit?.toLowerCase().includes(query) ?? false) ||
        res.item.sku.toLowerCase().includes(query) ||
        res.item.name.toLowerCase().includes(query)
      );
    });
  }, [data.reservations, activeTab, searchQuery]);

  function handleConfirmAction(): void {
    if (!confirmState) {
      return;
    }

    const { reservation, action } = confirmState;
    startTransition(async () => {
      const result = await manageReservationAction({
        reservationId: reservation.id,
        action,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      setConfirmState(null);
      router.refresh();
    });
  }

  const tabs: readonly {
    readonly key: ReservationTabKey;
    readonly label: string;
    readonly count: number;
  }[] = [
    {
      key: "ACTIVA_BLOQUEADA",
      label: "Activas Bloqueadas",
      count: data.summary.activeCount,
    },
    {
      key: "DESPACHADA",
      label: "Despachadas",
      count: data.summary.dispatchedCount,
    },
    {
      key: "CANCELADA",
      label: "Liberadas / Canceladas",
      count: data.summary.cancelledCount,
    },
    {
      key: "ALL",
      label: "Todas",
      count: data.reservations.length,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Reservas Bloqueadas de Clientes
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Aparta mercancía disponible en bodega para clientes específicos. El
            stock bloqueado no puede venderse a terceros ni consumirse en
            planta.
          </p>
        </div>

        {canCreateReservation ? (
          <CreateReservationDialog
            items={data.reservableItems}
            clients={data.clients}
          />
        ) : null}
      </div>

      <GuideHint text="Ejemplo: Aparta stock libre para un cliente con fecha compromiso; esas unidades quedan bloqueadas hasta despacharlas o liberarlas." />

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Reservas Activas
            </CardTitle>
            <Lock className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {data.summary.activeCount}
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
              <Users className="h-3.5 w-3.5" />
              {data.summary.distinctActiveClients}{" "}
              {data.summary.distinctActiveClients === 1
                ? "cliente con stock apartado"
                : "clientes con stock apartado"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Unidades Bloqueadas
            </CardTitle>
            <PackageCheck className="text-primary h-4 w-4" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {formatDecimalQuantity(data.summary.totalBlockedQuantity)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Comprometidas y protegidas contra otras ventas
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Reservas Despachadas
            </CardTitle>
            <Truck className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {data.summary.dispatchedCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Entregadas con salida registrada en Kardex
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros y Tabla */}
      <Card className="border-slate-200 shadow-none">
        <CardHeader className="border-b border-slate-200 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              role="tablist"
              aria-label="Filtrar reservas por estado"
              className="flex flex-wrap gap-1.5"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                        isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                placeholder="Buscar RES-..., cliente o SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
                aria-label="Buscar reservas"
              />
            </div>
          </div>
          <CardDescription className="sr-only">
            Listado de reservas bloqueadas de clientes en almacén
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {filteredReservations.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Lock className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No hay reservas para mostrar con este filtro
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Cambia de pestaña o crea una nueva reserva bloqueada para un
                cliente.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                    <TableHead className="w-40">Código / Fecha</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Producto / Tubo</TableHead>
                    <TableHead className="text-right">
                      Cantidad Bloqueada
                    </TableHead>
                    <TableHead>Fecha Compromiso</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReservations.map((res) => {
                    const isActive =
                      res.status === ReservationStatus.ACTIVA_BLOQUEADA;
                    const unitShort = UNIT_TYPE_SHORT[res.item.unitType];

                    return (
                      <TableRow key={res.id}>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {res.reservationCode}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {formatColombiaDateTime(res.createdAtIso)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Por: {res.createdBy.name}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="font-medium text-slate-900">
                            {res.client.name}
                          </div>
                          {res.client.documentNit ? (
                            <div className="text-xs text-slate-500">
                              NIT {res.client.documentNit}
                            </div>
                          ) : null}
                          {res.notes ? (
                            <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                              {res.notes}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs text-slate-500">
                              {res.item.sku}
                            </span>
                            {res.item.isCustomTube ? (
                              <Badge
                                variant="outline"
                                className="border-primary/40 bg-primary/10 text-primary text-[10px]"
                              >
                                Tubo Especial
                              </Badge>
                            ) : null}
                          </div>
                          <div className="mt-0.5 text-sm font-medium text-slate-900">
                            {res.item.name}
                          </div>
                        </TableCell>

                        <TableCell className="text-right">
                          <span className="text-sm font-semibold text-slate-900 tabular-nums">
                            {formatDecimalQuantity(
                              res.quantity,
                              res.item.unitType
                            )}
                          </span>{" "}
                          <span className="text-xs text-slate-500">
                            {unitShort}
                          </span>
                        </TableCell>

                        <TableCell>
                          {res.commitmentDateIso ? (
                            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                              <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                              {formatShortDate(res.commitmentDateIso)}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Sin fecha definida
                            </span>
                          )}
                        </TableCell>

                        <TableCell>
                          <ReservationStatusBadge status={res.status} />
                        </TableCell>

                        <TableCell className="text-right">
                          {isActive ? (
                            <div className="flex flex-wrap justify-end gap-2">
                              {canDispatchReservation ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="gap-1.5"
                                  onClick={() =>
                                    setConfirmState({
                                      reservation: res,
                                      action: "DESPACHAR",
                                    })
                                  }
                                >
                                  <Truck className="h-3.5 w-3.5" />
                                  Despachar a Cliente
                                </Button>
                              ) : null}
                              {canCancelReservation ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-100"
                                  onClick={() =>
                                    setConfirmState({
                                      reservation: res,
                                      action: "CANCELAR",
                                    })
                                  }
                                >
                                  <LockOpen className="h-3.5 w-3.5" />
                                  Liberar Reserva
                                </Button>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Cerrada
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal de confirmación Despachar / Liberar */}
      <Dialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) {
            setConfirmState(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          {confirmState ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-slate-900">
                  {confirmState.action === "DESPACHAR"
                    ? `Despachar reserva ${confirmState.reservation.reservationCode}`
                    : `Liberar reserva ${confirmState.reservation.reservationCode}`}
                </DialogTitle>
                <DialogDescription>
                  {confirmState.action === "DESPACHAR"
                    ? "Esta acción liberará el bloqueo, descontará el stock físico de bodega, creará automáticamente la orden de venta entregada (VTA-...) y registrará la salida en el Kardex."
                    : "Esta acción cancelará la reserva y devolverá inmediatamente las unidades al stock libre disponible para otros clientes."}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cliente:</span>
                  <span className="font-semibold text-slate-900">
                    {confirmState.reservation.client.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Producto:</span>
                  <span className="font-medium text-slate-900">
                    {confirmState.reservation.item.sku} ·{" "}
                    {confirmState.reservation.item.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Cantidad:</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatDecimalQuantity(
                      confirmState.reservation.quantity,
                      confirmState.reservation.item.unitType
                    )}{" "}
                    {UNIT_TYPE_SHORT[confirmState.reservation.item.unitType]}
                  </span>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmState(null)}
                  disabled={isPending}
                >
                  Volver
                </Button>
                <Button
                  type="button"
                  variant={
                    confirmState.action === "DESPACHAR"
                      ? "default"
                      : "destructive"
                  }
                  onClick={handleConfirmAction}
                  disabled={isPending}
                  className="gap-2"
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : confirmState.action === "DESPACHAR" ? (
                    <Truck className="h-4 w-4" />
                  ) : (
                    <LockOpen className="h-4 w-4" />
                  )}
                  {confirmState.action === "DESPACHAR"
                    ? "Confirmar Despacho"
                    : "Confirmar Liberación"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
