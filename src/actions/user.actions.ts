"use server";

import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ContractStatus, Prisma, Role } from "../generated/prisma/client";
import {
  AuthError,
  getCurrentUser,
  requirePermission,
} from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import {
  createUserSchema,
  updateSystemContractSchema,
  updateUserPermissionsSchema,
  updateUserRoleOrStatusSchema,
} from "../validations/admin.schema";
import type { AdminActionResult } from "./catalog.actions";

const PASSWORD_SALT_ROUNDS = 12;

class UserAdminDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "UserAdminDomainError";
  }
}

export interface CreatedUserData {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
  readonly isApproved: boolean;
}

export async function createUserAction(
  rawInput: unknown
): Promise<AdminActionResult<CreatedUserData>> {
  try {
    const sessionUser = await requirePermission(["USUARIOS_GESTIONAR"]);

    const parsed = createUserSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del nuevo empleado antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    if (
      input.role === Role.SUPERADMIN &&
      sessionUser.role !== Role.SUPERADMIN
    ) {
      return {
        ok: false,
        error: "Solo un Superadmin puede crear cuentas con rol SUPERADMIN.",
      };
    }

    const existing = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });

    if (existing) {
      return {
        ok: false,
        error: `Ya existe un empleado registrado con el correo ${input.email}.`,
        fieldErrors: {
          email: ["Este correo ya está registrado."],
        },
      };
    }

    const passwordHash = await hash(input.password, PASSWORD_SALT_ROUNDS);

    // Todo usuario creado para planta/administración nace pendiente de aprobación
    // y sin permisos activos hasta que se apruebe su entrada y se marquen sus casillas
    // (salvo cuentas de soporte SUPERADMIN creadas por otro SUPERADMIN).
    const autoApproveSuperAdmin =
      input.role === Role.SUPERADMIN && sessionUser.role === Role.SUPERADMIN;

    const created = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
        active: true,
        isApproved: autoApproveSuperAdmin,
        customPermissions: autoApproveSuperAdmin ? Prisma.DbNull : [],
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isApproved: true,
      },
    });

    revalidatePath("/dashboard/usuarios");

    return {
      ok: true,
      message: created.isApproved
        ? `Cuenta Superadmin "${created.name}" creada y habilitada.`
        : `Empleado "${created.name}" registrado en espera de aprobación y asignación de permisos.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof UserAdminDomainError) {
      return { ok: false, error: error.message };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe un usuario con ese correo electrónico.",
      };
    }

    console.error("Error en createUserAction:", error);
    return {
      ok: false,
      error: "No fue posible crear el usuario.",
    };
  }
}

export interface UpdatedUserData {
  readonly id: string;
  readonly name: string;
  readonly role: Role;
  readonly active: boolean;
}

export async function updateUserAction(
  rawInput: unknown
): Promise<AdminActionResult<UpdatedUserData>> {
  try {
    const sessionUser = await requirePermission(["USUARIOS_GESTIONAR"]);

    const parsed = updateUserRoleOrStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Datos inválidos para actualizar el empleado.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    if (
      input.role === Role.SUPERADMIN &&
      sessionUser.role !== Role.SUPERADMIN
    ) {
      return {
        ok: false,
        error: "Solo un Superadmin puede asignar el rol SUPERADMIN.",
      };
    }

    if (input.userId === sessionUser.userId) {
      if (!input.active) {
        return {
          ok: false,
          error: "No puedes suspender tu propia cuenta activa.",
        };
      }
      if (input.role !== sessionUser.role) {
        return {
          ok: false,
          error: "No puedes cambiar tu propio rol en la sesión actual.",
        };
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: input.userId },
        select: { id: true, name: true, role: true, active: true },
      });

      if (!target) {
        throw new UserAdminDomainError("El empleado seleccionado no existe.");
      }

      if (
        target.role === Role.SUPERADMIN &&
        sessionUser.role !== Role.SUPERADMIN
      ) {
        throw new UserAdminDomainError(
          "Las cuentas de Soporte (SUPERADMIN) solo pueden ser modificadas por otro Superadmin."
        );
      }

      const removingAdminPrivilege =
        target.role === Role.ADMIN &&
        target.active &&
        (input.role !== Role.ADMIN || !input.active);

      if (removingAdminPrivilege) {
        const remainingAdmins = await tx.user.count({
          where: {
            role: { in: [Role.ADMIN, Role.SUPERADMIN] },
            active: true,
            isApproved: true,
            id: { not: target.id },
          },
        });
        if (remainingAdmins === 0) {
          throw new UserAdminDomainError(
            "Debe existir al menos un administrador activo en el sistema."
          );
        }
      }

      return tx.user.update({
        where: { id: target.id },
        data: {
          role: input.role,
          active: input.active,
        },
        select: {
          id: true,
          name: true,
          role: true,
          active: true,
        },
      });
    });

    revalidatePath("/dashboard/usuarios");

    return {
      ok: true,
      message: `Usuario "${updated.name}" actualizado (${updated.role} · ${updated.active ? "Activo" : "Inactivo"}).`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof UserAdminDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en updateUserAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar los permisos del empleado.",
    };
  }
}

export interface UpdatedPermissionsData {
  readonly id: string;
  readonly name: string;
  readonly isApproved: boolean;
  readonly permissionsCount: number;
}

export async function updateUserPermissionsAction(
  rawInput: unknown
): Promise<AdminActionResult<UpdatedPermissionsData>> {
  try {
    const sessionUser = await requirePermission(["USUARIOS_GESTIONAR"]);

    const parsed = updateUserPermissionsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa la selección de permisos antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const uniquePermissions = Array.from(new Set(input.permissions));

    if (input.userId === sessionUser.userId) {
      if (!input.isApproved) {
        return {
          ok: false,
          error: "No puedes revocar la aprobación de tu propia sesión.",
        };
      }
      if (
        !input.useRoleDefaults &&
        sessionUser.role !== Role.SUPERADMIN &&
        !uniquePermissions.includes("USUARIOS_GESTIONAR")
      ) {
        return {
          ok: false,
          error:
            "No puedes quitarte a ti mismo el permiso de gestión de usuarios.",
        };
      }
    }

    const target = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true, name: true, role: true },
    });

    if (!target) {
      return { ok: false, error: "El usuario seleccionado no existe." };
    }

    if (
      target.role === Role.SUPERADMIN &&
      sessionUser.role !== Role.SUPERADMIN
    ) {
      return {
        ok: false,
        error:
          "No tienes autorización para modificar permisos de una cuenta SUPERADMIN.",
      };
    }

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: {
        isApproved: target.role === Role.SUPERADMIN ? true : input.isApproved,
        customPermissions:
          target.role === Role.SUPERADMIN || input.useRoleDefaults
            ? Prisma.DbNull
            : uniquePermissions,
      },
      select: {
        id: true,
        name: true,
        isApproved: true,
      },
    });

    revalidatePath("/dashboard/usuarios");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: updated.isApproved
        ? `Acceso aprobado y permisos actualizados para "${updated.name}".`
        : `Permisos guardados para "${updated.name}" (acceso pendiente de aprobación).`,
      data: {
        id: updated.id,
        name: updated.name,
        isApproved: updated.isApproved,
        permissionsCount: uniquePermissions.length,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof UserAdminDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en updateUserPermissionsAction:", error);
    return {
      ok: false,
      error: "No fue posible guardar la matriz de permisos del usuario.",
    };
  }
}

export interface UpdatedContractData {
  readonly status: ContractStatus;
  readonly expiresAtIso: string | null;
  readonly message: string | null;
}

export async function updateSystemContractAction(
  rawInput: unknown
): Promise<AdminActionResult<UpdatedContractData>> {
  try {
    const sessionUser = await getCurrentUser();
    if (!sessionUser) {
      throw new AuthError(
        "UNAUTHENTICATED",
        "Debes iniciar sesión para realizar esta operación."
      );
    }

    if (sessionUser.role !== Role.SUPERADMIN) {
      throw new AuthError(
        "FORBIDDEN",
        "Solo el rol SUPERADMIN está autorizado para gestionar el estado de licencia y contrato."
      );
    }

    const parsed = updateSystemContractSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del contrato o licencia antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const resolvedExpiresAt = input.expiresAt
      ? new Date(`${input.expiresAt}T23:59:59-05:00`)
      : null;
    const resolvedMessage = input.message ?? null;

    const updated = await prisma.systemContract.upsert({
      where: { code: "MAIN" },
      update: {
        status: input.status,
        expiresAt: resolvedExpiresAt,
        message: resolvedMessage,
        updatedById: sessionUser.userId,
      },
      create: {
        code: "MAIN",
        status: input.status,
        expiresAt: resolvedExpiresAt,
        message: resolvedMessage,
        updatedById: sessionUser.userId,
      },
      select: {
        status: true,
        expiresAt: true,
        message: true,
      },
    });

    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/usuarios");

    return {
      ok: true,
      message: `Contrato actualizado a estado ${updated.status}.`,
      data: {
        status: updated.status,
        expiresAtIso: updated.expiresAt
          ? updated.expiresAt.toISOString()
          : null,
        message: updated.message,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en updateSystemContractAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar el estado de la licencia.",
    };
  }
}
