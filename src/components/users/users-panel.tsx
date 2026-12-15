"use client";

import {
  useMemo,
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  KeyRound,
  Loader2,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  updateSystemContractAction,
  updateUserAction,
} from "@/actions/user.actions";
import { RoleBadge } from "@/components/layout/role-badge";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
import { UserPermissionsDialog } from "@/components/users/user-permissions-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { ContractStatus, Role } from "@/generated/prisma/enums";
import {
  ALL_ROLES,
  ASSIGNABLE_BY_ADMIN_ROLES,
  getRoleMetadata,
} from "@/lib/auth/roles";
import { formatColombiaDateTime, formatInteger } from "@/lib/format";
import type {
  ManagedUserRow,
  UsersPageData,
} from "@/lib/queries/admin.queries";
import { cn } from "@/lib/utils";

export interface UsersPanelProps {
  readonly data: UsersPageData;
  readonly currentUserId: string;
  readonly currentUserRole: Role;
}

type AdminTab = "USERS" | "CONTRACT";

const CONTRACT_STATUS_LABELS: Readonly<Record<ContractStatus, string>> = {
  [ContractStatus.ACTIVO]: "ACTIVO · Soporte y nube vigentes",
  [ContractStatus.AVISO_RENOVACION]:
    "AVISO RENOVACIÓN · Recordatorio discreto para Gerencia",
  [ContractStatus.SUSPENDIDO]:
    "SOPORTE VENCIDO · Aviso administrativo (planta opera normal)",
};

