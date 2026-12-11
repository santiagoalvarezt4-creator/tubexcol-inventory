"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  LotStatus,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  Role,
  SaleOrderStatus,
  ThirdPartyType,
  UnitType,
} from "../generated/prisma/client";
import { canRoleViewSalePrices } from "../lib/auth/roles";
import { AuthError, requireRole } from "../lib/auth/session";
import { formatDecimalQuantity } from "../lib/format";
import { UNIT_TYPE_SHORT } from "../lib/inventory/constants";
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

const lockedLotFifoRowSchema = z.object({
  id: z.uuid(),
  lot_barcode: z.string(),
  location_id: z.uuid(),
  quantity: decimalValueSchema,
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

async function generateNextProductionOrderCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const year = getColombiaYear();
  const prefix = `OP-${year}-`;

  const latest = await tx.productionOrder.findFirst({
    where: { orderCode: { startsWith: prefix } },
    select: { orderCode: true },
    orderBy: { orderCode: "desc" },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.orderCode.slice(prefix.length);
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

interface DeductFifoParams {
  readonly itemId: string;
  readonly initialPhysicalStock: Prisma.Decimal;
  readonly quantityToTake: Prisma.Decimal;
  readonly fallbackLocationId: string;
  readonly userId: string;
  readonly clientId: string;
  readonly saleOrderId: string;
  readonly saleCode: string;
  readonly noteDetail: string;
}

/**
 * Descuenta `quantityToTake` primero de los lotes físicos `EN_ALMACEN` en orden FIFO
 * (del más antiguo al más reciente), registrando los movimientos `VENTA_SALIDA` en Kardex
 * y actualizando `Item.currentStock` atómicamente.
 */
async function deductFromWarehouseLotsFifo(
  tx: Prisma.TransactionClient,
  params: DeductFifoParams
): Promise<Prisma.Decimal> {
  const zero = new Prisma.Decimal(0);
  if (params.quantityToTake.comparedTo(zero) <= 0) {
    return params.initialPhysicalStock;
  }

  const rawLots = await tx.$queryRaw<unknown[]>`
    SELECT id, lot_barcode, location_id, quantity
    FROM inventory_lots
    WHERE item_id = ${params.itemId}::uuid
      AND status = 'EN_ALMACEN'::"LotStatus"
      AND quantity > 0
    ORDER BY created_at ASC, id ASC
    FOR UPDATE
  `;

  let remaining = params.quantityToTake;
  let runningStock = params.initialPhysicalStock;

  for (const rawLot of rawLots) {
    if (remaining.comparedTo(zero) <= 0) {
      break;
    }
    const lot = lockedLotFifoRowSchema.parse(rawLot);
    const lotQty = new Prisma.Decimal(lot.quantity.toString());
    if (lotQty.comparedTo(zero) <= 0) {
      continue;
    }

    const deductFromLot =
      lotQty.comparedTo(remaining) <= 0 ? lotQty : remaining;
    const nextLotQty = lotQty.sub(deductFromLot);
    const nextLotStatus =
      nextLotQty.comparedTo(zero) === 0
        ? LotStatus.DESPACHADO
        : LotStatus.EN_ALMACEN;

    await tx.inventoryLot.update({
      where: { id: lot.id },
      data: {
        quantity: nextLotQty,
        status: nextLotStatus,
      },
    });

    const nextRunningStock = runningStock.sub(deductFromLot);

    await tx.inventoryMovement.create({
      data: {
        itemId: params.itemId,
        userId: params.userId,
        locationId: lot.location_id,
        thirdPartyId: params.clientId,
        lotId: lot.id,
        saleOrderId: params.saleOrderId,
        type: MovementType.VENTA_SALIDA,
        quantity: deductFromLot,
        previousStock: runningStock,
        newStock: nextRunningStock,
        referenceDoc: params.saleCode,
        notes: `${params.noteDetail} · Lote FIFO ${lot.lot_barcode}.`,
      },
    });

    runningStock = nextRunningStock;
    remaining = remaining.sub(deductFromLot);
  }

  // Si existía saldo general disponible sin lote físico asignado, descuenta el remanente
  if (remaining.comparedTo(zero) > 0) {
    const nextRunningStock = runningStock.sub(remaining);

    await tx.inventoryMovement.create({
      data: {
        itemId: params.itemId,
        userId: params.userId,
        locationId: params.fallbackLocationId,
        thirdPartyId: params.clientId,
        saleOrderId: params.saleOrderId,
        type: MovementType.VENTA_SALIDA,
        quantity: remaining,
        previousStock: runningStock,
        newStock: nextRunningStock,
        referenceDoc: params.saleCode,
        notes: `${params.noteDetail}.`,
      },
    });

    runningStock = nextRunningStock;
  }

  await tx.item.update({
    where: { id: params.itemId },
    data: { currentStock: runningStock },
  });

  return runningStock;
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
    const sessionUser = await requireRole([Role.VENTAS]);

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
      const zero = new Prisma.Decimal(0);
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
            `El producto ${locked.sku} está descontinuado y no puede venderse.`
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

      const linePlans: {
        readonly item: {
          id: string;
          sku: string;
          name: string;
          unitType: UnitType;
          currentStock: Prisma.Decimal;
          reservedStock: Prisma.Decimal;
        };
        readonly requestedQty: Prisma.Decimal;
        readonly takenQty: Prisma.Decimal;
        readonly missingQty: Prisma.Decimal;
        readonly unitPrice: Prisma.Decimal;
      }[] = [];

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

        const requestedQty = new Prisma.Decimal(line.quantitySold);
        const rawAvailable = item.currentStock.sub(item.reservedStock);
        const availableQty =
          rawAvailable.comparedTo(zero) > 0 ? rawAvailable : zero;

        const takenQty = input.pendingProduction
          ? zero
          : requestedQty.comparedTo(availableQty) <= 0
            ? requestedQty
            : availableQty;
        const missingQty = requestedQty.sub(takenQty);

        const unitPrice = allowPrices
          ? new Prisma.Decimal(line.unitPrice)
          : new Prisma.Decimal("0.00");

        linePlans.push({
          item,
          requestedQty,
          takenQty,
          missingQty,
          unitPrice,
        });
      }

      const hasAnyMissing = linePlans.some(
        (plan) => plan.missingQty.comparedTo(zero) > 0
      );
      const initialStatus = hasAnyMissing
        ? SaleOrderStatus.PENDIENTE_PRODUCCION
        : SaleOrderStatus.LISTO_ALMACEN;

      const commitmentDate = parseCommitmentDate(input.commitmentDate);
      const saleCode = await generateNextSaleCode(tx);

      const saleOrder = await tx.saleOrder.create({
        data: {
          saleCode,
          clientId: client.id,
          status: initialStatus,
          commitmentDate,
          createdById: sessionUser.userId,
          notes: input.notes ?? null,
        },
        select: { id: true, saleCode: true, status: true },
      });

      const dispatchLocationId = await resolveLocationId(tx, "Zona Despachos");
      const breakdownNotes: string[] = [];
      const createdProductionOrders: string[] = [];

      // Seleccionar máquina extrusora activa preferente (libre primero) si hay faltantes
      const preferredMachine = hasAnyMissing
        ? ((await tx.machine.findFirst({
            where: { active: true, currentItemId: null },
            select: { id: true, code: true },
            orderBy: { code: "asc" },
          })) ??
          (await tx.machine.findFirst({
            where: { active: true },
            select: { id: true, code: true },
            orderBy: { code: "asc" },
          })))
        : null;

      for (const plan of linePlans) {
        await tx.saleOrderItem.create({
          data: {
            saleOrderId: saleOrder.id,
            itemId: plan.item.id,
            quantitySold: plan.requestedQty,
            quantityReturned: new Prisma.Decimal("0.000"),
            unitPrice: plan.unitPrice,
          },
        });

        if (plan.takenQty.comparedTo(zero) > 0) {
          plan.item.currentStock = await deductFromWarehouseLotsFifo(tx, {
            itemId: plan.item.id,
            initialPhysicalStock: plan.item.currentStock,
            quantityToTake: plan.takenQty,
            fallbackLocationId: dispatchLocationId,
            userId: sessionUser.userId,
            clientId: client.id,
            saleOrderId: saleOrder.id,
            saleCode: saleOrder.saleCode,
            noteDetail: `Alistamiento de venta ${saleOrder.saleCode} para ${client.name}`,
          });
        }

        if (plan.missingQty.comparedTo(zero) > 0) {
          const unitShort = UNIT_TYPE_SHORT[plan.item.unitType];
          const takenText = formatDecimalQuantity(
            plan.takenQty.toFixed(3),
            plan.item.unitType
          );
          const missingText = formatDecimalQuantity(
            plan.missingQty.toFixed(3),
            plan.item.unitType
          );

          const activeRecipe = await tx.recipe.findFirst({
            where: {
              outputItemId: plan.item.id,
              active: true,
            },
            select: { id: true, code: true },
            orderBy: { createdAt: "asc" },
          });

          if (activeRecipe && preferredMachine) {
            const orderCode = await generateNextProductionOrderCode(tx);

            await tx.productionOrder.create({
              data: {
                orderCode,
                itemId: plan.item.id,
                recipeId: activeRecipe.id,
                machineId: preferredMachine.id,
                targetQuantity: plan.missingQty,
                producedQuantity: new Prisma.Decimal("0.000"),
                scrapQuantityKg: new Prisma.Decimal("0.000"),
                status: ProductionOrderStatus.PROGRAMADA,
                commitmentDate,
                operatorId: sessionUser.userId,
                notes: `Generada automáticamente por faltante de venta ${saleOrder.saleCode} (${client.name}).`,
              },
            });

            createdProductionOrders.push(orderCode);
            breakdownNotes.push(
              `${plan.item.sku}: tomadas ${takenText} ${unitShort} de bodega; ${missingText} ${unitShort} enviadas a producción (${orderCode})`
            );
          } else {
            breakdownNotes.push(
              `${plan.item.sku}: tomadas ${takenText} ${unitShort} de bodega; ${missingText} ${unitShort} pendientes de producción (asignar receta en Ingeniería)`
            );
          }
        }
      }

      if (breakdownNotes.length > 0) {
        await tx.saleOrder.update({
          where: { id: saleOrder.id },
          data: {
            notes: appendNote(input.notes ?? null, breakdownNotes.join(" · ")),
          },
        });
      }

      return {
        id: saleOrder.id,
        saleCode: saleOrder.saleCode,
        status: saleOrder.status,
        createdProductionOrders,
      };
    });

    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    const opSummary =
      result.createdProductionOrders.length > 0
        ? ` · Orden ${result.createdProductionOrders.join(", ")} programada.`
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
    const sessionUser = await requireRole([Role.BODEGUERO, Role.LOGISTICA]);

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

      // Al pasar de PENDIENTE_PRODUCCION -> LISTO_ALMACEN, descuenta únicamente el saldo faltante
      // (respetando las unidades ya tomadas de bodega al crear la venta).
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

          await deductFromWarehouseLotsFifo(tx, {
            itemId: locked.id,
            initialPhysicalStock: currentStock,
            quantityToTake: pendingToDeduct,
            fallbackLocationId: dispatchLocationId,
            userId: sessionUser.userId,
            clientId: order.client_id,
            saleOrderId: order.id,
            saleCode: order.sale_code,
            noteDetail: `Alistamiento del saldo producido de ${order.sale_code} por ${sessionUser.name}`,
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
    const sessionUser = await requireRole([Role.VENTAS]);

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
