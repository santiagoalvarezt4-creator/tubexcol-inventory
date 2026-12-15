import type { ReactElement } from "react";
import Image from "next/image";
import { Cylinder, FlaskConical, Recycle, Wrench } from "lucide-react";
import { ItemType } from "@/generated/prisma/enums";
import {
  resolvePipeVisual,
  type PipeFallbackIconKind,
} from "@/lib/inventory/pipe-visuals";
import { cn } from "@/lib/utils";

export type PipeThumbnailSize = "sm" | "md" | "lg";

export interface PipeThumbnailProps {
  readonly imageUrl?: string | null;
  readonly categoryName?: string | null;
  readonly itemName?: string | null;
  readonly sku?: string | null;
  readonly itemType?: ItemType | null;
  readonly size?: PipeThumbnailSize;
  readonly className?: string;
}

const SIZE_CONFIG: Readonly<
  Record<
    PipeThumbnailSize,
    {
      readonly boxClass: string;
      readonly iconClass: string;
      readonly pixels: number;
    }
  >
> = {
  sm: {
    boxClass: "size-9",
    iconClass: "size-4",
    pixels: 72,
  },
  md: {
    boxClass: "size-11",
    iconClass: "size-4",
    pixels: 88,
  },
  lg: {
    boxClass: "size-14",
    iconClass: "size-5",
    pixels: 112,
  },
};

function FallbackTechnicalIcon({
  kind,
  className,
}: {
  readonly kind: PipeFallbackIconKind;
  readonly className: string;
}): ReactElement {
  switch (kind) {
    case "raw-material":
      return <FlaskConical className={className} />;
    case "scrap":
      return <Recycle className={className} />;
    case "accessory":
      return <Wrench className={className} />;
    case "pipe":
      return <Cylinder className={className} />;
  }
}

export function PipeThumbnail({
  imageUrl,
  categoryName,
  itemName,
  sku,
  itemType,
  size = "md",
  className,
}: PipeThumbnailProps): ReactElement {
  const visual = resolvePipeVisual({
    imageUrl,
    categoryName,
    itemName,
    sku,
    itemType,
  });
  const cfg = SIZE_CONFIG[size];

  if (visual.kind === "photo") {
    const isSvg = visual.src.toLowerCase().endsWith(".svg");
    return (
      <div
        title={visual.lineLabel}
        className={cn(
          "relative shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white",
          cfg.boxClass,
          className
        )}
      >
        <Image
          src={visual.src}
          alt={itemName ?? visual.lineLabel}
          width={cfg.pixels}
          height={cfg.pixels}
          unoptimized={isSvg}
          className={
            isSvg ? "size-full object-contain p-0.5" : "size-full object-cover"
          }
        />
      </div>
    );
  }

  return (
    <div
      title={visual.lineLabel}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400",
        cfg.boxClass,
        className
      )}
    >
      <FallbackTechnicalIcon kind={visual.icon} className={cfg.iconClass} />
    </div>
  );
}
