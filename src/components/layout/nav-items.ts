import { Role } from "@/generated/prisma/enums";
import {
  canSubjectAccessPath,
  type AppPermission,
  type PermissionSubject,
} from "@/lib/auth/roles";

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
}

export interface DashboardNavSection {
  readonly title?: string;
  readonly items: readonly DashboardNavItem[];
}

const ITEM_DASHBOARD: DashboardNavItem = {
  label: "Panel General",
  href: "/dashboard",
  icon: "dashboard",
};

const ITEM_RAW_MATERIAL: DashboardNavItem = {
  label: "Materia Prima",
  href: "/dashboard/materia-prima",
  icon: "rawMaterial",
};

const ITEM_RECIPES: DashboardNavItem = {
  label: "Recetas y Fórmulas",
  href: "/dashboard/recetas",
  icon: "recipes",
};

const ITEM_PRODUCTION: DashboardNavItem = {
  label: "Producción y Máquinas",
  href: "/dashboard/produccion",
  icon: "production",
};

const ITEM_INVENTORY: DashboardNavItem = {
  label: "Inventario y Lotes",
  href: "/dashboard/inventario",
  icon: "inventory",
};

const ITEM_RESERVATIONS: DashboardNavItem = {
  label: "Reservas Clientes",
  href: "/dashboard/reservas",
  icon: "reservations",
};

const ITEM_SALES: DashboardNavItem = {
  label: "Ventas y Devoluciones",
  href: "/dashboard/ventas",
  icon: "sales",
};

const ITEM_KARDEX: DashboardNavItem = {
  label: "Movimientos Kardex",
  href: "/dashboard/kardex",
  icon: "kardex",
};

const ITEM_CATALOG: DashboardNavItem = {
  label: "Catálogo y Terceros",
  href: "/dashboard/catalogo",
  icon: "catalog",
};

const ITEM_USERS: DashboardNavItem = {
  label: "Usuarios",
  href: "/dashboard/usuarios",
  icon: "users",
};

const ALL_MODULAR_SECTIONS: readonly DashboardNavSection[] = [
  {
    title: "DIRECCIÓN Y AUDITORÍA",
    items: [ITEM_DASHBOARD, ITEM_KARDEX, ITEM_USERS],
  },
  {
    title: "OPERACIÓN PLANTA",
    items: [ITEM_RAW_MATERIAL, ITEM_RECIPES, ITEM_PRODUCTION, ITEM_INVENTORY],
  },
  {
    title: "COMERCIAL Y MAESTROS",
    items: [ITEM_RESERVATIONS, ITEM_SALES, ITEM_CATALOG],
  },
];

const ROLE_NAV_SECTIONS: Readonly<
  Record<Role, readonly DashboardNavSection[]>
> = {
  [Role.SUPERADMIN]: ALL_MODULAR_SECTIONS,
  [Role.ADMIN]: ALL_MODULAR_SECTIONS,
  [Role.PRODUCCION]: [
    {
      title: "INGENIERÍA Y PRODUCCIÓN",
      items: [ITEM_DASHBOARD, ITEM_PRODUCTION, ITEM_RECIPES, ITEM_INVENTORY],
    },
  ],
  [Role.OPERARIO_MAQUINA]: [
    {
      title: "PLANTA DE EXTRUSIÓN",
      items: [ITEM_DASHBOARD, ITEM_PRODUCTION, ITEM_INVENTORY],
    },
  ],
  [Role.LOGISTICA]: [
    {
      title: "LOGÍSTICA Y RECEPCIÓN",
      items: [ITEM_DASHBOARD, ITEM_RAW_MATERIAL, ITEM_INVENTORY, ITEM_SALES],
    },
  ],
  [Role.CONTABILIDAD]: [
    {
      title: "CONTABILIDAD Y COSTOS",
      items: [ITEM_DASHBOARD, ITEM_RAW_MATERIAL, ITEM_RECIPES, ITEM_KARDEX],
    },
  ],
  [Role.BODEGUERO]: [
    {
      title: "ALMACÉN E INVENTARIO",
      items: [ITEM_DASHBOARD, ITEM_INVENTORY, ITEM_RESERVATIONS, ITEM_KARDEX],
    },
  ],
  [Role.VENTAS]: [
    {
      title: "COMERCIAL Y VENTAS",
      items: [ITEM_DASHBOARD, ITEM_SALES, ITEM_RESERVATIONS, ITEM_INVENTORY],
    },
  ],
};

export interface NavSubject extends PermissionSubject {
  readonly hasCustomPermissions?: boolean;
  readonly permissions?: readonly AppPermission[];
}

export function getNavSectionsForUser(
  subject: NavSubject
): readonly DashboardNavSection[] {
  if (subject.role === Role.SUPERADMIN) {
    return ALL_MODULAR_SECTIONS;
  }

  // Si el usuario tiene customPermissions configurados por casillas,
  // construimos dinámicamente las secciones exactas autorizadas.
  if (subject.hasCustomPermissions) {
    return ALL_MODULAR_SECTIONS.map((section) => ({
      title: section.title,
      items: section.items.filter((item) =>
        canSubjectAccessPath(subject, item.href)
      ),
    })).filter((section) => section.items.length > 0);
  }

  return ROLE_NAV_SECTIONS[subject.role]
    .map((section) => ({
      title: section.title,
      items: section.items.filter((item) =>
        canSubjectAccessPath(subject, item.href)
      ),
    }))
    .filter((section) => section.items.length > 0);
}

export function getNavSectionsForRole(
  role: Role
): readonly DashboardNavSection[] {
  return ROLE_NAV_SECTIONS[role];
}

export function getNavItemsForRole(role: Role): readonly DashboardNavItem[] {
  return ROLE_NAV_SECTIONS[role].flatMap((section) => section.items);
}
