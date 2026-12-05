import {
  MovementType,
  ThirdPartyType,
  UnitType,
} from "../../generated/prisma/enums";

export const UNIT_TYPE_LABELS: Readonly<Record<UnitType, string>> = {
  [UnitType.UNIDAD_6M]: "Unidad 6m",
  [UnitType.PIEZA]: "Pieza",
  [UnitType.METRO_LINEAL]: "Metro lineal",
  [UnitType.GALON]: "Galón",
};

export const MOVEMENT_TYPE_LABELS: Readonly<Record<MovementType, string>> = {
  [MovementType.ENTRADA]: "Entrada",
  [MovementType.SALIDA]: "Salida",
  [MovementType.AJUSTE]: "Ajuste",
  [MovementType.DEVOLUCION]: "Devolución",
  [MovementType.MERMA]: "Merma",
};

export const THIRD_PARTY_TYPE_LABELS: Readonly<Record<ThirdPartyType, string>> =
  {
    [ThirdPartyType.CLIENTE]: "Cliente",
    [ThirdPartyType.PROVEEDOR]: "Proveedor",
    [ThirdPartyType.PRODUCCION_INTERNA]: "Producción interna",
  };

export type StockStatus = "OPTIMAL" | "LOW_STOCK" | "OUT_OF_STOCK";

export function getStockStatus(
  currentStock: number,
  minStock: number
): StockStatus {
  if (currentStock === 0) {
    return "OUT_OF_STOCK";
  }
  if (currentStock <= minStock) {
    return "LOW_STOCK";
  }
  return "OPTIMAL";
}
