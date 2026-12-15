"use client";

import {
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Cpu,
  FolderTree,
  Loader2,
  MapPin,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  createCategoryAction,
  createLocationAction,
  createMachineAction,
  createThirdPartyAction,
} from "@/actions/catalog.actions";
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
import { ThirdPartyType } from "@/generated/prisma/enums";

export interface CreateThirdPartyDialogProps {
  readonly allowInternalProduction: boolean;
}

export function CreateThirdPartyDialog({
  allowInternalProduction,
}: CreateThirdPartyDialogProps): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [documentNit, setDocumentNit] = useState("");
  const [type, setType] = useState<ThirdPartyType>(ThirdPartyType.CLIENTE);
  const [contactPhone, setContactPhone] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm(): void {
    setName("");
    setDocumentNit("");
    setType(ThirdPartyType.CLIENTE);
    setContactPhone("");
    setErrorMessage(null);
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

    startTransition(async () => {
      const result = await createThirdPartyAction({
        name,
        documentNit: documentNit || undefined,
        type,
        contactPhone: contactPhone || undefined,
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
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
        <Button type="button" size="sm" className="gap-1.5">
          <Plus className="h-4 w-4" />
          Nuevo Tercero
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Building2 className="text-primary h-4 w-4" />
            Registrar Cliente o Proveedor
          </DialogTitle>
          <DialogDescription>
            Quedará disponible de inmediato para recepciones de materia prima,
            reservas y órdenes de venta.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="tp-name">Nombre / Razón Social</Label>
            <Input
              id="tp-name"
              placeholder="Ej. Ferretería Industrial del Norte S.A.S."
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tp-type">Tipo de Tercero</Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  if (
                    value === ThirdPartyType.CLIENTE ||
                    value === ThirdPartyType.PROVEEDOR ||
                    value === ThirdPartyType.PRODUCCION_INTERNA
                  ) {
                    setType(value);
                  }
                }}
              >
                <SelectTrigger id="tp-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ThirdPartyType.CLIENTE}>
                    Cliente
                  </SelectItem>
                  <SelectItem value={ThirdPartyType.PROVEEDOR}>
                    Proveedor
                  </SelectItem>
                  {allowInternalProduction ? (
                    <SelectItem value={ThirdPartyType.PRODUCCION_INTERNA}>
                      Producción Interna
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tp-nit">NIT / Documento (opcional)</Label>
              <Input
                id="tp-nit"
                placeholder="Ej. 901234567-8"
                value={documentNit}
                onChange={(e) => setDocumentNit(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tp-phone">Teléfono de contacto (opcional)</Label>
            <Input
              id="tp-phone"
              placeholder="Ej. +57 310 555 0199"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </div>

          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Guardar Tercero
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateMachineDialog(): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm(): void {
    setCode("");
    setName("");
    setErrorMessage(null);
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

    startTransition(async () => {
      const result = await createMachineAction({ code, name });
      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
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
        <Button type="button" size="sm" className="gap-1.5">
          <Plus className="h-4 w-4" />
          Nueva Máquina
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Cpu className="text-primary h-4 w-4" />
            Registrar Máquina Extrusora
          </DialogTitle>
          <DialogDescription>
            Asigna un código único (ej.{" "}
            <span className="font-mono">EXT-03</span>) para programar órdenes de
            producción.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="machine-code">Código Único</Label>
            <Input
              id="machine-code"
              placeholder="Ej. EXT-03"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="font-mono uppercase"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="machine-name">Nombre de la Máquina</Label>
            <Input
              id="machine-name"
              placeholder="Ej. Extrusora Línea 3 - Tubería SCH 40"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Registrar Máquina
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateLocationDialog(): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm(): void {
    setName("");
    setDescription("");
    setErrorMessage(null);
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

    startTransition(async () => {
      const result = await createLocationAction({
        name,
        description: description || undefined,
      });
      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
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
        <Button type="button" size="sm" className="gap-1.5">
          <Plus className="h-4 w-4" />
          Nueva Bodega
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <MapPin className="text-primary h-4 w-4" />
            Crear Bodega o Ubicación
          </DialogTitle>
          <DialogDescription>
            Define una nueva zona física de planta o patio para ubicar lotes.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="loc-name">Nombre de la Bodega</Label>
            <Input
              id="loc-name"
              placeholder="Ej. Patio Tubería Pesada Norte"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="loc-desc">Descripción (opcional)</Label>
            <Textarea
              id="loc-desc"
              rows={2}
              placeholder="Ej. Almacenamiento exterior para tubería sanitaria de 6 y 8 pulgadas."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Crear Bodega
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateCategoryDialog(): ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm(): void {
    setName("");
    setDescription("");
    setErrorMessage(null);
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

    startTransition(async () => {
      const result = await createCategoryAction({
        name,
        description: description || undefined,
      });
      if (!result.ok) {
        setErrorMessage(result.error);
        toast.error(result.error);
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
        <Button type="button" size="sm" className="gap-1.5">
          <Plus className="h-4 w-4" />
          Nueva Categoría
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <FolderTree className="text-primary h-4 w-4" />
            Crear Línea / Categoría
          </DialogTitle>
          <DialogDescription>
            El identificador URL (slug) se genera automáticamente a partir del
            nombre.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cat-name">Nombre de la Línea / Categoría</Label>
            <Input
              id="cat-name"
              placeholder="Ej. Tubería Alcantarillado Corrugada"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cat-desc">Descripción (opcional)</Label>
            <Textarea
              id="cat-desc"
              rows={2}
              placeholder="Ej. Línea industrial para obras de alcantarillado pluvial y sanitario."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {errorMessage ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {errorMessage}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Crear Categoría
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
