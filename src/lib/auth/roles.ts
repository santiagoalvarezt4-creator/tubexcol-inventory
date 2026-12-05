import { Role } from "../../generated/prisma/enums";

export interface RoleMetadata {
  readonly label: string;
  readonly shortLabel: string;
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
    scopeSummary:
      "Acceso total al inventario, Kardex, catálogos, usuarios y valorización en pesos (COP).",
    costVisibilityLabel: "Autorizada (costos unitarios y valorización COP)",
    canViewCosts: true,
    canRegisterMovements: true,
    canManageUsers: true,
  },
  [Role.BODEGUERO]: {
    label: "Bodeguero",
    shortLabel: "BODEGUERO",
    scopeSummary:
      "Registro operativo de entradas, salidas, devoluciones y mermas en Kardex sin acceso a costos.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: true,
    canManageUsers: false,
  },
  [Role.VENTAS]: {
    label: "Ventas",
    shortLabel: "VENTAS",
    scopeSummary:
      "Consulta de existencias y disponibilidad en tiempo real. Sin permisos de escritura ni costos.",
    costVisibilityLabel: "Restringida por rol (oculto desde servidor)",
    canViewCosts: false,
    canRegisterMovements: false,
    canManageUsers: false,
  },
};

export function getRoleMetadata(role: Role): RoleMetadata {
  return ROLE_METADATA[role];
}
