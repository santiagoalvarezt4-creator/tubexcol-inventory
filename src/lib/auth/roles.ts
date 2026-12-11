import { Role } from "../../generated/prisma/enums";

export const ALL_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.PRODUCCION,
  Role.LOGISTICA,
  Role.CONTABILIDAD,
  Role.BODEGUERO,
  Role.VENTAS,
];

export const COST_VISIBLE_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.CONTABILIDAD,
];

export const SALE_PRICE_VISIBLE_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.CONTABILIDAD,
  Role.VENTAS,
];

export interface RoleMetadata {
  readonly label: string;
  readonly shortLabel: string;
  readonly areaLabel: string;
  readonly scopeSummary: string;
  readonly costVisibilityLabel: string;
  readonly canViewCosts: boolean;
  readonly canRegisterMovements: boolean;
  readonly canManageUsers: boolean;
}

export const ROLE_METADATA: Readonly<Record<Role, RoleMetadata>> = {
  [Role.ADMIN]: {
    label: "Gerencia General",
    shortLabel: "ADMIN",
    areaLabel: "Gerencia General",
    scopeSummary:
      "Dirección ejecutiva, auditoría de costos y Kardex, administración de usuarios, catálogo maestro y ajustes críticos.",
    costVisibilityLabel: "Autorizada (costos unitarios y valorización COP)",
    canViewCosts: true,
    canRegisterMovements: true,
    canManageUsers: true,
  },
  [Role.PRODUCCION]: {
    label: "Ingeniería y Producción",
    shortLabel: "PRODUCCION",
    areaLabel: "Ingeniería y Producción",
    scopeSummary:
      "Formulación de recetas, programación de máquinas extrusoras, liquidación de turnos y registro de scrap.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.LOGISTICA]: {
    label: "Logística y Recepción",
    shortLabel: "LOGISTICA",
    areaLabel: "Logística y Recepción",
    scopeSummary:
      "Recepción física de materia prima por remisión, rechazo de cargas dañadas en muelle y gestión de transporte.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.CONTABILIDAD]: {
    label: "Contabilidad y Costos",
    shortLabel: "CONTABILIDAD",
    areaLabel: "Contabilidad y Costos",
    scopeSummary:
      "Validación de facturas y costos de materia prima para ingreso a almacén, auditoría de márgenes y Kardex.",
    costVisibilityLabel: "Autorizada (costos unitarios y valorización COP)",
    canViewCosts: true,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.BODEGUERO]: {
    label: "Almacén e Inventario",
    shortLabel: "BODEGUERO",
    areaLabel: "Almacén e Inventario",
    scopeSummary:
      "Gestión de lotes físicos, códigos de barras, ubicaciones, reservas en bodega y alistamiento de despachos.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.VENTAS]: {
    label: "Comercial y Ventas",
    shortLabel: "VENTAS",
    areaLabel: "Comercial y Ventas",
    scopeSummary:
      "Atención comercial, reservas bloqueadas por cliente, órdenes de venta y devoluciones ligadas por código VTA.",
    costVisibilityLabel: "Restringida por rol (solo precios de venta)",
    canViewCosts: false,
    canRegisterMovements: false,
    canManageUsers: false,
  },
};

export interface RoutePermissionRule {
  readonly prefix: string;
  readonly allowedRoles: readonly Role[];
}

export const MODULE_ROUTE_RULES: readonly RoutePermissionRule[] = [
  {
    prefix: "/dashboard/usuarios",
    allowedRoles: [Role.ADMIN],
  },
  {
    prefix: "/dashboard/materia-prima",
    allowedRoles: [
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
      Role.BODEGUERO,
      Role.PRODUCCION,
    ],
  },
  {
    prefix: "/dashboard/recetas",
    allowedRoles: [Role.ADMIN, Role.CONTABILIDAD, Role.PRODUCCION],
  },
  {
    prefix: "/dashboard/produccion",
    allowedRoles: [Role.ADMIN, Role.PRODUCCION, Role.BODEGUERO],
  },
  {
    prefix: "/dashboard/inventario",
    allowedRoles: ALL_ROLES,
  },
  {
    prefix: "/dashboard/reservas",
    allowedRoles: [Role.ADMIN, Role.VENTAS, Role.LOGISTICA, Role.BODEGUERO],
  },
  {
    prefix: "/dashboard/ventas",
    allowedRoles: [
      Role.ADMIN,
      Role.VENTAS,
      Role.LOGISTICA,
      Role.BODEGUERO,
      Role.CONTABILIDAD,
    ],
  },
  {
    prefix: "/dashboard/kardex",
    allowedRoles: [
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
      Role.PRODUCCION,
      Role.BODEGUERO,
    ],
  },
  {
    prefix: "/dashboard/catalogo",
    allowedRoles: ALL_ROLES,
  },
];

export function getRoleMetadata(role: Role): RoleMetadata {
  return ROLE_METADATA[role];
}

export function canRoleViewCosts(role: Role): boolean {
  return COST_VISIBLE_ROLES.includes(role);
}

export function canRoleViewSalePrices(role: Role): boolean {
  return SALE_PRICE_VISIBLE_ROLES.includes(role);
}

export function canRoleAccessPath(role: Role, pathname: string): boolean {
  if (pathname === "/dashboard") {
    return true;
  }

  for (const rule of MODULE_ROUTE_RULES) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return rule.allowedRoles.includes(role);
    }
  }

  return true;
}
