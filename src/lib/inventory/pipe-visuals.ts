import { ItemType } from "../../generated/prisma/enums";

export type PipeFallbackIconKind =
  "raw-material" | "scrap" | "accessory" | "pipe";

export type ResolvedPipeVisual =
  | {
      readonly kind: "photo";
      readonly src: string;
      readonly lineLabel: string;
    }
  | {
      readonly kind: "icon";
      readonly icon: PipeFallbackIconKind;
      readonly lineLabel: string;
    };

export interface ResolvePipeVisualInput {
  readonly imageUrl?: string | null;
  readonly categoryName?: string | null;
  readonly itemName?: string | null;
  readonly sku?: string | null;
  readonly itemType?: ItemType | null;
}

export const CATALOG_IMAGE_BY_SKU: Readonly<
  Record<string, { readonly src: string; readonly lineLabel: string }>
> = {
  "MP-RES-K67": {
    src: "/images/catalog/mp-resina-pvc.svg",
    lineLabel: "Resina PVC Suspensión K-67",
  },
  "MP-CAR-CAL": {
    src: "/images/catalog/mp-carbonato-calcio.svg",
    lineLabel: "Carbonato de Calcio Micronizado",
  },
  "MP-CER-PAR": {
    src: "/images/catalog/mp-cera-parafinica.svg",
    lineLabel: "Cera Parafínica Industrial",
  },
  "MP-EST-CAZN": {
    src: "/images/catalog/mp-estabilizante-cazn.svg",
    lineLabel: "Estabilizante Térmico Ca-Zn",
  },
  "LIM-PVC-1G": {
    src: "/images/catalog/ins-limpiador-pvc.svg",
    lineLabel: "Limpiador Removedor PVC",
  },
  "SOL-PVC-1G": {
    src: "/images/catalog/ins-soldadura-pvc.svg",
    lineLabel: "Soldadura Líquida PVC",
  },
  "ACC-COD-4-90": {
    src: "/images/catalog/acc-codo-pvc.svg",
    lineLabel: "Codo PVC Sanitario 90°",
  },
  "ACC-TEE-2-PRE": {
    src: "/images/catalog/acc-tee-pvc.svg",
    lineLabel: "Tee PVC Presión",
  },
  "SCR-PVC-MOL": {
    src: "/images/catalog/scr-pvc-molido.svg",
    lineLabel: "Scrap PVC Molido Reutilizable",
  },
};

