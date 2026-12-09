"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  ItemType,
  LotStatus,
  MovementType,
  Prisma,
  ReceiptStatus,
  Role,
  ThirdPartyType,
  UnitType,
} from "../generated/prisma/client";
import { AuthError, requireRole } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import {
  advanceReceiptStepSchema,
  createRawMaterialReceiptSchema,
  isValidQuantityForUnit,
  RAW_MATERIAL_ITEM_TYPES,
} from "../validations/raw-material.schema";

export interface ReceiptFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type ReceiptActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: ReceiptFieldErrors;
    };

class ReceiptDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ReceiptDomainError";
  }
}

const decimalValueSchema = z.union([z.string(), z.instanceof(Prisma.Decimal)]);

const lockedReceiptRowSchema = z.object({
  id: z.uuid(),
  receipt_code: z.string(),
  item_id: z.uuid(),
  supplier_id: z.uuid(),
  quantity: decimalValueSchema,
  status: z.enum(ReceiptStatus),
  notes: z.string().nullable(),
});

const lockedItemRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  item_type: z.enum(ItemType),
  unit_type: z.enum(UnitType),
  current_stock: decimalValueSchema,
  active: z.boolean(),
});

function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function getColombiaYear(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
  }).format(new Date());
}

function appendNote(existingNotes: string | null, newEntry: string): string {
  const trimmedNew = newEntry.trim();
  if (!trimmedNew) {
    return existingNotes ?? "";
  }
  if (!existingNotes || existingNotes.trim().length === 0) {
    return trimmedNew;
  }
  return `${existingNotes.trim()} | ${trimmedNew}`;
}

