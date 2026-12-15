import { NextResponse, type NextRequest } from "next/server";
import { WorldOfficeSyncStatus } from "@/generated/prisma/enums";
import { verifyWorldOfficeSyncToken } from "@/lib/integrations/world-office";
import { prisma } from "@/lib/prisma";
import { worldOfficeAckSchema } from "@/validations/world-office.schema";

const MAX_ACK_PAYLOAD_BYTES = 16 * 1024; // 16 KB máximo por ACK

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const tokenCheck = verifyWorldOfficeSyncToken(
    request.headers.get("x-wo-sync-token")
  );
  if (!tokenCheck.ok) {
    return NextResponse.json(
      { ok: false, error: tokenCheck.error },
      { status: tokenCheck.status, headers: NO_STORE_HEADERS }
    );
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { ok: false, error: "Content-Type debe ser application/json." },
      { status: 415, headers: NO_STORE_HEADERS }
    );
  }

  const declaredLength = Number.parseInt(
    request.headers.get("content-length") ?? "",
    10
  );
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > MAX_ACK_PAYLOAD_BYTES
  ) {
    return NextResponse.json(
      { ok: false, error: "El tamaño del payload excede el límite permitido." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: "No fue posible leer el cuerpo de la solicitud." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_ACK_PAYLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: "El tamaño del payload excede el límite permitido." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Cuerpo JSON inválido." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = worldOfficeAckSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Estructura de confirmación ACK inválida.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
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
        { status: 404, headers: NO_STORE_HEADERS }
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

    return NextResponse.json(
      {
        ok: true,
        record: {
          id: updated.id,
          referenceCode: updated.referenceCode,
          status: updated.status,
          externalDocNumber: updated.externalDocNumber,
          errorMessage: updated.errorMessage,
          syncedAt: updated.syncedAt ? updated.syncedAt.toISOString() : null,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error("Error en POST /api/integrations/world-office/ack:", error);
    return NextResponse.json(
      { ok: false, error: "Error interno actualizando estado World Office." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
