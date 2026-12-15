"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  LotStatus,
  MovementType,
  Prisma,
  SaleOrderStatus,
  ThirdPartyType,
  UnitType,
  WorldOfficeDocType,
} from "../generated/prisma/client";
import {
  AuthError,
  canUserViewSalePrices,
  requirePermission,
} from "../lib/auth/session";
import {
  appendSaleNote,
  deductFromWarehouseLotsFifoInTx,
  executeCreateSaleOrderInTx,
  resolveSaleLocationIdInTx,
  SaleOrderTxError,
} from "../lib/commercial/sale-order-tx";
import {
  enqueueWorldOfficeSyncRecord,
  getWorldOfficeConfig,
  normalizeWorldOfficeThirdPartyId,
} from "../lib/integrations/world-office";
import { prisma } from "../lib/prisma";
import {
  advanceSaleStatusSchema,
  createSaleOrderSchema,
  registerSaleReturnSchema,
} from "../validations/commercial.schema";
import { isValidQuantityForUnit } from "../validations/raw-material.schema";
import type { CommercialActionResult } from "./reservation.actions";

class SalesDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "SalesDomainError";
  }
}

const decimalValueSchema = z.union([z.string(), z.instanceof(Prisma.Decimal)]);

const lockedItemRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  unit_type: z.enum(UnitType),
  current_stock: decimalValueSchema,
  reserved_stock: decimalValueSchema,
  active: z.boolean(),
});

const lockedSaleOrderRowSchema = z.object({
  id: z.uuid(),
  sale_code: z.string(),
  client_id: z.uuid(),
  status: z.enum(SaleOrderStatus),
  notes: z.string().nullable(),
});

const lockedSaleOrderItemRowSchema = z.object({
  id: z.uuid(),
  sale_order_id: z.uuid(),
  item_id: z.uuid(),
  quantity_sold: decimalValueSchema,
  quantity_returned: decimalValueSchema,
});

