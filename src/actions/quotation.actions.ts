"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  Prisma,
  QuotationStatus,
  SaleOrderStatus,
  ThirdPartyType,
} from "../generated/prisma/client";
import {
  AuthError,
  canUserViewSalePrices,
  requirePermission,
} from "../lib/auth/session";
import {
  executeCreateSaleOrderInTx,
  SaleOrderTxError,
} from "../lib/commercial/sale-order-tx";
import { prisma } from "../lib/prisma";
import {
  convertQuotationToSaleSchema,
  createQuotationSchema,
  updateQuotationStatusSchema,
} from "../validations/quotation.schema";
import { isValidQuantityForUnit } from "../validations/raw-material.schema";
import type { CommercialActionResult } from "./reservation.actions";

class QuotationDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "QuotationDomainError";
  }
}

const lockedQuotationRowSchema = z.object({
  id: z.uuid(),
  quotation_code: z.string(),
  client_id: z.uuid(),
  status: z.enum(QuotationStatus),
  converted_sale_order_id: z.uuid().nullable(),
  notes: z.string().nullable(),
});

function getColombiaYear(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
  }).format(new Date());
}

function parseColombiaDateEnd(raw?: string): Date | null {
  if (!raw) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T17:00:00-05:00`);
  }
  return new Date(raw);
}

async function generateNextQuotationCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const year = getColombiaYear();
  const prefix = `COT-${year}-`;

  const latest = await tx.quotation.findFirst({
    where: { quotationCode: { startsWith: prefix } },
    select: { quotationCode: true },
    orderBy: { quotationCode: "desc" },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.quotationCode.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

export interface CreateQuotationResultData {
  readonly id: string;
  readonly quotationCode: string;
  readonly status: QuotationStatus;
}

export async function createQuotationAction(
  rawInput: unknown
): Promise<CommercialActionResult<CreateQuotationResultData>> {
  try {
    const sessionUser = await requirePermission(["VENTAS_CREAR"]);

    const parsed = createQuotationSchema.safeParse(rawInput);
    if (!parsed.success) {
      const flattened = z.flattenError(parsed.error);
      const firstLineError = flattened.fieldErrors.items?.[0];
      return {
        ok: false,
        error:
          firstLineError ??
          "Revisa los datos de la cotización antes de guardar.",
        fieldErrors: flattened.fieldErrors,
      };
    }

    const input = parsed.data;
    const allowPrices = canUserViewSalePrices(sessionUser);

    const [client, foundItems] = await Promise.all([
      prisma.thirdParty.findUnique({
        where: { id: input.clientId },
        select: { id: true, name: true, type: true },
      }),
      prisma.item.findMany({
        where: { id: { in: input.items.map((l) => l.itemId) } },
        select: { id: true, sku: true, unitType: true, active: true },
      }),
    ]);

    if (!client || client.type !== ThirdPartyType.CLIENTE) {
      return {
        ok: false,
        error: "Selecciona un cliente registrado válido.",
        fieldErrors: { clientId: ["Cliente inválido."] },
      };
    }

    const itemMap = new Map(foundItems.map((i) => [i.id, i]));
    for (const line of input.items) {
      const item = itemMap.get(line.itemId);
      if (!item || !item.active) {
        return {
          ok: false,
          error:
            "Uno de los productos seleccionados no existe o está inactivo.",
        };
      }
      if (!isValidQuantityForUnit(line.quantity, item.unitType)) {
        return {
          ok: false,
          error: `La cantidad de ${item.sku} debe ser entera para su unidad de medida.`,
        };
      }
    }

    const validUntil = parseColombiaDateEnd(input.validUntil);

    const created = await prisma.$transaction(async (tx) => {
      const quotationCode = await generateNextQuotationCode(tx);

      const quotation = await tx.quotation.create({
        data: {
          quotationCode,
          clientId: client.id,
          validUntil,
          status: input.status,
          notes: input.notes ?? null,
          createdById: sessionUser.userId,
        },
        select: { id: true, quotationCode: true, status: true },
      });

      await tx.quotationItem.createMany({
        data: input.items.map((line) => ({
          quotationId: quotation.id,
          itemId: line.itemId,
          quantity: new Prisma.Decimal(line.quantity),
          unitPrice: allowPrices
            ? new Prisma.Decimal(line.unitPrice)
            : new Prisma.Decimal("0.00"),
        })),
      });

      return quotation;
    });

    revalidatePath("/dashboard/ventas");

    return {
      ok: true,
      message: `Cotización ${created.quotationCode} registrada para ${client.name}.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof QuotationDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createQuotationAction:", error);
    return {
      ok: false,
      error: "No fue posible crear la cotización.",
    };
  }
}

export async function updateQuotationStatusAction(rawInput: unknown): Promise<
  CommercialActionResult<{
    readonly id: string;
    readonly quotationCode: string;
    readonly status: QuotationStatus;
  }>
