"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  Loader2,
  Minus,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  registerMovementAction,
  type ActionFieldErrors,
} from "@/actions/inventory.actions";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MovementType } from "@/generated/prisma/enums";
import { formatInteger } from "@/lib/format";
import {
  MOVEMENT_TYPE_LABELS,
  THIRD_PARTY_TYPE_LABELS,
  UNIT_TYPE_LABELS,
} from "@/lib/inventory/constants";
import type {
  LocationOption,
  ProductSelectOption,
  ThirdPartyOption,
} from "@/lib/queries/inventory.queries";
import type { AdjustmentDirection } from "@/validations/inventory.schema";
import { cn } from "@/lib/utils";

export interface RegisterMovementDialogProps {
  readonly products: readonly ProductSelectOption[];
  readonly locations: readonly LocationOption[];
  readonly thirdParties: readonly ThirdPartyOption[];
  readonly triggerLabel?: string;
  readonly triggerVariant?: "default" | "outline";
  readonly triggerIcon?: "exchange" | "plus" | "minus";
  readonly triggerClassName?: string;
  readonly defaultProductId?: string;
  readonly defaultType?: MovementType;
}

const MOVEMENT_TYPE_OPTIONS: readonly MovementType[] = [
  MovementType.ENTRADA,
  MovementType.SALIDA,
  MovementType.DEVOLUCION,
  MovementType.MERMA,
  MovementType.AJUSTE,
];

const NO_THIRD_PARTY = "__NONE__";

function computePreviewStock(
  currentStock: number,
  type: MovementType,
  quantity: number,
  adjustmentDirection: AdjustmentDirection
): number {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return currentStock;
  }

  switch (type) {
    case MovementType.ENTRADA:
    case MovementType.DEVOLUCION:
      return currentStock + quantity;
    case MovementType.SALIDA:
    case MovementType.MERMA:
      return currentStock - quantity;
    case MovementType.AJUSTE:
      return adjustmentDirection === "DECREASE"
        ? currentStock - quantity
        : currentStock + quantity;
  }
}

