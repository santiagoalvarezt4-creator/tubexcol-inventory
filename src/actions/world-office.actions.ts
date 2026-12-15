"use server";

import { revalidatePath } from "next/cache";
import { WorldOfficeSyncStatus } from "../generated/prisma/enums";
import { AuthError, requirePermission } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import { retryWorldOfficeSyncSchema } from "../validations/world-office.schema";

export type WorldOfficeActionResult<TData> =
  | { readonly ok: true; readonly message: string; readonly data: TData }
  | { readonly ok: false; readonly error: string };

export async function retryWorldOfficeSyncAction(rawInput: unknown): Promise<
  WorldOfficeActionResult<{
    readonly id: string;
    readonly referenceCode: string;
  }>
> {
  try {
    await requirePermission(["KARDEX_EXPORTAR_WO", "KARDEX_VER_COSTOS"]);

    const parsed = retryWorldOfficeSyncSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: "Registro de sincronización inválido." };
    }

    const existing = await prisma.worldOfficeSyncRecord.findUnique({
      where: { id: parsed.data.recordId },
      select: { id: true, referenceCode: true, status: true },
    });

    if (!existing) {
      return {
        ok: false,
        error: "El registro seleccionado no existe en la cola.",
      };
    }

    if (existing.status === WorldOfficeSyncStatus.SINCRONIZADO) {
      return {
        ok: false,
        error: `El documento ${existing.referenceCode} ya fue sincronizado en World Office.`,
      };
    }

    const updated = await prisma.worldOfficeSyncRecord.update({
      where: { id: existing.id },
      data: {
        status: WorldOfficeSyncStatus.PENDIENTE,
        errorMessage: null,
      },
      select: { id: true, referenceCode: true },
    });

    revalidatePath("/dashboard/kardex");

    return {
      ok: true,
      message: `${updated.referenceCode} reencolado en estado PENDIENTE para el agente local.`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en retryWorldOfficeSyncAction:", error);
    return {
      ok: false,
      error: "No fue posible reencolar el documento para World Office.",
    };
  }
}
