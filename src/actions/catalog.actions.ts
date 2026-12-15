"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  Prisma,
  ProductionOrderStatus,
  Role,
  ThirdPartyType,
} from "../generated/prisma/client";
import {
  AuthError,
  canUserViewCosts,
  requirePermission,
} from "../lib/auth/session";
import {
  upsertWorldOfficeCatalogBatch,
  type CatalogBatchUpsertSummary,
} from "../lib/integrations/world-office-catalog";
import { prisma } from "../lib/prisma";
import {
  createCategorySchema,
  createLocationSchema,
  createMachineSchema,
  createThirdPartySchema,
  toggleMachineStatusSchema,
} from "../validations/admin.schema";
import { importCatalogActionPayloadSchema } from "../validations/catalog-import.schema";

export interface AdminFieldErrors {
  readonly [field: string]: readonly string[] | undefined;
}

export type AdminActionResult<TData> =
  | {
      readonly ok: true;
      readonly message: string;
      readonly data: TData;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly fieldErrors?: AdminFieldErrors;
    };

class CatalogDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "CatalogDomainError";
  }
}

const MACHINE_MANAGER_ROLES: readonly Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.PRODUCCION,
];

const CATALOG_IMPORT_ROLES: readonly Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.CONTABILIDAD,
  Role.BODEGUERO,
];

const lockedMachineRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
});

function revalidateCatalogDependents(): void {
  revalidatePath("/dashboard/catalogo");
  revalidatePath("/dashboard/materia-prima");
  revalidatePath("/dashboard/produccion");
  revalidatePath("/dashboard/inventario");
  revalidatePath("/dashboard/reservas");
  revalidatePath("/dashboard/ventas");
  revalidatePath("/dashboard/kardex");
  revalidatePath("/dashboard");
}

function slugifyName(rawName: string): string {
  const normalized = rawName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized.length > 0
    ? normalized.slice(0, 120)
    : `linea-${Date.now()}`;
}

export async function createThirdPartyAction(
  rawInput: unknown
): Promise<AdminActionResult<{ readonly id: string; readonly name: string }>> {
  try {
    const sessionUser = await requirePermission(["CATALOGO_GESTIONAR"]);

    const parsed = createThirdPartySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos del tercero antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    if (
      sessionUser.role !== Role.ADMIN &&
      sessionUser.role !== Role.SUPERADMIN &&
      input.type === ThirdPartyType.PRODUCCION_INTERNA
    ) {
      return {
        ok: false,
        error:
          "Solo el administrador puede crear registros de Producción Interna.",
      };
    }

    const created = await prisma.thirdParty.create({
      data: {
        name: input.name,
        documentNit: input.documentNit ?? null,
        type: input.type,
        contactPhone: input.contactPhone ?? null,
      },
      select: { id: true, name: true },
    });

    revalidateCatalogDependents();

    return {
      ok: true,
      message: `Tercero "${created.name}" registrado correctamente.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof CatalogDomainError) {
      return { ok: false, error: error.message };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe un tercero del mismo tipo con ese NIT / documento.",
      };
    }

    console.error("Error en createThirdPartyAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar el tercero.",
    };
  }
}

export async function createCategoryAction(rawInput: unknown): Promise<
  AdminActionResult<{
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }>
> {
  try {
    await requirePermission(["CATALOGO_GESTIONAR"]);

    const parsed = createCategorySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la categoría antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;
    const baseSlug = slugifyName(input.name);

    const existingBySlug = await prisma.category.findUnique({
      where: { slug: baseSlug },
      select: { id: true },
    });
    const finalSlug = existingBySlug
      ? `${baseSlug}-${Date.now().toString().slice(-4)}`
      : baseSlug;

    const created = await prisma.category.create({
      data: {
        name: input.name,
        description: input.description ?? "",
        slug: finalSlug,
      },
      select: { id: true, name: true, slug: true },
    });

    revalidateCatalogDependents();

    return {
      ok: true,
      message: `Línea / categoría "${created.name}" creada correctamente.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof CatalogDomainError) {
      return { ok: false, error: error.message };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe una categoría con ese nombre.",
      };
    }

    console.error("Error en createCategoryAction:", error);
    return {
      ok: false,
      error: "No fue posible crear la categoría.",
    };
  }
}