export function RegisterMovementDialog({
  products,
  locations,
  thirdParties,
  triggerLabel = "Registrar Movimiento",
  triggerVariant = "outline",
  triggerIcon = "exchange",
  triggerClassName,
  defaultProductId,
  defaultType = MovementType.ENTRADA,
}: RegisterMovementDialogProps): ReactElement {
  const router = useRouter();
  const initialProductId = defaultProductId ?? products[0]?.id ?? "";
  const initialLocationId = locations[0]?.id ?? "";

  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [productId, setProductId] = useState<string>(initialProductId);
  const [locationId, setLocationId] = useState<string>(initialLocationId);
  const [thirdPartyId, setThirdPartyId] = useState<string>(NO_THIRD_PARTY);
  const [type, setType] = useState<MovementType>(defaultType);
  const [adjustmentDirection, setAdjustmentDirection] =
    useState<AdjustmentDirection>("INCREASE");
  const [quantity, setQuantity] = useState<string>("");
  const [referenceDoc, setReferenceDoc] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});

  const selectedProduct = products.find((item) => item.id === productId);
  const parsedQuantity = Number.parseInt(quantity, 10);
  const hasValidQuantity =
    Number.isInteger(parsedQuantity) && parsedQuantity > 0;

  const previewNewStock =
    selectedProduct && hasValidQuantity
      ? computePreviewStock(
          selectedProduct.currentStock,
          type,
          parsedQuantity,
          adjustmentDirection
        )
      : null;

  const wouldBeNegative = previewNewStock !== null && previewNewStock < 0;

  function resetForm(): void {
    setProductId(defaultProductId ?? products[0]?.id ?? "");
    setLocationId(locations[0]?.id ?? "");
    setThirdPartyId(NO_THIRD_PARTY);
    setType(defaultType);
    setAdjustmentDirection("INCREASE");
    setQuantity("");
    setReferenceDoc("");
    setNotes("");
    setErrorMessage(null);
    setFieldErrors({});
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (nextOpen) {
      setProductId(defaultProductId ?? products[0]?.id ?? "");
      setLocationId((current) => current || locations[0]?.id || "");
      setType(defaultType);
    } else {
      resetForm();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.set("productId", productId);
    formData.set("locationId", locationId);
    formData.set("thirdPartyId", thirdPartyId);
    formData.set("type", type);
    formData.set("adjustmentDirection", adjustmentDirection);
    formData.set("quantity", quantity);
    formData.set("referenceDoc", referenceDoc);
    formData.set("notes", notes);

    startTransition(async () => {
      const result = await registerMovementAction(formData);
      if (!result.ok) {
        setErrorMessage(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(result.message);
      setOpen(false);
      resetForm();
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={triggerVariant}
          size="sm"
          disabled={products.length === 0 || locations.length === 0}
          className={cn(
            triggerVariant === "outline"
              ? "h-9 cursor-pointer border-slate-300 bg-white px-3.5 text-slate-800 hover:bg-slate-50"
              : "h-9 cursor-pointer px-3.5",
            triggerClassName
          )}
        >
          {triggerIcon === "plus" ? (
            <Plus className="size-4" />
          ) : triggerIcon === "minus" ? (
            <Minus className="size-4" />
          ) : (
            <ArrowLeftRight className="size-4" />
          )}
          {triggerLabel}
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-lg border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Registrar movimiento de Kardex
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Cada movimiento queda auditado de forma inmutable y actualiza el
            stock atómicamente.
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <div
            role="alert"
            className="border-destructive/40 bg-destructive/5 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-xs"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="movement-product" className="text-slate-800">
              Producto
            </Label>
            <Select
              value={productId}
              onValueChange={setProductId}
              disabled={isPending}
            >
              <SelectTrigger
                id="movement-product"
                className="h-9 w-full bg-white"
                aria-invalid={Boolean(fieldErrors.productId?.[0])}
              >
                <SelectValue placeholder="Selecciona un producto" />
              </SelectTrigger>
              <SelectContent>
                {products.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    <span className="font-mono text-xs">{product.sku}</span>
                    <span>
                      — {product.name} ({formatInteger(product.currentStock)}{" "}
                      {UNIT_TYPE_LABELS[product.unitType]})
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.productId?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.productId[0]}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="movement-type" className="text-slate-800">
                Tipo de movimiento
              </Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  const matched = MOVEMENT_TYPE_OPTIONS.find(
                    (option) => option === value
                  );
                  if (matched) {
                    setType(matched);
                  }
                }}
                disabled={isPending}
              >
                <SelectTrigger
                  id="movement-type"
                  className="h-9 w-full bg-white"
                >
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  {MOVEMENT_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {MOVEMENT_TYPE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="movement-quantity" className="text-slate-800">
                Cantidad
              </Label>
              <Input
                id="movement-quantity"
                name="quantity"
                type="number"
                min={1}
                step={1}
                required
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="Ej. 25"
                disabled={isPending}
                aria-invalid={
                  Boolean(fieldErrors.quantity?.[0]) || wouldBeNegative
                }
                className="h-9 bg-white text-right tabular-nums"
              />
              {fieldErrors.quantity?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.quantity[0]}
                </p>
              ) : null}
            </div>
          </div>

          {type === MovementType.AJUSTE ? (
            <div className="space-y-1.5">
              <Label
                htmlFor="movement-adjustment-direction"
                className="text-slate-800"
              >
                Sentido del ajuste de inventario
              </Label>
              <Select
                value={adjustmentDirection}
                onValueChange={(value) => {
                  if (value === "INCREASE" || value === "DECREASE") {
                    setAdjustmentDirection(value);
                  }
                }}
                disabled={isPending}
              >
                <SelectTrigger
                  id="movement-adjustment-direction"
                  className="h-9 w-full bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INCREASE">
                    Ajuste positivo (+ Suma sobrante al stock)
                  </SelectItem>
                  <SelectItem value="DECREASE">
                    Ajuste negativo (- Resta faltante del stock)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {selectedProduct ? (
            <div
              className={
                wouldBeNegative
                  ? "flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                  : "flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
              }
            >
              <span>
                Stock actual:{" "}
                <strong className="tabular-nums">
                  {formatInteger(selectedProduct.currentStock)}
                </strong>
              </span>
              <span>
                {previewNewStock !== null ? (
                  wouldBeNegative ? (
                    <strong>
                      Stock insuficiente (resultaría{" "}
                      {formatInteger(previewNewStock)})
                    </strong>
                  ) : (
                    <>
                      Stock resultante:{" "}
                      <strong className="text-slate-900 tabular-nums">
                        {formatInteger(previewNewStock)}
                      </strong>
                    </>
                  )
                ) : (
                  "Ingresa una cantidad para calcular el nuevo saldo"
                )}
              </span>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="movement-location" className="text-slate-800">
                Bodega / Ubicación
              </Label>
              <Select
                value={locationId}
                onValueChange={setLocationId}
                disabled={isPending}
              >
                <SelectTrigger
                  id="movement-location"
                  className="h-9 w-full bg-white"
                  aria-invalid={Boolean(fieldErrors.locationId?.[0])}
                >
                  <SelectValue placeholder="Selecciona bodega" />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.locationId?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.locationId[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="movement-third-party" className="text-slate-800">
                Tercero (opcional)
              </Label>
              <Select
                value={thirdPartyId}
                onValueChange={setThirdPartyId}
                disabled={isPending}
              >
                <SelectTrigger
                  id="movement-third-party"
                  className="h-9 w-full bg-white"
                >
                  <SelectValue placeholder="Sin tercero asociado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_THIRD_PARTY}>
                    Sin tercero asociado
                  </SelectItem>
                  {thirdParties.map((thirdParty) => (
                    <SelectItem key={thirdParty.id} value={thirdParty.id}>
                      {thirdParty.name} (
                      {THIRD_PARTY_TYPE_LABELS[thirdParty.type]})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="movement-reference-doc" className="text-slate-800">
              Documento de referencia (opcional)
            </Label>
            <Input
              id="movement-reference-doc"
              name="referenceDoc"
              value={referenceDoc}
              onChange={(event) => setReferenceDoc(event.target.value)}
              placeholder="Ej. REM-1050, FAC-2026-210, OP-2026-009"
              disabled={isPending}
              className="h-9 bg-white font-mono"
            />
            {fieldErrors.referenceDoc?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.referenceDoc[0]}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="movement-notes" className="text-slate-800">
              Observaciones (opcional)
            </Label>
            <Textarea
              id="movement-notes"
              name="notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Motivo del despacho, lote de extrusión, estado de devolución o causa de merma..."
              disabled={isPending}
              className="bg-white"
            />
            {fieldErrors.notes?.[0] ? (
              <p className="text-destructive text-xs">{fieldErrors.notes[0]}</p>
            ) : null}
          </div>

          <DialogFooter className="-mx-5 -mb-5 rounded-b-lg border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => handleOpenChange(false)}
              className="cursor-pointer bg-white"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending || wouldBeNegative}
              className="cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Registrando...
                </>
              ) : (
                "Registrar en Kardex"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
