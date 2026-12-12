import { Role } from "../../generated/prisma/enums";

export const ALL_ROLES: readonly Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.PRODUCCION,
  Role.OPERARIO_MAQUINA,
  Role.LOGISTICA,
  Role.CONTABILIDAD,
  Role.BODEGUERO,
  Role.VENTAS,
];

export const ASSIGNABLE_BY_ADMIN_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.PRODUCCION,
  Role.OPERARIO_MAQUINA,
  Role.LOGISTICA,
  Role.CONTABILIDAD,
  Role.BODEGUERO,
  Role.VENTAS,
];

export const APP_PERMISSIONS = [
  "MP_VER",
  "MP_REGISTRAR",
  "MP_RECHAZAR",
  "MP_APROBAR_COSTO",
  "RECETAS_VER",
  "PROD_GESTIONAR_RECETAS",
  "PROD_VER",
  "PROD_CREAR_OP",
  "PROD_REPORTAR_TURNO",
  "INV_VER",
  "INV_CREAR_ITEM",
  "INV_MOVER_LOTES",
  "INV_DESACTIVAR_ITEM",
  "RESERVAS_VER",
  "RESERVAS_GESTIONAR",
  "VENTAS_VER",
  "VENTAS_CREAR",
  "VENTAS_DESPACHAR",
  "KARDEX_VER",
  "KARDEX_VER_COSTOS",
  "KARDEX_EXPORTAR_WO",
  "KARDEX_AJUSTE",
  "CATALOGO_GESTIONAR",
  "USUARIOS_GESTIONAR",
] as const;

export type AppPermission = (typeof APP_PERMISSIONS)[number];

const APP_PERMISSION_SET: ReadonlySet<string> = new Set<string>(
  APP_PERMISSIONS
);

export function isAppPermission(value: unknown): value is AppPermission {
  return typeof value === "string" && APP_PERMISSION_SET.has(value);
}

export interface PermissionDefinition {
  readonly code: AppPermission;
  readonly label: string;
}

export interface PermissionModuleGroup {
  readonly groupKey: string;
  readonly title: string;
  readonly permissions: readonly PermissionDefinition[];
}

export const PERMISSION_MODULE_GROUPS: readonly PermissionModuleGroup[] = [
  {
    groupKey: "MATERIA_PRIMA",
    title: "Materia Prima",
    permissions: [
      { code: "MP_VER", label: "Consultar recepciones MP" },
      { code: "MP_REGISTRAR", label: "Registrar llegadas por remisión" },
      { code: "MP_RECHAZAR", label: "Rechazar carga dañada en muelle" },
      {
        code: "MP_APROBAR_COSTO",
        label: "Aprobar costo/factura e ingresar a almacén",
      },
    ],
  },
  {
    groupKey: "PRODUCCION",
    title: "Recetas y Producción",
    permissions: [
      { code: "RECETAS_VER", label: "Consultar recetas y simulador" },
      {
        code: "PROD_GESTIONAR_RECETAS",
        label: "Crear, duplicar y activar recetas",
      },
      { code: "PROD_VER", label: "Consultar máquinas y órdenes OP" },
      { code: "PROD_CREAR_OP", label: "Programar órdenes de producción (OP)" },
      {
        code: "PROD_REPORTAR_TURNO",
        label: "Iniciar máquina y reportar tubos + Scrap",
      },
    ],
  },
  {
    groupKey: "INVENTARIO",
    title: "Inventario y Almacén",
    permissions: [
      { code: "INV_VER", label: "Consultar inventario, lotes y escáner" },
      { code: "INV_CREAR_ITEM", label: "Crear ítems y tubos especiales" },
      {
        code: "INV_MOVER_LOTES",
        label: "Mover lotes y cambiar estado físico",
      },
      {
        code: "INV_DESACTIVAR_ITEM",
        label: "Desactivar / reactivar ítems en catálogo",
      },
    ],
  },
  {
    groupKey: "COMERCIAL",
    title: "Reservas y Ventas",
    permissions: [
      { code: "RESERVAS_VER", label: "Consultar reservas de clientes" },
      {
        code: "RESERVAS_GESTIONAR",
        label: "Crear y liberar reservas bloqueadas",
      },
      { code: "VENTAS_VER", label: "Consultar historial de ventas" },
      {
        code: "VENTAS_CREAR",
        label: "Crear ventas (VTA), precios y devoluciones",
      },
      {
        code: "VENTAS_DESPACHAR",
        label: "Alistar reservas/pedidos y avanzar despacho",
      },
    ],
  },
  {
    groupKey: "AUDITORIA_ADMIN",
    title: "Kardex, Costos y Administración",
    permissions: [
      { code: "KARDEX_VER", label: "Consultar movimientos Kardex" },
      {
        code: "KARDEX_VER_COSTOS",
        label: "Ver costos unitarios y valorización COP",
      },
      {
        code: "KARDEX_EXPORTAR_WO",
        label: "Exportar plantilla World Office (.CSV)",
      },
      {
        code: "KARDEX_AJUSTE",
        label: "Registrar ajustes físicos de auditoría",
      },
      {
        code: "CATALOGO_GESTIONAR",
        label: "Gestionar terceros, máquinas y bodegas",
      },
      {
        code: "USUARIOS_GESTIONAR",
        label: "Gestionar usuarios, aprobación y permisos",
      },
    ],
  },
];