function parseCommitmentDate(raw?: string): Date | null {
  if (!raw) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T17:00:00-05:00`);
  }
  return new Date(raw);
}

export interface CreateSaleResultData {
  readonly id: string;
  readonly saleCode: string;
  readonly status: SaleOrderStatus;
  readonly createdProductionOrders: readonly string[];
}

export async function createSaleOrderAction(
  rawInput: unknown
): Promise<CommercialActionResult<CreateSaleResultData>> {
  try {
    const sessionUser = await requirePermission(["VENTAS_CREAR"]);

    const parsed = createSaleOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      const flattened = z.flattenError(parsed.error);
      const firstLineError = flattened.fieldErrors.items?.[0];
      return {
        ok: false,
        error:
          firstLineError ?? "Revisa los datos de la venta antes de registrar.",
        fieldErrors: flattened.fieldErrors,
      };
    }

    const input = parsed.data;
    const allowPrices = canUserViewSalePrices(sessionUser);

    const client = await prisma.thirdParty.findUnique({
      where: { id: input.clientId },
      select: { id: true, name: true, documentNit: true, type: true },
    });

    if (!client || client.type !== ThirdPartyType.CLIENTE) {
      return {
        ok: false,
        error: "El tercero seleccionado debe ser un cliente registrado.",
        fieldErrors: { clientId: ["Selecciona un cliente válido."] },
      };
    }

    const commitmentDate = parseCommitmentDate(input.commitmentDate);

    const result = await prisma.$transaction((tx) =>
      executeCreateSaleOrderInTx(tx, {
        client: {
          id: client.id,
          name: client.name,
          documentNit: client.documentNit,
        },
        userId: sessionUser.userId,
        allowPrices,
        pendingProduction: input.pendingProduction,
        commitmentDate,
        notes: input.notes ?? null,
        items: input.items,
      })
    );

    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    const opSummary =
      result.createdProductionOrders.length > 0
        ? ` (${result.createdProductionOrders.join(", ")})`
        : "";

    return {
      ok: true,
      message:
        result.status === SaleOrderStatus.PENDIENTE_PRODUCCION
          ? `Venta ${result.saleCode} registrada: disponible tomado de bodega y faltante enviado a producción${opSummary}`
          : `Venta ${result.saleCode} registrada y lotes descontados en almacén.`,
      data: result,
    };
  } catch (error: unknown) {
    if (
      error instanceof AuthError ||
      error instanceof SalesDomainError ||
      error instanceof SaleOrderTxError
    ) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createSaleOrderAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar la orden de venta.",
    };
  }
}

export interface AdvanceSaleResultData {
  readonly id: string;
  readonly saleCode: string;
  readonly status: SaleOrderStatus;
}

const ALLOWED_SALE_TRANSITIONS: Readonly<
  Record<SaleOrderStatus, readonly SaleOrderStatus[]>
> = {
  [SaleOrderStatus.PENDIENTE_PRODUCCION]: [SaleOrderStatus.LISTO_ALMACEN],
  [SaleOrderStatus.LISTO_ALMACEN]: [
    SaleOrderStatus.EN_TRANSPORTE,
    SaleOrderStatus.ENTREGADO,
  ],
  [SaleOrderStatus.EN_TRANSPORTE]: [SaleOrderStatus.ENTREGADO],
  [SaleOrderStatus.ENTREGADO]: [],
  [SaleOrderStatus.DEVOLUCION_PARCIAL]: [],
  [SaleOrderStatus.DEVOLUCION_TOTAL]: [],
};

export async function advanceSaleStatusAction(
  rawInput: unknown
): Promise<CommercialActionResult<AdvanceSaleResultData>> {
  try {
    const sessionUser = await requirePermission(["VENTAS_DESPACHAR"]);

    const parsed = advanceSaleStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: "Datos inválidos para actualizar el envío." };
    }

    const input = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const zero = new Prisma.Decimal(0);
      const orderRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sale_code, client_id, status, notes
        FROM sale_orders
        WHERE id = ${input.saleOrderId}::uuid
        FOR UPDATE
      `;
      const firstRow = orderRows[0];
      if (!firstRow) {
        throw new SalesDomainError("La orden de venta no existe.");
      }
      const order = lockedSaleOrderRowSchema.parse(firstRow);

      const allowed = ALLOWED_SALE_TRANSITIONS[order.status];
      if (!allowed.includes(input.nextStatus)) {
        throw new SalesDomainError(
          `Transición no permitida para ${order.sale_code}: de ${order.status} a ${input.nextStatus}.`
        );
      }

      if (
        order.status === SaleOrderStatus.PENDIENTE_PRODUCCION &&
        input.nextStatus === SaleOrderStatus.LISTO_ALMACEN
      ) {
        const [orderLines, existingSaleMovements] = await Promise.all([
          tx.saleOrderItem.findMany({
            where: { saleOrderId: order.id },
            select: { itemId: true, quantitySold: true },
          }),
          tx.inventoryMovement.findMany({
            where: {
              saleOrderId: order.id,
              type: MovementType.VENTA_SALIDA,
            },
            select: { itemId: true, quantity: true },
          }),
        ]);

        const alreadyTakenByItem = new Map<string, Prisma.Decimal>();
        for (const mov of existingSaleMovements) {
          const prev = alreadyTakenByItem.get(mov.itemId) ?? zero;
          alreadyTakenByItem.set(mov.itemId, prev.add(mov.quantity));
        }

        const dispatchLocationId = await resolveSaleLocationIdInTx(
          tx,
          "Zona Despachos"
        );
        const sortedIds = Array.from(
          new Set(orderLines.map((l) => l.itemId))
        ).sort();

        for (const itemId of sortedIds) {
          const line = orderLines.find((l) => l.itemId === itemId);
          if (!line) {
            continue;
          }

          const alreadyTaken = alreadyTakenByItem.get(itemId) ?? zero;
          const pendingToDeduct = line.quantitySold.sub(alreadyTaken);
          if (pendingToDeduct.comparedTo(zero) <= 0) {
            continue;
          }

          const itemRows = await tx.$queryRaw<unknown[]>`
            SELECT id, sku, name, unit_type, current_stock, reserved_stock, active
            FROM items
            WHERE id = ${itemId}::uuid
            FOR UPDATE
          `;
          const locked = lockedItemRowSchema.parse(itemRows[0]);
          const currentStock = new Prisma.Decimal(
            locked.current_stock.toString()
          );
          const reservedStock = new Prisma.Decimal(
            locked.reserved_stock.toString()
          );
          const available = currentStock.sub(reservedStock);

          if (available.comparedTo(pendingToDeduct) < 0) {
            throw new SalesDomainError(
              `Aún faltan unidades de ${locked.sku} para completar ${order.sale_code}. Disponible libre: ${available.toFixed(3)}, faltante por alistar: ${pendingToDeduct.toFixed(3)}.`
            );
          }

          await deductFromWarehouseLotsFifoInTx(tx, {
            itemId: locked.id,
            initialPhysicalStock: currentStock,
            quantityToTake: pendingToDeduct,
            fallbackLocationId: dispatchLocationId,
            userId: sessionUser.userId,
            clientId: order.client_id,
            saleOrderId: order.id,
            saleCode: order.sale_code,
            noteDetail: `Alistamiento de saldo pendiente en ${order.sale_code}`,
          });
        }
      }

      const nextNote = appendSaleNote(
        order.notes,
        `Estado ${input.nextStatus} actualizado por ${sessionUser.name}`
      );

      return tx.saleOrder.update({
        where: { id: order.id },
        data: {
          status: input.nextStatus,
          notes: nextNote,
        },
        select: { id: true, saleCode: true, status: true },
      });
    });

    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Pedido ${updated.saleCode} actualizado a ${updated.status}.`,
      data: updated,
    };
  } catch (error: unknown) {
    if (
      error instanceof AuthError ||
      error instanceof SalesDomainError ||
      error instanceof SaleOrderTxError
    ) {
      return { ok: false, error: error.message };
    }

    console.error("Error en advanceSaleStatusAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar el estado de la venta.",
    };
  }
}

export interface RegisterReturnResultData {
  readonly saleOrderId: string;
  readonly saleCode: string;
  readonly saleStatus: SaleOrderStatus;
  readonly returnLotBarcode: string;
}

export async function registerSaleReturnAction(
  rawInput: unknown
): Promise<CommercialActionResult<RegisterReturnResultData>> {
  try {
    const sessionUser = await requirePermission(["VENTAS_CREAR"]);

    const parsed = registerSaleReturnSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la devolución antes de confirmar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const returnQty = new Prisma.Decimal(input.quantityReturned);

    const result = await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sale_code, client_id, status, notes
        FROM sale_orders
        WHERE id = ${input.saleOrderId}::uuid
        FOR UPDATE
      `;
      const firstOrder = orderRows[0];
      if (!firstOrder) {
        throw new SalesDomainError("La venta seleccionada no existe.");
      }
      const order = lockedSaleOrderRowSchema.parse(firstOrder);

      if (
        order.status === SaleOrderStatus.PENDIENTE_PRODUCCION ||
        order.status === SaleOrderStatus.DEVOLUCION_TOTAL
      ) {
        throw new SalesDomainError(
          `La venta ${order.sale_code} en estado ${order.status} no admite nuevas devoluciones.`
        );
      }

      const lineRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sale_order_id, item_id, quantity_sold, quantity_returned
        FROM sale_order_items
        WHERE id = ${input.saleOrderItemId}::uuid
        FOR UPDATE
      `;
      const firstLine = lineRows[0];
      if (!firstLine) {
        throw new SalesDomainError("La línea de producto no existe.");
      }
      const line = lockedSaleOrderItemRowSchema.parse(firstLine);

      if (line.sale_order_id !== order.id) {
        throw new SalesDomainError(
          "La línea seleccionada no pertenece a esta orden de venta."
        );
      }

      const itemRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, name, unit_type, current_stock, reserved_stock, active
        FROM items
        WHERE id = ${line.item_id}::uuid
        FOR UPDATE
      `;
      const lockedItem = lockedItemRowSchema.parse(itemRows[0]);

      if (
        !isValidQuantityForUnit(input.quantityReturned, lockedItem.unit_type)
      ) {
        throw new SalesDomainError(
          `La cantidad a devolver de ${lockedItem.sku} debe ser entera.`
        );
      }

      const sold = new Prisma.Decimal(line.quantity_sold.toString());
      const alreadyReturned = new Prisma.Decimal(
        line.quantity_returned.toString()
      );
      const remainingReturnable = sold.sub(alreadyReturned);

      if (returnQty.comparedTo(remainingReturnable) > 0) {
        throw new SalesDomainError(
          `No puedes devolver más de lo vendido para ${lockedItem.sku}. Máximo retornable: ${remainingReturnable.toFixed(3)}.`
        );
      }

      const location = await tx.location.findUnique({
        where: { id: input.locationId },
        select: { id: true, name: true },
      });
      if (!location) {
        throw new SalesDomainError(
          "La bodega destino de devolución no existe."
        );
      }

      const newReturnedTotal = alreadyReturned.add(returnQty);
      await tx.saleOrderItem.update({
        where: { id: line.id },
        data: { quantityReturned: newReturnedTotal },
      });

      const allLines = await tx.saleOrderItem.findMany({
        where: { saleOrderId: order.id },
        select: { quantitySold: true, quantityReturned: true },
      });

      const isTotalReturn = allLines.every(
        (l) => l.quantityReturned.comparedTo(l.quantitySold) >= 0
      );
      const nextSaleStatus = isTotalReturn
        ? SaleOrderStatus.DEVOLUCION_TOTAL
        : SaleOrderStatus.DEVOLUCION_PARCIAL;

      const baseLotCode = `LOT-DEV-${order.sale_code}-${Date.now().toString().slice(-4)}`;
      const lotStatus = input.isDefective
        ? LotStatus.DEFECTUOSO_REPROCESO
        : LotStatus.EN_ALMACEN;

      const returnLot = await tx.inventoryLot.create({
        data: {
          lotBarcode: baseLotCode,
          itemId: lockedItem.id,
          locationId: location.id,
          quantity: returnQty,
          status: lotStatus,
        },
        select: { id: true, lotBarcode: true },
      });

      const previousStock = new Prisma.Decimal(
        lockedItem.current_stock.toString()
      );
      const newStock = input.isDefective
        ? previousStock
        : previousStock.add(returnQty);

      if (!input.isDefective) {
        await tx.item.update({
          where: { id: lockedItem.id },
          data: { currentStock: newStock },
        });
      }

      await tx.inventoryMovement.create({
        data: {
          itemId: lockedItem.id,
          userId: sessionUser.userId,
          locationId: location.id,
          thirdPartyId: order.client_id,
          lotId: returnLot.id,
          saleOrderId: order.id,
          type: MovementType.DEVOLUCION_CLIENTE,
          quantity: returnQty,
          previousStock,
          newStock,
          referenceDoc: order.sale_code,
          notes: `Devolución ${input.isDefective ? "DEFECTUOSA (Reproceso)" : "CONFORME (Almacén)"} · Lote ${returnLot.lotBarcode} · ${input.notes}`,
        },
      });

      await tx.saleOrder.update({
        where: { id: order.id },
        data: {
          status: nextSaleStatus,
          notes: appendSaleNote(
            order.notes,
            `Devolución ${returnQty.toFixed(3)} ${lockedItem.sku} (${input.isDefective ? "Defectuoso" : "Conforme"}): ${input.notes}`
          ),
        },
      });

      const clientInfo = await tx.thirdParty.findUnique({
        where: { id: order.client_id },
        select: { name: true, documentNit: true },
      });
      const woConfig = getWorldOfficeConfig();
      const normalizedClientNit = normalizeWorldOfficeThirdPartyId(
        clientInfo?.documentNit
      );

      await enqueueWorldOfficeSyncRecord(tx, {
        documentType: WorldOfficeDocType.DEVOLUCION,
        referenceCode: order.sale_code,
        payload: {
          documentType: WorldOfficeDocType.DEVOLUCION,
          saleCode: order.sale_code,
          docExterno: order.sale_code,
          terceroId: normalizedClientNit || null,
          clientNit: normalizedClientNit || null,
          clientName: clientInfo?.name ?? "Cliente",
          itemSku: lockedItem.sku,
          itemName: lockedItem.name,
          quantityReturned: returnQty.toFixed(3),
          isDefective: input.isDefective,
          bodega: woConfig.defaultWarehouse,
          lote: returnLot.lotBarcode,
          lotCode: returnLot.lotBarcode,
          returnLotBarcode: returnLot.lotBarcode,
          locationName: location.name,
          reason: input.notes,
        },
      });

      return {
        saleOrderId: order.id,
        saleCode: order.sale_code,
        saleStatus: nextSaleStatus,
        returnLotBarcode: returnLot.lotBarcode,
      };
    });

    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Devolución registrada en ${result.saleCode} · Lote ${result.returnLotBarcode} (${input.isDefective ? "Reproceso" : "Almacén"}).`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof SalesDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en registerSaleReturnAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar la devolución del cliente.",
    };
  }
}
