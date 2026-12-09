"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  createRawMaterialReceiptAction,
  type ReceiptFieldErrors,
} from "@/actions/raw-material.actions";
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
import { ReceiptStatus, Role, UnitType } from "@/generated/prisma/enums";
import type {
  RawMaterialItemOption,
  SupplierOption,
} from "@/lib/queries/raw-material.queries";

const UNIT_SHORT_LABEL: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Unidad",
  [UnitType.METRO_LINEAL]: "Metro lineal",
  [UnitType.PIEZA]: "Pieza",
  [UnitType.GALON]: "Galón",
};

export interface CreateReceiptDialogProps {
  readonly items: readonly RawMaterialItemOption[];
  readonly suppliers: readonly SupplierOption[];
  readonly userRole: Role;
}

export function CreateReceiptDialog({
  items,
  suppliers,
  userRole,
}: CreateReceiptDialogProps): ReactElement {
  const router = useRouter();
  const canChooseInitialStatus =
    userRole === Role.LOGISTICA || userRole === Role.ADMIN;

  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [itemId, setItemId] = useState<string>(items[0]?.id ?? "");
  const [supplierId, setSupplierId] = useState<string>(suppliers[0]?.id ?? "");
  const [quantity, setQuantity] = useState<string>("");
  const [referenceDoc, setReferenceDoc] = useState<string>("");
  const [initialStatus, setInitialStatus] = useState<ReceiptStatus>(
    canChooseInitialStatus
      ? ReceiptStatus.PENDIENTE_CONTABILIDAD
      : ReceiptStatus.PENDIENTE_LOGISTICA
  );
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ReceiptFieldErrors>({});

  const selectedItem = items.find((item) => item.id === itemId);
  const unitLabel = selectedItem
    ? UNIT_SHORT_LABEL[selectedItem.unitType]
    : "Kg";

  function resetForm(): void {
    setItemId(items[0]?.id ?? "");
    setSupplierId(suppliers[0]?.id ?? "");
    setQuantity("");
    setReferenceDoc("");
    setInitialStatus(
      canChooseInitialStatus
        ? ReceiptStatus.PENDIENTE_CONTABILIDAD
        : ReceiptStatus.PENDIENTE_LOGISTICA
    );
    setNotes("");
    setErrorMessage(null);
    setFieldErrors({});
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetForm();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.set("itemId", itemId);
    formData.set("supplierId", supplierId);
    formData.set("quantity", quantity);
    formData.set("referenceDoc", referenceDoc);
    formData.set("initialStatus", initialStatus);
    formData.set("notes", notes);

    startTransition(async () => {
      const result = await createRawMaterialReceiptAction(formData);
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
          disabled={items.length === 0 || suppliers.length === 0}
          className="h-10 cursor-pointer rounded-md px-4 text-sm font-semibold"
        >
          <Plus className="size-4" />
          Registrar Ingreso de MP
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Registrar llegada de Materia Prima
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            El stock solo se suma al almacén cuando Contabilidad valide el costo
            de compra en el paso final.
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
            <Label htmlFor="rm-item" className="text-slate-800">
              Materia prima / Insumo
            </Label>
            <Select
              value={itemId}
              onValueChange={setItemId}
              disabled={isPending}
            >
              <SelectTrigger
                id="rm-item"
                className="h-9 w-full bg-white"
                aria-invalid={Boolean(fieldErrors.itemId?.[0])}
              >
                <SelectValue placeholder="Selecciona materia prima" />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    <span className="font-mono text-xs">{item.sku}</span>
                    <span>
                      {" "}
                      — {item.name} ({UNIT_SHORT_LABEL[item.unitType]})
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.itemId?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.itemId[0]}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rm-supplier" className="text-slate-800">
              Proveedor
            </Label>
            <Select
              value={supplierId}
              onValueChange={setSupplierId}
              disabled={isPending}
            >
              <SelectTrigger
                id="rm-supplier"
                className="h-9 w-full bg-white"
                aria-invalid={Boolean(fieldErrors.supplierId?.[0])}
              >
                <SelectValue placeholder="Selecciona proveedor" />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                    {supplier.documentNit
                      ? ` · NIT ${supplier.documentNit}`
                      : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.supplierId?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.supplierId[0]}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rm-quantity" className="text-slate-800">
                Cantidad recibida ({unitLabel})
              </Label>
              <Input
                id="rm-quantity"
                name="quantity"
                type="text"
                inputMode="decimal"
                required
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="Ej. 1000 o 250.5"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.quantity?.[0])}
                className="h-9 bg-white text-right tabular-nums"
              />
              {fieldErrors.quantity?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.quantity[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rm-reference" className="text-slate-800">
                Documento / Remisión
              </Label>
              <Input
                id="rm-reference"
                name="referenceDoc"
                value={referenceDoc}
                onChange={(event) => setReferenceDoc(event.target.value)}
                placeholder="Ej. REM-4521"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.referenceDoc?.[0])}
                className="h-9 bg-white font-mono"
              />
              {fieldErrors.referenceDoc?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.referenceDoc[0]}
                </p>
              ) : null}
            </div>
          </div>

          {canChooseInitialStatus ? (
            <div className="space-y-1.5">
              <Label htmlFor="rm-initial-status" className="text-slate-800">
                Estado inicial de la recepción
              </Label>
              <Select
                value={initialStatus}
                onValueChange={(value) => {
                  if (
                    value === ReceiptStatus.PENDIENTE_LOGISTICA ||
                    value === ReceiptStatus.PENDIENTE_CONTABILIDAD
                  ) {
                    setInitialStatus(value);
                  }
                }}
                disabled={isPending}
              >
                <SelectTrigger
                  id="rm-initial-status"
                  className="h-9 w-full bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ReceiptStatus.PENDIENTE_CONTABILIDAD}>
                    Enviar directo a Contabilidad (peso ya verificado)
                  </SelectItem>
                  <SelectItem value={ReceiptStatus.PENDIENTE_LOGISTICA}>
                    Dejar en Revisión Logística (pendiente báscula)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="rm-notes" className="text-slate-800">
              Observaciones de llegada (opcional)
            </Label>
            <Textarea
              id="rm-notes"
              name="notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. 5 big-bags sellados sin humedad, certificado COA recibido..."
              disabled={isPending}
              className="bg-white"
            />
          </div>

          <DialogFooter className="-mx-5 -mb-5 rounded-b-md border-t border-slate-200 bg-slate-50 px-5 py-3.5">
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
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Guardar ingreso"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
