import { Role } from "../../generated/prisma/enums";

export const ALL_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.LOGISTICA,
  Role.CONTABILIDAD,
  Role.PRODUCCION,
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
    label: "Administrador",
    shortLabel: "ADMIN",
    areaLabel: "Gerencia · Total",
    scopeSummary:
      "Acceso total al ERP de planta, costos, ajustes de inventario, máquinas, recetas y usuarios.",
    costVisibilityLabel: "Autorizada (costos unitarios y valorización COP)",
    canViewCosts: true,
    canRegisterMovements: true,
    canManageUsers: true,
  },
  [Role.LOGISTICA]: {
    label: "Logística",
    shortLabel: "LOGISTICA",
    areaLabel: "Báscula · Despachos",
    scopeSummary:
      "Valida recepciones de materia prima, gestiona despachos y transporte y ejecuta salidas de ventas.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.CONTABILIDAD]: {
    label: "Contabilidad",
    shortLabel: "CONTABILIDAD",
    areaLabel: "Compras · Costos COP",
    scopeSummary:
      "Valida costos y aprueba ingresos de materia prima a almacén; consulta costeo de recetas y valorización.",
    costVisibilityLabel: "Autorizada (costos unitarios y valorización COP)",
    canViewCosts: true,
    canRegisterMovements: false,
    canManageUsers: false,
  },
  [Role.PRODUCCION]: {
    label: "Producción",
    shortLabel: "PRODUCCION",
    areaLabel: "Extrusión · Recetas",
    scopeSummary:
      "Programa y ejecuta órdenes de extrusión por máquina, consumos, producción terminada y scrap.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.BODEGUERO]: {
    label: "Bodeguero",
    shortLabel: "BODEGUERO",
    areaLabel: "Almacén · Lotes",
    scopeSummary:
      "Recibe físicamente materia prima, ubica lotes en almacén y registra despachos o devoluciones.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.VENTAS]: {
    label: "Ventas",
    shortLabel: "VENTAS",
    areaLabel: "Comercial · Reservas",
    scopeSummary:
      "Consulta stock disponible en tiempo real, crea reservas bloqueadas y órdenes de venta.",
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
    allowedRoles: [
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
      Role.BODEGUERO,
      Role.VENTAS,
    ],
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
