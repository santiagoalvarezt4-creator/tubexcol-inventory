import {
  ItemType,
  Prisma,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/client";
import type {
  CatalogImportItemInput,
  CatalogImportThirdPartyInput,
  WoImportItemType,
  WoImportPartyType,
  WoImportUnit,
} from "../../validations/catalog-import.schema";
import { prisma } from "../prisma";
import { normalizeWorldOfficeThirdPartyId } from "./world-office-format";

export interface CatalogBatchErrorEntry {
  readonly entity: "ITEM" | "THIRD_PARTY";
  readonly key: string;
  readonly message: string;
}

export interface CatalogBatchUpsertSummary {
  readonly created: number;
  readonly updated: number;
  readonly skipped: number;
  readonly errors: readonly CatalogBatchErrorEntry[];
}

export interface UpsertWorldOfficeCatalogBatchInput {
  readonly items?: readonly CatalogImportItemInput[];
  readonly thirdParties?: readonly CatalogImportThirdPartyInput[];
}

export interface UpsertWorldOfficeCatalogOptions {
  readonly allowCostUpdate: boolean;
}

function mapWoItemTypeToPrisma(itemType: WoImportItemType): ItemType {
  switch (itemType) {
    case "MATERIA_PRIMA":
      return ItemType.MATERIA_PRIMA;
    case "PRODUCTO_TERMINADO":
      return ItemType.PRODUCTO_TERMINADO;
    case "SCRAP_MOLIDO":
      return ItemType.SCRAP;
    case "INSUMO_CONSUMIBLE":
      return ItemType.INSUMO_CONSUMIBLE;
    case "COMPUESTO":
      return ItemType.COMPUESTO;
    case "SEMI_ELABORADO":
      return ItemType.SEMI_ELABORADO;
  }
}

function mapWoUnitToPrisma(unit: WoImportUnit): UnitType {
  switch (unit) {
    case "UND":
      return UnitType.UNIDAD;
    case "KG":
      return UnitType.KG;
    case "MT":
      return UnitType.METRO_LINEAL;
    case "PZA":
      return UnitType.PIEZA;
    case "GAL":
      return UnitType.GALON;
  }
}

function mapWoPartyTypesToPrisma(
  partyType: WoImportPartyType
): readonly ThirdPartyType[] {
  switch (partyType) {
    case "PROVEEDOR":
      return [ThirdPartyType.PROVEEDOR];
    case "CLIENTE":
      return [ThirdPartyType.CLIENTE];
    case "AMBOS":
      return [ThirdPartyType.CLIENTE, ThirdPartyType.PROVEEDOR];
  }
}

function resolveCategoryIdForNewItem(
  itemType: ItemType,
  name: string,
  categoriesBySlug: ReadonlyMap<string, string>,
  fallbackCategoryId: string
): string {
  if (
    itemType === ItemType.MATERIA_PRIMA ||
    itemType === ItemType.COMPUESTO ||
    itemType === ItemType.SCRAP
  ) {
    return (
      categoriesBySlug.get("materias-primas-compuestos") ?? fallbackCategoryId
    );
  }

  if (itemType === ItemType.INSUMO_CONSUMIBLE) {
    return (
      categoriesBySlug.get("accesorios-soldaduras-pvc") ?? fallbackCategoryId
    );
  }

  const normalizedName = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (normalizedName.includes("sch 40") || normalizedName.includes("sch40")) {
    return categoriesBySlug.get("tuberia-conduit-sch-40") ?? fallbackCategoryId;
  }
  if (normalizedName.includes("conduit")) {
    return categoriesBySlug.get("tuberia-pvc-conduit") ?? fallbackCategoryId;
  }
  if (normalizedName.includes("coextru")) {
    return categoriesBySlug.get("tuberia-coextruida") ?? fallbackCategoryId;
  }
  if (normalizedName.includes("ventilac")) {
    return categoriesBySlug.get("tuberia-ventilacion") ?? fallbackCategoryId;
  }
  if (normalizedName.includes("sanitar") || normalizedName.includes("lluvia")) {
    return (
      categoriesBySlug.get("tuberia-sanitaria-aguas-lluvias") ??
      fallbackCategoryId
    );
  }
  if (normalizedName.includes("presion") || normalizedName.includes("rde")) {
    return categoriesBySlug.get("pvc-presion") ?? fallbackCategoryId;
  }
  if (
    normalizedName.includes("codo") ||
    normalizedName.includes("tee") ||
    normalizedName.includes("union") ||
    normalizedName.includes("soldadura") ||
    normalizedName.includes("limpiador")
  ) {
    return (
      categoriesBySlug.get("accesorios-soldaduras-pvc") ?? fallbackCategoryId
    );
  }

  return fallbackCategoryId;
}

function normalizeMinStockForUnit(
  minStockString: string,
  unitType: UnitType
): Prisma.Decimal {
  const raw = new Prisma.Decimal(minStockString);
  if (unitType === UnitType.UNIDAD || unitType === UnitType.PIEZA) {
    return raw.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  }
  return raw.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
}

function buildUniqueItemBarcode(
  sku: string,
  usedBarcodes: Set<string>
): string {
  const base = `WO-${sku}`.slice(0, 64);
  if (!usedBarcodes.has(base)) {
    usedBarcodes.add(base);
    return base;
  }
  let suffix = 1;
  while (suffix < 10000) {
    const candidate = `${base.slice(0, 58)}-${suffix}`;
    if (!usedBarcodes.has(candidate)) {
      usedBarcodes.add(candidate);
      return candidate;
    }
    suffix += 1;
  }
  const fallback = `WO-${Date.now()}`.slice(0, 64);
  usedBarcodes.add(fallback);
  return fallback;
}

/**
 * Homologa e importa lotes de Ítems y Terceros provenientes de World Office 9.0.3
 * de forma idempotente dentro de `prisma.$transaction`, preservando lotes, saldos
 * y movimientos históricos del Kardex.
 */
export async function upsertWorldOfficeCatalogBatch(
  input: UpsertWorldOfficeCatalogBatchInput,
  options: UpsertWorldOfficeCatalogOptions
): Promise<CatalogBatchUpsertSummary> {
  const itemsInput = input.items ?? [];
  const thirdPartiesInput = input.thirdParties ?? [];

  return prisma.$transaction(
    async (tx) => {
      let created = 0;
      let updated = 0;
      let skipped = 0;
      const errors: CatalogBatchErrorEntry[] = [];

      if (itemsInput.length > 0) {
        const [allCategories, existingItems] = await Promise.all([
          tx.category.findMany({
            select: { id: true, slug: true },
            orderBy: { name: "asc" },
          }),
          tx.item.findMany({
            select: {
              id: true,
              sku: true,
              barcode: true,
              name: true,
              description: true,
              itemType: true,
              unitType: true,
              minStock: true,
              unitCost: true,
              active: true,
            },
          }),
        ]);

        const categoriesBySlug = new Map<string, string>(
          allCategories.map((c) => [c.slug, c.id])
        );
        let fallbackCategoryId =
          categoriesBySlug.get("pvc-presion") ?? allCategories[0]?.id;

        if (!fallbackCategoryId) {
          const defaultCat = await tx.category.create({
            data: {
              name: "Catálogo World Office",
              slug: "catalogo-world-office",
              description:
                "Categoría base creada automáticamente durante la homologación World Office.",
            },
            select: { id: true },
          });
          fallbackCategoryId = defaultCat.id;
          categoriesBySlug.set("catalogo-world-office", defaultCat.id);
        }

        const existingBySku = new Map(
          existingItems.map((item) => [item.sku.toUpperCase(), item])
        );
        const usedBarcodes = new Set(existingItems.map((item) => item.barcode));
        const seenSkusInBatch = new Set<string>();

        for (const row of itemsInput) {
          const sku = row.sku.toUpperCase();
          if (seenSkusInBatch.has(sku)) {
            skipped += 1;
            continue;
          }
          seenSkusInBatch.add(sku);

          const mappedItemType = mapWoItemTypeToPrisma(row.itemType);
          const mappedUnitType = mapWoUnitToPrisma(row.unit);
          const minStockDecimal = normalizeMinStockForUnit(
            row.minStock,
            mappedUnitType
          );
          const averageCostDecimal =
            options.allowCostUpdate && row.averageCost !== undefined
              ? new Prisma.Decimal(row.averageCost).toDecimalPlaces(
                  2,
                  Prisma.Decimal.ROUND_HALF_UP
                )
              : null;

          const existing = existingBySku.get(sku);

          if (existing) {
            const nextUnitCost = averageCostDecimal ?? existing.unitCost;
            const changed =
              existing.name !== row.name ||
              existing.itemType !== mappedItemType ||
              existing.unitType !== mappedUnitType ||
              existing.minStock.comparedTo(minStockDecimal) !== 0 ||
              existing.unitCost.comparedTo(nextUnitCost) !== 0 ||
              existing.active !== row.active;

            if (!changed) {
              skipped += 1;
              continue;
            }

            const updatedRow = await tx.item.update({
              where: { id: existing.id },
              data: {
                name: row.name,
                itemType: mappedItemType,
                unitType: mappedUnitType,
                minStock: minStockDecimal,
                ...(averageCostDecimal ? { unitCost: averageCostDecimal } : {}),
                active: row.active,
              },
              select: {
                id: true,
                sku: true,
                barcode: true,
                name: true,
                description: true,
                itemType: true,
                unitType: true,
                minStock: true,
                unitCost: true,
                active: true,
              },
            });
            existingBySku.set(sku, updatedRow);
            updated += 1;
          } else {
            const barcode = buildUniqueItemBarcode(sku, usedBarcodes);
            const categoryId = resolveCategoryIdForNewItem(
              mappedItemType,
              row.name,
              categoriesBySlug,
              fallbackCategoryId
            );
            const initialCost =
              averageCostDecimal ?? new Prisma.Decimal("0.00");
            const initialDescription = row.salePrice
              ? `Homologado desde World Office · PVP ref.: $${new Prisma.Decimal(row.salePrice).toFixed(2)} COP`
              : "Homologado desde catálogo World Office (TUBEXCOL S. A. S.)";

            const createdRow = await tx.item.create({
              data: {
                sku,
                barcode,
                name: row.name,
                description: initialDescription,
                itemType: mappedItemType,
                isCustomTube: false,
                categoryId,
                unitType: mappedUnitType,
                currentStock: new Prisma.Decimal("0.000"),
                reservedStock: new Prisma.Decimal("0.000"),
                minStock: minStockDecimal,
                unitCost: initialCost,
                active: row.active,
              },
              select: {
                id: true,
                sku: true,
                barcode: true,
                name: true,
                description: true,
                itemType: true,
                unitType: true,
                minStock: true,
                unitCost: true,
                active: true,
              },
            });
            existingBySku.set(sku, createdRow);
            created += 1;
          }
        }
      }

      if (thirdPartiesInput.length > 0) {
        const existingThirdParties = await tx.thirdParty.findMany({
          select: {
            id: true,
            name: true,
            documentNit: true,
            type: true,
            contactPhone: true,
          },
        });

        // Indexa por NIT normalizado + tipo para evitar duplicar terceros previos que tenían guiones
        const existingByKey = new Map<
          string,
          {
            id: string;
            name: string;
            documentNit: string | null;
            type: ThirdPartyType;
            contactPhone: string | null;
          }
        >();

        for (const tp of existingThirdParties) {
          const cleanNit = normalizeWorldOfficeThirdPartyId(tp.documentNit);
          if (!cleanNit) {
            continue;
          }
          const key = `${cleanNit}::${tp.type}`;
          const prev = existingByKey.get(key);
          if (!prev || tp.documentNit === cleanNit) {
            existingByKey.set(key, tp);
          }
        }

        const seenThirdPartyKeysInBatch = new Set<string>();

        for (const row of thirdPartiesInput) {
          const cleanTaxId = normalizeWorldOfficeThirdPartyId(row.taxId);
          if (!cleanTaxId) {
            errors.push({
              entity: "THIRD_PARTY",
              key: row.name,
              message: "NIT/CC vacío tras normalización.",
            });
            continue;
          }

          const targetTypes = mapWoPartyTypesToPrisma(row.partyType);

          for (const targetType of targetTypes) {
            const compositeKey = `${cleanTaxId}::${targetType}`;
            if (seenThirdPartyKeysInBatch.has(compositeKey)) {
              skipped += 1;
              continue;
            }
            seenThirdPartyKeysInBatch.add(compositeKey);

            const existing = existingByKey.get(compositeKey);

            if (existing) {
              const nextPhone = row.phone ?? existing.contactPhone;
              const changed =
                existing.name !== row.name ||
                existing.documentNit !== cleanTaxId ||
                existing.contactPhone !== nextPhone;

              if (!changed) {
                skipped += 1;
                continue;
              }

              const updatedRow = await tx.thirdParty.update({
                where: { id: existing.id },
                data: {
                  name: row.name,
                  documentNit: cleanTaxId,
                  contactPhone: nextPhone,
                },
                select: {
                  id: true,
                  name: true,
                  documentNit: true,
                  type: true,
                  contactPhone: true,
                },
              });
              existingByKey.set(compositeKey, updatedRow);
              updated += 1;
            } else {
              if (!row.active) {
                skipped += 1;
                continue;
              }

              const createdRow = await tx.thirdParty.create({
                data: {
                  name: row.name,
                  documentNit: cleanTaxId,
                  type: targetType,
                  contactPhone: row.phone ?? null,
                },
                select: {
                  id: true,
                  name: true,
                  documentNit: true,
                  type: true,
                  contactPhone: true,
                },
              });
              existingByKey.set(compositeKey, createdRow);
              created += 1;
            }
          }
        }
      }

      return {
        created,
        updated,
        skipped,
        errors,
      };
    },
    {
      maxWait: 10000,
      timeout: 30000,
    }
  );
}
