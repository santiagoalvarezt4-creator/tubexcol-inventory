"use server";

import { compare } from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  checkLoginRateLimit,
  clearFailedLoginAttempts,
  recordFailedLoginAttempt,
} from "../lib/auth/rate-limit";
import { createSession, deleteSession } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import { loginSchema } from "../validations/auth.schema";

// Hash bcrypt sintético para mantener tiempo de respuesta uniforme cuando el correo no existe
const DUMMY_PASSWORD_HASH =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export interface LoginActionState {
  error?: string;
  fieldErrors?: {
    email?: string[];
    password?: string[];
  };
}

async function resolveClientIp(): Promise<string> {
  const headerStore = await headers();
  const forwardedFor = headerStore.get("x-forwarded-for");
  if (forwardedFor) {
    const firstHop = forwardedFor.split(",")[0]?.trim();
    if (firstHop) {
      return firstHop;
    }
  }
  const realIp = headerStore.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  return "local";
}

export async function loginAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");

  const parsed = loginSchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail : "",
    password: typeof rawPassword === "string" ? rawPassword : "",
  });

  if (!parsed.success) {
    const flattened = z.flattenError(parsed.error).fieldErrors;
    return {
      error: "Revisa los datos ingresados para continuar.",
      fieldErrors: {
        email: flattened.email,
        password: flattened.password,
      },
    };
  }

  const { email, password } = parsed.data;
  const clientIp = await resolveClientIp();

  const rateLimit = checkLoginRateLimit(email, clientIp);
  if (!rateLimit.allowed) {
    return {
      error: `Demasiados intentos fallidos. Intenta nuevamente en ${rateLimit.retryAfterMinutes} ${rateLimit.retryAfterMinutes === 1 ? "minuto" : "minutos"}.`,
    };
  }

  let authenticatedUser: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly role: Parameters<typeof createSession>[0]["role"];
  } | null = null;

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        active: true,
        isApproved: true,
      },
    });

    const hashToCompare = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const isPasswordValid = await compare(password, hashToCompare);

    if (!user || !isPasswordValid) {
      recordFailedLoginAttempt(email, clientIp);
      return {
        error: "Correo electrónico o contraseña incorrectos.",
      };
    }

    if (!user.active || !user.isApproved) {
      recordFailedLoginAttempt(email, clientIp);
      return {
        error:
          "Tu cuenta no está habilitada para ingresar. Contacta a Gerencia o Soporte.",
      };
    }

    clearFailedLoginAttempts(email, clientIp);
    authenticatedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  } catch (error: unknown) {
    console.error("Error en loginAction:", error);
    return {
      error: "No fue posible validar tu acceso. Intenta nuevamente.",
    };
  }

  await createSession({
    userId: authenticatedUser.id,
    name: authenticatedUser.name,
    email: authenticatedUser.email,
    role: authenticatedUser.role,
  });

  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}
