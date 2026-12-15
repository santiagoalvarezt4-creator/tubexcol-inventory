"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  LotStatus,
  MaintenanceStatus,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  QualityVerdict,
  Role,
} from "../generated/prisma/client";
import { AuthError, requirePermission } from "../lib/auth/session";
import { prisma } from "../lib/prisma";
import {
  completeMaintenanceLogSchema,
  createExtruderMachineSchema,
  createMaintenanceLogSchema,
  createQualityInspectionSchema,
  toggleMachineActiveSchema,
} from "../validations/plant-ops.schema";

export interface PlantOpsFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type PlantOpsActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: PlantOpsFieldErrors;
    };

class PlantOpsDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "PlantOpsDomainError";
  }
}

const decimalValueSchema = z.union([z.string(), z.instanceof(Prisma.Decimal)]);

const lockedLotRowSchema = z.object({
  id: z.uuid(),
  lot_barcode: z.string(),
  item_id: z.uuid(),
  production_order_id: z.uuid().nullable(),
  location_id: z.uuid(),
  quantity: decimalValueSchema,
  status: z.enum(LotStatus),
});

const lockedItemRowSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  current_stock: decimalValueSchema,
  reserved_stock: decimalValueSchema,
});

const lockedMachineRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
});

const MACHINE_MANAGER_ROLES: readonly Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.PRODUCCION,
];

async function requireMachineManager(): Promise<void> {
  const sessionUser = await requirePermission([
    "CATALOGO_GESTIONAR",
    "PROD_CREAR_OP",
  ]);
  if (!MACHINE_MANAGER_ROLES.includes(sessionUser.role)) {
    throw new AuthError(
      "FORBIDDEN",
      "Solo Gerencia, Superadmin o Ingeniería y Producción pueden gestionar extrusoras."
    );
  }
}

function revalidateMachineRoutes(): void {
  revalidatePath("/dashboard/produccion");
  revalidatePath("/dashboard/catalogo");
  revalidatePath("/dashboard/kardex");
  revalidatePath("/dashboard");
}

function getColombiaYear(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
  }).format(new Date());
}

