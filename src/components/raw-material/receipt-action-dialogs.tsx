"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Scale, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  advanceReceiptStepAction,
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
import { formatDecimalQuantity } from "@/lib/format";
import type {
  CostAwareReceiptRow,
  StandardReceiptRow,
  WarehouseLocationOption,
} from "@/lib/queries/raw-material.queries";

const UNIT_SHORT_LABEL: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Unidad",
  [UnitType.METRO_LINEAL]: "m",
  [UnitType.PIEZA]: "Pieza",
  [UnitType.GALON]: "Galón",
};

function isCostAwareReceipt(
  receipt: StandardReceiptRow | CostAwareReceiptRow
): receipt is CostAwareReceiptRow {
  return "referenceItemUnitCostCop" in receipt;
}

export interface ReceiptRowActionsProps {
  readonly receipt: StandardReceiptRow | CostAwareReceiptRow;
  readonly userRole: Role;
  readonly locations: readonly WarehouseLocationOption[];
}

export function ReceiptRowActions({
  receipt,
  userRole,
  locations,
}: ReceiptRowActionsProps): ReactElement {
  const canConfirmLogistics =
    receipt.status === ReceiptStatus.PENDIENTE_LOGISTICA &&
    userRole === Role.LOGISTICA;

  const canRejectPhysicalLoad =
    receipt.status === ReceiptStatus.PENDIENTE_CONTABILIDAD &&
    userRole === Role.LOGISTICA;

  const canApproveAccounting =
    receipt.status === ReceiptStatus.PENDIENTE_CONTABILIDAD &&
    userRole === Role.CONTABILIDAD;

  if (receipt.status === ReceiptStatus.APROBADO_ALMACEN) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
        <span className="size-1.5 rounded-full bg-emerald-500" />
        En almacén
      </span>
    );
  }

  if (receipt.status === ReceiptStatus.RECHAZADO) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
        <span className="size-1.5 rounded-full bg-red-500" />
        Cerrado
      </span>
    );
  }

  if (canConfirmLogistics) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <ConfirmLogisticsDialog receipt={receipt} />
        <RejectReceiptDialog receipt={receipt} />
      </div>
    );
  }

  if (canApproveAccounting) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <ApproveAccountingDialog receipt={receipt} locations={locations} />
      </div>
    );
  }

  if (canRejectPhysicalLoad) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <RejectReceiptDialog receipt={receipt} />
      </div>
    );
  }

  return (
    <span className="text-xs text-slate-500">
      {receipt.status === ReceiptStatus.PENDIENTE_LOGISTICA
        ? "En revisión báscula"
        : "En validación contable"}
    </span>
  );
}

interface ConfirmLogisticsDialogProps {
  readonly receipt: StandardReceiptRow;
}

