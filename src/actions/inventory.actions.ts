"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  LotStatus,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  ReservationStatus,
  Role,
} from "../generated/prisma/client";
import { canRoleViewCosts } from "../lib/auth/roles";
import { AuthError, requireRole } from "../lib/auth/session";
import {
  LOT_ALLOWED_TRANSITIONS,
  LOT_STATUS_LABELS,
} from "../lib/inventory/constants";
import { prisma } from "../lib/prisma";
import {
  createItemSchema,
  toggleItemActiveSchema,
  transferLotStatusSchema,
} from "../validations/inventory.schema";
import { isValidQuantityForUnit } from "../validations/raw-material.schema";

export interface InventoryFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type InventoryActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: InventoryFieldErrors;
    };

class InventoryDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "InventoryDomainError";
  }
}

const decimalValueSchema = z.union([z.string(), z.instanceof(Prisma.Decimal)]);

const lockedLotRowSchema = z.object({
  id: z.uuid(),
  lot_barcode: z.string(),
  item_id: z.uuid(),
  location_id: z.uuid(),
  quantity: decimalValueSchema,
  status: z.enum(LotStatus),
});

const lockedItemRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  current_stock: decimalValueSchema,
});

async function generateUniqueItemBarcode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = String(randomInt(1_000_000, 9_999_999));
    const candidate = `770999${suffix}`;
    const existing = await prisma.item.findUnique({
      where: { barcode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }
  return `770999${Date.now().toString().slice(-7)}`;
}

function getUniqueConflictField(
  error: Prisma.PrismaClientKnownRequestError
): "sku" | "barcode" | null {
  const target = error.meta?.target;
  const serialized = Array.isArray(target)
    ? target.join(",")
    : typeof target === "string"
      ? target
      : "";
  if (serialized.includes("barcode")) {
    return "barcode";
  }
  if (serialized.includes("sku")) {
    return "sku";
  }
  return null;
}

export interface CreateItemResultData {
  readonly id: string;
  readonly sku: string;
  readonly barcode: string;
}

export async function createItemAction(
  rawInput: unknown
): Promise<InventoryActionResult<CreateItemResultData>> {
  try {
    const sessionUser = await requireRole([Role.PRODUCCION, Role.BODEGUERO]);

    const parsed = createItemSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los campos del ítem antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    if (!isValidQuantityForUnit(input.minStock, input.unitType)) {
      return {
        ok: false,
        error: "El stock mínimo debe ser un número entero para esta unidad.",
        fieldErrors: {
          minStock: ["Ingresa un número entero sin decimales."],
        },
      };
    }

    const category = await prisma.category.findUnique({
      where: { id: input.categoryId },
      select: { id: true },
    });

    if (!category) {
      return {
        ok: false,
        error: "La categoría seleccionada no existe.",
        fieldErrors: { categoryId: ["Selecciona una categoría válida."] },
      };
    }

    const resolvedBarcode =
      input.barcode ?? (await generateUniqueItemBarcode());

    // Regla estricta de privacidad: roles sin visibilidad de costos crean con unitCost = 0.00
    // para que Contabilidad o Administración completen el costeo posteriormente.
    const resolvedUnitCost = canRoleViewCosts(sessionUser.role)
      ? new Prisma.Decimal(input.unitCost)
      : new Prisma.Decimal("0.00");

    const created = await prisma.item.create({
      data: {
        sku: input.sku,
        barcode: resolvedBarcode,
        name: input.name,
        description: input.description ?? null,
        itemType: input.itemType,
        isCustomTube: input.isCustomTube,
        categoryId: input.categoryId,
        unitType: input.unitType,
        diameter: input.diameter ?? null,
        lengthMeters: input.lengthMeters
          ? new Prisma.Decimal(input.lengthMeters)
          : null,
        currentStock: new Prisma.Decimal("0.000"),
        reservedStock: new Prisma.Decimal("0.000"),
        minStock: new Prisma.Decimal(input.minStock),
        unitCost: resolvedUnitCost,
        active: true,
      },
      select: { id: true, sku: true, barcode: true },
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/materia-prima");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `${input.isCustomTube ? "Tubo especial" : "Ítem"} ${created.sku} creado (Código: ${created.barcode}).`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof InventoryDomainError) {
      return { ok: false, error: error.message };
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const conflictField = getUniqueConflictField(error);
      if (conflictField === "barcode") {
        return {
          ok: false,
          error: "Ya existe otro ítem con ese mismo código de barras.",
          fieldErrors: {
            barcode: ["Este código de barras ya está registrado."],
          },
        };
      }
      return {
        ok: false,
        error: "Ya existe un ítem registrado con ese código SKU.",
        fieldErrors: { sku: ["Este SKU ya está registrado en el catálogo."] },
      };
    }

    console.error("Error en createItemAction:", error);
    return {
      ok: false,
      error: "No fue posible crear el ítem. Intenta nuevamente.",
    };
  }
}

export interface UpdateLotStateResultData {
  readonly lotId: string;
  readonly lotBarcode: string;
  readonly status: LotStatus;
  readonly locationName: string;
}

export async function updateLotPhysicalStateAction(
  rawInput: unknown
): Promise<InventoryActionResult<UpdateLotStateResultData>> {
  try {
    const sessionUser = await requireRole([Role.BODEGUERO, Role.LOGISTICA]);

    const parsed = transferLotStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del traslado o cambio de estado del lote.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const lotRows = await tx.$queryRaw<unknown[]>`
        SELECT id, lot_barcode, item_id, location_id, quantity, status
        FROM inventory_lots
        WHERE id = ${input.lotId}::uuid
        FOR UPDATE
      `;

      const firstLotRow = lotRows[0];
      if (!firstLotRow) {
        throw new InventoryDomainError("El lote seleccionado no existe.");
      }
      const lot = lockedLotRowSchema.parse(firstLotRow);

      const allowedNext = LOT_ALLOWED_TRANSITIONS[lot.status];
      if (allowedNext.length === 0) {
        throw new InventoryDomainError(
          `El lote ${lot.lot_barcode} está en estado terminal (${LOT_STATUS_LABELS[lot.status]}) y no puede modificarse.`
        );
      }

      if (!allowedNext.includes(input.newStatus)) {
        throw new InventoryDomainError(
          `Transición no permitida para el lote ${lot.lot_barcode}: de ${LOT_STATUS_LABELS[lot.status]} a ${LOT_STATUS_LABELS[input.newStatus]}.`
        );
      }

      if (
        lot.status === input.newStatus &&
        lot.location_id === input.newLocationId
      ) {
        throw new InventoryDomainError(
          "Selecciona una ubicación diferente o un nuevo estado físico para registrar el cambio."
        );
      }

      const [previousLocation, targetLocation] = await Promise.all([
        tx.location.findUnique({
          where: { id: lot.location_id },
          select: { name: true },
        }),
        tx.location.findUnique({
          where: { id: input.newLocationId },
          select: { id: true, name: true },
        }),
      ]);

      if (!targetLocation) {
        throw new InventoryDomainError(
          "La bodega destino seleccionada no existe."
        );
      }

      const itemRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, current_stock
        FROM items
        WHERE id = ${lot.item_id}::uuid
        FOR UPDATE
      `;

      const firstItemRow = itemRows[0];
      if (!firstItemRow) {
        throw new InventoryDomainError("El ítem asociado al lote no existe.");
      }
      const lockedItem = lockedItemRowSchema.parse(firstItemRow);

      const lotQuantity = new Prisma.Decimal(lot.quantity.toString());
      const physicalStock = new Prisma.Decimal(
        lockedItem.current_stock.toString()
      );

      await tx.inventoryLot.update({
        where: { id: lot.id },
        data: {
          status: input.newStatus,
          locationId: targetLocation.id,
        },
      });

      // Registro de trazabilidad en Kardex (AJUSTE sin alterar el saldo total físico).
      const auditParts: string[] = [
        `Cambio físico lote ${lot.lot_barcode}: ${LOT_STATUS_LABELS[lot.status]} → ${LOT_STATUS_LABELS[input.newStatus]}`,
        `Ubicación: ${previousLocation?.name ?? "N/A"} → ${targetLocation.name}`,
      ];
      if (input.notes) {
        auditParts.push(input.notes);
      }

      const movementQuantity =
        lotQuantity.comparedTo(new Prisma.Decimal(0)) > 0
          ? lotQuantity
          : new Prisma.Decimal("0.001");

      await tx.inventoryMovement.create({
        data: {
          itemId: lockedItem.id,
          userId: sessionUser.userId,
          locationId: targetLocation.id,
          lotId: lot.id,
          type: MovementType.AJUSTE,
          quantity: movementQuantity,
          previousStock: physicalStock,
          newStock: physicalStock,
          referenceDoc: lot.lot_barcode,
          notes: auditParts.join(" | "),
        },
      });

      return {
        lotId: lot.id,
        lotBarcode: lot.lot_barcode,
        status: input.newStatus,
        locationName: targetLocation.name,
      };
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Lote ${result.lotBarcode} actualizado a ${LOT_STATUS_LABELS[result.status]} en ${result.locationName}.`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof InventoryDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en updateLotPhysicalStateAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar el estado físico del lote.",
    };
  }
}

export interface ToggleItemActiveResultData {
  readonly id: string;
  readonly sku: string;
  readonly active: boolean;
}

export async function toggleItemActiveAction(
  rawInput: unknown
): Promise<InventoryActionResult<ToggleItemActiveResultData>> {
  try {
    await requireRole([Role.ADMIN, Role.PRODUCCION, Role.BODEGUERO]);

    const parsed = toggleItemActiveSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Solicitud inválida para cambiar el estado del producto.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const zero = new Prisma.Decimal("0.000");

    const updated = await prisma.$transaction(async (tx) => {
      const itemRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, current_stock
        FROM items
        WHERE id = ${input.itemId}::uuid
        FOR UPDATE
      `;

      const firstItemRow = itemRows[0];
      if (!firstItemRow) {
        throw new InventoryDomainError("El ítem seleccionado no existe.");
      }

      const lockedItem = lockedItemRowSchema.parse(firstItemRow);
      const currentStock = new Prisma.Decimal(
        lockedItem.current_stock.toString()
      );

      if (!input.active) {
        if (currentStock.comparedTo(zero) > 0) {
          throw new InventoryDomainError(
            "No se puede desactivar: aún hay existencias físicas en almacén"
          );
        }

        const [activeReservationsCount, activeOrdersCount] = await Promise.all([
          tx.stockReservation.count({
            where: {
              itemId: lockedItem.id,
              status: ReservationStatus.ACTIVA_BLOQUEADA,
            },
          }),
          tx.productionOrder.count({
            where: {
              status: {
                in: [
                  ProductionOrderStatus.PROGRAMADA,
                  ProductionOrderStatus.EN_PROCESO,
                ],
              },
              OR: [
                { itemId: lockedItem.id },
                {
                  recipe: {
                    ingredients: {
                      some: { materialItemId: lockedItem.id },
                    },
                  },
                },
              ],
            },
          }),
        ]);

        if (activeReservationsCount > 0) {
          throw new InventoryDomainError(
            "No se puede desactivar: el ítem tiene reservas activas bloqueadas."
          );
        }

        if (activeOrdersCount > 0) {
          throw new InventoryDomainError(
            "No se puede desactivar: tiene órdenes de producción programadas o en proceso."
          );
        }
      }

      return tx.item.update({
        where: { id: lockedItem.id },
        data: { active: input.active },
        select: { id: true, sku: true, active: true },
      });
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/materia-prima");
    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/reservas");
    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: updated.active
        ? `Ítem ${updated.sku} reactivado en el catálogo.`
        : `Ítem ${updated.sku} descontinuado en el catálogo.`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof InventoryDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en toggleItemActiveAction:", error);
    return {
      ok: false,
      error: "No fue posible cambiar el estado del ítem.",
    };
  }
}