export const DEFAULT_PERMISSIONS_BY_ROLE: Readonly<
  Record<Role, readonly AppPermission[]>
> = {
  [Role.SUPERADMIN]: [...APP_PERMISSIONS],
  [Role.ADMIN]: [
    "MP_VER",
    "RECETAS_VER",
    "PROD_VER",
    "INV_VER",
    "INV_DESACTIVAR_ITEM",
    "RESERVAS_VER",
    "VENTAS_VER",
    "KARDEX_VER",
    "KARDEX_VER_COSTOS",
    "KARDEX_EXPORTAR_WO",
    "KARDEX_AJUSTE",
    "CATALOGO_GESTIONAR",
    "USUARIOS_GESTIONAR",
  ],
  [Role.PRODUCCION]: [
    "RECETAS_VER",
    "PROD_GESTIONAR_RECETAS",
    "PROD_VER",
    "PROD_CREAR_OP",
    "PROD_REPORTAR_TURNO",
    "INV_VER",
    "INV_CREAR_ITEM",
    "INV_DESACTIVAR_ITEM",
    "CATALOGO_GESTIONAR",
  ],
  [Role.OPERARIO_MAQUINA]: ["PROD_VER", "PROD_REPORTAR_TURNO", "INV_VER"],
  [Role.LOGISTICA]: [
    "MP_VER",
    "MP_REGISTRAR",
    "MP_RECHAZAR",
    "INV_VER",
    "INV_MOVER_LOTES",
    "VENTAS_VER",
    "VENTAS_DESPACHAR",
    "CATALOGO_GESTIONAR",
  ],
  [Role.CONTABILIDAD]: [
    "MP_VER",
    "MP_APROBAR_COSTO",
    "RECETAS_VER",
    "INV_VER",
    "VENTAS_VER",
    "KARDEX_VER",
    "KARDEX_VER_COSTOS",
    "KARDEX_EXPORTAR_WO",
  ],
  [Role.BODEGUERO]: [
    "INV_VER",
    "INV_CREAR_ITEM",
    "INV_MOVER_LOTES",
    "INV_DESACTIVAR_ITEM",
    "RESERVAS_VER",
    "RESERVAS_GESTIONAR",
    "VENTAS_VER",
    "VENTAS_DESPACHAR",
    "KARDEX_VER",
  ],
  [Role.VENTAS]: [
    "VENTAS_VER",
    "VENTAS_CREAR",
    "RESERVAS_VER",
    "RESERVAS_GESTIONAR",
    "INV_VER",
    "CATALOGO_GESTIONAR",
  ],
};

export const COST_VISIBLE_ROLES: readonly Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.CONTABILIDAD,
];

