import { z } from "zod";
import {
  LotStatus,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  QualityVerdict,
  SaleOrderStatus,
  UnitType,
  WorldOfficeDocType,
} from "../../generated/prisma/client";
import { formatDecimalQuantity } from "../format";
import {
  enqueueWorldOfficeSyncRecord,
  getWorldOfficeConfig,
  normalizeWorldOfficeThirdPartyId,
} from "../integrations/world-office";
import { UNIT_TYPE_SHORT } from "../inventory/constants";
import { isValidQuantityForUnit } from "../../validations/raw-material.schema";

export class SaleOrderTxError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "SaleOrderTxError";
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

function getColombiaYear(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
  }).format(new Date());
}

export function appendSaleNote(
  existing: string | null,
  addition: string
): string {
  const cleanAdd = addition.trim();
  if (!cleanAdd) {
    return existing ?? "";
  }
  if (!existing || existing.trim().length === 0) {
    return cleanAdd;
  }
  return `${existing.trim()} | ${cleanAdd}`;
}

export async function generateNextSaleCodeInTx(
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

async function generateNextProductionOrderCodeInTx(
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

export async function resolveSaleLocationIdInTx(
  tx: Prisma.TransactionClient,
  preferredName: string
): Promise<string> {
  const exact = await tx.location.findFirst({
    where: { name: preferredName },
    select: { id: true },
  });
  if (exact) {
    return exact.id;
  }
  const fallback = await tx.location.findFirst({
    select: { id: true },
    orderBy: { name: "asc" },
  });
  if (!fallback) {
    throw new SaleOrderTxError("No existe ninguna ubicación configurada.");
  }
  return fallback.id;
}

export interface DeductFifoInTxParams {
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
 * Descuenta `quantityToTake` primero de lotes físicos `EN_ALMACEN` en orden FIFO
 * excluyendo cualquier lote bloqueado en calidad NTC (`CUARENTENA` / `RECHAZADO_SCRAP`).
 */
export async function deductFromWarehouseLotsFifoInTx(
  tx: Prisma.TransactionClient,
  params: DeductFifoInTxParams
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

  const lockedLots = rawLots.map((row) => lockedLotFifoRowSchema.parse(row));
  const blockedLotIds = new Set<string>();

  if (lockedLots.length > 0) {
    const inspections = await tx.qualityInspection.findMany({
      where: {
        lotId: { in: lockedLots.map((l) => l.id) },
      },
      select: { lotId: true, verdict: true },
      orderBy: { inspectedAt: "desc" },
    });

    const seenLotIds = new Set<string>();
    for (const inspection of inspections) {
      if (!inspection.lotId || seenLotIds.has(inspection.lotId)) {
        continue;
      }
      seenLotIds.add(inspection.lotId);
      if (
        inspection.verdict === QualityVerdict.CUARENTENA ||
        inspection.verdict === QualityVerdict.RECHAZADO_SCRAP
      ) {
        blockedLotIds.add(inspection.lotId);
      }
    }
  }

  let remaining = params.quantityToTake;
  let runningStock = params.initialPhysicalStock;

  for (const lot of lockedLots) {
    if (remaining.comparedTo(zero) <= 0) {
      break;
    }
    if (blockedLotIds.has(lot.id)) {
      continue;
    }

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

export interface CreateSaleTxLineInput {
  readonly itemId: string;
  readonly quantitySold: string;
  readonly unitPrice: string;
}

export interface CreateSaleTxParams {
  readonly client: {
    readonly id: string;
    readonly name: string;
    readonly documentNit: string | null;
  };
  readonly userId: string;
  readonly allowPrices: boolean;
  readonly pendingProduction: boolean;
  readonly commitmentDate: Date | null;
  readonly notes: string | null;
  readonly items: readonly CreateSaleTxLineInput[];
  readonly sourceQuotationCode?: string;
}

export interface CreateSaleTxResult {
  readonly id: string;
  readonly saleCode: string;
  readonly status: SaleOrderStatus;
  readonly createdProductionOrders: readonly string[];
}

export async function executeCreateSaleOrderInTx(
  tx: Prisma.TransactionClient,
  params: CreateSaleTxParams
): Promise<CreateSaleTxResult> {
  const zero = new Prisma.Decimal(0);
  const sortedItemIds = Array.from(
    new Set(params.items.map((line) => line.itemId))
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
      throw new SaleOrderTxError(
        "Uno de los productos seleccionados no existe."
      );
    }
    const locked = lockedItemRowSchema.parse(row);
    if (!locked.active) {
      throw new SaleOrderTxError(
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

  for (const line of params.items) {
    const item = lockedItemsMap.get(line.itemId);
    if (!item) {
      throw new SaleOrderTxError("Producto no encontrado en la transacción.");
    }
    if (!isValidQuantityForUnit(line.quantitySold, item.unitType)) {
      throw new SaleOrderTxError(
        `La cantidad vendida de ${item.sku} debe ser entera.`
      );
    }

    const requestedQty = new Prisma.Decimal(line.quantitySold);
    const rawAvailable = item.currentStock.sub(item.reservedStock);
    const availableQty =
      rawAvailable.comparedTo(zero) > 0 ? rawAvailable : zero;

    const takenQty = params.pendingProduction
      ? zero
      : requestedQty.comparedTo(availableQty) <= 0
        ? requestedQty
        : availableQty;
    const missingQty = requestedQty.sub(takenQty);

    const unitPrice = params.allowPrices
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

  const saleCode = await generateNextSaleCodeInTx(tx);

  const saleOrder = await tx.saleOrder.create({
    data: {
      saleCode,
      clientId: params.client.id,
      status: initialStatus,
      commitmentDate: params.commitmentDate,
      createdById: params.userId,
      notes: params.notes,
    },
    select: { id: true, saleCode: true, status: true },
  });

  const dispatchLocationId = await resolveSaleLocationIdInTx(
    tx,
    "Zona Despachos"
  );
  const breakdownNotes: string[] = [];
  const createdProductionOrders: string[] = [];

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

  let totalSaleCop = new Prisma.Decimal("0.00");
  const woItems: {
    readonly sku: string;
    readonly name: string;
    readonly quantitySold: string;
    readonly unitPriceCop: string;
    readonly lineTotalCop: string;
  }[] = [];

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

    const lineTotal = plan.unitPrice.mul(plan.requestedQty);
    totalSaleCop = totalSaleCop.add(lineTotal);
    woItems.push({
      sku: plan.item.sku,
      name: plan.item.name,
      quantitySold: plan.requestedQty.toFixed(3),
      unitPriceCop: plan.unitPrice.toFixed(2),
      lineTotalCop: lineTotal.toFixed(2),
    });

    if (plan.takenQty.comparedTo(zero) > 0) {
      plan.item.currentStock = await deductFromWarehouseLotsFifoInTx(tx, {
        itemId: plan.item.id,
        initialPhysicalStock: plan.item.currentStock,
        quantityToTake: plan.takenQty,
        fallbackLocationId: dispatchLocationId,
        userId: params.userId,
        clientId: params.client.id,
        saleOrderId: saleOrder.id,
        saleCode: saleOrder.saleCode,
        noteDetail: `Alistamiento de venta ${saleOrder.saleCode} para ${params.client.name}`,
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
        const orderCode = await generateNextProductionOrderCodeInTx(tx);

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
            commitmentDate: params.commitmentDate,
            operatorId: params.userId,
            notes: `Generada automáticamente por faltante de venta ${saleOrder.saleCode} (${params.client.name}).`,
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
        notes: appendSaleNote(params.notes, breakdownNotes.join(" · ")),
      },
    });
  }

  const woConfig = getWorldOfficeConfig();
  const normalizedClientNit = normalizeWorldOfficeThirdPartyId(
    params.client.documentNit
  );

  await enqueueWorldOfficeSyncRecord(tx, {
    documentType: WorldOfficeDocType.VENTA,
    referenceCode: saleOrder.saleCode,
    payload: {
      documentType: WorldOfficeDocType.VENTA,
      saleCode: saleOrder.saleCode,
      docExterno: saleOrder.saleCode,
      sourceQuotationCode: params.sourceQuotationCode ?? null,
      status: saleOrder.status,
      terceroId: normalizedClientNit || null,
      clientNit: normalizedClientNit || null,
      clientName: params.client.name,
      bodega: woConfig.defaultWarehouse,
      totalCop: totalSaleCop.toFixed(2),
      createdProductionOrders: [...createdProductionOrders],
      items: woItems.map((line) => ({
        ...line,
        bodega: woConfig.defaultWarehouse,
      })),
    },
  });

  return {
    id: saleOrder.id,
    saleCode: saleOrder.saleCode,
    status: saleOrder.status,
    createdProductionOrders,
  };
}