function normalizeText(value?: string | null): string {
  if (!value) {
    return "";
  }
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const OTHER_ACCESSORY_KEYWORDS: readonly string[] = [
  "union ",
  "adaptador",
  "buje",
  "tapon",
  "reduccion",
];

export function resolvePipeVisual({
  imageUrl,
  categoryName,
  itemName,
  sku,
  itemType,
}: ResolvePipeVisualInput): ResolvedPipeVisual {
  const trimmedUrl = imageUrl?.trim();
  if (trimmedUrl && trimmedUrl.startsWith("/")) {
    return {
      kind: "photo",
      src: trimmedUrl,
      lineLabel:
        itemName?.trim() || categoryName?.trim() || "Catálogo Tubexcol",
    };
  }

  const normalizedSkuUpper = sku?.trim().toUpperCase() ?? "";
  if (normalizedSkuUpper.length > 0) {
    const mappedBySku = CATALOG_IMAGE_BY_SKU[normalizedSkuUpper];
    if (mappedBySku) {
      return {
        kind: "photo",
        src: mappedBySku.src,
        lineLabel: mappedBySku.lineLabel,
      };
    }
  }

  const cat = normalizeText(categoryName);
  const name = normalizeText(itemName);
  const code = normalizeText(sku);
  const combined = `${cat} ${name} ${code}`;

  // 1. Accesorios específicos e insumos químicos antes de evaluar líneas de tubería
  if (name.includes("codo") || code.includes("-cod-")) {
    return {
      kind: "photo",
      src: "/images/catalog/acc-codo-pvc.svg",
      lineLabel: "Codo PVC",
    };
  }

  if (/\btee\b/.test(name) || code.includes("-tee-")) {
    return {
      kind: "photo",
      src: "/images/catalog/acc-tee-pvc.svg",
      lineLabel: "Tee PVC",
    };
  }

  if (
    name.includes("limpiador") ||
    name.includes("removedor") ||
    code.startsWith("lim-")
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/ins-limpiador-pvc.svg",
      lineLabel: "Limpiador Removedor PVC",
    };
  }

  if (
    name.includes("soldadura") ||
    name.includes("cemento") ||
    name.includes("solvente") ||
    code.startsWith("sol-")
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/ins-soldadura-pvc.svg",
      lineLabel: "Soldadura Líquida PVC",
    };
  }

  // 2. Scrap y reproceso
  if (
    itemType === ItemType.SCRAP ||
    name.includes("scrap") ||
    name.includes("molido") ||
    name.includes("reproceso") ||
    code.startsWith("scr-")
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/scr-pvc-molido.svg",
      lineLabel: "Scrap PVC Reproceso",
    };
  }

  // 3. Materias primas y aditivos
  if (
    name.includes("carbonato") ||
    name.includes("calcio") ||
    name.includes("caco3")
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/mp-carbonato-calcio.svg",
      lineLabel: "Carbonato de Calcio Micronizado",
    };
  }

  if (name.includes("cera") || name.includes("parafin")) {
    return {
      kind: "photo",
      src: "/images/catalog/mp-cera-parafinica.svg",
      lineLabel: "Cera Parafínica Industrial",
    };
  }

  if (
    name.includes("estabiliz") ||
    name.includes("ca-zn") ||
    name.includes("cazn")
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/mp-estabilizante-cazn.svg",
      lineLabel: "Estabilizante Térmico Ca-Zn",
    };
  }

  if (
    name.includes("resina") ||
    name.includes("k-67") ||
    name.includes("k67") ||
    itemType === ItemType.MATERIA_PRIMA ||
    itemType === ItemType.COMPUESTO
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/mp-resina-pvc.svg",
      lineLabel: "Materia Prima / Compuesto PVC",
    };
  }

  if (itemType === ItemType.INSUMO_CONSUMIBLE) {
    return {
      kind: "photo",
      src: "/images/catalog/ins-soldadura-pvc.svg",
      lineLabel: "Insumo / Consumible PVC",
    };
  }

  if (
    OTHER_ACCESSORY_KEYWORDS.some((kw) => name.includes(kw)) ||
    (cat.includes("accesorios") && !name.includes("tubo"))
  ) {
    return {
      kind: "icon",
      icon: "accessory",
      lineLabel: "Accesorios y Soldaduras PVC",
    };
  }

  // 4. Fotografías reales de las 6 líneas de tubería Tubexcol (SCH 40 antes que Conduit genérico)
  if (
    combined.includes("sch 40") ||
    combined.includes("sch40") ||
    combined.includes("sch-40")
  ) {
    return {
      kind: "photo",
      src: "/pipes/sch40.jpeg",
      lineLabel: "Tubería Conduit SCH 40",
    };
  }

  if (combined.includes("coextruid") || code.includes("coex")) {
    return {
      kind: "photo",
      src: "/pipes/coextruida.jpeg",
      lineLabel: "Tubería Coextruida",
    };
  }

  if (combined.includes("ventilacion") || code.includes("-ven-")) {
    return {
      kind: "photo",
      src: "/pipes/ventilacion.jpeg",
      lineLabel: "Tubería Ventilación",
    };
  }

  if (
    combined.includes("sanitari") ||
    combined.includes("aguas lluvias") ||
    code.includes("-san-")
  ) {
    return {
      kind: "photo",
      src: "/pipes/sanitaria.jpeg",
      lineLabel: "Tubería Sanitaria y Aguas Lluvias",
    };
  }

  if (combined.includes("conduit") || code.includes("-con-")) {
    return {
      kind: "photo",
      src: "/pipes/conduit.jpeg",
      lineLabel: "Tubería PVC Conduit",
    };
  }

  if (combined.includes("presion") || code.includes("-pre-")) {
    return {
      kind: "photo",
      src: "/pipes/presion.jpeg",
      lineLabel: "PVC Presión",
    };
  }

  // 5. Ilustración genérica de haz de tubería PVC (ej. ítems recién importados desde World Office)
  if (
    name.includes("tubo") ||
    name.includes("tuberia") ||
    code.startsWith("tub-") ||
    itemType === ItemType.PRODUCTO_TERMINADO ||
    itemType === ItemType.SEMI_ELABORADO
  ) {
    return {
      kind: "photo",
      src: "/images/catalog/tub-pvc-generico.svg",
      lineLabel: "Tubería PVC Tubexcol",
    };
  }

  return {
    kind: "icon",
    icon: "pipe",
    lineLabel: "Producto PVC",
  };
}
