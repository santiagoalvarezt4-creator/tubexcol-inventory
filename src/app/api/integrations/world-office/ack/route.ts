import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { WorldOfficeSyncStatus } from "@/generated/prisma/enums";
import { verifyWorldOfficeSyncToken } from "@/lib/integrations/world-office";
import { prisma } from "@/lib/prisma";
import { worldOfficeAckSchema } from "@/validations/world-office.schema";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const tokenCheck = verifyWorldOfficeSyncToken(
    request.headers.get("x-wo-sync-token")
  );
  if (!tokenCheck.ok) {
    return NextResponse.json(
      { ok: false, error: tokenCheck.error },
      { status: tokenCheck.status }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Cuerpo JSON inválido." },
      { status: 400 }
    );
  }

  const parsed = worldOfficeAckSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Datos ACK inválidos.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;

  try {
    const existing = await prisma.worldOfficeSyncRecord.findUnique({
      where: { id: input.id },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Registro de sincronización no encontrado." },
        { status: 404 }
      );
    }

    const isSynced = input.status === WorldOfficeSyncStatus.SINCRONIZADO;

    const updated = await prisma.worldOfficeSyncRecord.update({
      where: { id: input.id },
      data: {
        status: input.status,
        externalDocNumber: isSynced ? (input.externalDocNumber ?? null) : null,
        errorMessage: isSynced
          ? null
          : (input.errorMessage ?? "Error reportado por el agente local."),
        syncedAt: isSynced ? new Date() : null,
      },
      select: {
        id: true,
        referenceCode: true,
        status: true,
        externalDocNumber: true,
        errorMessage: true,
        syncedAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      record: {
        id: updated.id,
        referenceCode: updated.referenceCode,
        status: updated.status,
        externalDocNumber: updated.externalDocNumber,
        errorMessage: updated.errorMessage,
        syncedAt: updated.syncedAt ? updated.syncedAt.toISOString() : null,
      },
    });
  } catch (error: unknown) {
    console.error("Error en POST /api/integrations/world-office/ack:", error);
    return NextResponse.json(
      { ok: false, error: "Error interno actualizando estado World Office." },
      { status: 500 }
    );
  }
}
