"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { updateUserPermissionsAction } from "@/actions/user.actions";
import { RoleBadge } from "@/components/layout/role-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Role } from "@/generated/prisma/enums";
import {
  DEFAULT_PERMISSIONS_BY_ROLE,
  PERMISSION_MODULE_GROUPS,
  type AppPermission,
} from "@/lib/auth/roles";
import type { ManagedUserRow } from "@/lib/queries/admin.queries";

export interface UserPermissionsDialogProps {
  readonly user: ManagedUserRow | null;
  readonly isSelf: boolean;
  readonly onClose: () => void;
}

export function UserPermissionsDialog({
  user,
  isSelf,
  onClose,
}: UserPermissionsDialogProps): ReactElement | null {
  if (!user) {
    return null;
  }

  return (
    <UserPermissionsDialogInner
      key={`${user.id}-${user.isApproved}-${user.effectivePermissions.join(",")}`}
      user={user}
      isSelf={isSelf}
      onClose={onClose}
    />
  );
}

function UserPermissionsDialogInner({
  user,
  isSelf,
  onClose,
}: {
  readonly user: ManagedUserRow;
  readonly isSelf: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isApproved, setIsApproved] = useState<boolean>(
    user.isApproved || true
  );
  const [selected, setSelected] = useState<Set<AppPermission>>(
    () => new Set<AppPermission>(user.effectivePermissions)
  );

  const isSuperAdminTarget = user.role === Role.SUPERADMIN;

  function togglePermission(code: AppPermission): void {
    if (isSuperAdminTarget) {
      return;
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) {
        next.delete(code);
      } else {
        next.add(code);
      }
      return next;
    });
  }

  function applyRoleDefaults(): void {
    setSelected(new Set(DEFAULT_PERMISSIONS_BY_ROLE[user.role]));
  }

  function clearAllPermissions(): void {
    if (isSelf) {
      setSelected(new Set<AppPermission>(["USUARIOS_GESTIONAR"]));
      return;
    }
    setSelected(new Set<AppPermission>());
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    startTransition(async () => {
      const result = await updateUserPermissionsAction({
        userId: user.id,
        isApproved,
        useRoleDefaults: false,
        permissions: Array.from(selected),
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <ShieldCheck className="text-primary size-4" />
            Aprobación y Permisos · {user.name}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2 pt-1">
            <span>{user.email}</span>
            <RoleBadge role={user.role} />
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 sm:flex-row sm:items-center">
            <label
              htmlFor="approve-user-checkbox"
              className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-900"
            >
              <input
                id="approve-user-checkbox"
                type="checkbox"
                checked={isApproved}
                disabled={isSelf || isSuperAdminTarget || isPending}
                onChange={(e) => setIsApproved(e.target.checked)}
                className="accent-primary size-4 rounded border-slate-300"
              />
              <span>Acceso aprobado para iniciar sesión</span>
            </label>

            {!isSuperAdminTarget ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={isPending}
                  onClick={applyRoleDefaults}
                  className="cursor-pointer gap-1 text-[11px]"
                >
                  <CheckSquare className="size-3" />
                  Plantilla del rol
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={isPending}
                  onClick={clearAllPermissions}
                  className="cursor-pointer gap-1 text-[11px] text-slate-600"
                >
                  <RotateCcw className="size-3" />
                  Limpiar
                </Button>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PERMISSION_MODULE_GROUPS.map((group) => (
              <fieldset
                key={group.groupKey}
                className="rounded-md border border-slate-200 bg-white p-3"
              >
                <legend className="px-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  {group.title}
                </legend>
                <div className="mt-1.5 space-y-2">
                  {group.permissions.map((perm) => {
                    const checked = selected.has(perm.code);
                    const lockedSelfManage =
                      isSelf && perm.code === "USUARIOS_GESTIONAR";

                    return (
                      <label
                        key={perm.code}
                        htmlFor={`perm-${perm.code}`}
                        className="flex cursor-pointer items-start gap-2 text-xs text-slate-800"
                      >
                        <input
                          id={`perm-${perm.code}`}
                          type="checkbox"
                          checked={checked}
                          disabled={
                            isSuperAdminTarget || lockedSelfManage || isPending
                          }
                          onChange={() => togglePermission(perm.code)}
                          className="accent-primary mt-0.5 size-3.5 shrink-0 rounded border-slate-300"
                        />
                        <span className="leading-snug">{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-slate-500 tabular-nums">
              {selected.size} funcionalidades activas seleccionadas
            </span>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isPending || isSuperAdminTarget}
                className="gap-1.5"
              >
                {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                {user.isApproved
                  ? "Guardar Permisos"
                  : "Aprobar y Guardar Permisos"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
