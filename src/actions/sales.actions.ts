"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  LotStatus,
  MovementType,
  Prisma,
  Role,
  SaleOrderStatus,
  ThirdPartyType,
  UnitType,
} from "../generated/prisma/client";
import { canRoleViewSalePrices } from "../lib/auth/roles";
import { AuthError, requireRole } from "../lib/auth/session";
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

function getColombiaYear(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
  }).format(new Date());
}

function parseCommitmentDate(raw?: string): Date | null {
  if (!raw) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T17:00:00-05:00`);
  }
  return new Date(raw);
}

function appendNote(existing: string | null, addition: string): string {
  const cleanAdd = addition.trim();
  if (!cleanAdd) {
    return existing ?? "";
  }
  if (!existing || existing.trim().length === 0) {
    return cleanAdd;
  }
  return `${existing.trim()} | ${cleanAdd}`;
}

async function generateNextSaleCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const year = getColombiaYear();
  const prefix = `VTA-${year}-`;

  const latest = await tx.saleOrder.findFirst({
    where: { saleCode: { startsWith: prefix } },
    select: { saleCode: true },
    orderBy: { saleCode: "desc" },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.saleCode.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

async function resolveLocationId(
  tx: Prisma.TransactionClient,
  preferredName: string
): Promise<string> {
  const preferred = await tx.location.findFirst({
    where: { name: preferredName },
    select: { id: true },
  });
  if (preferred) {
    return preferred.id;
  }
  const fallback = await tx.location.findFirst({
    select: { id: true },
    orderBy: { name: "asc" },
  });
  if (!fallback) {
    throw new SalesDomainError("No existe ninguna ubicación configurada.");
  }
  return fallback.id;
}

export interface CreateSaleResultData {
  readonly id: string;
  readonly saleCode: string;
  readonly status: SaleOrderStatus;
}

export async function createSaleOrderAction(
  rawInput: unknown
): Promise<CommercialActionResult<CreateSaleResultData>> {
  try {
    const sessionUser = await requireRole([
      Role.ADMIN,
      Role.VENTAS,
      Role.LOGISTICA,
    ]);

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
    const allowPrices = canRoleViewSalePrices(sessionUser.role);

    const client = await prisma.thirdParty.findUnique({
      where: { id: input.clientId },
      select: { id: true, name: true, type: true },
    });

    if (!client || client.type !== ThirdPartyType.CLIENTE) {
      return {
        ok: false,
        error: "El tercero seleccionado debe ser un cliente registrado.",
        fieldErrors: { clientId: ["Selecciona un cliente válido."] },
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      const sortedItemIds = Array.from(
        new Set(input.items.map((line) => line.itemId))
      ).sort();

      const lockedItemsMap = new Map<
        string,
        {
          id: string;
          sku: string;
          name: string;
          unitType: UnitType;
          currentStock: Prisma.Decimal;
          reservedStock: Prisma.Decimal;
        }
      >();

      for (const itemId of sortedItemIds) {
        const rows = await tx.$queryRaw<unknown[]>`
          SELECT id, sku, name, unit_type, current_stock, reserved_stock, active
          FROM items
          WHERE id = ${itemId}::uuid
          FOR UPDATE
        `;
        const row = rows[0];
        if (!row) {
          throw new SalesDomainError(
            "Uno de los productos seleccionados no existe."
          );
        }
        const locked = lockedItemRowSchema.parse(row);
        if (!locked.active) {
          throw new SalesDomainError(
            `El producto ${locked.sku} está inactivo y no puede venderse.`
          );
        }

        lockedItemsMap.set(locked.id, {
          id: locked.id,
          sku: locked.sku,
          name: locked.name,
          unitType: locked.unit_type,
          currentStock: new Prisma.Decimal(locked.current_stock.toString()),
          reservedStock: new Prisma.Decimal(locked.reserved_stock.toString()),
        });
      }

      for (const line of input.items) {
        const item = lockedItemsMap.get(line.itemId);
        if (!item) {
          throw new SalesDomainError(
            "Producto no encontrado en la transacción."
          );
        }
        if (!isValidQuantityForUnit(line.quantitySold, item.unitType)) {
          throw new SalesDomainError(
            `La cantidad vendida de ${item.sku} debe ser entera.`
          );
        }

        if (!input.pendingProduction) {
          const qty = new Prisma.Decimal(line.quantitySold);
          const available = item.currentStock.sub(item.reservedStock);
          if (available.comparedTo(qty) < 0) {
            throw new SalesDomainError(
              `Stock disponible insuficiente para ${item.sku} (${item.name}). Disponible libre: ${available.toFixed(3)}, solicitado: ${qty.toFixed(3)}.`
            );
          }
        }
      }

      const saleCode = await generateNextSaleCode(tx);
      const initialStatus = input.pendingProduction
        ? SaleOrderStatus.PENDIENTE_PRODUCCION
        : SaleOrderStatus.LISTO_ALMACEN;

      const saleOrder = await tx.saleOrder.create({
        data: {
          saleCode,
          clientId: client.id,
          status: initialStatus,
          commitmentDate: parseCommitmentDate(input.commitmentDate),
          createdById: sessionUser.userId,
          notes: input.notes ?? null,
        },
        select: { id: true, saleCode: true, status: true },
      });

      const dispatchLocationId = await resolveLocationId(tx, "Zona Despachos");

      for (const line of input.items) {
        const item = lockedItemsMap.get(line.itemId);
        if (!item) {
          continue;
        }
        const qty = new Prisma.Decimal(line.quantitySold);
        const unitPrice = allowPrices
          ? new Prisma.Decimal(line.unitPrice)
          : new Prisma.Decimal("0.00");

        await tx.saleOrderItem.create({
          data: {
            saleOrderId: saleOrder.id,
            itemId: item.id,
            quantitySold: qty,
            quantityReturned: new Prisma.Decimal("0.000"),
            unitPrice,
          },
        });

        if (!input.pendingProduction) {
          const previousStock = item.currentStock;
          const newStock = previousStock.sub(qty);
          item.currentStock = newStock;

          await tx.item.update({
            where: { id: item.id },
            data: { currentStock: newStock },
          });

          await tx.inventoryMovement.create({
            data: {
              itemId: item.id,
              userId: sessionUser.userId,
              locationId: dispatchLocationId,
              thirdPartyId: client.id,
              saleOrderId: saleOrder.id,
              type: MovementType.VENTA_SALIDA,
              quantity: qty,
              previousStock,
              newStock,
              referenceDoc: saleOrder.saleCode,
              notes: `Alistamiento de venta ${saleOrder.saleCode} para ${client.name}.`,
            },
          });
        }
      }

      return saleOrder;
    });

    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message:
        result.status === SaleOrderStatus.PENDIENTE_PRODUCCION
          ? `Pedido ${result.saleCode} creado como Pendiente de Producción (sin descuento de stock aún).`
          : `Venta ${result.saleCode} registrada y stock descontado (Listo en Almacén).`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof SalesDomainError) {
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
    const sessionUser = await requireRole([
      Role.ADMIN,
      Role.LOGISTICA,
      Role.BODEGUERO,
    ]);

    const parsed = advanceSaleStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: "Datos inválidos para actualizar el envío." };
    }

    const input = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sale_code, client_id, status, notes
        FROM sale_orders
        WHERE id = ${input.saleOrderId}::uuid
        FOR UPDATE
      `;

      const firstOrder = orderRows[0];
      if (!firstOrder) {
        throw new SalesDomainError("La orden de venta no existe.");
      }
      const order = lockedSaleOrderRowSchema.parse(firstOrder);

      const allowed = ALLOWED_SALE_TRANSITIONS[order.status];
      if (!allowed.includes(input.nextStatus)) {
        throw new SalesDomainError(
          `No se puede pasar la venta ${order.sale_code} de ${order.status} a ${input.nextStatus}.`
        );
      }

      // Si viene de PENDIENTE_PRODUCCION -> LISTO_ALMACEN, descontar stock disponible ahora
      if (
        order.status === SaleOrderStatus.PENDIENTE_PRODUCCION &&
        input.nextStatus === SaleOrderStatus.LISTO_ALMACEN
      ) {
        const orderLines = await tx.saleOrderItem.findMany({
          where: { saleOrderId: order.id },
          select: { itemId: true, quantitySold: true },
        });

        const dispatchLocationId = await resolveLocationId(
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

          if (available.comparedTo(line.quantitySold) < 0) {
            throw new SalesDomainError(
              `Aún no hay stock disponible suficiente de ${locked.sku} para alistar ${order.sale_code}. Disponible: ${available.toFixed(3)}, requerido: ${line.quantitySold.toFixed(3)}.`
            );
          }

          const newStock = currentStock.sub(line.quantitySold);
          await tx.item.update({
            where: { id: locked.id },
            data: { currentStock: newStock },
          });

          await tx.inventoryMovement.create({
            data: {
              itemId: locked.id,
              userId: sessionUser.userId,
              locationId: dispatchLocationId,
              thirdPartyId: order.client_id,
              saleOrderId: order.id,
              type: MovementType.VENTA_SALIDA,
              quantity: line.quantitySold,
              previousStock: currentStock,
              newStock,
              referenceDoc: order.sale_code,
              notes: `Alistamiento desde producción para despacho de ${order.sale_code} por ${sessionUser.name}.`,
            },
          });
        }
      }

      return tx.saleOrder.update({
        where: { id: order.id },
        data: {
          status: input.nextStatus,
          notes: appendNote(
            order.notes,
            `Estado ${input.nextStatus} registrado por ${sessionUser.name}`
          ),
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
      message: `Venta ${updated.saleCode} actualizada a ${updated.status}.`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof SalesDomainError) {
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
    const sessionUser = await requireRole([
      Role.ADMIN,
      Role.LOGISTICA,
      Role.BODEGUERO,
    ]);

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

      // Toda devolución genera un lote nuevo trazable (AGENTS.md §4.3 y §4.6)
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
      // Si el tubo llega conforme, suma al stock disponible; si viene dañado, queda aislado en lote DEFECTUOSO_REPROCESO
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
          notes: appendNote(
            order.notes,
            `Devolución ${returnQty.toFixed(3)} ${lockedItem.sku} (${input.isDefective ? "Defectuoso" : "Conforme"}): ${input.notes}`
          ),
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
