"use client";

import { useActionState, useState, type ReactElement } from "react";
import { AlertCircle, Info, Loader2, LogIn } from "lucide-react";
import { loginAction, type LoginActionState } from "@/actions/auth.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

interface DemoAccount {
  readonly roleLabel: string;
  readonly area: string;
  readonly email: string;
  readonly password: string;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    roleLabel: "ADMIN",
    area: "Gerencia · Total",
    email: "admin@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "LOGISTICA",
    area: "Báscula · Despachos",
    email: "logistica@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "CONTABILIDAD",
    area: "Compras · Costos COP",
    email: "contabilidad@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "PRODUCCION",
    area: "Extrusión · Recetas",
    email: "produccion@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "BODEGUERO",
    area: "Almacén · Lotes",
    email: "bodega@tubexcol.com",
    password: "Tubexcol2026*",
  },
  {
    roleLabel: "VENTAS",
    area: "Comercial · Reservas",
    email: "ventas@tubexcol.com",
    password: "Tubexcol2026*",
  },
];

const INITIAL_STATE: LoginActionState = {};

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
  const [selectedDemoRole, setSelectedDemoRole] = useState<string | null>(null);

  function handleSelectDemoAccount(account: DemoAccount): void {
    setEmail(account.email);
    setPassword(account.password);
    setSelectedDemoRole(account.roleLabel);
  }

  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];

  return (
    <div className="space-y-6">
      {sessionExpired && !state.error ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700"
        >
          <Info className="text-primary mt-0.5 size-4 shrink-0" />
          <span>
            Tu sesión expiró o dejó de estar activa. Inicia sesión nuevamente.
          </span>
        </div>
      ) : null}

      {state.error ? (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/5 text-destructive flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-sm"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <form action={formAction} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-slate-800">
            Correo corporativo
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
              setSelectedDemoRole(null);
            }}
            placeholder="usuario@tubexcol.com"
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "email-error" : undefined}
            disabled={isPending}
            className="h-10 bg-white"
          />
          {emailError ? (
            <p id="email-error" className="text-destructive text-xs">
              {emailError}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-slate-800">
            Contraseña
          </Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setSelectedDemoRole(null);
            }}
            placeholder="••••••••••••"
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? "password-error" : undefined}
            disabled={isPending}
            className="h-10 bg-white"
          />
          {passwordError ? (
            <p id="password-error" className="text-destructive text-xs">
              {passwordError}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          disabled={isPending}
          className="h-10 w-full cursor-pointer rounded-md font-medium"
        >
          {isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Verificando acceso...
            </>
          ) : (
            <>
              <LogIn className="size-4" />
              Iniciar sesión
            </>
          )}
        </Button>
      </form>

      <Separator />

      <section
        aria-label="Accesos de demostración"
        className="rounded-md border border-slate-200 bg-slate-50 p-3.5"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
            Accesos de Demostración
          </h2>
          <span className="font-mono text-[11px] text-slate-500">
            Clave: Tubexcol2026*
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {DEMO_ACCOUNTS.map((account) => {
            const isSelected = selectedDemoRole === account.roleLabel;
            return (
              <Button
                key={account.roleLabel}
                type="button"
                variant={isSelected ? "default" : "outline"}
                size="sm"
                disabled={isPending}
                onClick={() => handleSelectDemoAccount(account)}
                className="h-auto cursor-pointer flex-col items-start gap-0.5 rounded-md px-2.5 py-2 text-left"
              >
                <span className="text-[11px] font-semibold">
                  {account.roleLabel}
                </span>
                <span
                  className={
                    isSelected
                      ? "text-primary-foreground/85 text-[10px] leading-tight"
                      : "text-[10px] leading-tight text-slate-500"
                  }
                >
                  {account.area}
                </span>
              </Button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