async function generateNextInspectionCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const year = getColombiaYear();
  const prefix = `QC-${year}-`;

  const latest = await tx.qualityInspection.findFirst({
    where: { inspectionCode: { startsWith: prefix } },
    select: { inspectionCode: true },
    orderBy: { inspectionCode: "desc" },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.inspectionCode.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

export interface CreateQualityInspectionResultData {
  readonly id: string;
  readonly inspectionCode: string;
  readonly verdict: QualityVerdict;
  readonly blockedLotBarcode: string | null;
}

export async function createQualityInspectionAction(
  rawInput: unknown
): Promise<PlantOpsActionResult<CreateQualityInspectionResultData>> {
  try {
    const sessionUser = await requirePermission([
      "PROD_REPORTAR_TURNO",
      "PROD_CREAR_OP",
    ]);

    const parsed = createQualityInspectionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los valores dimensionales de la inspección NTC.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const inspectionCode = await generateNextInspectionCode(tx);

      let resolvedOrderId = input.productionOrderId ?? null;
      let blockedLotBarcode: string | null = null;

      if (input.lotId) {
        const lotRows = await tx.$queryRaw<unknown[]>`
          SELECT id, lot_barcode, item_id, production_order_id, location_id, quantity, status
          FROM inventory_lots
          WHERE id = ${input.lotId}::uuid
          FOR UPDATE
        `;
        const firstLot = lotRows[0];
        if (!firstLot) {
          throw new PlantOpsDomainError(
            "El lote seleccionado para inspección no existe."
          );
        }
        const lot = lockedLotRowSchema.parse(firstLot);

        if (!resolvedOrderId && lot.production_order_id) {
          resolvedOrderId = lot.production_order_id;
        }

        // Si el dictamen es RECHAZADO_SCRAP, bloqueamos físicamente el lote para despacho comercial
        if (
          input.verdict === QualityVerdict.RECHAZADO_SCRAP &&
          (lot.status === LotStatus.EN_ALMACEN ||
            lot.status === LotStatus.EN_PRODUCCION)
        ) {
          const scrapLocation = await tx.location.findFirst({
            where: { name: "Zona Scrap / Reproceso" },
            select: { id: true, name: true },
          });
          const targetLocationId = scrapLocation?.id ?? lot.location_id;

          if (lot.status === LotStatus.EN_ALMACEN) {
            const itemRows = await tx.$queryRaw<unknown[]>`
              SELECT id, sku, current_stock, reserved_stock
              FROM items
              WHERE id = ${lot.item_id}::uuid
              FOR UPDATE
            `;
            const lockedItem = lockedItemRowSchema.parse(itemRows[0]);
            const currentStock = new Prisma.Decimal(
              lockedItem.current_stock.toString()
            );
            const reservedStock = new Prisma.Decimal(
              lockedItem.reserved_stock.toString()
            );
            const lotQty = new Prisma.Decimal(lot.quantity.toString());
            const available = currentStock.sub(reservedStock);

            if (lotQty.comparedTo(0) > 0 && available.comparedTo(lotQty) < 0) {
              throw new PlantOpsDomainError(
                `El lote ${lot.lot_barcode} está comprometido con stock reservado en ${lockedItem.sku}. Libera la reserva antes de rechazarlo a Scrap.`
              );
            }

            const nextStock =
              lotQty.comparedTo(0) > 0
                ? currentStock.sub(lotQty)
                : currentStock;

            await tx.item.update({
              where: { id: lockedItem.id },
              data: { currentStock: nextStock },
            });

            await tx.inventoryLot.update({
              where: { id: lot.id },
              data: {
                status: LotStatus.DEFECTUOSO_REPROCESO,
                locationId: targetLocationId,
              },
            });

            await tx.inventoryMovement.create({
              data: {
                itemId: lockedItem.id,
                userId: sessionUser.userId,
                locationId: targetLocationId,
                lotId: lot.id,
                productionOrderId: resolvedOrderId,
                type: MovementType.AJUSTE,
                quantity:
                  lotQty.comparedTo(0) > 0
                    ? lotQty
                    : new Prisma.Decimal("0.001"),
                previousStock: currentStock,
                newStock: nextStock,
                referenceDoc: inspectionCode,
                notes: `Rechazo calidad NTC (${inspectionCode}): lote ${lot.lot_barcode} bloqueado para despacho y trasladado a DEFECTUOSO_REPROCESO.${input.notes ? ` · ${input.notes}` : ""}`,
              },
            });
          } else {
            await tx.inventoryLot.update({
              where: { id: lot.id },
              data: {
                status: LotStatus.DEFECTUOSO_REPROCESO,
                locationId: targetLocationId,
              },
            });
          }

          blockedLotBarcode = lot.lot_barcode;
        }
      }

      if (resolvedOrderId) {
        const orderExists = await tx.productionOrder.findUnique({
          where: { id: resolvedOrderId },
          select: { id: true },
        });
        if (!orderExists) {
          throw new PlantOpsDomainError(
            "La orden de producción asociada no existe."
          );
        }
      }

      const created = await tx.qualityInspection.create({
        data: {
          inspectionCode,
          lotId: input.lotId ?? null,
          productionOrderId: resolvedOrderId,
          outerDiameterMm: new Prisma.Decimal(input.outerDiameterMm),
          wallThicknessMm: new Prisma.Decimal(input.wallThicknessMm),
          weightPerMeterKg: new Prisma.Decimal(input.weightPerMeterKg),
          pressureTestPassed: input.pressureTestPassed,
          verdict: input.verdict,
          notes: input.notes ?? null,
          inspectorId: sessionUser.userId,
        },
        select: {
          id: true,
          inspectionCode: true,
          verdict: true,
        },
      });

      return {
        id: created.id,
        inspectionCode: created.inspectionCode,
        verdict: created.verdict,
        blockedLotBarcode,
      };
    });

    revalidatePath("/dashboard/produccion");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/kardex");
    revalidatePath("/dashboard");

    return {
      ok: true,
      message: result.blockedLotBarcode
        ? `Inspección ${result.inspectionCode} registrada (${result.verdict}): lote ${result.blockedLotBarcode} bloqueado para despacho y pasado a reproceso.`
        : `Inspección NTC ${result.inspectionCode} registrada con dictamen ${result.verdict}.`,
      data: result,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof PlantOpsDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createQualityInspectionAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar la inspección de calidad NTC.",
    };
  }
}

export async function createMaintenanceLogAction(rawInput: unknown): Promise<
  PlantOpsActionResult<{
    readonly id: string;
    readonly machineCode: string;
    readonly status: MaintenanceStatus;
  }>