export async function createLocationAction(
  rawInput: unknown
): Promise<AdminActionResult<{ readonly id: string; readonly name: string }>> {
  try {
    await requirePermission(["CATALOGO_GESTIONAR"]);

    const parsed = createLocationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la bodega o ubicación antes de guardar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const created = await prisma.location.create({
      data: {
        name: input.name,
        description: input.description ?? "",
      },
      select: { id: true, name: true },
    });

    revalidateCatalogDependents();

    return {
      ok: true,
      message: `Bodega / ubicación "${created.name}" creada correctamente.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof CatalogDomainError) {
      return { ok: false, error: error.message };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe una bodega o ubicación con ese nombre.",
      };
    }

    console.error("Error en createLocationAction:", error);
    return {
      ok: false,
      error: "No fue posible crear la bodega.",
    };
  }
}

export async function createMachineAction(rawInput: unknown): Promise<
  AdminActionResult<{
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }>
> {
  try {
    const sessionUser = await requirePermission(["CATALOGO_GESTIONAR"]);
    if (
      !MACHINE_MANAGER_ROLES.includes(sessionUser.role) &&
      !sessionUser.hasCustomPermissions
    ) {
      throw new AuthError(
        "FORBIDDEN",
        "Solo Gerencia, Superadmin o Producción pueden registrar extrusoras."
      );
    }

    const parsed = createMachineSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Revisa los datos de la máquina extrusora.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const input = parsed.data;

    const created = await prisma.machine.create({
      data: {
        code: input.code,
        name: input.name,
        active: true,
      },
      select: { id: true, code: true, name: true },
    });

    revalidateCatalogDependents();

    return {
      ok: true,
      message: `Máquina ${created.code} (${created.name}) registrada correctamente.`,
      data: created,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof CatalogDomainError) {
      return { ok: false, error: error.message };
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: "Ya existe una máquina con ese código único.",
      };
    }

    console.error("Error en createMachineAction:", error);
    return {
      ok: false,
      error: "No fue posible registrar la máquina extrusora.",
    };
  }
}

export async function toggleMachineStatusAction(rawInput: unknown): Promise<
  AdminActionResult<{
    readonly id: string;
    readonly code: string;
    readonly active: boolean;
  }>
> {
  try {
    const sessionUser = await requirePermission(["CATALOGO_GESTIONAR"]);
    if (
      !MACHINE_MANAGER_ROLES.includes(sessionUser.role) &&
      !sessionUser.hasCustomPermissions
    ) {
      throw new AuthError(
        "FORBIDDEN",
        "Solo Gerencia, Superadmin o Producción pueden activar o desactivar extrusoras."
      );
    }

    const parsed = toggleMachineStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Solicitud inválida para actualizar el estado de la máquina.",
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
        throw new CatalogDomainError("La máquina seleccionada no existe.");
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
          throw new CatalogDomainError(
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

    revalidateCatalogDependents();

    return {
      ok: true,
      message: updated.active
        ? `Máquina ${updated.code} activada y disponible para producción.`
        : `Máquina ${updated.code} marcada como inactiva (mantenimiento / parada).`,
      data: updated,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof CatalogDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en toggleMachineStatusAction:", error);
    return {
      ok: false,
      error: "No fue posible cambiar el estado de la máquina.",
    };
  }
}

export async function importWorldOfficeCatalogAction(
  rawInput: unknown
): Promise<AdminActionResult<CatalogBatchUpsertSummary>> {
  try {
    const sessionUser = await requirePermission([
      "CATALOGO_GESTIONAR",
      "KARDEX_EXPORTAR_WO",
      "INV_CREAR_ITEM",
    ]);

    if (
      !CATALOG_IMPORT_ROLES.includes(sessionUser.role) &&
      !sessionUser.hasCustomPermissions
    ) {
      throw new AuthError(
        "FORBIDDEN",
        "Solo Gerencia, Superadmin, Contabilidad o Almacén pueden importar catálogos de World Office."
      );
    }

    const parsed = importCatalogActionPayloadSchema.safeParse(rawInput);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return {
        ok: false,
        error:
          firstIssue?.message ??
          "El archivo contiene registros inválidos. Revisa el formato y vuelve a intentar.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }

    const payload = parsed.data;
    const allowCostUpdate = canUserViewCosts(sessionUser);

    const summary = await upsertWorldOfficeCatalogBatch(
      payload.kind === "ITEMS"
        ? { items: payload.items }
        : { thirdParties: payload.thirdParties },
      { allowCostUpdate }
    );

    revalidateCatalogDependents();
    revalidatePath("/dashboard/recetas");

    const entityLabel = payload.kind === "ITEMS" ? "ítems" : "terceros";
    return {
      ok: true,
      message: `Homologación de ${entityLabel} completada: ${summary.created} creados, ${summary.updated} actualizados, ${summary.skipped} sin cambios.`,
      data: summary,
    };
  } catch (error: unknown) {
    if (error instanceof AuthError || error instanceof CatalogDomainError) {
      return { ok: false, error: error.message };
    }

    console.error("Error en importWorldOfficeCatalogAction:", error);
    return {
      ok: false,
      error: "No fue posible completar la importación del catálogo.",
    };
  }
}
