import { cache } from "react";
import { cookies } from "next/headers";
import { ContractStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../prisma";
import {
  canSubjectViewCosts,
  canSubjectViewSalePrices,
  parseCustomPermissions,
  resolveEffectivePermissions,
  subjectHasAnyPermission,
  type AppPermission,
} from "./roles";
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

export interface AuthenticatedUser extends SessionPayload {
  readonly permissions: readonly AppPermission[];
  readonly hasCustomPermissions: boolean;
}

export interface SystemContractState {
  readonly status: ContractStatus;
  readonly expiresAtIso: string | null;
  readonly message: string | null;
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

const resolveSystemContractState = cache(
  async (): Promise<SystemContractState> => {
    const contract = await prisma.systemContract.findUnique({
      where: { code: "MAIN" },
      select: {
        status: true,
        expiresAt: true,
        message: true,
      },
    });

    if (!contract) {
      return {
        status: ContractStatus.ACTIVO,
        expiresAtIso: null,
        message: null,
      };
    }

    return {
      status: contract.status,
      expiresAtIso: contract.expiresAt
        ? contract.expiresAt.toISOString()
        : null,
      message: contract.message,
    };
  }
);

export async function getSystemContractState(): Promise<SystemContractState> {
  return resolveSystemContractState();
}

export async function assertWritableContract(
  user: AuthenticatedUser
): Promise<void> {
  if (user.role === Role.SUPERADMIN) {
    return;
  }

  const contract = await getSystemContractState();
  if (contract.status === ContractStatus.SUSPENDIDO) {
    const customMsg = contract.message?.trim();
    throw new AuthError(
      "FORBIDDEN",
      customMsg && customMsg.length > 0
        ? `Servicio en modo solo lectura: ${customMsg}`
        : "Operación bloqueada: la licencia o soporte del sistema está SUSPENDIDA. Contacta a Soporte Tubexcol para renovar el servicio."
    );
  }
}

const resolveCurrentUser = cache(
  async (): Promise<AuthenticatedUser | null> => {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!token) {
      return null;
    }

    const payload = await verifySessionToken(token);
    if (!payload) {
      return null;
    }

    // Verificar en base de datos que el usuario siga activo y aprobado,
    // y resolver sus permisos efectivos en vivo (rol o customPermissions).
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        isApproved: true,
        customPermissions: true,
      },
    });

    if (!user || !user.active || !user.isApproved) {
      return null;
    }

    const custom = parseCustomPermissions(user.customPermissions);
    const permissions = resolveEffectivePermissions(user.role, custom);

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      permissions,
      hasCustomPermissions: custom !== null,
    };
  }
);

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  return resolveCurrentUser();
}

export function hasRole(
  user: SessionPayload,
  allowedRoles: readonly Role[]
): boolean {
  return user.role === Role.SUPERADMIN || allowedRoles.includes(user.role);
}

export function canUserViewCosts(user: AuthenticatedUser): boolean {
  return canSubjectViewCosts(user);
}

export function canUserViewSalePrices(user: AuthenticatedUser): boolean {
  return canSubjectViewSalePrices(user);
}

export interface AuthGuardOptions {
  readonly allowWhenSuspended?: boolean;
}

export async function requireRole(
  allowedRoles: readonly Role[],
  options?: AuthGuardOptions
): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();

  if (!user) {
    throw new AuthError(
      "UNAUTHENTICATED",
      "Debes iniciar sesión para realizar esta operación."
    );
  }

  if (user.role !== Role.SUPERADMIN && !allowedRoles.includes(user.role)) {
    throw new AuthError(
      "FORBIDDEN",
      "No tienes permisos suficientes para realizar esta operación."
    );
  }

  if (!options?.allowWhenSuspended) {
    await assertWritableContract(user);
  }

  return user;
}

export async function requirePermission(
  requiredAnyPermissions: readonly AppPermission[],
  options?: AuthGuardOptions
): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();

  if (!user) {
    throw new AuthError(
      "UNAUTHENTICATED",
      "Debes iniciar sesión para realizar esta operación."
    );
  }

  if (!subjectHasAnyPermission(user, requiredAnyPermissions)) {
    throw new AuthError(
      "FORBIDDEN",
      "No tienes permisos asignados para ejecutar esta operación."
    );
  }

  if (!options?.allowWhenSuspended) {
    await assertWritableContract(user);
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
