"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createUserAction } from "@/actions/user.actions";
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
import { Role } from "@/generated/prisma/enums";
import {
  ALL_ROLES,
  ASSIGNABLE_BY_ADMIN_ROLES,
  getRoleMetadata,
} from "@/lib/auth/roles";

export interface CreateUserDialogProps {
  readonly canAssignSuperAdmin?: boolean;
}

export function CreateUserDialog({
  canAssignSuperAdmin = false,
}: CreateUserDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>(Role.OPERARIO_MAQUINA);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const availableRoles = canAssignSuperAdmin
    ? ALL_ROLES
    : ASSIGNABLE_BY_ADMIN_ROLES;
  const selectedRoleMeta = getRoleMetadata(role);

  function resetForm(): void {
    setName("");
    setEmail("");
    setPassword("");
    setRole(Role.OPERARIO_MAQUINA);
    setErrorMessage(null);
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetForm();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage(
        "La contraseña inicial debe tener al menos 8 caracteres."
      );
      return;
    }

    startTransition(async () => {
      const result = await createUserAction({
        name,
        email,
        password,
        role,
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      setOpen(false);
      resetForm();
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" className="gap-2">
          <UserPlus className="h-4 w-4" />
          Nuevo Empleado
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <UserPlus className="text-primary h-4 w-4" />
            Crear Cuenta de Empleado
          </DialogTitle>
          <DialogDescription>
            La cuenta nace pendiente de aprobación y sin permisos activos hasta
            que apruebes su ingreso y marques sus casillas permitidas.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="user-name">Nombre completo</Label>
            <Input
              id="user-name"
              placeholder="Ej. Miguel Ángel Castaño"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="user-email">Correo corporativo</Label>
            <Input
              id="user-email"
              type="email"
              placeholder="Ej. miguel.castano@tubexcol.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="user-password">Contraseña inicial</Label>
              <Input
                id="user-password"
                type="password"
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="user-role">Rol base</Label>
              <Select
                value={role}
                onValueChange={(value) => setRole(value as Role)}
              >
                <SelectTrigger id="user-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableRoles.map((r) => {
                    const meta = getRoleMetadata(r);
                    return (
                      <SelectItem key={r} value={r}>
                        {meta.label}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">
              {selectedRoleMeta.label}:
            </p>
            <p className="mt-0.5">{selectedRoleMeta.scopeSummary}</p>
          </div>

          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Registrar Empleado
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
