"use server";

import { compare } from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, deleteSession } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import { loginSchema } from "../validations/auth.schema";

export interface LoginActionState {
  error?: string;
  fieldErrors?: {
    email?: string[];
    password?: string[];
  };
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

  if (!user) {
    return {
      error: "Correo electrónico o contraseña incorrectos.",
    };
  }

  const isPasswordValid = await compare(password, user.passwordHash);
  if (!isPasswordValid) {
    return {
      error: "Correo electrónico o contraseña incorrectos.",
    };
  }

  if (!user.active) {
    return {
      error: "Tu usuario está inactivo. Contacta al administrador del sistema.",
    };
  }

  if (!user.isApproved) {
    return {
      error:
        "Tu cuenta está pendiente de aprobación y asignación de permisos por Gerencia.",
    };
  }

  await createSession({
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });

  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}