function ConfirmLogisticsDialog({
  receipt,
}: ConfirmLogisticsDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [verifiedQuantity, setVerifiedQuantity] = useState<string>(
    receipt.quantity
  );
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ReceiptFieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.set("stepAction", "CONFIRM_LOGISTICS");
    formData.set("receiptId", receipt.id);
    formData.set("verifiedQuantity", verifiedQuantity);
    formData.set("notes", notes);

    startTransition(async () => {
      const result = await advanceReceiptStepAction(formData);
      if (!result.ok) {
        setErrorMessage(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          className="h-8 cursor-pointer rounded-md px-3 text-xs font-semibold"
        >
          <Scale className="size-3.5" />
          Confirmar Báscula
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Confirmar báscula · {receipt.receiptCode}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Verifica la cantidad física recibida de{" "}
            <strong className="text-slate-900">{receipt.item.name}</strong>{" "}
            antes de enviarla a Contabilidad.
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
            <Label htmlFor={`scale-${receipt.id}`} className="text-slate-800">
              Cantidad confirmada en báscula (
              {UNIT_SHORT_LABEL[receipt.item.unitType]})
            </Label>
            <Input
              id={`scale-${receipt.id}`}
              type="text"
              inputMode="decimal"
              required
              value={verifiedQuantity}
              onChange={(event) => setVerifiedQuantity(event.target.value)}
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.verifiedQuantity?.[0])}
              className="h-9 bg-white text-right tabular-nums"
            />
            {fieldErrors.verifiedQuantity?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.verifiedQuantity[0]}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor={`scale-notes-${receipt.id}`}
              className="text-slate-800"
            >
              Nota de revisión física (opcional)
            </Label>
            <Textarea
              id={`scale-notes-${receipt.id}`}
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Pesaje conforme en báscula de patio, sacos íntegros."
              disabled={isPending}
              className="bg-white"
            />
          </div>

          <DialogFooter className="-mx-5 -mb-5 rounded-b-md border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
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
                  Confirmando...
                </>
              ) : (
                "Confirmar y enviar a Contabilidad"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ApproveAccountingDialogProps {
  readonly receipt: StandardReceiptRow | CostAwareReceiptRow;
  readonly locations: readonly WarehouseLocationOption[];
}

function ApproveAccountingDialog({
  receipt,
  locations,
}: ApproveAccountingDialogProps): ReactElement {
  const router = useRouter();
  const defaultLocationId =
    locations.find((loc) => loc.name === "Almacén Materias Primas")?.id ??
    locations[0]?.id ??
    "";

  const initialCost = isCostAwareReceipt(receipt)
    ? receipt.unitCostCop !== "0.00"
      ? receipt.unitCostCop
      : receipt.referenceItemUnitCostCop
    : "";

  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [unitCost, setUnitCost] = useState<string>(initialCost);
  const [locationId, setLocationId] = useState<string>(defaultLocationId);
  const [invoiceRef, setInvoiceRef] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ReceiptFieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.set("stepAction", "APPROVE_ACCOUNTING");
    formData.set("receiptId", receipt.id);
    formData.set("unitCost", unitCost);
    formData.set("locationId", locationId);
    formData.set("invoiceRef", invoiceRef);
    formData.set("notes", notes);

    startTransition(async () => {
      const result = await advanceReceiptStepAction(formData);
      if (!result.ok) {
        setErrorMessage(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          className="h-8 cursor-pointer rounded-md px-3 text-xs font-semibold"
        >
          <ShieldCheck className="size-3.5" />
          Validar Costo e Ingresar a Almacén
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Validar costo e ingresar · {receipt.receiptCode}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Al aprobar se sumarán{" "}
            <strong className="text-slate-900 tabular-nums">
              {formatDecimalQuantity(receipt.quantity, receipt.item.unitType)}{" "}
              {UNIT_SHORT_LABEL[receipt.item.unitType]}
            </strong>{" "}
            de <strong className="text-slate-900">{receipt.item.name}</strong>,
            se generará un lote con código de barras y se registrará la entrada
            en el Kardex.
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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`cost-${receipt.id}`} className="text-slate-800">
                Costo unitario verificado (COP /{" "}
                {UNIT_SHORT_LABEL[receipt.item.unitType]})
              </Label>
              <Input
                id={`cost-${receipt.id}`}
                type="text"
                inputMode="decimal"
                required
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
                placeholder="Ej. 5200.00"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.unitCost?.[0])}
                className="h-9 bg-white text-right tabular-nums"
              />
              {fieldErrors.unitCost?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.unitCost[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor={`invoice-${receipt.id}`}
                className="text-slate-800"
              >
                Factura proveedor (opcional)
              </Label>
              <Input
                id={`invoice-${receipt.id}`}
                value={invoiceRef}
                onChange={(event) => setInvoiceRef(event.target.value)}
                placeholder="Ej. FV-9104"
                disabled={isPending}
                className="h-9 bg-white font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`loc-${receipt.id}`} className="text-slate-800">
              Ubicación destino del lote
            </Label>
            <Select
              value={locationId}
              onValueChange={setLocationId}
              disabled={isPending}
            >
              <SelectTrigger
                id={`loc-${receipt.id}`}
                className="h-9 w-full bg-white"
              >
                <SelectValue placeholder="Selecciona ubicación" />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor={`acc-notes-${receipt.id}`}
              className="text-slate-800"
            >
              Observación contable (opcional)
            </Label>
            <Textarea
              id={`acc-notes-${receipt.id}`}
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Factura conciliada contra orden de compra."
              disabled={isPending}
              className="bg-white"
            />
          </div>

          <DialogFooter className="-mx-5 -mb-5 rounded-b-md border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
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
                  Ingresando a almacén...
                </>
              ) : (
                "Aprobar e ingresar stock"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface RejectReceiptDialogProps {
  readonly receipt: StandardReceiptRow;
}

function RejectReceiptDialog({
  receipt,
}: RejectReceiptDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [rejectionReason, setRejectionReason] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ReceiptFieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const formData = new FormData();
    formData.set("stepAction", "REJECT");
    formData.set("receiptId", receipt.id);
    formData.set("rejectionReason", rejectionReason);

    startTransition(async () => {
      const result = await advanceReceiptStepAction(formData);
      if (!result.ok) {
        setErrorMessage(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(result.message);
      setOpen(false);
      setRejectionReason("");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer rounded-md border-red-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 hover:text-red-800"
        >
          Rechazar
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Rechazar recepción · {receipt.receiptCode}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            El ingreso quedará cerrado como rechazado y no modificará el stock
            del almacén.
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
            <Label htmlFor={`reject-${receipt.id}`} className="text-slate-800">
              Motivo obligatorio del rechazo
            </Label>
            <Textarea
              id={`reject-${receipt.id}`}
              rows={3}
              required
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
              placeholder="Ej. Sacos con humedad / diferencia superior al 5% en báscula / costo facturado no coincide con OC."
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.rejectionReason?.[0])}
              className="bg-white"
            />
            {fieldErrors.rejectionReason?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.rejectionReason[0]}
              </p>
            ) : null}
          </div>

          <DialogFooter className="-mx-5 -mb-5 rounded-b-md border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
              className="cursor-pointer bg-white"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Rechazando...
                </>
              ) : (
                "Confirmar rechazo"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
