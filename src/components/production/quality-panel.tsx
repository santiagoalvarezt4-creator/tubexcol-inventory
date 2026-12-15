"use client";

import {
  useMemo,
  useState,
  useTransition,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { createQualityInspectionAction } from "@/actions/plant-ops.actions";
import { GuideHint } from "@/components/layout/guide-mode-context";
import { Badge } from "@/components/ui/badge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { QualityVerdict } from "@/generated/prisma/enums";
import { formatColombiaDateTime, formatInteger } from "@/lib/format";
import type {
  InspectableLotOption,
  InspectableOrderOption,
  QualityInspectionRow,
} from "@/lib/queries/plant-ops.queries";

const VERDICT_BADGE: Readonly<
  Record<QualityVerdict, { readonly label: string; readonly dotClass: string }>
> = {
  [QualityVerdict.APROBADO]: {
    label: "Aprobado NTC",
    dotClass: "bg-emerald-500",
  },
  [QualityVerdict.CUARENTENA]: {
    label: "Cuarentena",
    dotClass: "bg-amber-500",
  },
  [QualityVerdict.RECHAZADO_SCRAP]: {
    label: "Rechazado → Scrap",
    dotClass: "bg-red-500",
  },
};

const NONE_VALUE = "__NONE__";

export interface QualityPanelProps {
  readonly inspections: readonly QualityInspectionRow[];
  readonly lots: readonly InspectableLotOption[];
  readonly orders: readonly InspectableOrderOption[];
  readonly canRecordInspection: boolean;
}

export function QualityPanel({
  inspections,
  lots,
  orders,
  canRecordInspection,
}: QualityPanelProps): ReactElement {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [verdictFilter, setVerdictFilter] = useState<"ALL" | QualityVerdict>(
    "ALL"
  );
  const [open, setOpen] = useState(false);
  const [lotId, setLotId] = useState(NONE_VALUE);
  const [productionOrderId, setProductionOrderId] = useState(NONE_VALUE);
  const [outerDiameterMm, setOuterDiameterMm] = useState("");
  const [wallThicknessMm, setWallThicknessMm] = useState("");
  const [weightPerMeterKg, setWeightPerMeterKg] = useState("");
  const [pressureTestPassed, setPressureTestPassed] = useState(true);
  const [verdict, setVerdict] = useState<QualityVerdict>(
    QualityVerdict.APROBADO
  );
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const summary = useMemo(() => {
    let approved = 0;
    let quarantine = 0;
    let rejected = 0;
    for (const row of inspections) {
      if (row.verdict === QualityVerdict.APROBADO) {
        approved += 1;
      } else if (row.verdict === QualityVerdict.CUARENTENA) {
        quarantine += 1;
      } else {
        rejected += 1;
      }
    }
    return { approved, quarantine, rejected };
  }, [inspections]);

  const filteredInspections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inspections.filter((row) => {
      if (verdictFilter !== "ALL" && row.verdict !== verdictFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        row.inspectionCode.toLowerCase().includes(q) ||
        (row.lotBarcode?.toLowerCase().includes(q) ?? false) ||
        (row.orderCode?.toLowerCase().includes(q) ?? false) ||
        (row.itemSku?.toLowerCase().includes(q) ?? false) ||
        (row.itemName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [inspections, verdictFilter, searchQuery]);

  function resetForm(): void {
    setLotId(NONE_VALUE);
    setProductionOrderId(NONE_VALUE);
    setOuterDiameterMm("");
    setWallThicknessMm("");
    setWeightPerMeterKg("");
    setPressureTestPassed(true);
    setVerdict(QualityVerdict.APROBADO);
    setNotes("");
    setFormError(null);
  }

  function handleSelectLot(value: string): void {
    setLotId(value);
    if (value !== NONE_VALUE) {
      const found = lots.find((l) => l.id === value);
      if (found?.productionOrderId) {
        setProductionOrderId(found.productionOrderId);
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);

    startTransition(async () => {
      const result = await createQualityInspectionAction({
        lotId: lotId === NONE_VALUE ? undefined : lotId,
        productionOrderId:
          productionOrderId === NONE_VALUE ? undefined : productionOrderId,
        outerDiameterMm,
        wallThicknessMm,
        weightPerMeterKg,
        pressureTestPassed,
        verdict,
        notes,
      });

      if (!result.ok) {
        setFormError(result.error);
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
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Control de Calidad NTC (Dimensional y Presión)
          </h2>
          <p className="text-xs text-slate-500">
            Inspección de diámetro exterior, espesor de pared, peso por metro y
            prueba de impacto/presión sobre lotes extruidos.
          </p>
        </div>

        {canRecordInspection ? (
          <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
              setOpen(nextOpen);
              if (!nextOpen) {
                resetForm();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button type="button" className="gap-1.5">
                <Plus className="size-4" />
                Registrar Inspección NTC
              </Button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-slate-900">
                  <ClipboardCheck className="text-primary size-4" />
                  Inspección de Calidad NTC
                </DialogTitle>
                <DialogDescription>
                  Si dictaminas RECHAZADO_SCRAP sobre un lote en almacén, el
                  sistema lo bloquea automáticamente para despacho comercial.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-lot">Lote (LOT-...)</Label>
                    <Select value={lotId} onValueChange={handleSelectLot}>
                      <SelectTrigger id="qc-lot" className="w-full">
                        <SelectValue placeholder="Selecciona un lote..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_VALUE}>
                          Sin lote específico
                        </SelectItem>
                        {lots.map((lot) => (
                          <SelectItem key={lot.id} value={lot.id}>
                            {lot.lotBarcode} · {lot.itemSku}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="qc-order">Orden de Producción (OP)</Label>
                    <Select
                      value={productionOrderId}
                      onValueChange={setProductionOrderId}
                    >
                      <SelectTrigger id="qc-order" className="w-full">
                        <SelectValue placeholder="Selecciona una OP..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_VALUE}>
                          Sin OP específica
                        </SelectItem>
                        {orders.map((o) => (
                          <SelectItem key={o.id} value={o.id}>
                            {o.orderCode} · {o.itemSku}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-od" className="text-xs">
                      Ø Exterior (mm)
                    </Label>
                    <Input
                      id="qc-od"
                      type="text"
                      inputMode="decimal"
                      placeholder="88.90"
                      value={outerDiameterMm}
                      onChange={(e) => setOuterDiameterMm(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-wall" className="text-xs">
                      Espesor (mm)
                    </Label>
                    <Input
                      id="qc-wall"
                      type="text"
                      inputMode="decimal"
                      placeholder="3.20"
                      value={wallThicknessMm}
                      onChange={(e) => setWallThicknessMm(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-weight" className="text-xs">
                      Peso (Kg/m)
                    </Label>
                    <Input
                      id="qc-weight"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.667"
                      value={weightPerMeterKg}
                      onChange={(e) => setWeightPerMeterKg(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-verdict">Dictamen NTC</Label>
                    <Select
                      value={verdict}
                      onValueChange={(val) => {
                        if (
                          val === QualityVerdict.APROBADO ||
                          val === QualityVerdict.CUARENTENA ||
                          val === QualityVerdict.RECHAZADO_SCRAP
                        ) {
                          setVerdict(val);
                        }
                      }}
                    >
                      <SelectTrigger id="qc-verdict" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={QualityVerdict.APROBADO}>
                          APROBADO (Conforme)
                        </SelectItem>
                        <SelectItem value={QualityVerdict.CUARENTENA}>
                          CUARENTENA (Retenido)
                        </SelectItem>
                        <SelectItem value={QualityVerdict.RECHAZADO_SCRAP}>
                          RECHAZADO_SCRAP (Bloquea lote)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-end pb-2">
                    <label
                      htmlFor="qc-pressure"
                      className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800"
                    >
                      <input
                        id="qc-pressure"
                        type="checkbox"
                        checked={pressureTestPassed}
                        onChange={(e) =>
                          setPressureTestPassed(e.target.checked)
                        }
                        className="accent-primary size-4 rounded border-slate-300"
                      />
                      <span>Superó prueba de impacto / presión</span>
                    </label>
                  </div>
                </div>

                {verdict === QualityVerdict.RECHAZADO_SCRAP ? (
                  <p className="flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <ShieldAlert className="size-3.5 shrink-0" />
                    El lote vinculado pasará a DEFECTUOSO_REPROCESO y quedará
                    bloqueado para ventas.
                  </p>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="qc-notes">Observaciones (opcional)</Label>
                  <Textarea
                    id="qc-notes"
                    rows={2}
                    placeholder="Norma verificada (NTC 382 / NTC 1087 / NTC 979) y comentarios..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                {formError ? (
                  <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {formError}
                  </p>
                ) : null}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOpen(false)}
                    disabled={isPending}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="gap-1.5"
                  >
                    {isPending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : null}
                    Guardar Inspección
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>

      <GuideHint text="Ejemplo: Registra diámetro, espesor y prueba de impacto en cada lote extruido; un dictamen RECHAZADO_SCRAP bloquea el lote para ventas automáticamente." />

      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Aprobados NTC
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {formatInteger(summary.approved)}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            En Cuarentena
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {formatInteger(summary.quarantine)}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Rechazados a Scrap
          </p>
          <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
            {formatInteger(summary.rejected)}
          </p>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "ALL", label: "Todos" },
                { key: QualityVerdict.APROBADO, label: "Aprobados" },
                { key: QualityVerdict.CUARENTENA, label: "Cuarentena" },
                { key: QualityVerdict.RECHAZADO_SCRAP, label: "Rechazados" },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setVerdictFilter(pill.key)}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  verdictFilter === pill.key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              placeholder="Buscar QC, lote, OP o SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-8"
              aria-label="Buscar inspecciones NTC"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="px-4">Código / Fecha</TableHead>
              <TableHead className="px-4">Lote / OP / Producto</TableHead>
              <TableHead className="px-4 text-right">Ø Ext (mm)</TableHead>
              <TableHead className="px-4 text-right">Espesor (mm)</TableHead>
              <TableHead className="px-4 text-right">Peso (Kg/m)</TableHead>
              <TableHead className="px-4">Impacto/Presión</TableHead>
              <TableHead className="px-4">Dictamen</TableHead>
              <TableHead className="px-4">Inspector</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredInspections.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-10 text-center text-sm text-slate-500"
                >
                  No hay inspecciones de calidad registradas con estos filtros.
                </TableCell>
              </TableRow>
            ) : (
              filteredInspections.map((row) => {
                const badge = VERDICT_BADGE[row.verdict];
                return (
                  <TableRow key={row.id}>
                    <TableCell className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {row.inspectionCode}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatColombiaDateTime(row.inspectedAtIso)}
                      </p>
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top text-xs">
                      <p className="font-medium text-slate-900">
                        {row.itemName ?? "Sin referencia"}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {row.lotBarcode ? `Lote ${row.lotBarcode}` : ""}
                        {row.lotBarcode && row.orderCode ? " · " : ""}
                        {row.orderCode ?? ""}
                      </p>
                      {row.notes ? (
                        <p className="mt-1 max-w-xs text-[11px] text-slate-600">
                          {row.notes}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {row.outerDiameterMm}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {row.wallThicknessMm}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {row.weightPerMeterKg}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-xs">
                      {row.pressureTestPassed ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="size-3.5" />
                          Aprobada
                        </span>
                      ) : (
                        <span className="font-medium text-red-700">Falló</span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className="border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
                      >
                        <span
                          className={`size-1.5 rounded-full ${badge.dotClass}`}
                        />
                        {badge.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-xs text-slate-600">
                      {row.inspectorName}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
