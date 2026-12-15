"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  ItemType,
  LotStatus,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  UnitType,
  WorldOfficeDocType,
} from "../generated/prisma/client";
import { AuthError, requirePermission } from "../lib/auth/session";
import {
  enqueueWorldOfficeSyncRecord,
  getWorldOfficeConfig,
} from "../lib/integrations/world-office";
import { prisma } from "../lib/prisma";
import {
  completeProductionOrderSchema,
  createProductionOrderSchema,
  startProductionOrderSchema,
} from "../validations/production.schema";
import { isValidQuantityForUnit } from "../validations/raw-material.schema";
import { RECIPE_OUTPUT_ITEM_TYPES } from "../validations/recipe.schema";

export interface ProductionFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type ProductionActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: ProductionFieldErrors;
    };

class ProductionDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ProductionDomainError";
  }
}

const decimalValueSchema = z.union([z.string(), z.instanceof(Prisma.Decimal)]);

const lockedOrderRowSchema = z.object({
  id: z.uuid(),
  order_code: z.string(),
  item_id: z.uuid(),
  recipe_id: z.uuid(),
  machine_id: z.uuid(),
  target_quantity: decimalValueSchema,
  status: z.enum(ProductionOrderStatus),
  notes: z.string().nullable(),
});

const lockedMachineRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
});

const lockedItemRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  current_stock: decimalValueSchema,
  reserved_stock: decimalValueSchema,
  active: z.boolean(),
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