export const SALE_PRICE_VISIBLE_ROLES: readonly Role[] = [
  Role.SUPERADMIN,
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
  [Role.SUPERADMIN]: {
    label: "Superadmin (Soporte)",
    shortLabel: "SUPERADMIN",
    areaLabel: "Soporte y Plataforma",
    scopeSummary:
      "Control total de plataforma, contrato/licencia de servicio, soporte técnico, auditoría y gestión global de permisos.",
    costVisibilityLabel: "Autorizada (acceso total de plataforma)",
    canViewCosts: true,
    canRegisterMovements: true,
    canManageUsers: true,
  },
  [Role.ADMIN]: {
    label: "Gerencia General",
    shortLabel: "ADMIN",
    areaLabel: "Gerencia General",
    scopeSummary:
      "Dirección ejecutiva, auditoría de costos y Kardex, aprobación de usuarios, catálogo maestro y ajustes críticos.",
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
  [Role.OPERARIO_MAQUINA]: {
    label: "Operario de Máquina",
    shortLabel: "OPERARIO",
    areaLabel: "Planta de Extrusión",
    scopeSummary:
      "Consulta de órdenes asignadas en extrusora, inicio de corrida y reporte de tubos buenos y Scrap del turno.",
    costVisibilityLabel: "Restringida por rol (sin recetas ni costos)",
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

export interface PermissionSubject {
  readonly role: Role;
  readonly permissions?: readonly AppPermission[];
}

export function parseCustomPermissions(
  raw: unknown
): readonly AppPermission[] | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (!Array.isArray(raw)) {
    return null;
  }
  const unique = new Set<AppPermission>();
  for (const item of raw) {
    if (isAppPermission(item)) {
      unique.add(item);
    }
  }
  return Array.from(unique);
}

export function resolveEffectivePermissions(
  role: Role,
  customPermissions: readonly AppPermission[] | null
): readonly AppPermission[] {
  if (role === Role.SUPERADMIN) {
    return APP_PERMISSIONS;
  }
  if (customPermissions !== null) {
    return customPermissions;
  }
  return DEFAULT_PERMISSIONS_BY_ROLE[role];
}

export function getSubjectPermissions(
  subject: PermissionSubject
): readonly AppPermission[] {
  if (subject.role === Role.SUPERADMIN) {
    return APP_PERMISSIONS;
  }
  return subject.permissions ?? DEFAULT_PERMISSIONS_BY_ROLE[subject.role];
}

export function subjectHasPermission(
  subject: PermissionSubject,
  permission: AppPermission
): boolean {
  if (subject.role === Role.SUPERADMIN) {
    return true;
  }
  return getSubjectPermissions(subject).includes(permission);
}

export function subjectHasAnyPermission(
  subject: PermissionSubject,
  permissions: readonly AppPermission[]
): boolean {
  if (subject.role === Role.SUPERADMIN) {
    return true;
  }
  const active = getSubjectPermissions(subject);
  return permissions.some((perm) => active.includes(perm));
}

export interface RoutePermissionRule {
  readonly prefix: string;
  readonly requiredAnyPermissions: readonly AppPermission[];
}

export const MODULE_ROUTE_RULES: readonly RoutePermissionRule[] = [
  {
    prefix: "/dashboard/usuarios",
    requiredAnyPermissions: ["USUARIOS_GESTIONAR"],
  },
  {
    prefix: "/dashboard/materia-prima",
    requiredAnyPermissions: [
      "MP_VER",
      "MP_REGISTRAR",
      "MP_RECHAZAR",
      "MP_APROBAR_COSTO",
    ],
  },
  {
    prefix: "/dashboard/recetas",
    requiredAnyPermissions: ["RECETAS_VER", "PROD_GESTIONAR_RECETAS"],
  },
  {
    prefix: "/dashboard/produccion",
    requiredAnyPermissions: [
      "PROD_VER",
      "PROD_CREAR_OP",
      "PROD_REPORTAR_TURNO",
    ],
  },
  {
    prefix: "/dashboard/inventario",
    requiredAnyPermissions: [
      "INV_VER",
      "INV_CREAR_ITEM",
      "INV_MOVER_LOTES",
      "INV_DESACTIVAR_ITEM",
    ],
  },
  {
    prefix: "/dashboard/reservas",
    requiredAnyPermissions: ["RESERVAS_VER", "RESERVAS_GESTIONAR"],
  },
  {
    prefix: "/dashboard/ventas",
    requiredAnyPermissions: ["VENTAS_VER", "VENTAS_CREAR", "VENTAS_DESPACHAR"],
  },
  {
    prefix: "/dashboard/kardex",
    requiredAnyPermissions: [
      "KARDEX_VER",
      "KARDEX_EXPORTAR_WO",
      "KARDEX_AJUSTE",
    ],
  },
  {
    prefix: "/dashboard/catalogo",
    requiredAnyPermissions: ["CATALOGO_GESTIONAR"],
  },
];

export function getRoleMetadata(role: Role): RoleMetadata {
  return ROLE_METADATA[role];
}

export function canSubjectViewCosts(subject: PermissionSubject): boolean {
  return subjectHasPermission(subject, "KARDEX_VER_COSTOS");
}

export function canSubjectViewSalePrices(subject: PermissionSubject): boolean {
  return subjectHasAnyPermission(subject, [
    "KARDEX_VER_COSTOS",
    "VENTAS_CREAR",
  ]);
}

export function canSubjectAccessPath(
  subject: PermissionSubject,
  pathname: string
): boolean {
  if (pathname === "/dashboard" || subject.role === Role.SUPERADMIN) {
    return true;
  }

  for (const rule of MODULE_ROUTE_RULES) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return subjectHasAnyPermission(subject, rule.requiredAnyPermissions);
    }
  }

  return true;
}

export function canRoleViewCosts(role: Role): boolean {
  return canSubjectViewCosts({ role });
}

export function canRoleViewSalePrices(role: Role): boolean {
  return canSubjectViewSalePrices({ role });
}

export function canRoleAccessPath(role: Role, pathname: string): boolean {
  return canSubjectAccessPath({ role }, pathname);
}
