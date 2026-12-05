"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MovementType, Prisma, Role } from "../generated/prisma/client";
import { AuthError, requireRole } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import {
  createMovementSchema,
  createProductSchema,
  type AdjustmentDirection,
} from "../validations/inventory.schema";

export interface ActionFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type ActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: ActionFieldErrors;
    };

class DomainBusinessError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "DomainBusinessError";
  }
}

const lockedProductRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  current_stock: z.number().int(),
  active: z.boolean(),
});

/**
 * Calcula el nuevo stock tras aplicar un movimiento de Kardex.
 * - ENTRADA / DEVOLUCION: suman `quantity` al stock actual.
 * - SALIDA / MERMA: restan `quantity` (prohibido dejar stock negativo).
 * - AJUSTE: aplica `adjustmentDirection` (`INCREASE` suma, `DECREASE` resta sin permitir negativo).
 */
function calculateNextStock(
  previousStock: number,
  sku: string,
  type: MovementType,
  quantity: number,
  adjustmentDirection: AdjustmentDirection
): number {
  switch (type) {
    case MovementType.ENTRADA:
    case MovementType.DEVOLUCION:
      return previousStock + quantity;

    case MovementType.SALIDA:
    case MovementType.MERMA: {
      if (quantity > previousStock) {
        throw new DomainBusinessError(
          `Stock insuficiente para ${sku}. Disponible: ${previousStock}, solicitado: ${quantity}.`
        );
      }
      return previousStock - quantity;
    }

    case MovementType.AJUSTE: {
      if (adjustmentDirection === "DECREASE") {
        if (quantity > previousStock) {
          throw new DomainBusinessError(
            `El ajuste negativo excede el stock actual de ${sku}. Disponible: ${previousStock}, reducción solicitada: ${quantity}.`
          );
        }
        return previousStock - quantity;
      }
      return previousStock + quantity;
    }
  }
}

function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export interface CreateProductResultData {
  readonly id: string;
  readonly sku: string;
}

export async function createProductAction(
  formData: FormData
): Promise<ActionResult<CreateProductResultData>> {
  try {
    await requireRole([Role.ADMIN]);

    const parsed = createProductSchema.safeParse({
      sku: getFormString(formData, "sku"),
      name: getFormString(formData, "name"),
      description: getFormString(formData, "description"),
      categoryId: getFormString(formData, "categoryId"),
      unitType: getFormString(formData, "unitType"),
      diameter: getFormString(formData, "diameter"),
      minStock: getFormString(formData, "minStock"),
      unitCost: getFormString(formData, "unitCost"),
    });

    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los campos del producto antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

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

    const created = await prisma.product.create({
      data: {
        sku: input.sku,
        name: input.name,
        description: input.description ?? null,
        categoryId: input.categoryId,
        unitType: input.unitType,
        diameter: input.diameter ?? null,
        currentStock: 0,
        minStock: input.minStock,
        unitCost: new Prisma.Decimal(input.unitCost.toFixed(2)),
        active: true,
      },
      select: { id: true, sku: true },
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Producto ${created.sku} creado correctamente con stock inicial en 0.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return { ok: false, error: error.message };
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe un producto registrado con ese código SKU.",
        fieldErrors: { sku: ["Este SKU ya está registrado en el inventario."] },
      };
    }

    console.error("Error en createProductAction:", error);
    return {
      ok: false,
      error: "No fue posible crear el producto. Intenta nuevamente.",
    };
  }
}

export interface RegisterMovementResultData {
  readonly movementId: string;
  readonly productSku: string;
  readonly previousStock: number;
  readonly newStock: number;
}

export async function registerMovementAction(
  formData: FormData
): Promise<ActionResult<RegisterMovementResultData>> {
  try {
    const sessionUser = await requireRole([Role.ADMIN, Role.BODEGUERO]);

    const parsed = createMovementSchema.safeParse({
      productId: getFormString(formData, "productId"),
      locationId: getFormString(formData, "locationId"),
      thirdPartyId: getFormString(formData, "thirdPartyId"),
      type: getFormString(formData, "type"),
      adjustmentDirection: getFormString(formData, "adjustmentDirection"),
      quantity: getFormString(formData, "quantity"),
      referenceDoc: getFormString(formData, "referenceDoc"),
      notes: getFormString(formData, "notes"),
    });

    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del movimiento antes de registrar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      // Bloqueo pesimista a nivel de fila (FOR UPDATE) para garantizar consistencia atómica del stock
      const rawLockedRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, name, current_stock, active
        FROM products
        WHERE id = ${input.productId}::uuid
        FOR UPDATE
      `;

      const firstRow = rawLockedRows[0];
      if (!firstRow) {
        throw new DomainBusinessError("El producto seleccionado no existe.");
      }

      const lockedProduct = lockedProductRowSchema.parse(firstRow);

      if (!lockedProduct.active) {
        throw new DomainBusinessError(
          `El producto ${lockedProduct.sku} se encuentra inactivo y no admite movimientos.`
        );
      }

      const location = await tx.location.findUnique({
        where: { id: input.locationId },
        select: { id: true },
      });

      if (!location) {
        throw new DomainBusinessError(
          "La bodega o ubicación seleccionada no existe."
        );
      }

      if (input.thirdPartyId) {
        const thirdParty = await tx.thirdParty.findUnique({
          where: { id: input.thirdPartyId },
          select: { id: true },
        });
        if (!thirdParty) {
          throw new DomainBusinessError("El tercero seleccionado no existe.");
        }
      }

      const previousStock = lockedProduct.current_stock;
      const newStock = calculateNextStock(
        previousStock,
        lockedProduct.sku,
        input.type,
        input.quantity,
        input.adjustmentDirection
      );

      const movement = await tx.inventoryMovement.create({
        data: {
          productId: lockedProduct.id,
          userId: sessionUser.userId,
          locationId: input.locationId,
          thirdPartyId: input.thirdPartyId ?? null,
          type: input.type,
          quantity: input.quantity,
          previousStock,
          newStock,
          referenceDoc: input.referenceDoc ?? null,
          notes: input.notes ?? null,
        },
        select: { id: true },
      });

      await tx.product.update({
        where: { id: lockedProduct.id },
        data: { currentStock: newStock },
        select: { id: true },
      });

      return {
        movementId: movement.id,
        productSku: lockedProduct.sku,
        previousStock,
        newStock,
      };
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Movimiento registrado para ${result.productSku} (${result.previousStock} → ${result.newStock}).`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof DomainBusinessError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en registerMovementAction:", error);
    return {
      ok: false,
      error:
        "No fue posible registrar el movimiento de Kardex. Intenta nuevamente.",
    };
  }
}
