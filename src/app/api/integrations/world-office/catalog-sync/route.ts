import { NextResponse, type NextRequest } from "next/server";
import { verifyWorldOfficeSyncToken } from "@/lib/integrations/world-office";
import { upsertWorldOfficeCatalogBatch } from "@/lib/integrations/world-office-catalog";
import { worldOfficeCatalogSyncSchema } from "@/validations/catalog-import.schema";

const MAX_CATALOG_SYNC_PAYLOAD_BYTES = 256 * 1024; // 256 KB máximo por lote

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
    declaredLength > MAX_CATALOG_SYNC_PAYLOAD_BYTES
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "El tamaño del payload excede el límite máximo de 256 KB.",
      },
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

  if (Buffer.byteLength(rawText, "utf8") > MAX_CATALOG_SYNC_PAYLOAD_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: "El tamaño del payload excede el límite máximo de 256 KB.",
      },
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

  const parsed = worldOfficeCatalogSyncSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Estructura del lote de catálogo inválida.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const summary = await upsertWorldOfficeCatalogBatch(parsed.data, {
      allowCostUpdate: true,
    });

    return NextResponse.json(
      {
        ok: true,
        summary,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error(
      "Error en POST /api/integrations/world-office/catalog-sync:",
      error
    );
    return NextResponse.json(
      {
        ok: false,
        error: "Error interno homologando el catálogo de World Office.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