export function UsersPanel({
  data,
  currentUserId,
  currentUserRole,
}: UsersPanelProps): ReactElement {
  const router = useRouter();
  const isSuperAdmin = currentUserRole === Role.SUPERADMIN;
  const assignableRoles = isSuperAdmin ? ALL_ROLES : ASSIGNABLE_BY_ADMIN_ROLES;

  const [activeTab, setActiveTab] = useState<AdminTab>("USERS");
  const [searchQuery, setSearchQuery] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [permissionsTarget, setPermissionsTarget] =
    useState<ManagedUserRow | null>(null);
  const [isPending, startTransition] = useTransition();

  // Estado del formulario de Contrato / Licencia (solo Superadmin)
  const [contractStatus, setContractStatus] = useState<ContractStatus>(
    data.contract.status
  );
  const [contractExpiresAt, setContractExpiresAt] = useState<string>(
    data.contract.expiresAtDate
  );
  const [contractMessage, setContractMessage] = useState<string>(
    data.contract.message
  );
  const [isSavingContract, startContractTransition] = useTransition();

  const filteredUsers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return data.users;
    }
    return data.users.filter(
      (u) =>
        u.name.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query) ||
        u.role.toLowerCase().includes(query)
    );
  }, [data.users, searchQuery]);

  function handleUpdateUser(
    target: ManagedUserRow,
    nextRole: Role,
    nextActive: boolean
  ): void {
    setBusyUserId(target.id);
    startTransition(async () => {
      const result = await updateUserAction({
        userId: target.id,
        role: nextRole,
        active: nextActive,
      });

      setBusyUserId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
  }

  function handleSaveContract(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    startContractTransition(async () => {
      const result = await updateSystemContractAction({
        status: contractStatus,
        expiresAt: contractExpiresAt,
        message: contractMessage,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Administración de Usuarios y Permisos
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Aprobación de ingreso, matriz dinámica de permisos por módulo y
            control de cuentas operativas.
          </p>
        </div>

        <CreateUserDialog canAssignSuperAdmin={isSuperAdmin} />
      </header>

      {isSuperAdmin ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab("USERS")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "USERS"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            )}
          >
            <Users className="size-3.5" />
            Empleados y Permisos ({formatInteger(data.users.length)})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("CONTRACT")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "CONTRACT"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            )}
          >
            <KeyRound className="size-3.5" />
            Contrato y Licencia ({data.contract.status})
          </button>
        </div>
      ) : null}

      {isSuperAdmin && activeTab === "CONTRACT" ? (
        <Card className="rounded-md border border-slate-200 bg-white shadow-none">
          <CardHeader className="border-b border-slate-200 pb-4">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <ShieldAlert className="text-primary size-4" />
              Control de Licencia y Suscripción (Exclusivo Superadmin)
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Control administrativo de soporte y nube. Nunca bloquea ni detiene
              la operación de planta; solo muestra un aviso discreto a Gerencia
              y Superadmin cuando requiere renovación.
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-5">
            <form onSubmit={handleSaveContract} className="max-w-2xl space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="contract-status">Estado del servicio</Label>
                  <Select
                    value={contractStatus}
                    onValueChange={(v) =>
                      setContractStatus(v as ContractStatus)
                    }
                  >
                    <SelectTrigger id="contract-status" className="bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ContractStatus.ACTIVO}>
                        {CONTRACT_STATUS_LABELS[ContractStatus.ACTIVO]}
                      </SelectItem>
                      <SelectItem value={ContractStatus.AVISO_RENOVACION}>
                        {
                          CONTRACT_STATUS_LABELS[
                            ContractStatus.AVISO_RENOVACION
                          ]
                        }
                      </SelectItem>
                      <SelectItem value={ContractStatus.SUSPENDIDO}>
                        {CONTRACT_STATUS_LABELS[ContractStatus.SUSPENDIDO]}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="contract-expires">Fecha de vigencia</Label>
                  <Input
                    id="contract-expires"
                    type="date"
                    value={contractExpiresAt}
                    onChange={(e) => setContractExpiresAt(e.target.value)}
                    className="bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="contract-message">
                  Mensaje de aviso o soporte (opcional)
                </Label>
                <Input
                  id="contract-message"
                  type="text"
                  maxLength={280}
                  placeholder="Ej. Renovación anual de soporte próxima a vencer..."
                  value={contractMessage}
                  onChange={(e) => setContractMessage(e.target.value)}
                  className="bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-slate-500">
                  {data.contract.updatedAtIso
                    ? `Última actualización: ${formatColombiaDateTime(data.contract.updatedAtIso)}${data.contract.updatedByName ? ` · ${data.contract.updatedByName}` : ""}`
                    : "Contrato inicial"}
                </span>

                <Button
                  type="submit"
                  disabled={isSavingContract}
                  className="gap-2"
                >
                  {isSavingContract ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : null}
                  Actualizar Estado de Licencia
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="border-slate-200 shadow-none">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-medium text-slate-500 uppercase">
                  Activos y Aprobados
                </CardTitle>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatInteger(data.activeCount)}
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-none">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-medium text-slate-500 uppercase">
                  Pendientes Aprobación
                </CardTitle>
                <Clock className="h-4 w-4 text-amber-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-amber-700 tabular-nums">
                  {formatInteger(data.pendingApprovalCount)}
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-none">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-medium text-slate-500 uppercase">
                  Suspendidos
                </CardTitle>
                <UserX className="h-4 w-4 text-slate-500" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatInteger(data.inactiveCount)}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0">
            <CardHeader className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">
                  Equipo y Matriz de Permisos
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs text-slate-500">
                  Marca las casillas de funcionalidades permitidas por usuario
                  para habilitar o restringir módulos al instante.
                </CardDescription>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  placeholder="Buscar por nombre, correo o rol..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                  aria-label="Buscar empleados"
                />
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {filteredUsers.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  No se encontraron empleados con ese criterio.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-slate-50 hover:bg-slate-50">
                        <TableHead className="px-4">
                          Empleado / Correo
                        </TableHead>
                        <TableHead className="px-4">Rol</TableHead>
                        <TableHead className="px-4">Estado</TableHead>
                        <TableHead className="px-4">Permisos</TableHead>
                        <TableHead className="px-4 text-right">
                          Acciones
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredUsers.map((user) => {
                        const isSelf = user.id === currentUserId;
                        const isTargetSuperAdmin =
                          user.role === Role.SUPERADMIN;
                        const lockedForAdmin =
                          isTargetSuperAdmin && !isSuperAdmin;
                        const isRowBusy = isPending && busyUserId === user.id;

                        return (
                          <TableRow key={user.id}>
                            <TableCell className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-slate-900">
                                  {user.name}
                                </span>
                                {isSelf ? (
                                  <Badge
                                    variant="outline"
                                    className="border-primary/40 bg-primary/10 text-primary text-[10px]"
                                  >
                                    Tú
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-xs text-slate-500">
                                {user.email}
                              </p>
                            </TableCell>

                            <TableCell className="px-4 py-3">
                              {isTargetSuperAdmin && !isSuperAdmin ? (
                                <RoleBadge role={user.role} />
                              ) : (
                                <Select
                                  value={user.role}
                                  disabled={
                                    isSelf || isRowBusy || lockedForAdmin
                                  }
                                  onValueChange={(nextRole) =>
                                    handleUpdateUser(
                                      user,
                                      nextRole as Role,
                                      user.active
                                    )
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`Rol de ${user.name}`}
                                    className="h-8 w-46 bg-white text-xs"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {assignableRoles.map((r) => (
                                      <SelectItem key={r} value={r}>
                                        {getRoleMetadata(r).label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                            </TableCell>

                            <TableCell className="px-4 py-3">
                              {!user.active ? (
                                <Badge
                                  variant="outline"
                                  className="border-red-200 bg-red-50 text-red-900"
                                >
                                  Suspendido
                                </Badge>
                              ) : !user.isApproved ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-200 bg-amber-50 text-amber-900"
                                >
                                  Pendiente Aprobación
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="border-emerald-200 bg-emerald-50 text-emerald-900"
                                >
                                  Aprobado · Activo
                                </Badge>
                              )}
                            </TableCell>

                            <TableCell className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                              {isTargetSuperAdmin ? (
                                <span className="font-medium text-slate-700">
                                  Acceso total
                                </span>
                              ) : (
                                <span>
                                  <strong className="text-slate-900">
                                    {user.effectivePermissions.length}
                                  </strong>{" "}
                                  activos
                                  {user.hasCustomPermissions
                                    ? " · Personalizados"
                                    : " · Base rol"}
                                </span>
                              )}
                            </TableCell>

                            <TableCell className="px-4 py-3 text-right">
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {!isTargetSuperAdmin ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={
                                      !user.isApproved ? "default" : "outline"
                                    }
                                    disabled={isRowBusy}
                                    onClick={() => setPermissionsTarget(user)}
                                    className="gap-1.5 text-xs"
                                  >
                                    <SlidersHorizontal className="size-3.5" />
                                    {!user.isApproved
                                      ? "Aprobar y Permisos"
                                      : "Permisos"}
                                  </Button>
                                ) : null}

                                {!isSelf && !lockedForAdmin ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={
                                      user.active ? "outline" : "default"
                                    }
                                    disabled={isRowBusy}
                                    onClick={() =>
                                      handleUpdateUser(
                                        user,
                                        user.role,
                                        !user.active
                                      )
                                    }
                                    className={
                                      user.active
                                        ? "gap-1.5 border-red-200 text-xs text-red-700 hover:bg-red-50 hover:text-red-800"
                                        : "gap-1.5 text-xs"
                                    }
                                  >
                                    {isRowBusy ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : user.active ? (
                                      <UserX className="h-3.5 w-3.5" />
                                    ) : (
                                      <UserCheck className="h-3.5 w-3.5" />
                                    )}
                                    {user.active ? "Suspender" : "Reactivar"}
                                  </Button>
                                ) : null}
                              </div>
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
        </>
      )}

      <UserPermissionsDialog
        user={permissionsTarget}
        isSelf={permissionsTarget?.id === currentUserId}
        onClose={() => setPermissionsTarget(null)}
      />
    </div>
  );
}
