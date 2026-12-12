"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MovementType, Prisma, UnitType } from "../generated/prisma/client";
import { AuthError, requirePermission } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import {
  isValidCountedStockForUnit,
  manualAdjustmentSchema,
} from "../validations/kardex.schema";

export interface KardexFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type KardexActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: KardexFieldErrors;
    };

class KardexDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "KardexDomainError";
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

export interface ManualAdjustmentResultData {
  readonly movementId: string;
  readonly itemSku: string;
  readonly previousStock: string;
  readonly newStock: string;
}

/**
 * Registra un movimiento inmutable `AJUSTE` tras conteo físico de auditoría.
 * Regla estricta de seguridad (`AGENTS.md` §3): únicamente el rol `ADMIN`
 * está autorizado para registrar ajustes de inventario.
 */
export async function registerManualAdjustmentAction(
  rawInput: unknown
): Promise<KardexActionResult<ManualAdjustmentResultData>> {
  try {
    const sessionUser = await requirePermission(["KARDEX_AJUSTE"]);

    const parsed = manualAdjustmentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del ajuste físico antes de confirmar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const countedStock = new Prisma.Decimal(input.countedStock);

    const result = await prisma.$transaction(async (tx) => {
      const location = await tx.location.findUnique({
        where: { id: input.locationId },
        select: { id: true, name: true },
      });
      if (!location) {
        throw new KardexDomainError("La bodega seleccionada no existe.");
      }

      const itemRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, name, unit_type, current_stock, reserved_stock, active
        FROM items
        WHERE id = ${input.itemId}::uuid
        FOR UPDATE
      `;

      const firstItem = itemRows[0];
      if (!firstItem) {
        throw new KardexDomainError("El ítem seleccionado no existe.");
      }
      const lockedItem = lockedItemRowSchema.parse(firstItem);

      if (!lockedItem.active) {
        throw new KardexDomainError(
          `El ítem ${lockedItem.sku} está inactivo y no admite ajustes.`
        );
      }

      if (
        !isValidCountedStockForUnit(input.countedStock, lockedItem.unit_type)
      ) {
        throw new KardexDomainError(
          `El conteo físico de ${lockedItem.sku} debe ser un número entero.`
        );
      }

      const previousStock = new Prisma.Decimal(
        lockedItem.current_stock.toString()
      );
      const reservedStock = new Prisma.Decimal(
        lockedItem.reserved_stock.toString()
      );

      // Nunca se puede reducir el stock físico por debajo del stock reservado bloqueado (AGENTS.md §4.2)
      if (countedStock.comparedTo(reservedStock) < 0) {
        throw new KardexDomainError(
          `No puedes ajustar ${lockedItem.sku} por debajo del stock reservado bloqueado (${reservedStock.toFixed(3)}). Libera primero las reservas activas.`
        );
      }

      const delta = countedStock.sub(previousStock);
      if (delta.comparedTo(0) === 0) {
        throw new KardexDomainError(
          `El conteo ingresado coincide con el saldo actual de ${lockedItem.sku}; no hay diferencia por ajustar.`
        );
      }

      const magnitude = delta.abs();
      const directionLabel =
        delta.comparedTo(0) > 0 ? "Sobrante (+)" : "Faltante (-)";

      await tx.item.update({
        where: { id: lockedItem.id },
        data: { currentStock: countedStock },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          itemId: lockedItem.id,
          userId: sessionUser.userId,
          locationId: location.id,
          type: MovementType.AJUSTE,
          quantity: magnitude,
          previousStock,
          newStock: countedStock,
          referenceDoc: input.referenceDoc ?? null,
          notes: `Ajuste físico ${directionLabel} en ${location.name}: ${input.notes}`,
        },
        select: { id: true },
      });

      return {
        movementId: movement.id,
        itemSku: lockedItem.sku,
        previousStock: previousStock.toFixed(3),
        newStock: countedStock.toFixed(3),
      };
    });

    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/materia-prima");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Ajuste registrado para ${result.itemSku}: saldo actualizado de ${result.previousStock} a ${result.newStock}.`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof KardexDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en registerManualAdjustmentAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar el ajuste físico en el Kardex.",
    };
  }
}
