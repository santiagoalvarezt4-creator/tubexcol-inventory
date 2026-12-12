"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from "react";
import { AlertCircle, Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface DetectedBarcodeItem {
  readonly rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: HTMLVideoElement): Promise<readonly DetectedBarcodeItem[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: {
    readonly formats?: readonly string[];
  }): BarcodeDetectorInstance;
}

function isBarcodeDetectorConstructor(
  value: unknown
): value is BarcodeDetectorConstructor {
  return typeof value === "function";
}

function getNativeBarcodeDetector(): BarcodeDetectorConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const winRecord: Record<string, unknown> = Object(window);
  const candidate = winRecord.BarcodeDetector;
  if (isBarcodeDetectorConstructor(candidate)) {
    return candidate;
  }
  return null;
}

export interface CameraBarcodeDialogProps {
  readonly onDetected: (barcodeValue: string) => void;
}

export function CameraBarcodeDialog({
  onDetected,
}: CameraBarcodeDialogProps): ReactElement {
  const [open, setOpen] = useState<boolean>(false);
  const [status, setStatus] = useState<
    "starting" | "scanning" | "unsupported" | "error"
  >("starting");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [manualFallbackCode, setManualFallbackCode] = useState<string>("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  function stopCameraStream(): void {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }

  useEffect(() => {
    if (!open) {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    async function startScanner(): Promise<void> {
      const DetectorCtor = getNativeBarcodeDetector();

      if (
        !DetectorCtor ||
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setStatus("unsupported");
        return;
      }

      setStatus("starting");
      setErrorMessage("");

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
          },
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play();
        }

        const detector = new DetectorCtor({
          formats: ["code_128", "code_39", "ean_13", "ean_8", "qr_code"],
        });

        setStatus("scanning");

        intervalId = setInterval(() => {
          const currentVideo = videoRef.current;
          if (
            cancelled ||
            !currentVideo ||
            currentVideo.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA
          ) {
            return;
          }

          void detector
            .detect(currentVideo)
            .then((results) => {
              if (cancelled || results.length === 0) {
                return;
              }
              const raw = results[0]?.rawValue?.trim();
              if (raw && raw.length >= 3) {
                cancelled = true;
                if (intervalId) {
                  clearInterval(intervalId);
                }
                stopCameraStream();
                setOpen(false);
                onDetected(raw.toUpperCase());
                toast.success(`Código leído: ${raw.toUpperCase()}`);
              }
            })
            .catch(() => {
              // Ignorar fotogramas transitorios sin lectura válida
            });
        }, 280);
      } catch (err: unknown) {
        if (!cancelled) {
          setStatus("error");
          setErrorMessage(
            err instanceof Error && err.name === "NotAllowedError"
              ? "Permiso de cámara denegado en el navegador."
              : "No se pudo acceder a la cámara de este dispositivo."
          );
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      if (intervalId) {
        clearInterval(intervalId);
      }
      stopCameraStream();
    };
  }, [open, onDetected]);

  function handleFallbackSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const cleaned = manualFallbackCode.trim().toUpperCase();
    if (cleaned.length < 3) {
      return;
    }
    stopCameraStream();
    setManualFallbackCode("");
    setOpen(false);
    onDetected(cleaned);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          stopCameraStream();
        }
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0 cursor-pointer gap-1.5 border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Camera className="size-4" />
          <span>Cámara</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Camera className="text-primary size-4" />
            Escanear Código Code-128 por Cámara
          </DialogTitle>
          <DialogDescription>
            Apunta la cámara hacia la etiqueta del lote o producto para
            consultarlo al instante.
          </DialogDescription>
        </DialogHeader>

        {status === "starting" || status === "scanning" ? (
          <div className="space-y-2.5">
            <div className="relative aspect-video overflow-hidden rounded-md border border-slate-300 bg-slate-950">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="border-primary/80 pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 border-t-2"
              />
              {status === "starting" ? (
                <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-950/75 text-xs font-medium text-white">
                  <Loader2 className="size-4 animate-spin" />
                  <span>Iniciando cámara...</span>
                </div>
              ) : null}
            </div>
            <p className="text-center text-xs text-slate-500">
              Alinea las barras horizontales dentro del recuadro.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-slate-500" />
              <span>
                {status === "unsupported"
                  ? "Este navegador no soporta detección nativa por cámara (BarcodeDetector). Usa Chrome/Edge en celular o tablet, o digita el código abajo:"
                  : `${errorMessage} Puedes digitar o pegar el código manualmente:`}
              </span>
            </div>

            <form onSubmit={handleFallbackSubmit} className="flex gap-2">
              <Input
                type="text"
                value={manualFallbackCode}
                onChange={(e) => setManualFallbackCode(e.target.value)}
                placeholder="Ej. LOT-SAN3-2026-0010"
                aria-label="Código manual de respaldo"
                className="font-mono text-xs uppercase"
              />
              <Button type="submit" size="sm">
                Consultar
              </Button>
            </form>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              stopCameraStream();
              setOpen(false);
            }}
          >
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
