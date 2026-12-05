import { Role } from "@/generated/prisma/enums";

export type NavIconKey =
  "dashboard" | "inventory" | "kardex" | "catalog" | "users";

export interface DashboardNavItem {
  readonly label: string;
  readonly href: string;
  readonly icon: NavIconKey;
  readonly adminOnly?: boolean;
}

export const DASHBOARD_NAV_ITEMS: readonly DashboardNavItem[] = [
  {
    label: "Panel General",
    href: "/dashboard",
    icon: "dashboard",
  },
  {
    label: "Inventario",
    href: "/dashboard/inventario",
    icon: "inventory",
  },
  {
    label: "Movimientos Kardex",
    href: "/dashboard/kardex",
    icon: "kardex",
  },
  {
    label: "Terceros y Bodegas",
    href: "/dashboard/catalogo",
    icon: "catalog",
  },
  {
    label: "Usuarios",
    href: "/dashboard/usuarios",
    icon: "users",
    adminOnly: true,
  },
];

export function getNavItemsForRole(role: Role): readonly DashboardNavItem[] {
  return DASHBOARD_NAV_ITEMS.filter(
    (item) => !item.adminOnly || role === Role.ADMIN
  );
}
