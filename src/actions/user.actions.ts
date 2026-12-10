"use server";

import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, Role } from "../generated/prisma/client";
import { AuthError, requireRole } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import {
  createUserSchema,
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
}

export async function createUserAction(
  rawInput: unknown
): Promise<AdminActionResult<CreatedUserData>> {
  try {
    await requireRole([Role.ADMIN]);

    const parsed = createUserSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del nuevo empleado antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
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

    const created = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
        active: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    revalidatePath("/dashboard/usuarios");

    return {
      ok: true,
      message: `Empleado "${created.name}" creado con rol ${created.role}.`,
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
    const sessionUser = await requireRole([Role.ADMIN]);

    const parsed = updateUserRoleOrStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Datos inválidos para actualizar el empleado.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    if (input.userId === sessionUser.userId) {
      if (!input.active) {
        return {
          ok: false,
          error:
            "No puedes suspender tu propia cuenta de administrador activa.",
        };
      }
      if (input.role !== Role.ADMIN) {
        return {
          ok: false,
          error: "No puedes quitarte a ti mismo el rol ADMIN.",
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

      const removingAdminPrivilege =
        target.role === Role.ADMIN &&
        target.active &&
        (input.role !== Role.ADMIN || !input.active);

      if (removingAdminPrivilege) {
        const remainingAdmins = await tx.user.count({
          where: {
            role: Role.ADMIN,
            active: true,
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
