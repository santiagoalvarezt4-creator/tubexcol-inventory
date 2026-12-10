"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, Ruler } from "lucide-react";
import { toast } from "sonner";
import {
  createItemAction,
  type InventoryFieldErrors,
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
import { ItemType, UnitType } from "@/generated/prisma/enums";
import { ITEM_TYPE_LABELS, UNIT_TYPE_LABELS } from "@/lib/inventory/constants";
import type { CategoryOption } from "@/lib/queries/inventory.queries";

const ITEM_TYPE_OPTIONS: readonly ItemType[] = [
  ItemType.PRODUCTO_TERMINADO,
  ItemType.MATERIA_PRIMA,
  ItemType.SCRAP,
  ItemType.COMPUESTO,
  ItemType.INSUMO_CONSUMIBLE,
  ItemType.SEMI_ELABORADO,
];

const UNIT_TYPE_OPTIONS: readonly UnitType[] = [
  UnitType.UNIDAD,
  UnitType.KG,
  UnitType.METRO_LINEAL,
  UnitType.PIEZA,
  UnitType.GALON,
];

export interface CreateItemDialogProps {
  readonly categories: readonly CategoryOption[];
  readonly canViewCosts: boolean;
}

export function CreateItemDialog({
  categories,
  canViewCosts,
}: CreateItemDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState<boolean>(false);
  const [isPending, startTransition] = useTransition();

  const [sku, setSku] = useState<string>("");
  const [barcode, setBarcode] = useState<string>("");
  const [name, setName] = useState<string>("");
  const [itemType, setItemType] = useState<ItemType>(
    ItemType.PRODUCTO_TERMINADO
  );
  const [isCustomTube, setIsCustomTube] = useState<boolean>(false);
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ?? "");
  const [unitType, setUnitType] = useState<UnitType>(UnitType.UNIDAD);
  const [diameter, setDiameter] = useState<string>("");
  const [lengthMeters, setLengthMeters] = useState<string>("6.00");
  const [minStock, setMinStock] = useState<string>("20");
  const [unitCost, setUnitCost] = useState<string>("0.00");
  const [description, setDescription] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<InventoryFieldErrors>({});

  function resetForm(): void {
    setSku("");
    setBarcode("");
    setName("");
    setItemType(ItemType.PRODUCTO_TERMINADO);
    setIsCustomTube(false);
    setCategoryId(categories[0]?.id ?? "");
    setUnitType(UnitType.UNIDAD);
    setDiameter("");
    setLengthMeters("6.00");
    setMinStock("20");
    setUnitCost("0.00");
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

  function handleItemTypeChange(value: string): void {
    const matched = ITEM_TYPE_OPTIONS.find((opt) => opt === value);
    if (!matched) {
      return;
    }
    setItemType(matched);
    if (
      matched === ItemType.MATERIA_PRIMA ||
      matched === ItemType.COMPUESTO ||
      matched === ItemType.SCRAP
    ) {
      setUnitType(UnitType.KG);
      setIsCustomTube(false);
      setLengthMeters("");
    } else if (matched === ItemType.PRODUCTO_TERMINADO) {
      setUnitType(UnitType.UNIDAD);
    }
  }

  function handleToggleCustomTube(checked: boolean): void {
    setIsCustomTube(checked);
    if (checked) {
      setItemType(ItemType.PRODUCTO_TERMINADO);
      setUnitType(UnitType.UNIDAD);
      setMinStock("0");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await createItemAction({
        sku,
        barcode,
        name,
        description,
        itemType,
        isCustomTube,
        categoryId,
        unitType,
        diameter,
        lengthMeters,
        minStock,
        unitCost: canViewCosts ? unitCost : "0.00",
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
          className="h-10 cursor-pointer rounded-md px-4 text-sm font-semibold"
        >
          <Plus className="size-4" />
          Crear Tubo Especial / Ítem
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-slate-900">
            Crear ítem o tubo especial bajo pedido
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            El ítem nace con stock en 0. Si dejas el código de barras vacío, el
            sistema genera uno único automáticamente.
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
          <label
            htmlFor="item-custom-tube"
            className={
              isCustomTube
                ? "border-primary/40 bg-accent flex cursor-pointer items-start justify-between gap-3 rounded-md border p-3.5"
                : "flex cursor-pointer items-start justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5"
            }
          >
            <div className="flex items-start gap-2.5">
              <Ruler className="text-primary mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Es un tubo especial fabricado a medida para cliente
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Activa esta opción para longitudes o especificaciones fuera de
                  catálogo estándar (ej. 4.5 m). Su stock solo se produce contra
                  reserva o pedido.
                </p>
              </div>
            </div>

            <input
              id="item-custom-tube"
              type="checkbox"
              checked={isCustomTube}
              onChange={(event) => handleToggleCustomTube(event.target.checked)}
              disabled={isPending}
              className="accent-primary mt-0.5 size-4 shrink-0 cursor-pointer"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="item-sku" className="text-slate-800">
                SKU técnico
              </Label>
              <Input
                id="item-sku"
                required
                value={sku}
                onChange={(event) => setSku(event.target.value.toUpperCase())}
                placeholder="Ej. TUB-ESP-6-45M"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.sku?.[0])}
                className="h-9 bg-white font-mono uppercase"
              />
              {fieldErrors.sku?.[0] ? (
                <p className="text-destructive text-xs">{fieldErrors.sku[0]}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="item-barcode" className="text-slate-800">
                Código de barras (opcional)
              </Label>
              <Input
                id="item-barcode"
                value={barcode}
                onChange={(event) =>
                  setBarcode(event.target.value.toUpperCase())
                }
                placeholder="Automático 770999..."
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.barcode?.[0])}
                className="h-9 bg-white font-mono uppercase"
              />
              {fieldErrors.barcode?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.barcode[0]}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="item-name" className="text-slate-800">
              Nombre del ítem
            </Label>
            <Input
              id="item-name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder='Ej. Tubo PVC Sanitario Especial 6" x 4.5m'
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
              <Label htmlFor="item-type" className="text-slate-800">
                Tipo de ítem
              </Label>
              <Select
                value={itemType}
                onValueChange={handleItemTypeChange}
                disabled={isPending}
              >
                <SelectTrigger id="item-type" className="h-9 w-full bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ITEM_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {ITEM_TYPE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="item-category" className="text-slate-800">
                Categoría / Línea
              </Label>
              <Select
                value={categoryId}
                onValueChange={setCategoryId}
                disabled={isPending}
              >
                <SelectTrigger
                  id="item-category"
                  className="h-9 w-full bg-white"
                >
                  <SelectValue placeholder="Selecciona categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="item-unit" className="text-slate-800">
                Unidad
              </Label>
              <Select
                value={unitType}
                onValueChange={(value) => {
                  const matched = UNIT_TYPE_OPTIONS.find((u) => u === value);
                  if (matched) {
                    setUnitType(matched);
                  }
                }}
                disabled={isPending}
              >
                <SelectTrigger id="item-unit" className="h-9 w-full bg-white">
                  <SelectValue />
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

            <div className="space-y-1.5">
              <Label htmlFor="item-diameter" className="text-slate-800">
                Diámetro (opc.)
              </Label>
              <Input
                id="item-diameter"
                value={diameter}
                onChange={(event) => setDiameter(event.target.value)}
                placeholder='Ej. 4", 110 mm'
                disabled={isPending}
                className="h-9 bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="item-length" className="text-slate-800">
                Largo en m (opc.)
              </Label>
              <Input
                id="item-length"
                type="text"
                inputMode="decimal"
                value={lengthMeters}
                onChange={(event) => setLengthMeters(event.target.value)}
                placeholder="6.00"
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.lengthMeters?.[0])}
                className="h-9 bg-white text-right tabular-nums"
              />
              {fieldErrors.lengthMeters?.[0] ? (
                <p className="text-destructive text-xs">
                  {fieldErrors.lengthMeters[0]}
                </p>
              ) : null}
            </div>
          </div>

          <div
            className={
              canViewCosts ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"
            }
          >
            <div className="space-y-1.5">
              <Label htmlFor="item-min-stock" className="text-slate-800">
                Stock mínimo de alerta
              </Label>
              <Input
                id="item-min-stock"
                type="text"
                inputMode="decimal"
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

            {canViewCosts ? (
              <div className="space-y-1.5">
                <Label htmlFor="item-unit-cost" className="text-slate-800">
                  Costo unitario base (COP)
                </Label>
                <Input
                  id="item-unit-cost"
                  type="text"
                  inputMode="decimal"
                  required
                  value={unitCost}
                  onChange={(event) => setUnitCost(event.target.value)}
                  placeholder="0.00"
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
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="item-description" className="text-slate-800">
              Especificación técnica (opcional)
            </Label>
            <Textarea
              id="item-description"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Norma NTC, presión nominal, cliente solicitante o detalles de empaque..."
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
                "Guardar ítem"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
