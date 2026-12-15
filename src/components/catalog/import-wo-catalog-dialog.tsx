"use client";

import {
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { importWorldOfficeCatalogAction } from "@/actions/catalog.actions";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatInteger } from "@/lib/format";
import type { CatalogBatchUpsertSummary } from "@/lib/integrations/world-office-catalog";
import {
  buildWorldOfficeCatalogTemplateCsv,
  parseWorldOfficeItemsCsv,
  parseWorldOfficeThirdPartiesCsv,
  type CatalogCsvKind,
} from "@/lib/integrations/world-office-csv";
import {
  catalogImportItemSchema,
  catalogImportThirdPartySchema,
  MAX_CATALOG_IMPORT_BATCH_SIZE,
  type CatalogImportItemInput,
  type CatalogImportThirdPartyInput,
} from "@/validations/catalog-import.schema";

interface PreviewRow {
  readonly rowNumber: number;
  readonly key: string;
  readonly name: string;
  readonly typeLabel: string;
  readonly extraLabel: string;
}

interface RowValidationIssue {
  readonly rowNumber: number;
  readonly message: string;
}

export function ImportWoCatalogDialog(): ReactElement {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CatalogCsvKind>("ITEMS");
  const [fileName, setFileName] = useState<string | null>(null);
  const [validItems, setValidItems] = useState<
    readonly CatalogImportItemInput[]
  >([]);
  const [validThirdParties, setValidThirdParties] = useState<
    readonly CatalogImportThirdPartyInput[]
  >([]);
  const [previewRows, setPreviewRows] = useState<readonly PreviewRow[]>([]);
  const [parseIssues, setParseIssues] = useState<readonly RowValidationIssue[]>(
    []
  );
  const [fileError, setFileError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CatalogBatchUpsertSummary | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  function resetSelection(): void {
    setFileName(null);
    setValidItems([]);
    setValidThirdParties([]);
    setPreviewRows([]);
    setParseIssues([]);
    setFileError(null);
    setSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleKindChange(nextKind: CatalogCsvKind): void {
    setKind(nextKind);
    resetSelection();
  }

  function handleOpenChange(nextOpen: boolean): void {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetSelection();
    }
  }

  function handleDownloadTemplate(): void {
    const csv = buildWorldOfficeCatalogTemplateCsv(kind);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      kind === "ITEMS"
        ? "plantilla-wo-items-tubexcol.csv"
        : "plantilla-wo-terceros-tubexcol.csv";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast.success("Plantilla .CSV de World Office descargada.");
  }

  async function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ): Promise<void> {
    setFileError(null);
    setSummary(null);
    setValidItems([]);
    setValidThirdParties([]);
    setPreviewRows([]);
    setParseIssues([]);

    const file = event.target.files?.[0];
    if (!file) {
      setFileName(null);
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setFileError("El archivo .CSV supera el límite máximo de 2 MB.");
      return;
    }

    setFileName(file.name);

    let text: string;
    try {
      text = await file.text();
    } catch {
      setFileError("No fue posible leer el archivo seleccionado.");
      return;
    }

    if (kind === "ITEMS") {
      const parsedCsv = parseWorldOfficeItemsCsv(text);
      if (parsedCsv.error) {
        setFileError(parsedCsv.error);
        return;
      }
      if (parsedCsv.rows.length > MAX_CATALOG_IMPORT_BATCH_SIZE) {
        setFileError(
          `El archivo tiene ${parsedCsv.rows.length} filas. Divide la carga en lotes de máximo ${MAX_CATALOG_IMPORT_BATCH_SIZE} registros.`
        );
        return;
      }

      const nextValid: CatalogImportItemInput[] = [];
      const nextPreview: PreviewRow[] = [];
      const nextIssues: RowValidationIssue[] = [];

      for (const rawRow of parsedCsv.rows) {
        const result = catalogImportItemSchema.safeParse({
          sku: rawRow.sku,
          name: rawRow.name,
          itemType: rawRow.itemType,
          unit: rawRow.unit,
          minStock: rawRow.minStock,
          ...(rawRow.averageCost !== undefined
            ? { averageCost: rawRow.averageCost }
            : {}),
          ...(rawRow.salePrice !== undefined
            ? { salePrice: rawRow.salePrice }
            : {}),
          active: rawRow.active,
        });

        if (!result.success) {
          nextIssues.push({
            rowNumber: rawRow.rowNumber,
            message:
              result.error.issues[0]?.message ??
              "Formato inválido en fila de ítem.",
          });
          continue;
        }

        nextValid.push(result.data);
        if (nextPreview.length < 5) {
          nextPreview.push({
            rowNumber: rawRow.rowNumber,
            key: result.data.sku,
            name: result.data.name,
            typeLabel: result.data.itemType,
            extraLabel: result.data.unit,
          });
        }
      }

      setValidItems(nextValid);
      setPreviewRows(nextPreview);
      setParseIssues(nextIssues);
      if (nextValid.length === 0) {
        setFileError(
          "No se detectaron filas válidas de ítems. Descarga la plantilla para verificar las columnas."
        );
      }
      return;
    }

    const parsedCsv = parseWorldOfficeThirdPartiesCsv(text);
    if (parsedCsv.error) {
      setFileError(parsedCsv.error);
      return;
    }
    if (parsedCsv.rows.length > MAX_CATALOG_IMPORT_BATCH_SIZE) {
      setFileError(
        `El archivo tiene ${parsedCsv.rows.length} filas. Divide la carga en lotes de máximo ${MAX_CATALOG_IMPORT_BATCH_SIZE} registros.`
      );
      return;
    }

    const nextValid: CatalogImportThirdPartyInput[] = [];
    const nextPreview: PreviewRow[] = [];
    const nextIssues: RowValidationIssue[] = [];

    for (const rawRow of parsedCsv.rows) {
      const result = catalogImportThirdPartySchema.safeParse({
        taxId: rawRow.taxId,
        name: rawRow.name,
        partyType: rawRow.partyType,
        ...(rawRow.email !== undefined ? { email: rawRow.email } : {}),
        ...(rawRow.phone !== undefined ? { phone: rawRow.phone } : {}),
        ...(rawRow.city !== undefined ? { city: rawRow.city } : {}),
        ...(rawRow.address !== undefined ? { address: rawRow.address } : {}),
        active: rawRow.active,
      });

      if (!result.success) {
        nextIssues.push({
          rowNumber: rawRow.rowNumber,
          message:
            result.error.issues[0]?.message ??
            "Formato inválido en fila de tercero.",
        });
        continue;
      }

      nextValid.push(result.data);
      if (nextPreview.length < 5) {
        nextPreview.push({
          rowNumber: rawRow.rowNumber,
          key: result.data.taxId,
          name: result.data.name,
          typeLabel: result.data.partyType,
          extraLabel: result.data.phone ?? result.data.city ?? "—",
        });
      }
    }

    setValidThirdParties(nextValid);
    setPreviewRows(nextPreview);
    setParseIssues(nextIssues);
    if (nextValid.length === 0) {
      setFileError(
        "No se detectaron filas válidas de terceros. Descarga la plantilla para verificar las columnas."
      );
    }
  }

  const readyCount =
    kind === "ITEMS" ? validItems.length : validThirdParties.length;

  function handleConfirmImport(): void {
    if (readyCount === 0) {
      return;
    }
    setFileError(null);
    setSummary(null);

    startTransition(async () => {
      const result = await importWorldOfficeCatalogAction(
        kind === "ITEMS"
          ? { kind: "ITEMS", items: validItems }
          : { kind: "THIRD_PARTIES", thirdParties: validThirdParties }
      );

      if (!result.ok) {
        setFileError(result.error);
        toast.error(result.error);
        return;
      }

      setSummary(result.data);
      toast.success(result.message);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="cursor-pointer gap-1.5 border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Importar Catálogo WO (.CSV)
        </Button>
      </DialogTrigger>

      <DialogContent className="rounded-md border border-slate-200 bg-white p-5 shadow-none ring-0 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Upload className="text-primary h-4 w-4" />
            Homologar Catálogo World Office (.CSV)
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-600">
            Crea registros nuevos o actualiza existentes por SKU / NIT sin
            alterar lotes ni historial del Kardex (máx.{" "}
            {MAX_CATALOG_IMPORT_BATCH_SIZE} filas por carga).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleKindChange("ITEMS")}
                disabled={isPending}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  kind === "ITEMS"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Ítems (Tubería / Resinas)
              </button>
              <button
                type="button"
                onClick={() => handleKindChange("THIRD_PARTIES")}
                disabled={isPending}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  kind === "THIRD_PARTIES"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Terceros (Clientes / Proveedores)
              </button>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDownloadTemplate}
              disabled={isPending}
              className="cursor-pointer gap-1.5 border-slate-300 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar Plantilla (.CSV)
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wo-csv-file" className="text-xs text-slate-700">
              Archivo .CSV exportado de Excel o World Office (separador{" "}
              <span className="font-mono">;</span> o{" "}
              <span className="font-mono">,</span>)
            </Label>
            <Input
              ref={fileInputRef}
              id="wo-csv-file"
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => void handleFileChange(event)}
              disabled={isPending}
              className="cursor-pointer bg-white text-xs"
            />
          </div>

          {fileError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{fileError}</span>
            </div>
          ) : null}

          {previewRows.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700">
                  Vista previa ({fileName}) ·{" "}
                  <strong className="text-slate-900 tabular-nums">
                    {formatInteger(readyCount)}
                  </strong>{" "}
                  registros listos
                </span>
                {parseIssues.length > 0 ? (
                  <Badge
                    variant="outline"
                    className="border-amber-200 bg-amber-50 text-[11px] text-amber-800"
                  >
                    {formatInteger(parseIssues.length)} filas omitidas por
                    formato
                  </Badge>
                ) : null}
              </div>

              <div className="overflow-x-auto rounded-md border border-slate-200">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 hover:bg-slate-50">
                      <TableHead className="px-3 py-2 text-[11px]">
                        {kind === "ITEMS" ? "SKU (WO)" : "NIT / CC"}
                      </TableHead>
                      <TableHead className="px-3 py-2 text-[11px]">
                        Nombre
                      </TableHead>
                      <TableHead className="px-3 py-2 text-[11px]">
                        Tipo
                      </TableHead>
                      <TableHead className="px-3 py-2 text-[11px]">
                        {kind === "ITEMS" ? "Unidad" : "Contacto"}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((row) => (
                      <TableRow key={`${row.rowNumber}-${row.key}`}>
                        <TableCell className="px-3 py-1.5 font-mono text-xs font-semibold text-slate-900">
                          {row.key}
                        </TableCell>
                        <TableCell className="max-w-56 truncate px-3 py-1.5 text-xs text-slate-800">
                          {row.name}
                        </TableCell>
                        <TableCell className="px-3 py-1.5 text-[11px] text-slate-600">
                          {row.typeLabel}
                        </TableCell>
                        <TableCell className="px-3 py-1.5 font-mono text-[11px] text-slate-600">
                          {row.extraLabel}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {parseIssues.length > 0 ? (
                <p className="text-[11px] text-amber-700">
                  Primera observación: fila {parseIssues[0].rowNumber} —{" "}
                  {parseIssues[0].message}
                </p>
              ) : null}
            </div>
          ) : null}

          {summary ? (
            <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <p className="font-semibold">Homologación aplicada</p>
                <p className="mt-0.5 tabular-nums">
                  Creados: <strong>{formatInteger(summary.created)}</strong> ·
                  Actualizados:{" "}
                  <strong>{formatInteger(summary.updated)}</strong> · Sin
                  cambios: <strong>{formatInteger(summary.skipped)}</strong>
                  {summary.errors.length > 0
                    ? ` · Errores: ${formatInteger(summary.errors.length)}`
                    : ""}
                </p>
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter className="-mx-5 -mb-5 rounded-b-md border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isPending}
            className="cursor-pointer bg-white"
          >
            Cerrar
          </Button>
          <Button
            type="button"
            disabled={isPending || readyCount === 0}
            onClick={handleConfirmImport}
            className="cursor-pointer gap-1.5"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Homologando...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Confirmar Carga ({formatInteger(readyCount)})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