> {
  try {
    await requirePermission(["VENTAS_CREAR"]);

    const parsed = updateQuotationStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Solicitud inválida para cambiar el estado de la cotización.",
      };
    }

    const input = parsed.data;

    const existing = await prisma.quotation.findUnique({
      where: { id: input.quotationId },
      select: { id: true, quotationCode: true, status: true },
    });

    if (!existing) {
      return { ok: false, error: "La cotización seleccionada no existe." };
    }

    if (existing.status === QuotationStatus.CONVERTIDA) {
      return {
        ok: false,
        error: `La cotización ${existing.quotationCode} ya fue convertida en venta y es inmutable.`,
      };
    }

    const updated = await prisma.quotation.update({
      where: { id: existing.id },
      data: { status: input.nextStatus },
      select: { id: true, quotationCode: true, status: true },
    });

    revalidatePath("/dashboard/ventas");

    return {
      ok: true,
      message: `Cotización ${updated.quotationCode} actualizada a ${updated.status}.`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof QuotationDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en updateQuotationStatusAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar el estado de la cotización.",
    };
  }
}

export interface ConvertQuotationResultData {
  readonly quotationId: string;
  readonly quotationCode: string;
  readonly saleOrderId: string;
  readonly saleCode: string;
  readonly saleStatus: SaleOrderStatus;
  readonly createdProductionOrders: readonly string[];
}

export async function convertQuotationToSaleAction(
  rawInput: unknown
): Promise<CommercialActionResult<ConvertQuotationResultData>> {
  try {
    const sessionUser = await requirePermission(["VENTAS_CREAR"]);

    const parsed = convertQuotationToSaleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Datos inválidos para convertir la cotización en venta.",
      };
    }

    const input = parsed.data;
    const allowPrices = canUserViewSalePrices(sessionUser);
    const commitmentDate = parseColombiaDateEnd(input.commitmentDate);

    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<unknown[]>`
        SELECT id, quotation_code, client_id, status, converted_sale_order_id, notes
        FROM quotations
        WHERE id = ${input.quotationId}::uuid
        FOR UPDATE
      `;
      const firstRow = rows[0];
      if (!firstRow) {
        throw new QuotationDomainError("La cotización seleccionada no existe.");
      }

      const quotation = lockedQuotationRowSchema.parse(firstRow);

      if (
        quotation.status === QuotationStatus.CONVERTIDA ||
        quotation.converted_sale_order_id !== null
      ) {
        throw new QuotationDomainError(
          `La cotización ${quotation.quotation_code} ya fue convertida en venta.`
        );
      }

      if (quotation.status !== QuotationStatus.APROBADA) {
        throw new QuotationDomainError(
          `Aprueba primero la cotización ${quotation.quotation_code} antes de convertirla en venta.`
        );
      }

      const [client, quotationLines] = await Promise.all([
        tx.thirdParty.findUnique({
          where: { id: quotation.client_id },
          select: { id: true, name: true, documentNit: true },
        }),
        tx.quotationItem.findMany({
          where: { quotationId: quotation.id },
          select: {
            itemId: true,
            quantity: true,
            unitPrice: true,
          },
        }),
      ]);

      if (!client) {
        throw new QuotationDomainError(
          "El cliente de la cotización no fue encontrado."
        );
      }

      if (quotationLines.length === 0) {
        throw new QuotationDomainError(
          "La cotización no contiene productos para convertir."
        );
      }

      const baseNote = input.notes
        ? `Originada en ${quotation.quotation_code} · ${input.notes}`
        : quotation.notes
          ? `Originada en ${quotation.quotation_code} · ${quotation.notes}`
          : `Originada en cotización ${quotation.quotation_code}`;

      const saleResult = await executeCreateSaleOrderInTx(tx, {
        client: {
          id: client.id,
          name: client.name,
          documentNit: client.documentNit,
        },
        userId: sessionUser.userId,
        allowPrices,
        pendingProduction: false,
        commitmentDate,
        notes: baseNote,
        sourceQuotationCode: quotation.quotation_code,
        items: quotationLines.map((line) => ({
          itemId: line.itemId,
          quantitySold: line.quantity.toFixed(3),
          unitPrice: line.unitPrice.toFixed(2),
        })),
      });

      await tx.quotation.update({
        where: { id: quotation.id },
        data: {
          status: QuotationStatus.CONVERTIDA,
          convertedSaleOrderId: saleResult.id,
        },
      });

      return {
        quotationId: quotation.id,
        quotationCode: quotation.quotation_code,
        saleOrderId: saleResult.id,
        saleCode: saleResult.saleCode,
        saleStatus: saleResult.status,
        createdProductionOrders: saleResult.createdProductionOrders,
      };
    });

    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    const opNote =
      result.createdProductionOrders.length > 0
        ? ` · OP creadas: ${result.createdProductionOrders.join(", ")}`
        : "";

    return {
      ok: true,
      message: `${result.quotationCode} convertida en Venta ${result.saleCode}${opNote}.`,
      data: result,
    };
  } catch (error: unknown) {
    if (
      error instanceof AuthError ||
      error instanceof QuotationDomainError ||
      error instanceof SaleOrderTxError
    ) {
      return { ok: false, error: error.message };
    }

    console.error("Error en convertQuotationToSaleAction:", error);
    return {
      ok: false,
      error: "No fue posible convertir la cotización en orden de venta.",
    };
  }
}
