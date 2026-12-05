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
  createProductAction,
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
import { UnitType } from "@/generated/prisma/enums";
import { UNIT_TYPE_LABELS } from "@/lib/inventory/constants";
import type { CategoryOption } from "@/lib/queries/inventory.queries";

export interface CreateProductDialogProps {
  readonly categories: readonly CategoryOption[];
}

const UNIT_TYPE_OPTIONS: readonly UnitType[] = [
  UnitType.UNIDAD_6M,
  UnitType.PIEZA,
  UnitType.METRO_LINEAL,
  UnitType.GALON,
];

export function CreateProductDialog({
  categories,
}: CreateProductDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [sku, setSku] = useState<string>("");
  const [name, setName] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ?? "");
  const [unitType, setUnitType] = useState<UnitType>(UnitType.UNIDAD_6M);
  const [diameter, setDiameter] = useState<string>("");
  const [minStock, setMinStock] = useState<string>("20");
  const [unitCost, setUnitCost] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});

  function resetForm(): void {
    setSku("");
    setName("");
    setCategoryId(categories[0]?.id ?? "");
    setUnitType(UnitType.UNIDAD_6M);
    setDiameter("");
    setMinStock("20");
    setUnitCost("");
    setDescription("");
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
    formData.set("sku", sku.trim().toUpperCase());
    formData.set("name", name);
    formData.set("categoryId", categoryId);
    formData.set("unitType", unitType);
    formData.set("diameter", diameter);
    formData.set("minStock", minStock);
    formData.set("unitCost", unitCost);
    formData.set("description", description);

    startTransition(async () => {
      const result = await createProductAction(formData);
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
        <Button type="button" size="sm" className="h-9 cursor-pointer px-3.5">
          <Plus className="size-4" />
          Nuevo Producto
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-lg border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Crear producto en catálogo
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            El producto se creará con stock inicial en 0. Para cargar
            existencias, registra una entrada en Kardex.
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
              <Label htmlFor="product-sku" className="text-slate-800">
                SKU técnico
              </Label>
              <Input
                id="product-sku"
                name="sku"
                required
                value={sku}
                onChange={(event) => setSku(event.target.value.toUpperCase())}
                placeholder="Ej. TUB-SAN-6-6M"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.sku?.[0])}
                className="h-9 bg-white font-mono uppercase"
              />
              {fieldErrors.sku?.[0] ? (
                <p className="text-destructive text-xs">{fieldErrors.sku[0]}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product-diameter" className="text-slate-800">
                Diámetro (opcional)
              </Label>
              <Input
                id="product-diameter"
                name="diameter"
                value={diameter}
                onChange={(event) => setDiameter(event.target.value)}
                placeholder='Ej. 1/2", 4", 110 mm'
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.diameter?.[0])}
                className="h-9 bg-white"
              />
              {fieldErrors.diameter?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.diameter[0]}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-name" className="text-slate-800">
              Nombre del producto
            </Label>
            <Input
              id="product-name"
              name="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder='Ej. Tubo PVC Sanitario 6" x 6m (NTC 1087)'
              disabled={isPending}
              aria-invalid={Boolean(fieldErrors.name?.[0])}
              className="h-9 bg-white"
            />
            {fieldErrors.name?.[0] ? (
              <p className="text-destructive text-xs">{fieldErrors.name[0]}</p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="product-category" className="text-slate-800">
                Categoría
              </Label>
              <Select
                value={categoryId}
                onValueChange={setCategoryId}
                disabled={isPending}
              >
                <SelectTrigger
                  id="product-category"
                  className="h-9 w-full bg-white"
                  aria-invalid={Boolean(fieldErrors.categoryId?.[0])}
                >
                  <SelectValue placeholder="Selecciona categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.categoryId?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.categoryId[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product-unit" className="text-slate-800">
                Unidad de medida
              </Label>
              <Select
                value={unitType}
                onValueChange={(value) => {
                  const matched = UNIT_TYPE_OPTIONS.find(
                    (option) => option === value
                  );
                  if (matched) {
                    setUnitType(matched);
                  }
                }}
                disabled={isPending}
              >
                <SelectTrigger
                  id="product-unit"
                  className="h-9 w-full bg-white"
                >
                  <SelectValue placeholder="Selecciona unidad" />
                </SelectTrigger>
                <SelectContent>
                  {UNIT_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {UNIT_TYPE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="product-min-stock" className="text-slate-800">
                Stock mínimo
              </Label>
              <Input
                id="product-min-stock"
                name="minStock"
                type="number"
                min={0}
                step={1}
                required
                value={minStock}
                onChange={(event) => setMinStock(event.target.value)}
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.minStock?.[0])}
                className="h-9 bg-white text-right tabular-nums"
              />
              {fieldErrors.minStock?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.minStock[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product-unit-cost" className="text-slate-800">
                Costo unitario (COP)
              </Label>
              <Input
                id="product-unit-cost"
                name="unitCost"
                type="number"
                min={0.01}
                step="0.01"
                required
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
                placeholder="48500.00"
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
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-description" className="text-slate-800">
              Descripción técnica (opcional)
            </Label>
            <Textarea
              id="product-description"
              name="description"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Norma NTC, presión nominal, color o especificaciones de fabricación..."
              disabled={isPending}
              className="bg-white"
            />
            {fieldErrors.description?.[0] ? (
              <p className="text-destructive text-xs">
                {fieldErrors.description[0]}
              </p>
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
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Crear producto"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
