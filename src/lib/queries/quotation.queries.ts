import {
  Prisma,
  QuotationStatus,
  Role,
  UnitType,
} from "../../generated/prisma/client";
import {
  canSubjectViewSalePrices,
  type PermissionSubject,
} from "../auth/roles";
import { prisma } from "../prisma";

export interface QuotationLineBaseRow {
  readonly id: string;
  readonly itemId: string;
  readonly sku: string;
  readonly name: string;
  readonly unitType: UnitType;
  readonly diameter: string | null;
  readonly quantity: string;
}

export interface QuotationLineWithPriceRow extends QuotationLineBaseRow {
  readonly unitPriceCop: string;
  readonly lineTotalCop: string;
}

export interface QuotationBaseRow {
  readonly id: string;
  readonly quotationCode: string;
  readonly status: QuotationStatus;
  readonly validUntilIso: string | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly convertedSaleCode: string | null;
  readonly client: {
    readonly id: string;
    readonly name: string;
    readonly documentNit: string | null;
    readonly contactPhone: string | null;
  };
  readonly createdBy: {
    readonly id: string;
    readonly name: string;
  };
}

export interface QuotationWithPricesRow extends QuotationBaseRow {
  readonly items: readonly QuotationLineWithPriceRow[];
  readonly subtotalCop: string;
  readonly ivaCop: string;
  readonly totalWithIvaCop: string;
}

export interface QuotationWithoutPricesRow extends QuotationBaseRow {
  readonly items: readonly QuotationLineBaseRow[];
}

export type QuotationsData =
  | {
      readonly canViewPrices: true;
      readonly quotations: readonly QuotationWithPricesRow[];
    }
  | {
      readonly canViewPrices: false;
      readonly quotations: readonly QuotationWithoutPricesRow[];
    };

const IVA_RATE = new Prisma.Decimal("0.19");

export async function getQuotationsData(
  subjectOrRole: PermissionSubject | Role
): Promise<QuotationsData> {
  const subject: PermissionSubject =
    typeof subjectOrRole === "string" ? { role: subjectOrRole } : subjectOrRole;
  const canViewPrices = canSubjectViewSalePrices(subject);

  if (canViewPrices) {
    const rawQuotations = await prisma.quotation.findMany({
      select: {
        id: true,
        quotationCode: true,
        status: true,
        validUntil: true,
        notes: true,
        createdAt: true,
        convertedSaleOrder: { select: { saleCode: true } },
        client: {
          select: {
            id: true,
            name: true,
            documentNit: true,
            contactPhone: true,
          },
        },
        createdBy: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
            itemId: true,
            quantity: true,
            unitPrice: true,
            item: {
              select: {
                sku: true,
                name: true,
                unitType: true,
                diameter: true,
              },
            },
          },
          orderBy: { item: { name: "asc" } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const quotations: QuotationWithPricesRow[] = rawQuotations.map((q) => {
      let subtotal = new Prisma.Decimal("0.00");
      const items: QuotationLineWithPriceRow[] = q.items.map((line) => {
        const lineTotal = line.unitPrice.mul(line.quantity);
        subtotal = subtotal.add(lineTotal);
        return {
          id: line.id,
          itemId: line.itemId,
          sku: line.item.sku,
          name: line.item.name,
          unitType: line.item.unitType,
          diameter: line.item.diameter,
          quantity: line.quantity.toFixed(3),
          unitPriceCop: line.unitPrice.toFixed(2),
          lineTotalCop: lineTotal.toFixed(2),
        };
      });

      const iva = subtotal
        .mul(IVA_RATE)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const totalWithIva = subtotal.add(iva);

      return {
        id: q.id,
        quotationCode: q.quotationCode,
        status: q.status,
        validUntilIso: q.validUntil ? q.validUntil.toISOString() : null,
        notes: q.notes,
        createdAtIso: q.createdAt.toISOString(),
        convertedSaleCode: q.convertedSaleOrder?.saleCode ?? null,
        client: q.client,
        createdBy: q.createdBy,
        items,
        subtotalCop: subtotal.toFixed(2),
        ivaCop: iva.toFixed(2),
        totalWithIvaCop: totalWithIva.toFixed(2),
      };
    });

    return { canViewPrices: true, quotations };
  }

  const rawQuotations = await prisma.quotation.findMany({
    select: {
      id: true,
      quotationCode: true,
      status: true,
      validUntil: true,
      notes: true,
      createdAt: true,
      convertedSaleOrder: { select: { saleCode: true } },
      client: {
        select: {
          id: true,
          name: true,
          documentNit: true,
          contactPhone: true,
        },
      },
      createdBy: { select: { id: true, name: true } },
      items: {
        select: {
          id: true,
          itemId: true,
          quantity: true,
          item: {
            select: {
              sku: true,
              name: true,
              unitType: true,
              diameter: true,
            },
          },
        },
        orderBy: { item: { name: "asc" } },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const quotations: QuotationWithoutPricesRow[] = rawQuotations.map((q) => ({
    id: q.id,
    quotationCode: q.quotationCode,
    status: q.status,
    validUntilIso: q.validUntil ? q.validUntil.toISOString() : null,
    notes: q.notes,
    createdAtIso: q.createdAt.toISOString(),
    convertedSaleCode: q.convertedSaleOrder?.saleCode ?? null,
    client: q.client,
    createdBy: q.createdBy,
    items: q.items.map((line) => ({
      id: line.id,
      itemId: line.itemId,
      sku: line.item.sku,
      name: line.item.name,
      unitType: line.item.unitType,
      diameter: line.item.diameter,
      quantity: line.quantity.toFixed(3),
    })),
  }));

  return { canViewPrices: false, quotations };
}
