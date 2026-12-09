import { cache } from "react";
import { cookies } from "next/headers";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../prisma";
import { canRoleViewCosts } from "./roles";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "./token";

export type AuthErrorCode = "UNAUTHENTICATED" | "FORBIDDEN";

export class AuthError extends Error {
  public readonly code: AuthErrorCode;

  public constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

export async function createSession(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function deleteSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

const resolveCurrentUser = cache(async (): Promise<SessionPayload | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    return null;
  }

  // Verificar en base de datos que el usuario siga existiendo y activo,
  // y sincronizar su rol actual ante cambios administrativos.
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      active: true,
    },
  });

  if (!user || !user.active) {
    return null;
  }

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
});

export async function getCurrentUser(): Promise<SessionPayload | null> {
  return resolveCurrentUser();
}

export function hasRole(
  user: SessionPayload,
  allowedRoles: readonly Role[]
): boolean {
  return allowedRoles.includes(user.role);
}

export function canUserViewCosts(user: SessionPayload): boolean {
  return canRoleViewCosts(user.role);
}

export async function requireRole(
  allowedRoles: readonly Role[]
): Promise<SessionPayload> {
  const user = await getCurrentUser();

  if (!user) {
    throw new AuthError(
      "UNAUTHENTICATED",
      "Debes iniciar sesión para realizar esta operación."
    );
  }

  if (!allowedRoles.includes(user.role)) {
    throw new AuthError(
      "FORBIDDEN",
      "No tienes permisos suficientes para realizar esta operación."
    );
  }

  return user;
}

export {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
};
export type { SessionPayload };