async function generateNextOrderCode(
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

async function ensureUniqueLotBarcode(
  tx: Prisma.TransactionClient,
  baseBarcode: string
): Promise<string> {
  const existing = await tx.inventoryLot.findUnique({
    where: { lotBarcode: baseBarcode },
    select: { id: true },
  });
  if (!existing) {
    return baseBarcode;
  }
  return `${baseBarcode}-${Date.now().toString().slice(-4)}`;
}

export interface CreateOrderResultData {
  readonly id: string;
  readonly orderCode: string;
}

export async function createProductionOrderAction(
  rawInput: unknown
): Promise<ProductionActionResult<CreateOrderResultData>> {
  try {
    const sessionUser = await requirePermission(["PROD_CREAR_OP"]);

    const parsed = createProductionOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la orden de producción.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const [item, recipe, machine] = await Promise.all([
      prisma.item.findUnique({
        where: { id: input.itemId },
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          unitType: true,
          active: true,
        },
      }),
      prisma.recipe.findUnique({
        where: { id: input.recipeId },
        select: {
          id: true,
          code: true,
          outputItemId: true,
          active: true,
          _count: { select: { ingredients: true } },
        },
      }),
      prisma.machine.findUnique({
        where: { id: input.machineId },
        select: { id: true, code: true, active: true },
      }),
    ]);

    if (!item || !item.active) {
      return {
        ok: false,
        error: "El producto seleccionado no existe o está inactivo.",
        fieldErrors: { itemId: ["Selecciona un tubo o producto activo."] },
      };
    }

    if (!RECIPE_OUTPUT_ITEM_TYPES.includes(item.itemType)) {
      return {
        ok: false,
        error:
          "Solo se pueden programar órdenes para Producto Terminado o Semi Elaborado.",
        fieldErrors: { itemId: ["Este ítem no es fabricable en extrusión."] },
      };
    }

    if (!isValidQuantityForUnit(input.targetQuantity, item.unitType)) {
      return {
        ok: false,
        error: "La cantidad planeada debe ser un número entero para este tubo.",
        fieldErrors: {
          targetQuantity: ["Ingresa una cantidad entera sin decimales."],
        },
      };
    }

    if (!recipe || !recipe.active || recipe.outputItemId !== item.id) {
      return {
        ok: false,
        error: "La receta seleccionada no está activa o no pertenece al tubo.",
        fieldErrors: {
          recipeId: ["Selecciona una receta activa válida para este producto."],
        },
      };
    }

    if (recipe._count.ingredients === 0) {
      return {
        ok: false,
        error: `La receta ${recipe.code} no tiene ingredientes configurados.`,
      };
    }

    if (!machine || !machine.active) {
      return {
        ok: false,
        error: "La máquina extrusora seleccionada no está activa.",
        fieldErrors: { machineId: ["Selecciona una máquina activa."] },
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      const orderCode = await generateNextOrderCode(tx);

      return tx.productionOrder.create({
        data: {
          orderCode,
          itemId: item.id,
          recipeId: recipe.id,
          machineId: machine.id,
          targetQuantity: new Prisma.Decimal(input.targetQuantity),
          producedQuantity: new Prisma.Decimal("0.000"),
          scrapQuantityKg: new Prisma.Decimal("0.000"),
          status: ProductionOrderStatus.PROGRAMADA,
          commitmentDate: parseCommitmentDate(input.commitmentDate),
          operatorId: sessionUser.userId,
          notes: input.notes ?? null,
        },
        select: { id: true, orderCode: true },
      });
    });

    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Orden ${created.orderCode} programada para ${machine.code} (${item.sku}).`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ProductionDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createProductionOrderAction:", error);
    return {
      ok: false,
      error: "No fue posible programar la orden de producción.",
    };
  }
}

export interface StartOrderResultData {
  readonly orderId: string;
  readonly orderCode: string;
  readonly lotBarcode: string;
}

export async function startProductionOrderAction(
  rawInput: unknown
): Promise<ProductionActionResult<StartOrderResultData>> {
  try {
    const sessionUser = await requirePermission(["PROD_REPORTAR_TURNO"]);

    const parsed = startProductionOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: "Orden de producción inválida." };
    }

    const result = await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<unknown[]>`
        SELECT id, order_code, item_id, recipe_id, machine_id, target_quantity, status, notes
        FROM production_orders
        WHERE id = ${parsed.data.orderId}::uuid
        FOR UPDATE
      `;

      const firstOrder = orderRows[0];
      if (!firstOrder) {
        throw new ProductionDomainError("La orden de producción no existe.");
      }
      const order = lockedOrderRowSchema.parse(firstOrder);

      if (order.status !== ProductionOrderStatus.PROGRAMADA) {
        throw new ProductionDomainError(
          `La orden ${order.order_code} ya no está en estado PROGRAMADA.`
        );
      }

      const machineRows = await tx.$queryRaw<unknown[]>`
        SELECT id, code, name, active
        FROM machines
        WHERE id = ${order.machine_id}::uuid
        FOR UPDATE
      `;

      const firstMachine = machineRows[0];
      if (!firstMachine) {
        throw new ProductionDomainError("La máquina asignada no existe.");
      }
      const machine = lockedMachineRowSchema.parse(firstMachine);

      if (!machine.active) {
        throw new ProductionDomainError(
          `La máquina ${machine.code} está inactiva y no puede iniciar producción.`
        );
      }

      const runningOnMachine = await tx.productionOrder.findFirst({
        where: {
          machineId: machine.id,
          status: ProductionOrderStatus.EN_PROCESO,
        },
        select: { orderCode: true },
      });

      if (runningOnMachine) {
        throw new ProductionDomainError(
          `La máquina ${machine.code} ya está ocupada con la orden ${runningOnMachine.orderCode}. Cierra ese turno primero.`
        );
      }

      const plantLocation =
        (await tx.location.findFirst({
          where: { name: "Planta Extrusión" },
          select: { id: true },
        })) ??
        (await tx.location.findFirst({
          select: { id: true },
          orderBy: { name: "asc" },
        }));

      if (!plantLocation) {
        throw new ProductionDomainError(
          "No existe una ubicación configurada para Planta Extrusión."
        );
      }

      const lotBarcode = await ensureUniqueLotBarcode(
        tx,
        `LOT-${order.order_code}`
      );

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          status: ProductionOrderStatus.EN_PROCESO,
          operatorId: sessionUser.userId,
          notes: appendNote(
            order.notes,
            `Iniciada en ${machine.code} por ${sessionUser.name}`
          ),
        },
      });

      await tx.machine.update({
        where: { id: machine.id },
        data: { currentItemId: order.item_id },
      });

      await tx.inventoryLot.create({
        data: {
          lotBarcode,
          itemId: order.item_id,
          productionOrderId: order.id,
          locationId: plantLocation.id,
          quantity: new Prisma.Decimal(order.target_quantity.toString()),
          status: LotStatus.EN_PRODUCCION,
        },
      });

      return {
        orderId: order.id,
        orderCode: order.order_code,
        machineCode: machine.code,
        lotBarcode,
      };
    });

    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Orden ${result.orderCode} iniciada en ${result.machineCode} · Lote ${result.lotBarcode} en producción.`,
      data: {
        orderId: result.orderId,
        orderCode: result.orderCode,
        lotBarcode: result.lotBarcode,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ProductionDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en startProductionOrderAction:", error);
    return {
      ok: false,
      error: "No fue posible iniciar la orden en la máquina.",
    };
  }
}

export interface CompleteOrderResultData {
  readonly orderId: string;
  readonly orderCode: string;
  readonly finishedLotBarcode: string;
  readonly scrapLotBarcode: string | null;
}

export async function completeProductionOrderAction(
  rawInput: unknown
): Promise<ProductionActionResult<CompleteOrderResultData>> {
  try {
    const sessionUser = await requirePermission(["PROD_REPORTAR_TURNO"]);

    const parsed = completeProductionOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa las cantidades ingresadas para cerrar el turno.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const producedDecimal = new Prisma.Decimal(input.producedQuantity);
    const scrapDecimal = new Prisma.Decimal(input.scrapQuantityKg);
    const zero = new Prisma.Decimal(0);
    const hasScrap = scrapDecimal.comparedTo(zero) > 0;

    const result = await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<unknown[]>`
        SELECT id, order_code, item_id, recipe_id, machine_id, target_quantity, status, notes
        FROM production_orders
        WHERE id = ${input.orderId}::uuid
        FOR UPDATE
      `;

      const firstOrder = orderRows[0];
      if (!firstOrder) {
        throw new ProductionDomainError("La orden de producción no existe.");
      }
      const order = lockedOrderRowSchema.parse(firstOrder);

      if (order.status !== ProductionOrderStatus.EN_PROCESO) {
        throw new ProductionDomainError(
          `La orden ${order.order_code} debe estar EN_PROCESO para poder cerrarse.`
        );
      }

      const [outputItem, recipe, targetLocation, plantLocation, scrapLocation] =
        await Promise.all([
          tx.item.findUnique({
            where: { id: order.item_id },
            select: { id: true, sku: true, name: true, unitType: true },
          }),
          tx.recipe.findUnique({
            where: { id: order.recipe_id },
            select: {
              id: true,
              code: true,
              outputQuantity: true,
              ingredients: {
                select: {
                  materialItemId: true,
                  quantityRequired: true,
                  materialItem: {
                    select: { sku: true, name: true, unitType: true },
                  },
                },
              },
            },
          }),
          tx.location.findUnique({
            where: { id: input.targetLocationId },
            select: { id: true, name: true },
          }),
          tx.location.findFirst({
            where: { name: "Planta Extrusión" },
            select: { id: true, name: true },
          }),
          input.scrapLocationId
            ? tx.location.findUnique({
                where: { id: input.scrapLocationId },
                select: { id: true, name: true },
              })
            : tx.location.findFirst({
                where: { name: "Zona Scrap / Reproceso" },
                select: { id: true, name: true },
              }),
        ]);

      if (!outputItem) {
        throw new ProductionDomainError("El producto de la orden no existe.");
      }

      if (
        !isValidQuantityForUnit(input.producedQuantity, outputItem.unitType)
      ) {
        throw new ProductionDomainError(
          "La cantidad de tubos buenos debe ser un número entero para esta unidad."
        );
      }

      if (!recipe || recipe.ingredients.length === 0) {
        throw new ProductionDomainError(
          "La receta asociada a la orden no tiene ingredientes configurados."
        );
      }

      if (!targetLocation) {
        throw new ProductionDomainError(
          "La bodega destino para producto terminado no existe."
        );
      }

      const consumptionLocationId = plantLocation?.id ?? targetLocation.id;
      const resolvedScrapLocationId = scrapLocation?.id ?? targetLocation.id;

      let scrapItemId: string | null = null;
      if (hasScrap) {
        const scrapItem = await tx.item.findFirst({
          where: {
            itemType: ItemType.SCRAP,
            unitType: UnitType.KG,
            active: true,
          },
          select: { id: true },
          orderBy: { sku: "asc" },
        });

        if (!scrapItem) {
          throw new ProductionDomainError(
            "No existe un ítem activo de tipo SCRAP en KG para registrar el desperdicio recuperable."
          );
        }
        scrapItemId = scrapItem.id;
      }

      // Cálculo exacto de consumo real (tubos buenos + equivalente en Kg del scrap extruido)
      const goodFactor = producedDecimal.div(recipe.outputQuantity);
      let totalRecipeKg = zero;
      for (const ing of recipe.ingredients) {
        if (ing.materialItem.unitType === UnitType.KG) {
          totalRecipeKg = totalRecipeKg.add(ing.quantityRequired);
        }
      }

      const scrapFactor =
        hasScrap && totalRecipeKg.comparedTo(zero) > 0
          ? scrapDecimal.div(totalRecipeKg)
          : zero;
      const effectiveKgFactor = goodFactor.add(scrapFactor);

      const ingredientConsumptions = recipe.ingredients.map((ing) => {
        const factor =
          ing.materialItem.unitType === UnitType.KG
            ? effectiveKgFactor
            : goodFactor;
        const rawConsumed = ing.quantityRequired
          .mul(factor)
          .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
        const consumed =
          rawConsumed.comparedTo(zero) > 0
            ? rawConsumed
            : new Prisma.Decimal("0.001");

        return {
          materialItemId: ing.materialItemId,
          sku: ing.materialItem.sku,
          name: ing.materialItem.name,
          consumed,
        };
      });

      // Bloqueo FOR UPDATE ordenado por UUID sobre todos los ítems involucrados (evita deadlocks)
      const itemIdsToLock = Array.from(
        new Set<string>([
          ...ingredientConsumptions.map((c) => c.materialItemId),
          outputItem.id,
          ...(scrapItemId ? [scrapItemId] : []),
        ])
      ).sort();

      const stockState = new Map<
        string,
        {
          sku: string;
          name: string;
          currentStock: Prisma.Decimal;
          reservedStock: Prisma.Decimal;
        }
      >();

      for (const itemId of itemIdsToLock) {
        const rows = await tx.$queryRaw<unknown[]>`
          SELECT id, sku, name, current_stock, reserved_stock, active
          FROM items
          WHERE id = ${itemId}::uuid
          FOR UPDATE
        `;
        const row = rows[0];
        if (!row) {
          throw new ProductionDomainError(
            "Uno de los ítems involucrados en la orden no existe."
          );
        }
        const locked = lockedItemRowSchema.parse(row);
        if (!locked.active) {
          throw new ProductionDomainError(
            `El ítem ${locked.sku} está inactivo y no admite movimientos.`
          );
        }

        stockState.set(locked.id, {
          sku: locked.sku,
          name: locked.name,
          currentStock: new Prisma.Decimal(locked.current_stock.toString()),
          reservedStock: new Prisma.Decimal(locked.reserved_stock.toString()),
        });
      }

      // 1. Descuento de Materias Primas / Compuestos / Scrap consumidos (CONSUMO_PRODUCCION)
      for (const consumption of ingredientConsumptions) {
        const current = stockState.get(consumption.materialItemId);
        if (!current) {
          throw new ProductionDomainError(
            `Error interno bloqueando ${consumption.sku}.`
          );
        }

        const available = current.currentStock.sub(current.reservedStock);
        if (available.comparedTo(consumption.consumed) < 0) {
          throw new ProductionDomainError(
            `Stock disponible insuficiente de ${current.sku} (${current.name}). Disponible: ${available.toFixed(3)}, requerido: ${consumption.consumed.toFixed(3)}.`
          );
        }

        const previousStock = current.currentStock;
        const newStock = previousStock.sub(consumption.consumed);
        current.currentStock = newStock;

        await tx.inventoryMovement.create({
          data: {
            itemId: consumption.materialItemId,
            userId: sessionUser.userId,
            locationId: consumptionLocationId,
            productionOrderId: order.id,
            type: MovementType.CONSUMO_PRODUCCION,
            quantity: consumption.consumed,
            previousStock,
            newStock,
            referenceDoc: order.order_code,
            notes: `Consumo receta ${recipe.code} para ${producedDecimal.toFixed(3)} ${outputItem.sku}${hasScrap ? ` + ${scrapDecimal.toFixed(3)} Kg scrap` : ""}.`,
          },
        });
      }

      // 2. Ingreso de Tubos Buenos a Almacén (PRODUCCION_TERMINADA + Lote EN_ALMACEN)
      const outputState = stockState.get(outputItem.id);
      if (!outputState) {
        throw new ProductionDomainError(
          "Error interno bloqueando el producto."
        );
      }

      const prevOutputStock = outputState.currentStock;
      const nextOutputStock = prevOutputStock.add(producedDecimal);
      outputState.currentStock = nextOutputStock;

      const existingInProcessLot = await tx.inventoryLot.findFirst({
        where: {
          productionOrderId: order.id,
          itemId: outputItem.id,
          status: LotStatus.EN_PRODUCCION,
        },
        select: { id: true, lotBarcode: true },
        orderBy: { createdAt: "asc" },
      });

      const finishedLot = existingInProcessLot
        ? await tx.inventoryLot.update({
            where: { id: existingInProcessLot.id },
            data: {
              status: LotStatus.EN_ALMACEN,
              locationId: targetLocation.id,
              quantity: producedDecimal,
            },
            select: { id: true, lotBarcode: true },
          })
        : await tx.inventoryLot.create({
            data: {
              lotBarcode: await ensureUniqueLotBarcode(
                tx,
                `LOT-${order.order_code}`
              ),
              itemId: outputItem.id,
              productionOrderId: order.id,
              locationId: targetLocation.id,
              quantity: producedDecimal,
              status: LotStatus.EN_ALMACEN,
            },
            select: { id: true, lotBarcode: true },
          });

      await tx.inventoryMovement.create({
        data: {
          itemId: outputItem.id,
          userId: sessionUser.userId,
          locationId: targetLocation.id,
          lotId: finishedLot.id,
          productionOrderId: order.id,
          type: MovementType.PRODUCCION_TERMINADA,
          quantity: producedDecimal,
          previousStock: prevOutputStock,
          newStock: nextOutputStock,
          referenceDoc: order.order_code,
          notes: `Cierre de turno por ${sessionUser.name} · Lote ${finishedLot.lotBarcode} ingresado en ${targetLocation.name}.`,
        },
      });

      // 3. Registro automático de Scrap reutilizable (SCRAP_GENERADO + Lote DEFECTUOSO_REPROCESO)
      let scrapLotBarcode: string | null = null;
      if (hasScrap && scrapItemId) {
        const scrapState = stockState.get(scrapItemId);
        if (!scrapState) {
          throw new ProductionDomainError("Error interno bloqueando el scrap.");
        }

        const prevScrapStock = scrapState.currentStock;
        const nextScrapStock = prevScrapStock.add(scrapDecimal);
        scrapState.currentStock = nextScrapStock;

        const scrapLot = await tx.inventoryLot.create({
          data: {
            lotBarcode: await ensureUniqueLotBarcode(
              tx,
              `LOT-SCR-${order.order_code}`
            ),
            itemId: scrapItemId,
            productionOrderId: order.id,
            locationId: resolvedScrapLocationId,
            quantity: scrapDecimal,
            status: LotStatus.DEFECTUOSO_REPROCESO,
          },
          select: { id: true, lotBarcode: true },
        });
        scrapLotBarcode = scrapLot.lotBarcode;

        await tx.inventoryMovement.create({
          data: {
            itemId: scrapItemId,
            userId: sessionUser.userId,
            locationId: resolvedScrapLocationId,
            lotId: scrapLot.id,
            productionOrderId: order.id,
            type: MovementType.SCRAP_GENERADO,
            quantity: scrapDecimal,
            previousStock: prevScrapStock,
            newStock: nextScrapStock,
            referenceDoc: order.order_code,
            notes: `Scrap recuperado en cierre de ${order.order_code} · Lote ${scrapLot.lotBarcode}.`,
          },
        });
      }

      // Persistir saldos consolidados en `items`
      for (const [itemId, state] of stockState.entries()) {
        await tx.item.update({
          where: { id: itemId },
          data: { currentStock: state.currentStock },
        });
      }

      // 4. Finalizar orden y liberar máquina extrusora
      const closingNote = input.notes
        ? `Turno cerrado por ${sessionUser.name}: ${input.notes}`
        : `Turno cerrado por ${sessionUser.name} (${producedDecimal.toFixed(0)} buenos, ${scrapDecimal.toFixed(3)} Kg scrap)`;

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          status: ProductionOrderStatus.FINALIZADA,
          producedQuantity: producedDecimal,
          scrapQuantityKg: scrapDecimal,
          operatorId: sessionUser.userId,
          notes: appendNote(order.notes, closingNote),
        },
      });

      await tx.machine.update({
        where: { id: order.machine_id },
        data: { currentItemId: null },
      });

      const machineInfo = await tx.machine.findUnique({
        where: { id: order.machine_id },
        select: { code: true },
      });

      const woConfig = getWorldOfficeConfig();

      await enqueueWorldOfficeSyncRecord(tx, {
        documentType: WorldOfficeDocType.PRODUCCION,
        referenceCode: order.order_code,
        payload: {
          documentType: WorldOfficeDocType.PRODUCCION,
          orderCode: order.order_code,
          machineCode: machineInfo?.code ?? null,
          recipeCode: recipe.code,
          itemSku: outputItem.sku,
          itemName: outputItem.name,
          producedQuantity: producedDecimal.toFixed(3),
          scrapQuantityKg: scrapDecimal.toFixed(3),
          bodega: woConfig.defaultWarehouse,
          lote: finishedLot.lotBarcode,
          lotCode: finishedLot.lotBarcode,
          finishedLotBarcode: finishedLot.lotBarcode,
          scrapLotBarcode,
          consumptions: ingredientConsumptions.map((c) => ({
            sku: c.sku,
            quantity: c.consumed.toFixed(3),
          })),
          operatorName: sessionUser.name,
        },
      });

      return {
        orderId: order.id,
        orderCode: order.order_code,
        finishedLotBarcode: finishedLot.lotBarcode,
        scrapLotBarcode,
      };
    });

    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Turno ${result.orderCode} liquidado: lote ${result.finishedLotBarcode} cargado en almacén${result.scrapLotBarcode ? ` y scrap ${result.scrapLotBarcode} registrado` : ""}.`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ProductionDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en completeProductionOrderAction:", error);
    return {
      ok: false,
      error: "No fue posible cerrar el turno de producción.",
    };
  }
}
