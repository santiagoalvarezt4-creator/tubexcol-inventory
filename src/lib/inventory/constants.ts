import {
  ItemType,
  LotStatus,
  MovementType,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/enums";
import { parseDecimalToScaled } from "../decimal-string";

export const ITEM_TYPE_LABELS: Readonly<Record<ItemType, string>> = {
  [ItemType.MATERIA_PRIMA]: "Materia Prima",
  [ItemType.INSUMO_CONSUMIBLE]: "Insumo / Consumible",
  [ItemType.COMPUESTO]: "Compuesto",
  [ItemType.SEMI_ELABORADO]: "Semi Elaborado",
  [ItemType.PRODUCTO_TERMINADO]: "Producto Terminado",
  [ItemType.SCRAP]: "Scrap / Reproceso",
};

export const UNIT_TYPE_LABELS: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kilogramo (Kg)",
  [UnitType.UNIDAD]: "Unidad",
  [UnitType.METRO_LINEAL]: "Metro lineal",
  [UnitType.PIEZA]: "Pieza",
  [UnitType.GALON]: "Galón",
};

export const UNIT_TYPE_SHORT: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Ud",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "Pza",
  [UnitType.GALON]: "Gal",
};

export const LOT_STATUS_LABELS: Readonly<Record<LotStatus, string>> = {
  [LotStatus.EN_PRODUCCION]: "En Producción",
  [LotStatus.EN_ALMACEN]: "En Almacén",
  [LotStatus.EN_TRANSPORTE]: "En Transporte",
  [LotStatus.DEFECTUOSO_REPROCESO]: "Defectuoso / Reproceso",
  [LotStatus.DESPACHADO]: "Despachado",
};

/**
 * Transiciones físicas permitidas por lote (AGENTS.md §4.3).
 * Los estados no terminales también permiten reubicación conservando el mismo estado.
 */
export const LOT_ALLOWED_TRANSITIONS: Readonly<
  Record<LotStatus, readonly LotStatus[]>
> = {
  [LotStatus.EN_PRODUCCION]: [
    LotStatus.EN_PRODUCCION,
    LotStatus.EN_ALMACEN,
    LotStatus.DEFECTUOSO_REPROCESO,
  ],
  [LotStatus.EN_ALMACEN]: [
    LotStatus.EN_ALMACEN,
    LotStatus.EN_TRANSPORTE,
    LotStatus.DEFECTUOSO_REPROCESO,
  ],
  [LotStatus.EN_TRANSPORTE]: [
    LotStatus.EN_TRANSPORTE,
    LotStatus.DESPACHADO,
    LotStatus.EN_ALMACEN,
  ],
  [LotStatus.DEFECTUOSO_REPROCESO]: [],
  [LotStatus.DESPACHADO]: [],
};

export const MOVEMENT_TYPE_LABELS: Readonly<Record<MovementType, string>> = {
  [MovementType.ENTRADA_MP]: "Entrada MP",
  [MovementType.CONSUMO_PRODUCCION]: "Consumo Producción",
  [MovementType.PRODUCCION_TERMINADA]: "Producción Terminada",
  [MovementType.SCRAP_GENERADO]: "Scrap Generado",
  [MovementType.RESERVA_BLOQUEADA]: "Reserva Bloqueada",
  [MovementType.LIBERACION_RESERVA]: "Liberación Reserva",
  [MovementType.VENTA_SALIDA]: "Salida Venta",
  [MovementType.DEVOLUCION_CLIENTE]: "Devolución Cliente",
  [MovementType.AJUSTE]: "Ajuste / Traslado",
};

export const THIRD_PARTY_TYPE_LABELS: Readonly<Record<ThirdPartyType, string>> =
  {
    [ThirdPartyType.CLIENTE]: "Cliente",
    [ThirdPartyType.PROVEEDOR]: "Proveedor",
    [ThirdPartyType.PRODUCCION_INTERNA]: "Producción interna",
  };

export type StockStatus = "OPTIMAL" | "LOW_STOCK" | "OUT_OF_STOCK";

export function getStockStatus(
  currentStock: string | number,
  minStock: string | number
): StockStatus {
  const currentScaled =
    typeof currentStock === "number"
      ? BigInt(Math.round(currentStock * 1000))
      : (parseDecimalToScaled(currentStock, 3) ?? BigInt(0));
  const minScaled =
    typeof minStock === "number"
      ? BigInt(Math.round(minStock * 1000))
      : (parseDecimalToScaled(minStock, 3) ?? BigInt(0));

  if (currentScaled <= BigInt(0)) {
    return "OUT_OF_STOCK";
  }
  if (minScaled > BigInt(0) && currentScaled <= minScaled) {
    return "LOW_STOCK";
  }
  return "OPTIMAL";
}
