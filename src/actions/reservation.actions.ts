"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  ItemType,
  MovementType,
  Prisma,
  ReservationStatus,
  SaleOrderStatus,
  ThirdPartyType,
  UnitType,
  WorldOfficeDocType,
} from "../generated/prisma/client";
import {
  AuthError,
  getCurrentUser,
  requirePermission,
} from "../lib/auth/session";
import { enqueueWorldOfficeSyncRecord } from "../lib/integrations/world-office";
import { prisma } from "../lib/prisma";
import {
  createReservationSchema,
  manageReservationSchema,
} from "../validations/commercial.schema";
import { isValidQuantityForUnit } from "../validations/raw-material.schema";
import { RECIPE_OUTPUT_ITEM_TYPES } from "../validations/recipe.schema";

export interface CommercialFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type CommercialActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: CommercialFieldErrors;
    };

class ReservationDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ReservationDomainError";
  }
}

const decimalValueSchema = z.union([z.string(), z.instanceof(Prisma.Decimal)]);

const lockedItemRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  item_type: z.enum(ItemType),
  unit_type: z.enum(UnitType),
  current_stock: decimalValueSchema,
  reserved_stock: decimalValueSchema,
  active: z.boolean(),
});

const lockedReservationRowSchema = z.object({
  id: z.uuid(),
  reservation_code: z.string(),
  item_id: z.uuid(),
  client_id: z.uuid(),
  quantity: decimalValueSchema,
  status: z.enum(ReservationStatus),
  commitment_date: z.date().nullable(),
  notes: z.string().nullable(),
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

async function generateNextReservationCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const year = getColombiaYear();
  const prefix = `RES-${year}-`;

  const latest = await tx.stockReservation.findFirst({
    where: { reservationCode: { startsWith: prefix } },
    select: { reservationCode: true },
    orderBy: { reservationCode: "desc" },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.reservationCode.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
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

async function resolveWarehouseLocationId(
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
    throw new ReservationDomainError(
      "No existe una ubicación de bodega configurada."
    );
  }
  return fallback.id;
}

export interface CreateReservationResultData {
  readonly id: string;
  readonly reservationCode: string;
}

export async function createReservationAction(
  rawInput: unknown
): Promise<CommercialActionResult<CreateReservationResultData>> {
  try {
    const sessionUser = await requirePermission(["RESERVAS_GESTIONAR"]);

    const parsed = createReservationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la reserva antes de bloquear stock.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const requestedQty = new Prisma.Decimal(input.quantity);

    const client = await prisma.thirdParty.findUnique({
      where: { id: input.clientId },
      select: { id: true, name: true, type: true },
    });

    if (!client || client.type !== ThirdPartyType.CLIENTE) {
      return {
        ok: false,
        error: "El tercero seleccionado debe ser un cliente válido.",
        fieldErrors: { clientId: ["Selecciona un cliente registrado."] },
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      const itemRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, name, item_type, unit_type, current_stock, reserved_stock, active
        FROM items
        WHERE id = ${input.itemId}::uuid
        FOR UPDATE
      `;

      const firstItem = itemRows[0];
      if (!firstItem) {
        throw new ReservationDomainError("El producto seleccionado no existe.");
      }
      const lockedItem = lockedItemRowSchema.parse(firstItem);

      if (!lockedItem.active) {
        throw new ReservationDomainError(
          `El producto ${lockedItem.sku} está inactivo y no puede reservarse.`
        );
      }

      if (!RECIPE_OUTPUT_ITEM_TYPES.includes(lockedItem.item_type)) {
        throw new ReservationDomainError(
          "Solo se pueden reservar productos terminados o semi elaborados."
        );
      }

      if (!isValidQuantityForUnit(input.quantity, lockedItem.unit_type)) {
        throw new ReservationDomainError(
          "La cantidad a reservar debe ser un número entero para este producto."
        );
      }

      const currentStock = new Prisma.Decimal(
        lockedItem.current_stock.toString()
      );
      const reservedStock = new Prisma.Decimal(
        lockedItem.reserved_stock.toString()
      );
      const availableStock = currentStock.sub(reservedStock);

      if (availableStock.comparedTo(requestedQty) < 0) {
        throw new ReservationDomainError(
          `Stock disponible insuficiente para ${lockedItem.sku}. Disponible libre: ${availableStock.toFixed(3)}, solicitado: ${requestedQty.toFixed(3)}.`
        );
      }

      const reservationCode = await generateNextReservationCode(tx);
      const locationId = await resolveWarehouseLocationId(
        tx,
        "Bodega Producto Terminado"
      );

      const newReservedStock = reservedStock.add(requestedQty);

      const reservation = await tx.stockReservation.create({
        data: {
          reservationCode,
          itemId: lockedItem.id,
          clientId: client.id,
          quantity: requestedQty,
          status: ReservationStatus.ACTIVA_BLOQUEADA,
          commitmentDate: parseCommitmentDate(input.commitmentDate),
          createdById: sessionUser.userId,
          notes: input.notes ?? null,
        },
        select: { id: true, reservationCode: true },
      });

      await tx.item.update({
        where: { id: lockedItem.id },
        data: { reservedStock: newReservedStock },
      });

      // RESERVA_BLOQUEADA no mueve stock físico: previousStock == newStock == currentStock (AGENTS.md §4.7)
      await tx.inventoryMovement.create({
        data: {
          itemId: lockedItem.id,
          userId: sessionUser.userId,
          locationId,
          thirdPartyId: client.id,
          type: MovementType.RESERVA_BLOQUEADA,
          quantity: requestedQty,
          previousStock: currentStock,
          newStock: currentStock,
          referenceDoc: reservation.reservationCode,
          notes: `Reserva bloqueada para ${client.name}${input.notes ? ` · ${input.notes}` : ""}`,
        },
      });

      return {
        id: reservation.id,
        reservationCode: reservation.reservationCode,
        itemSku: lockedItem.sku,
      };
    });

    revalidatePath("/dashboard/reservas");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Reserva ${result.reservationCode} creada: stock bloqueado de ${result.itemSku} para ${client.name}.`,
      data: {
        id: result.id,
        reservationCode: result.reservationCode,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ReservationDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createReservationAction:", error);
    return {
      ok: false,
      error: "No fue posible crear la reserva bloqueada.",
    };
  }
}

export interface ManageReservationResultData {
  readonly reservationId: string;
  readonly reservationCode: string;
  readonly status: ReservationStatus;
  readonly saleCode?: string;
}

export async function manageReservationAction(
  rawInput: unknown
): Promise<CommercialActionResult<ManageReservationResultData>> {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      throw new AuthError(
        "UNAUTHENTICATED",
        "Debes iniciar sesión para realizar esta operación."
      );
    }

    const parsed = manageReservationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Solicitud inválida para gestionar la reserva.",
      };
    }

    const input = parsed.data;

    // VENTAS y BODEGUERO gestionan reservas; la salida física de despacho la ejecuta BODEGUERO (o VENTAS/BODEGUERO en gestión)
    const sessionUser =
      input.action === "DESPACHAR"
        ? await requirePermission(["VENTAS_DESPACHAR"])
        : await requirePermission(["RESERVAS_GESTIONAR", "VENTAS_DESPACHAR"]);

    const result = await prisma.$transaction(async (tx) => {
      const reservationRows = await tx.$queryRaw<unknown[]>`
        SELECT id, reservation_code, item_id, client_id, quantity, status, commitment_date, notes
        FROM stock_reservations
        WHERE id = ${input.reservationId}::uuid
        FOR UPDATE
      `;

      const firstRes = reservationRows[0];
      if (!firstRes) {
        throw new ReservationDomainError("La reserva seleccionada no existe.");
      }
      const reservation = lockedReservationRowSchema.parse(firstRes);

      if (reservation.status !== ReservationStatus.ACTIVA_BLOQUEADA) {
        throw new ReservationDomainError(
          `La reserva ${reservation.reservation_code} ya está cerrada (${reservation.status}).`
        );
      }

      const itemRows = await tx.$queryRaw<unknown[]>`
        SELECT id, sku, name, item_type, unit_type, current_stock, reserved_stock, active
        FROM items
        WHERE id = ${reservation.item_id}::uuid
        FOR UPDATE
      `;

      const firstItem = itemRows[0];
      if (!firstItem) {
        throw new ReservationDomainError(
          "El producto de la reserva no existe."
        );
      }
      const lockedItem = lockedItemRowSchema.parse(firstItem);

      const qty = new Prisma.Decimal(reservation.quantity.toString());
      const currentStock = new Prisma.Decimal(
        lockedItem.current_stock.toString()
      );
      const reservedStock = new Prisma.Decimal(
        lockedItem.reserved_stock.toString()
      );

      if (reservedStock.comparedTo(qty) < 0) {
        throw new ReservationDomainError(
          `Inconsistencia de stock reservado en ${lockedItem.sku}. Contacta al administrador.`
        );
      }

      const client = await tx.thirdParty.findUniqueOrThrow({
        where: { id: reservation.client_id },
        select: { id: true, name: true },
      });

      if (input.action === "CANCELAR") {
        const locationId = await resolveWarehouseLocationId(
          tx,
          "Bodega Producto Terminado"
        );
        const nextReservedStock = reservedStock.sub(qty);

        await tx.item.update({
          where: { id: lockedItem.id },
          data: { reservedStock: nextReservedStock },
        });

        await tx.stockReservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.CANCELADA,
            notes: appendNote(
              reservation.notes,
              `Liberada por ${sessionUser.name}${input.notes ? `: ${input.notes}` : ""}`
            ),
          },
        });

        await tx.inventoryMovement.create({
          data: {
            itemId: lockedItem.id,
            userId: sessionUser.userId,
            locationId,
            thirdPartyId: client.id,
            type: MovementType.LIBERACION_RESERVA,
            quantity: qty,
            previousStock: currentStock,
            newStock: currentStock,
            referenceDoc: reservation.reservation_code,
            notes: `Reserva cancelada y stock liberado al disponible (${client.name}).`,
          },
        });

        return {
          reservationId: reservation.id,
          reservationCode: reservation.reservation_code,
          status: ReservationStatus.CANCELADA,
          clientName: client.name,
        };
      }

      // DESPACHAR: libera reserva + descuenta stock físico + genera SaleOrder ENTREGADO (AGENTS.md §4.2)
      if (currentStock.comparedTo(qty) < 0) {
        throw new ReservationDomainError(
          `Stock físico insuficiente para despachar ${reservation.reservation_code} (${lockedItem.sku}).`
        );
      }

      const dispatchLocationId = await resolveWarehouseLocationId(
        tx,
        "Zona Despachos"
      );
      const saleCode = await generateNextSaleCode(tx);

      const saleOrder = await tx.saleOrder.create({
        data: {
          saleCode,
          clientId: client.id,
          status: SaleOrderStatus.ENTREGADO,
          commitmentDate: reservation.commitment_date,
          createdById: sessionUser.userId,
          notes: `Despacho directo desde reserva bloqueada ${reservation.reservation_code}${input.notes ? ` · ${input.notes}` : ""}`,
        },
        select: { id: true, saleCode: true },
      });

      await tx.saleOrderItem.create({
        data: {
          saleOrderId: saleOrder.id,
          itemId: lockedItem.id,
          quantitySold: qty,
          quantityReturned: new Prisma.Decimal("0.000"),
          unitPrice: new Prisma.Decimal("0.00"),
        },
      });

      const nextReservedStock = reservedStock.sub(qty);
      const nextCurrentStock = currentStock.sub(qty);

      await tx.item.update({
        where: { id: lockedItem.id },
        data: {
          reservedStock: nextReservedStock,
          currentStock: nextCurrentStock,
        },
      });

      await tx.stockReservation.update({
        where: { id: reservation.id },
        data: {
          status: ReservationStatus.DESPACHADA,
          notes: appendNote(
            reservation.notes,
            `Despachada en venta ${saleOrder.saleCode} por ${sessionUser.name}`
          ),
        },
      });

      // 1. LIBERACION_RESERVA (sin mover stock físico)
      await tx.inventoryMovement.create({
        data: {
          itemId: lockedItem.id,
          userId: sessionUser.userId,
          locationId: dispatchLocationId,
          thirdPartyId: client.id,
          saleOrderId: saleOrder.id,
          type: MovementType.LIBERACION_RESERVA,
          quantity: qty,
          previousStock: currentStock,
          newStock: currentStock,
          referenceDoc: reservation.reservation_code,
          notes: `Liberación de reserva para despacho exclusivo a ${client.name} (${saleOrder.saleCode}).`,
        },
      });

      // 2. VENTA_SALIDA (descuenta stock físico)
      await tx.inventoryMovement.create({
        data: {
          itemId: lockedItem.id,
          userId: sessionUser.userId,
          locationId: dispatchLocationId,
          thirdPartyId: client.id,
          saleOrderId: saleOrder.id,
          type: MovementType.VENTA_SALIDA,
          quantity: qty,
          previousStock: currentStock,
          newStock: nextCurrentStock,
          referenceDoc: saleOrder.saleCode,
          notes: `Despacho a cliente ${client.name} originado en reserva ${reservation.reservation_code}.`,
        },
      });

      await enqueueWorldOfficeSyncRecord(tx, {
        documentType: WorldOfficeDocType.VENTA,
        referenceCode: saleOrder.saleCode,
        payload: {
          documentType: WorldOfficeDocType.VENTA,
          saleCode: saleOrder.saleCode,
          sourceReservationCode: reservation.reservation_code,
          clientName: client.name,
          items: [
            {
              sku: lockedItem.sku,
              quantitySold: qty.toFixed(3),
              unitPriceCop: "0.00",
              lineTotalCop: "0.00",
            },
          ],
          totalCop: "0.00",
        },
      });

      return {
        reservationId: reservation.id,
        reservationCode: reservation.reservation_code,
        status: ReservationStatus.DESPACHADA,
        saleCode: saleOrder.saleCode,
        clientName: client.name,
      };
    });

    revalidatePath("/dashboard/reservas");
    revalidatePath("/dashboard/ventas");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message:
        result.status === ReservationStatus.DESPACHADA
          ? `Reserva ${result.reservationCode} despachada a ${result.clientName} (Venta ${result.saleCode} creada).`
          : `Reserva ${result.reservationCode} liberada: el stock volvió al disponible.`,
      data: {
        reservationId: result.reservationId,
        reservationCode: result.reservationCode,
        status: result.status,
        saleCode: result.saleCode,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ReservationDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en manageReservationAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar la reserva.",
    };
  }
}
