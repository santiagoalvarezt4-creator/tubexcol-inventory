import { NextResponse, type NextRequest } from "next/server";
import { WorldOfficeSyncStatus } from "@/generated/prisma/enums";
import {
  enrichWorldOfficePayloadForDelivery,
  verifyWorldOfficeSyncToken,
} from "@/lib/integrations/world-office";
import { prisma } from "@/lib/prisma";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const tokenCheck = verifyWorldOfficeSyncToken(
    request.headers.get("x-wo-sync-token")
  );
  if (!tokenCheck.ok) {
    return NextResponse.json(
      { ok: false, error: tokenCheck.error },
      { status: tokenCheck.status, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const pendingRecords = await prisma.worldOfficeSyncRecord.findMany({
      where: { status: WorldOfficeSyncStatus.PENDIENTE },
      select: {
        id: true,
        documentType: true,
        referenceCode: true,
        payload: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    return NextResponse.json(
      {
        ok: true,
        count: pendingRecords.length,
        records: pendingRecords.map((record) => ({
          id: record.id,
          documentType: record.documentType,
          referenceCode: record.referenceCode,
          payload: enrichWorldOfficePayloadForDelivery(
            record.documentType,
            record.referenceCode,
            record.payload,
            record.createdAt
          ),
          status: record.status,
          createdAt: record.createdAt.toISOString(),
        })),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error(
      "Error en GET /api/integrations/world-office/pending:",
      error
    );
    return NextResponse.json(
      {
        ok: false,
        error: "Error interno consultando la cola de World Office.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
