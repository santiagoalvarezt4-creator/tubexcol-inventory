"use client";

import { useActionState, useState, type ReactElement } from "react";
import { AlertCircle, Eye, EyeOff, Info, Loader2 } from "lucide-react";
import { loginAction, type LoginActionState } from "@/actions/auth.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DemoAccount {
  readonly roleLabel: string;
  readonly label: string;
  readonly email: string;
  readonly password: string;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    roleLabel: "SUPERADMIN",
    label: "Superadmin Soporte (SUPERADMIN)",
    email: "soporte@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "ADMIN",
    label: "Gerencia General (ADMIN)",
    email: "admin@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "PRODUCCION",
    label: "Ingeniería y Producción (PRODUCCION)",
    email: "produccion@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "OPERARIO_MAQUINA",
    label: "Operario de Máquina (OPERARIO_MAQUINA)",
    email: "operario@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "LOGISTICA",
    label: "Logística y Recepción (LOGISTICA)",
    email: "logistica@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "CONTABILIDAD",
    label: "Contabilidad y Costos (CONTABILIDAD)",
    email: "contabilidad@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "BODEGUERO",
    label: "Almacén e Inventario (BODEGUERO)",
    email: "bodega@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "VENTAS",
    label: "Comercial y Ventas (VENTAS)",
    email: "ventas@tubexcol.com",
    password: "Tubexcol2026*",
  },
];

const INITIAL_STATE: LoginActionState = {};

const SHOW_DEMO_ACCOUNTS =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS === "true";

export interface LoginFormProps {
  readonly sessionExpired?: boolean;
}

export function LoginForm({
  sessionExpired = false,
}: LoginFormProps): ReactElement {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    INITIAL_STATE
  );
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [selectedDemoRole, setSelectedDemoRole] = useState<string>("");

  function handleSelectDemoRole(roleKey: string): void {
    const account = DEMO_ACCOUNTS.find((entry) => entry.roleLabel === roleKey);
    if (!account) {
      return;
    }
    setEmail(account.email);
    setPassword(account.password);
    setSelectedDemoRole(roleKey);
  }

  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];

  return (
    <div className="space-y-6">
      {sessionExpired && !state.error ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
        >
          <Info className="text-primary size-4 shrink-0" />
          <span>Sesión expirada. Ingresa nuevamente.</span>
        </div>
      ) : null}

      {state.error ? (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/5 text-destructive flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-xs font-medium"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <form action={formAction} className="space-y-5" noValidate>
        <div className="space-y-2">
          <Label
            htmlFor="email"
            className="text-xs font-semibold tracking-wider text-slate-600 uppercase"
          >
            Correo
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setSelectedDemoRole("");
            }}
            placeholder="usuario@tubexcol.com"
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "email-error" : undefined}
            disabled={isPending}
            className="h-11 bg-white"
          />
          {emailError ? (
            <p id="email-error" className="text-destructive text-xs">
              {emailError}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="password"
            className="text-xs font-semibold tracking-wider text-slate-600 uppercase"
          >
            Contraseña
          </Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setSelectedDemoRole("");
              }}
              placeholder="••••••••"
              aria-invalid={Boolean(passwordError)}
              aria-describedby={passwordError ? "password-error" : undefined}
              disabled={isPending}
              className="h-11 bg-white pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
              }
              aria-pressed={showPassword}
              disabled={isPending}
              className="focus-visible:ring-ring absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1.5 text-slate-400 transition-colors hover:text-slate-700 focus-visible:ring-2 focus-visible:outline-none"
            >
              {showPassword ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
            </button>
          </div>
          {passwordError ? (
            <p id="password-error" className="text-destructive text-xs">
              {passwordError}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          disabled={isPending}
          className="h-11 w-full cursor-pointer rounded-md text-xs font-semibold tracking-wider uppercase"
        >
          {isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Verificando...
            </>
          ) : (
            "INGRESAR"
          )}
        </Button>
      </form>

      {SHOW_DEMO_ACCOUNTS ? (
        <div className="border-t border-slate-200 pt-5">
          <Select
            value={selectedDemoRole}
            onValueChange={handleSelectDemoRole}
            disabled={isPending}
          >
            <SelectTrigger
              aria-label="Acceso rápido de demostración"
              className="h-9 w-full border-slate-200 bg-white text-xs text-slate-500"
            >
              <SelectValue placeholder="Acceso rápido de demostración..." />
            </SelectTrigger>
            <SelectContent>
              {DEMO_ACCOUNTS.map((account) => (
                <SelectItem key={account.roleLabel} value={account.roleLabel}>
                  {account.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}
