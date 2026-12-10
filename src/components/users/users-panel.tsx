"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { updateUserAction } from "@/actions/user.actions";
import { RoleBadge } from "@/components/layout/role-badge";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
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
import { Role } from "@/generated/prisma/enums";
import { ALL_ROLES, getRoleMetadata } from "@/lib/auth/roles";
import { formatColombiaDateTime, formatInteger } from "@/lib/format";
import type {
  ManagedUserRow,
  UsersPageData,
} from "@/lib/queries/admin.queries";

export interface UsersPanelProps {
  readonly data: UsersPageData;
  readonly currentUserId: string;
}

export function UsersPanel({
  data,
  currentUserId,
}: UsersPanelProps): ReactElement {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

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

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Administración de Empleados y Roles
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Controla qué empleados acceden al ERP de planta, su rol operativo y
            la suspensión inmediata de cuentas inactivas.
          </p>
        </div>

        <CreateUserDialog />
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              Empleados Activos
            </CardTitle>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.activeCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Con acceso habilitado al sistema
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              Cuentas Suspendidas
            </CardTitle>
            <UserX className="h-4 w-4 text-slate-500" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.inactiveCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Bloqueadas para autenticación y acciones
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase">
              Total Registrados
            </CardTitle>
            <Users className="text-primary h-4 w-4" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {formatInteger(data.users.length)}
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
              <ShieldCheck className="text-primary h-3.5 w-3.5" />6 roles
              operativos disponibles
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0">
        <CardHeader className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-base font-semibold text-slate-900">
              Equipo Registrado
            </CardTitle>
            <CardDescription className="mt-0.5 text-xs text-slate-500">
              Tu propia cuenta administradora está protegida contra suspensión o
              retiro accidental de permisos.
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
                    <TableHead className="px-4">Empleado / Correo</TableHead>
                    <TableHead className="px-4">Área / Rol</TableHead>
                    <TableHead className="px-4">Cambiar Rol</TableHead>
                    <TableHead className="px-4">Estado</TableHead>
                    <TableHead className="px-4">Creado</TableHead>
                    <TableHead className="px-4 text-right">Acceso</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((user) => {
                    const isSelf = user.id === currentUserId;
                    const isRowBusy = isPending && busyUserId === user.id;
                    const meta = getRoleMetadata(user.role);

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
                          <p className="text-xs text-slate-500">{user.email}</p>
                        </TableCell>

                        <TableCell className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <RoleBadge role={user.role} />
                            <span className="text-[11px] text-slate-500">
                              {meta.areaLabel}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="px-4 py-3">
                          <Select
                            value={user.role}
                            disabled={isSelf || isRowBusy}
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
                              className="h-8 w-44 text-xs"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {ALL_ROLES.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {getRoleMetadata(r).label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>

                        <TableCell className="px-4 py-3">
                          {user.active ? (
                            <Badge
                              variant="outline"
                              className="border-emerald-200 bg-emerald-50 text-emerald-900"
                            >
                              Activo
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-red-200 bg-red-50 text-red-900"
                            >
                              Inactivo
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="px-4 py-3 text-xs whitespace-nowrap text-slate-500 tabular-nums">
                          {formatColombiaDateTime(user.createdAtIso)}
                        </TableCell>

                        <TableCell className="px-4 py-3 text-right">
                          {isSelf ? (
                            <span className="text-xs text-slate-400">
                              Sesión actual
                            </span>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant={user.active ? "outline" : "default"}
                              disabled={isRowBusy}
                              onClick={() =>
                                handleUpdateUser(user, user.role, !user.active)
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
    </div>
  );
}