async function generateNextReceiptCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const year = getColombiaYear();
  const prefix = `RMR-${year}-`;

  const latest = await tx.rawMaterialReceipt.findFirst({
    where: {
      receiptCode: { startsWith: prefix },
    },
    select: { receiptCode: true },
    orderBy: { receiptCode: "desc" },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.receiptCode.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

export interface CreateReceiptResultData {
  readonly id: string;
  readonly receiptCode: string;
  readonly status: ReceiptStatus;
}

export async function createRawMaterialReceiptAction(
  formData: FormData
): Promise<ReceiptActionResult<CreateReceiptResultData>> {
  try {
    const sessionUser = await requireRole([
      Role.ADMIN,
      Role.LOGISTICA,
      Role.BODEGUERO,
    ]);

    const parsed = createRawMaterialReceiptSchema.safeParse({
      itemId: getFormString(formData, "itemId"),
      supplierId: getFormString(formData, "supplierId"),
      quantity: getFormString(formData, "quantity"),
      referenceDoc: getFormString(formData, "referenceDoc"),
      initialStatus: getFormString(formData, "initialStatus"),
      notes: getFormString(formData, "notes"),
    });

    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del ingreso de materia prima.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const [item, supplier] = await Promise.all([
      prisma.item.findUnique({
        where: { id: input.itemId },
        select: {
          id: true,
          sku: true,
          itemType: true,
          unitType: true,
          active: true,
        },
      }),
      prisma.thirdParty.findUnique({
        where: { id: input.supplierId },
        select: { id: true, type: true },
      }),
    ]);

    if (!item || !item.active) {
      return {
        ok: false,
        error: "La materia prima seleccionada no existe o está inactiva.",
        fieldErrors: { itemId: ["Selecciona una materia prima activa."] },
      };
    }

    if (!RAW_MATERIAL_ITEM_TYPES.includes(item.itemType)) {
      return {
        ok: false,
        error:
          "Solo se permiten materias primas, insumos consumibles, compuestos o scrap en este módulo.",
        fieldErrors: {
          itemId: ["Este ítem no corresponde a materia prima ni insumo."],
        },
      };
    }

    if (!isValidQuantityForUnit(input.quantity, item.unitType)) {
      return {
        ok: false,
        error: "Este ítem solo admite cantidades enteras sin decimales.",
        fieldErrors: {
          quantity: ["Ingresa una cantidad entera para esta unidad de medida."],
        },
      };
    }

    if (!supplier || supplier.type !== ThirdPartyType.PROVEEDOR) {
      return {
        ok: false,
        error: "El tercero seleccionado debe ser un proveedor válido.",
        fieldErrors: { supplierId: ["Selecciona un proveedor registrado."] },
      };
    }

    // Regla de segregación: BODEGUERO siempre crea en PENDIENTE_LOGISTICA;
    // LOGISTICA y ADMIN pueden dejarlo en PENDIENTE_LOGISTICA o pasarlo directo a PENDIENTE_CONTABILIDAD.
    const resolvedStatus: ReceiptStatus =
      sessionUser.role === Role.BODEGUERO
        ? ReceiptStatus.PENDIENTE_LOGISTICA
        : (input.initialStatus ?? ReceiptStatus.PENDIENTE_CONTABILIDAD);

    const formattedNotesParts: string[] = [];
    if (input.referenceDoc) {
      formattedNotesParts.push(`Remisión: ${input.referenceDoc}`);
    }
    if (input.notes) {
      formattedNotesParts.push(input.notes);
    }

    const created = await prisma.$transaction(async (tx) => {
      const receiptCode = await generateNextReceiptCode(tx);

      return tx.rawMaterialReceipt.create({
        data: {
          receiptCode,
          itemId: item.id,
          supplierId: supplier.id,
          quantity: new Prisma.Decimal(input.quantity),
          // El costo real solo lo valida Contabilidad/Admin al aprobar el ingreso a almacén.
          unitCost: new Prisma.Decimal("0.00"),
          status: resolvedStatus,
          receivedById: sessionUser.userId,
          validatedById:
            resolvedStatus === ReceiptStatus.PENDIENTE_CONTABILIDAD
              ? sessionUser.userId
              : null,
          notes:
            formattedNotesParts.length > 0
              ? formattedNotesParts.join(" | ")
              : null,
        },
        select: {
          id: true,
          receiptCode: true,
          status: true,
        },
      });
    });

    revalidatePath("/dashboard/materia-prima");
    revalidatePath("/dashboard");

    const nextStepText =
      created.status === ReceiptStatus.PENDIENTE_CONTABILIDAD
        ? "enviado a Validación de Contabilidad"
        : "en espera de Revisión de Logística";

    return {
      ok: true,
      message: `Ingreso ${created.receiptCode} registrado (${nextStepText}).`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ReceiptDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createRawMaterialReceiptAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar la recepción de materia prima.",
    };
  }
}

export interface AdvanceReceiptResultData {
  readonly receiptId: string;
  readonly receiptCode: string;
  readonly status: ReceiptStatus;
  readonly lotBarcode?: string;
}

export async function advanceReceiptStepAction(
  formData: FormData
): Promise<ReceiptActionResult<AdvanceReceiptResultData>> {
  try {
    const rawStepAction = getFormString(formData, "stepAction");

    const parsed = advanceReceiptStepSchema.safeParse({
      stepAction: rawStepAction,
      receiptId: getFormString(formData, "receiptId"),
      verifiedQuantity: getFormString(formData, "verifiedQuantity"),
      unitCost: getFormString(formData, "unitCost"),
      locationId: getFormString(formData, "locationId"),
      invoiceRef: getFormString(formData, "invoiceRef"),
      notes: getFormString(formData, "notes"),
      rejectionReason: getFormString(formData, "rejectionReason"),
    });

    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos ingresados para continuar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    if (input.stepAction === "CONFIRM_LOGISTICS") {
      const sessionUser = await requireRole([Role.LOGISTICA, Role.ADMIN]);

      const updated = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<unknown[]>`
          SELECT id, receipt_code, item_id, supplier_id, quantity, status, notes
          FROM raw_material_receipts
          WHERE id = ${input.receiptId}::uuid
          FOR UPDATE
        `;

        const firstRow = rows[0];
        if (!firstRow) {
          throw new ReceiptDomainError("La recepción seleccionada no existe.");
        }
        const receipt = lockedReceiptRowSchema.parse(firstRow);

        if (receipt.status !== ReceiptStatus.PENDIENTE_LOGISTICA) {
          throw new ReceiptDomainError(
            `La recepción ${receipt.receipt_code} ya no está pendiente de revisión logística.`
          );
        }

        const item = await tx.item.findUniqueOrThrow({
          where: { id: receipt.item_id },
          select: { unitType: true },
        });

        let finalQuantity = new Prisma.Decimal(receipt.quantity.toString());
        if (input.verifiedQuantity) {
          if (!isValidQuantityForUnit(input.verifiedQuantity, item.unitType)) {
            throw new ReceiptDomainError(
              "La cantidad confirmada en báscula debe ser un número entero para esta unidad."
            );
          }
          finalQuantity = new Prisma.Decimal(input.verifiedQuantity);
        }

        const logisticsNote = input.notes
          ? `Logística (${sessionUser.name}): ${input.notes}`
          : `Báscula confirmada por ${sessionUser.name}`;

        return tx.rawMaterialReceipt.update({
          where: { id: receipt.id },
          data: {
            quantity: finalQuantity,
            status: ReceiptStatus.PENDIENTE_CONTABILIDAD,
            validatedById: sessionUser.userId,
            notes: appendNote(receipt.notes, logisticsNote),
          },
          select: {
            id: true,
            receiptCode: true,
            status: true,
          },
        });
      });

      revalidatePath("/dashboard/materia-prima");
      revalidatePath("/dashboard");

      return {
        ok: true,
        message: `${updated.receiptCode} confirmado en báscula y enviado a Contabilidad.`,
        data: {
          receiptId: updated.id,
          receiptCode: updated.receiptCode,
          status: updated.status,
        },
      };
    }

    if (input.stepAction === "APPROVE_ACCOUNTING") {
      const sessionUser = await requireRole([Role.CONTABILIDAD, Role.ADMIN]);

      const approved = await prisma.$transaction(async (tx) => {
        const receiptRows = await tx.$queryRaw<unknown[]>`
          SELECT id, receipt_code, item_id, supplier_id, quantity, status, notes
          FROM raw_material_receipts
          WHERE id = ${input.receiptId}::uuid
          FOR UPDATE
        `;

        const firstReceiptRow = receiptRows[0];
        if (!firstReceiptRow) {
          throw new ReceiptDomainError("La recepción seleccionada no existe.");
        }
        const receipt = lockedReceiptRowSchema.parse(firstReceiptRow);

        if (receipt.status !== ReceiptStatus.PENDIENTE_CONTABILIDAD) {
          throw new ReceiptDomainError(
            `La recepción ${receipt.receipt_code} no está lista para aprobación contable.`
          );
        }

        const itemRows = await tx.$queryRaw<unknown[]>`
          SELECT id, sku, name, item_type, unit_type, current_stock, active
          FROM items
          WHERE id = ${receipt.item_id}::uuid
          FOR UPDATE
        `;

        const firstItemRow = itemRows[0];
        if (!firstItemRow) {
          throw new ReceiptDomainError("El ítem asociado ya no existe.");
        }
        const lockedItem = lockedItemRowSchema.parse(firstItemRow);

        if (!lockedItem.active) {
          throw new ReceiptDomainError(
            `El ítem ${lockedItem.sku} está inactivo y no puede recibir stock.`
          );
        }

        const targetLocation = input.locationId
          ? await tx.location.findUnique({
              where: { id: input.locationId },
              select: { id: true, name: true },
            })
          : await tx.location.findFirst({
              where: { name: "Almacén Materias Primas" },
              select: { id: true, name: true },
            });

        const resolvedLocation =
          targetLocation ??
          (await tx.location.findFirst({
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          }));

        if (!resolvedLocation) {
          throw new ReceiptDomainError(
            "No existe ninguna ubicación de almacén configurada para recibir el lote."
          );
        }

        const receiptQty = new Prisma.Decimal(receipt.quantity.toString());
        const verifiedUnitCost = new Prisma.Decimal(input.unitCost);
        const previousStock = new Prisma.Decimal(
          lockedItem.current_stock.toString()
        );
        const newStock = previousStock.add(receiptQty);

        const baseLotBarcode = `LOT-${receipt.receipt_code}`;
        const existingLot = await tx.inventoryLot.findUnique({
          where: { lotBarcode: baseLotBarcode },
          select: { id: true },
        });
        const lotBarcode = existingLot
          ? `${baseLotBarcode}-${Date.now().toString().slice(-4)}`
          : baseLotBarcode;

        const createdLot = await tx.inventoryLot.create({
          data: {
            lotBarcode,
            itemId: lockedItem.id,
            productionOrderId: null,
            locationId: resolvedLocation.id,
            quantity: receiptQty,
            status: LotStatus.EN_ALMACEN,
          },
          select: { id: true, lotBarcode: true },
        });

        const accountingDetails: string[] = [];
        if (input.invoiceRef) {
          accountingDetails.push(`Factura: ${input.invoiceRef}`);
        }
        if (input.notes) {
          accountingDetails.push(input.notes);
        }
        const movementNotes =
          accountingDetails.length > 0
            ? `Aprobado por ${sessionUser.name} (${accountingDetails.join(" · ")})`
            : `Ingreso de materia prima aprobado por ${sessionUser.name} (lote ${createdLot.lotBarcode})`;

        await tx.inventoryMovement.create({
          data: {
            itemId: lockedItem.id,
            userId: sessionUser.userId,
            locationId: resolvedLocation.id,
            thirdPartyId: receipt.supplier_id,
            lotId: createdLot.id,
            type: MovementType.ENTRADA_MP,
            quantity: receiptQty,
            previousStock,
            newStock,
            referenceDoc: receipt.receipt_code,
            notes: movementNotes,
          },
        });

        await tx.item.update({
          where: { id: lockedItem.id },
          data: {
            currentStock: newStock,
            unitCost: verifiedUnitCost,
          },
        });

        await tx.rawMaterialReceipt.update({
          where: { id: receipt.id },
          data: {
            status: ReceiptStatus.APROBADO_ALMACEN,
            unitCost: verifiedUnitCost,
            validatedById: sessionUser.userId,
            notes: appendNote(receipt.notes, movementNotes),
          },
        });

        return {
          receiptId: receipt.id,
          receiptCode: receipt.receipt_code,
          status: ReceiptStatus.APROBADO_ALMACEN,
          lotBarcode: createdLot.lotBarcode,
          itemSku: lockedItem.sku,
        };
      });

      revalidatePath("/dashboard/materia-prima");
      revalidatePath("/dashboard/inventario");
      revalidatePath("/dashboard/kardex");
      revalidatePath("/dashboard");

      return {
        ok: true,
        message: `${approved.receiptCode} aprobado e ingresado a almacén (${approved.itemSku} · Lote ${approved.lotBarcode}).`,
        data: {
          receiptId: approved.receiptId,
          receiptCode: approved.receiptCode,
          status: approved.status,
          lotBarcode: approved.lotBarcode,
        },
      };
    }

    // REJECT: autorizado según etapa actual (Logística en paso 1, Contabilidad en paso 2, Admin en ambas)
    const sessionUser = await requireRole([
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
    ]);

    const rejected = await prisma.$transaction(async (tx) => {
      const receiptRows = await tx.$queryRaw<unknown[]>`
        SELECT id, receipt_code, item_id, supplier_id, quantity, status, notes
        FROM raw_material_receipts
        WHERE id = ${input.receiptId}::uuid
        FOR UPDATE
      `;

      const firstRow = receiptRows[0];
      if (!firstRow) {
        throw new ReceiptDomainError("La recepción seleccionada no existe.");
      }
      const receipt = lockedReceiptRowSchema.parse(firstRow);

      if (
        receipt.status === ReceiptStatus.APROBADO_ALMACEN ||
        receipt.status === ReceiptStatus.RECHAZADO
      ) {
        throw new ReceiptDomainError(
          `La recepción ${receipt.receipt_code} ya se encuentra cerrada y no puede modificarse.`
        );
      }

      if (
        receipt.status === ReceiptStatus.PENDIENTE_LOGISTICA &&
        sessionUser.role !== Role.LOGISTICA &&
        sessionUser.role !== Role.ADMIN
      ) {
        throw new AuthError(
          "FORBIDDEN",
          "Solo Logística o Administración pueden rechazar recepciones en revisión de báscula."
        );
      }

      if (
        receipt.status === ReceiptStatus.PENDIENTE_CONTABILIDAD &&
        sessionUser.role !== Role.CONTABILIDAD &&
        sessionUser.role !== Role.ADMIN
      ) {
        throw new AuthError(
          "FORBIDDEN",
          "Solo Contabilidad o Administración pueden rechazar recepciones en validación de costos."
        );
      }

      const rejectNote = `Rechazado por ${sessionUser.name}: ${input.rejectionReason}`;

      return tx.rawMaterialReceipt.update({
        where: { id: receipt.id },
        data: {
          status: ReceiptStatus.RECHAZADO,
          validatedById: sessionUser.userId,
          notes: appendNote(receipt.notes, rejectNote),
        },
        select: {
          id: true,
          receiptCode: true,
          status: true,
        },
      });
    });

    revalidatePath("/dashboard/materia-prima");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: `Recepción ${rejected.receiptCode} marcada como rechazada sin afectar el inventario.`,
      data: {
        receiptId: rejected.id,
        receiptCode: rejected.receiptCode,
        status: rejected.status,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof ReceiptDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en advanceReceiptStepAction:", error);
    return {
      ok: false,
      error: "No fue posible actualizar el estado de la recepción.",
    };
  }
}