> {
  try {
    const sessionUser = await requirePermission([
      "PROD_CREAR_OP",
      "PROD_REPORTAR_TURNO",
      "CATALOGO_GESTIONAR",
    ]);

    const parsed = createMaintenanceLogSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del mantenimiento o parada antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const machine = await prisma.machine.findUnique({
      where: { id: input.machineId },
      select: { id: true, code: true },
    });

    if (!machine) {
      return {
        ok: false,
        error: "La máquina extrusora seleccionada no existe.",
      };
    }

    const scheduledAt = input.scheduledAt
      ? new Date(`${input.scheduledAt}T08:00:00-05:00`)
      : new Date();
    const completedAt =
      input.status === MaintenanceStatus.COMPLETADO ? new Date() : null;

    const created = await prisma.machineMaintenanceLog.create({
      data: {
        machineId: machine.id,
        type: input.type,
        machineHours: new Prisma.Decimal(input.machineHours),
        description: input.description,
        technicianName: input.technicianName,
        status: input.status,
        scheduledAt,
        completedAt,
        recordedById: sessionUser.userId,
      },
      select: { id: true, status: true },
    });

    revalidatePath("/dashboard/produccion");

    return {
      ok: true,
      message: `Mantenimiento registrado en ${machine.code} (${created.status}).`,
      data: {
        id: created.id,
        machineCode: machine.code,
        status: created.status,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof PlantOpsDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en createMaintenanceLogAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar el evento de mantenimiento.",
    };
  }
}

export async function completeMaintenanceLogAction(rawInput: unknown): Promise<
  PlantOpsActionResult<{
    readonly id: string;
    readonly machineCode: string;
  }>
> {
  try {
    await requirePermission([
      "PROD_CREAR_OP",
      "PROD_REPORTAR_TURNO",
      "CATALOGO_GESTIONAR",
    ]);

    const parsed = completeMaintenanceLogSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Datos inválidos para completar el mantenimiento.",
      };
    }

    const input = parsed.data;

    const existing = await prisma.machineMaintenanceLog.findUnique({
      where: { id: input.maintenanceId },
      select: {
        id: true,
        status: true,
        description: true,
        machine: { select: { code: true } },
      },
    });

    if (!existing) {
      return { ok: false, error: "El registro de mantenimiento no existe." };
    }

    if (existing.status === MaintenanceStatus.COMPLETADO) {
      return {
        ok: false,
        error: "Este mantenimiento ya fue marcado como completado.",
      };
    }

    const nextDescription = input.notes
      ? `${existing.description} | Cierre: ${input.notes}`
      : existing.description;

    await prisma.machineMaintenanceLog.update({
      where: { id: existing.id },
      data: {
        status: MaintenanceStatus.COMPLETADO,
        completedAt: new Date(),
        description: nextDescription,
        ...(input.machineHours
          ? { machineHours: new Prisma.Decimal(input.machineHours) }
          : {}),
      },
    });

    revalidatePath("/dashboard/produccion");

    return {
      ok: true,
      message: `Mantenimiento en ${existing.machine.code} marcado como COMPLETADO.`,
      data: {
        id: existing.id,
        machineCode: existing.machine.code,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en completeMaintenanceLogAction:", error);
    return {
      ok: false,
      error: "No fue posible completar el mantenimiento.",
    };
  }
}

export interface CreateMachineResultData {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
}

export async function createMachineAction(
  rawInput: unknown
): Promise<PlantOpsActionResult<CreateMachineResultData>> {
  try {
    await requireMachineManager();

    const parsed = createExtruderMachineSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la nueva extrusora antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const displayName = input.technicalNotes
      ? `${input.name} — ${input.technicalNotes}`
      : input.name;

    const created = await prisma.machine.create({
      data: {
        code: input.code,
        name: displayName,
        active: true,
      },
      select: { id: true, code: true, name: true, active: true },
    });

    revalidateMachineRoutes();

    return {
      ok: true,
      message: `Extrusora ${created.code} (${created.name}) registrada y habilitada en planta.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof PlantOpsDomainError) {
      return { ok: false, error: error.message };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe una extrusora registrada con ese código.",
        fieldErrors: { code: ["Este código de máquina ya está en uso."] },
      };
    }

    console.error("Error en createMachineAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar la nueva extrusora.",
    };
  }
}

export interface ToggleMachineActiveResultData {
  readonly id: string;
  readonly code: string;
  readonly active: boolean;
}

export async function toggleMachineActiveAction(
  rawInput: unknown
): Promise<PlantOpsActionResult<ToggleMachineActiveResultData>> {
  try {
    await requireMachineManager();

    const parsed = toggleMachineActiveSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Solicitud inválida para actualizar el estado de la extrusora.",
      };
    }

    const input = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const machineRows = await tx.$queryRaw<unknown[]>`
        SELECT id, code, name, active
        FROM machines
        WHERE id = ${input.machineId}::uuid
        FOR UPDATE
      `;

      const firstMachine = machineRows[0];
      if (!firstMachine) {
        throw new PlantOpsDomainError("La extrusora seleccionada no existe.");
      }
      const machine = lockedMachineRowSchema.parse(firstMachine);

      if (!input.active) {
        const runningOrdersCount = await tx.productionOrder.count({
          where: {
            machineId: machine.id,
            status: ProductionOrderStatus.EN_PROCESO,
          },
        });

        if (runningOrdersCount > 0) {
          throw new PlantOpsDomainError(
            `No puedes desactivar ${machine.code} porque tiene una orden de producción EN PROCESO. Finalízala primero.`
          );
        }
      }

      return tx.machine.update({
        where: { id: machine.id },
        data: { active: input.active },
        select: { id: true, code: true, active: true },
      });
    });

    revalidateMachineRoutes();

    return {
      ok: true,
      message: updated.active
        ? `Extrusora ${updated.code} activada y disponible en producción.`
        : `Extrusora ${updated.code} desactivada (mantenimiento / fuera de línea).`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof PlantOpsDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en toggleMachineActiveAction:", error);
    return {
      ok: false,
      error: "No fue posible cambiar el estado de la extrusora.",
    };
  }
}
