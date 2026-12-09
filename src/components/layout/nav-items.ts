import { Role } from "@/generated/prisma/enums";
import { ALL_ROLES } from "@/lib/auth/roles";

export type NavIconKey =
  | "dashboard"
  | "rawMaterial"
  | "recipes"
  | "production"
  | "inventory"
  | "reservations"
  | "sales"
  | "kardex"
  | "catalog"
  | "users";

export interface DashboardNavItem {
  readonly label: string;
  readonly href: string;
  readonly icon: NavIconKey;
  readonly allowedRoles: readonly Role[];
}

/**
 * Menú lateral en el orden lógico de la planta Tubexcol:
 * Recepción MP -> Recetas -> Extrusión -> Inventario y Lotes -> Reservas -> Ventas -> Kardex -> Catálogos -> Usuarios.
 */
export const DASHBOARD_NAV_ITEMS: readonly DashboardNavItem[] = [
  {
    label: "Panel General",
    href: "/dashboard",
    icon: "dashboard",
    allowedRoles: ALL_ROLES,
  },
  {
    label: "Materia Prima",
    href: "/dashboard/materia-prima",
    icon: "rawMaterial",
    allowedRoles: [
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
      Role.BODEGUERO,
      Role.PRODUCCION,
    ],
  },
  {
    label: "Recetas y Fórmulas",
    href: "/dashboard/recetas",
    icon: "recipes",
    allowedRoles: [Role.ADMIN, Role.CONTABILIDAD, Role.PRODUCCION],
  },
  {
    label: "Producción y Máquinas",
    href: "/dashboard/produccion",
    icon: "production",
    allowedRoles: [Role.ADMIN, Role.PRODUCCION, Role.BODEGUERO],
  },
  {
    label: "Inventario y Lotes",
    href: "/dashboard/inventario",
    icon: "inventory",
    allowedRoles: ALL_ROLES,
  },
  {
    label: "Reservas Clientes",
    href: "/dashboard/reservas",
    icon: "reservations",
    allowedRoles: [Role.ADMIN, Role.VENTAS, Role.LOGISTICA, Role.BODEGUERO],
  },
  {
    label: "Ventas y Devoluciones",
    href: "/dashboard/ventas",
    icon: "sales",
    allowedRoles: [
      Role.ADMIN,
      Role.VENTAS,
      Role.LOGISTICA,
      Role.BODEGUERO,
      Role.CONTABILIDAD,
    ],
  },
  {
    label: "Movimientos Kardex",
    href: "/dashboard/kardex",
    icon: "kardex",
    allowedRoles: [
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
      Role.PRODUCCION,
      Role.BODEGUERO,
    ],
  },
  {
    label: "Catálogo y Terceros",
    href: "/dashboard/catalogo",
    icon: "catalog",
    allowedRoles: [
      Role.ADMIN,
      Role.LOGISTICA,
      Role.CONTABILIDAD,
      Role.BODEGUERO,
      Role.VENTAS,
    ],
  },
  {
    label: "Usuarios",
    href: "/dashboard/usuarios",
    icon: "users",
    allowedRoles: [Role.ADMIN],
  },
];

export function getNavItemsForRole(role: Role): readonly DashboardNavItem[] {
  return DASHBOARD_NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}
