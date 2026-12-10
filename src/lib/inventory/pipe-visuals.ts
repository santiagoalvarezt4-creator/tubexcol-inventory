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
  readonly categoryName?: string | null;
  readonly itemName?: string | null;
  readonly sku?: string | null;
  readonly itemType?: ItemType | null;
}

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

const ACCESSORY_KEYWORDS: readonly string[] = [
  "soldadura",
  "limpiador",
  "codo",
  "tee ",
  "union ",
  "adaptador",
  "buje",
  "tapon",
];

export function resolvePipeVisual({
  categoryName,
  itemName,
  sku,
  itemType,
}: ResolvePipeVisualInput): ResolvedPipeVisual {
  if (itemType === ItemType.SCRAP) {
    return {
      kind: "icon",
      icon: "scrap",
      lineLabel: "Scrap PVC Reproceso",
    };
  }

  if (itemType === ItemType.MATERIA_PRIMA || itemType === ItemType.COMPUESTO) {
    return {
      kind: "icon",
      icon: "raw-material",
      lineLabel: "Materia Prima / Compuesto",
    };
  }

  if (itemType === ItemType.INSUMO_CONSUMIBLE) {
    return {
      kind: "icon",
      icon: "accessory",
      lineLabel: "Insumo / Accesorio PVC",
    };
  }

  const cat = normalizeText(categoryName);
  const name = normalizeText(itemName);
  const code = normalizeText(sku);
  const combined = `${cat} ${name} ${code}`;

  if (
    cat.includes("accesorios") ||
    ACCESSORY_KEYWORDS.some((kw) => name.includes(kw))
  ) {
    return {
      kind: "icon",
      icon: "accessory",
      lineLabel: "Accesorios y Soldaduras PVC",
    };
  }

  // Orden específico: SCH 40 antes que Conduit genérico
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

  return {
    kind: "icon",
    icon: "pipe",
    lineLabel: "Producto PVC",
  };
}
