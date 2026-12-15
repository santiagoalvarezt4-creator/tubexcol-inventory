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
  createProductionOrderAction,
  type ProductionFieldErrors,
} from "@/actions/production.actions";
import { PipeThumbnail } from "@/components/brand/pipe-thumbnail";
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
import { UnitType } from "@/generated/prisma/enums";
import type {
  FormulatedItemOption,
  MachineStatusCardView,
} from "@/lib/queries/production.queries";

const UNIT_SHORT: Readonly<Record<UnitType, string>> = {
  [UnitType.KG]: "Kg",
  [UnitType.UNIDAD]: "Unidades (tubos)",
  [UnitType.METRO_LINEAL]: "Metros lineales",
  [UnitType.PIEZA]: "Piezas",
  [UnitType.GALON]: "Galones",
};

export interface CreateOrderDialogProps {
  readonly formulatedItems: readonly FormulatedItemOption[];
  readonly machines: readonly MachineStatusCardView[];
}

export function CreateOrderDialog({
  formulatedItems,
  machines,
}: CreateOrderDialogProps): ReactElement {
  const router = useRouter();
  const activeMachines = machines.filter((m) => m.active);
  const firstItem = formulatedItems[0];
  const firstFreeMachine =
    activeMachines.find((m) => m.activeOrder === null) ?? activeMachines[0];

  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [itemId, setItemId] = useState<string>(firstItem?.id ?? "");
  const [recipeId, setRecipeId] = useState<string>(
    firstItem?.recipes[0]?.id ?? ""
  );
  const [machineId, setMachineId] = useState<string>(
    firstFreeMachine?.id ?? ""
  );
  const [targetQuantity, setTargetQuantity] = useState<string>("");
  const [commitmentDate, setCommitmentDate] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ProductionFieldErrors>({});

  const selectedItem = formulatedItems.find((item) => item.id === itemId);
  const availableRecipes = selectedItem?.recipes ?? [];

  function handleSelectItem(nextItemId: string): void {
    setItemId(nextItemId);
    const matched = formulatedItems.find((item) => item.id === nextItemId);
    setRecipeId(matched?.recipes[0]?.id ?? "");
  }

  function resetForm(): void {
    const defItem = formulatedItems[0];
    setItemId(defItem?.id ?? "");
    setRecipeId(defItem?.recipes[0]?.id ?? "");
    setMachineId(firstFreeMachine?.id ?? "");
    setTargetQuantity("");
    setCommitmentDate("");
    setNotes("");
    setErrorMessage(null);
    setFieldErrors({});
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (nextOpen) {
      if (!activeMachines.some((m) => m.id === machineId)) {
        setMachineId(firstFreeMachine?.id ?? "");
      }
    } else {
      resetForm();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await createProductionOrderAction({
        itemId,
        recipeId,
        machineId,
        targetQuantity,
        commitmentDate,
        notes,
      });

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
          disabled={formulatedItems.length === 0 || activeMachines.length === 0}
          className="h-10 cursor-pointer rounded-md px-4 text-sm font-semibold"
        >
          <Plus className="size-4" />
          Programar Orden de Producción
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Programar nueva orden de producción
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            Se creará en estado <strong>Programada</strong> con código
            secuencial <span className="font-mono">OP-AAAA-NNNN</span> lista
            para iniciar en máquina.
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
            <Label htmlFor="po-item" className="text-slate-800">
              Producto terminado (Tubo)
            </Label>
            <Select
              value={itemId}
              onValueChange={handleSelectItem}
              disabled={isPending}
            >
              <SelectTrigger
                id="po-item"
                className="h-9 w-full bg-white"
                aria-invalid={Boolean(fieldErrors.itemId?.[0])}
              >
                <SelectValue placeholder="Selecciona un tubo formulado" />
              </SelectTrigger>
              <SelectContent>
                {formulatedItems.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    <span className="inline-flex items-center gap-2">
                      <PipeThumbnail
                        itemName={item.name}
                        sku={item.sku}
                        size="sm"
                        className="size-6"
                      />
                      <span className="font-mono text-xs">{item.sku}</span>
                      <span>— {item.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedItem ? (
              <div className="mt-2 flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-2.5">
                <PipeThumbnail
                  itemName={selectedItem.name}
                  sku={selectedItem.sku}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {selectedItem.name}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {selectedItem.sku}
                  </p>
                </div>
              </div>
            ) : null}
            {fieldErrors.itemId?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.itemId[0]}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-recipe" className="text-slate-800">
              Receta / Fórmula a utilizar
            </Label>
            <Select
              value={recipeId}
              onValueChange={setRecipeId}
              disabled={isPending || availableRecipes.length === 0}
            >
              <SelectTrigger
                id="po-recipe"
                className="h-9 w-full bg-white"
                aria-invalid={Boolean(fieldErrors.recipeId?.[0])}
              >
                <SelectValue placeholder="Selecciona receta" />
              </SelectTrigger>
              <SelectContent>
                {availableRecipes.map((rec) => (
                  <SelectItem key={rec.id} value={rec.id}>
                    <span className="font-mono text-xs">{rec.code}</span>
                    <span> — {rec.name}</span>
                    {rec.hasScrap ? (
                      <span className="ml-1 font-semibold text-teal-700">
                        [Con Scrap]
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.recipeId?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.recipeId[0]}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="po-machine" className="text-slate-800">
                Máquina extrusora
              </Label>
              <Select
                value={machineId}
                onValueChange={setMachineId}
                disabled={isPending}
              >
                <SelectTrigger
                  id="po-machine"
                  className="h-9 w-full bg-white"
                  aria-invalid={Boolean(fieldErrors.machineId?.[0])}
                >
                  <SelectValue placeholder="Selecciona máquina" />
                </SelectTrigger>
                <SelectContent>
                  {activeMachines.map((machine) => (
                    <SelectItem key={machine.id} value={machine.id}>
                      <span className="font-mono text-xs">{machine.code}</span>
                      <span>
                        {" "}
                        — {machine.activeOrder ? "Ocupada" : "Libre"}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="po-target-qty" className="text-slate-800">
                Cantidad planeada (
                {selectedItem ? UNIT_SHORT[selectedItem.unitType] : "Unidades"})
              </Label>
              <Input
                id="po-target-qty"
                type="text"
                inputMode="decimal"
                required
                value={targetQuantity}
                onChange={(event) => setTargetQuantity(event.target.value)}
                placeholder="Ej. 150"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.targetQuantity?.[0])}
                className="h-9 bg-white text-right tabular-nums"
              />
              {fieldErrors.targetQuantity?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.targetQuantity[0]}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-commitment-date" className="text-slate-800">
              Fecha de compromiso de entrega (opcional)
            </Label>
            <Input
              id="po-commitment-date"
              type="date"
              value={commitmentDate}
              onChange={(event) => setCommitmentDate(event.target.value)}
              disabled={isPending}
              className="h-9 bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-notes" className="text-slate-800">
              Instrucciones de turno (opcional)
            </Label>
            <Textarea
              id="po-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Prioridad para reserva RES-2026-0001 o pedido de cliente..."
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
                  Programando...
                </>
              ) : (
                "Guardar orden"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
