"use client";

import { useState, type ReactElement } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

export interface TubexcolLogoProps {
  /** Ancho visible del logotipo en píxeles (alto proporcional). */
  readonly width?: number;
  readonly priority?: boolean;
  readonly className?: string;
}

const LOGO_SRC = "/logo-tubexcol.png";
const LOGO_INTRINSIC_WIDTH = 3543;
const LOGO_INTRINSIC_HEIGHT = 621;

/**
 * Logotipo oficial de Tubexcol. Si `public/logo-tubexcol.png` no está disponible,
 * muestra un respaldo tipográfico sobrio "TUBEXCOL · TUBERÍA PVC".
 */
export function TubexcolLogo({
  width = 180,
  priority = false,
  className,
}: TubexcolLogoProps): ReactElement {
  const [imageFailed, setImageFailed] = useState<boolean>(false);

  if (imageFailed) {
    return (
      <span
        role="img"
        aria-label="Tubexcol · Tubería PVC"
        className={cn("inline-flex flex-col leading-none", className)}
      >
        <span className="text-xl font-black tracking-[0.18em] text-current">
          TUBEXCOL
        </span>
        <span className="mt-1 text-[10px] font-semibold tracking-[0.22em] text-current/70">
          · TUBERÍA PVC
        </span>
      </span>
    );
  }

  return (
    <Image
      src={LOGO_SRC}
      alt="Tubexcol · Tubería PVC"
      width={LOGO_INTRINSIC_WIDTH}
      height={LOGO_INTRINSIC_HEIGHT}
      priority={priority}
      onError={() => setImageFailed(true)}
      style={{ width, height: "auto" }}
      className={cn("select-none", className)}
    />
  );
}
