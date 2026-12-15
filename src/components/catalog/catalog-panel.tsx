"use client";

import { useMemo, useState, useTransition, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Cpu,
  FolderTree,
  Loader2,
  MapPin,
  Power,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { toggleMachineStatusAction } from "@/actions/catalog.actions";
import {
  CreateCategoryDialog,
  CreateLocationDialog,
  CreateMachineDialog,
  CreateThirdPartyDialog,
} from "@/components/catalog/catalog-dialogs";
import { ImportWoCatalogDialog } from "@/components/catalog/import-wo-catalog-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { ThirdPartyType } from "@/generated/prisma/enums";
import { formatInteger } from "@/lib/format";
import { THIRD_PARTY_TYPE_LABELS } from "@/lib/inventory/constants";
import type {
  CatalogMachineRow,
  CatalogPageData,
} from "@/lib/queries/admin.queries";

export type CatalogTabKey =
  "THIRD_PARTIES" | "MACHINES" | "LOCATIONS" | "CATEGORIES";

export interface CatalogPanelProps {
  readonly data: CatalogPageData;
  readonly canManageThirdParties: boolean;
  readonly allowInternalProduction: boolean;
  readonly canManageMachines: boolean;
  readonly canManageAdminCatalogs: boolean;
  readonly canImportWorldOfficeCatalog?: boolean;
  readonly defaultTab?: CatalogTabKey;
}

function ThirdPartyTypeBadge({
  type,
}: {
  readonly type: ThirdPartyType;
}): ReactElement {
  switch (type) {
    case ThirdPartyType.CLIENTE:
      return (
        <Badge
          variant="outline"
          className="border-sky-200 bg-sky-50 text-sky-900"
        >
          {THIRD_PARTY_TYPE_LABELS[type]}
        </Badge>
      );
    case ThirdPartyType.PROVEEDOR:
      return (
        <Badge
          variant="outline"
          className="border-emerald-200 bg-emerald-50 text-emerald-900"
        >
          {THIRD_PARTY_TYPE_LABELS[type]}
        </Badge>
      );
    case ThirdPartyType.PRODUCCION_INTERNA:
      return (
        <Badge
          variant="outline"
          className="border-amber-200 bg-amber-50 text-amber-900"
        >
          {THIRD_PARTY_TYPE_LABELS[type]}
        </Badge>
      );
  }
}

export function CatalogPanel({
  data,
  canManageThirdParties,
  allowInternalProduction,
  canManageMachines,
  canManageAdminCatalogs,
  canImportWorldOfficeCatalog = false,
  defaultTab = "THIRD_PARTIES",
}: CatalogPanelProps): ReactElement {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<CatalogTabKey>(defaultTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [thirdPartyFilter, setThirdPartyFilter] = useState<string>("ALL");
  const [togglingMachineId, setTogglingMachineId] = useState<string | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredThirdParties = useMemo(() => {
    return data.thirdParties.filter((tp) => {
      if (thirdPartyFilter !== "ALL" && tp.type !== thirdPartyFilter) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return (
        tp.name.toLowerCase().includes(normalizedQuery) ||
        (tp.documentNit?.toLowerCase().includes(normalizedQuery) ?? false) ||
        (tp.contactPhone?.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [data.thirdParties, thirdPartyFilter, normalizedQuery]);

  const filteredMachines = useMemo(() => {
    if (!normalizedQuery) {
      return data.machines;
    }
    return data.machines.filter(
      (m) =>
        m.code.toLowerCase().includes(normalizedQuery) ||
        m.name.toLowerCase().includes(normalizedQuery) ||
        (m.currentItem?.sku.toLowerCase().includes(normalizedQuery) ?? false)
    );
  }, [data.machines, normalizedQuery]);

  const filteredLocations = useMemo(() => {
    if (!normalizedQuery) {
      return data.locations;
    }
    return data.locations.filter(
      (loc) =>
        loc.name.toLowerCase().includes(normalizedQuery) ||
        loc.description.toLowerCase().includes(normalizedQuery)
    );
  }, [data.locations, normalizedQuery]);

  const filteredCategories = useMemo(() => {
    if (!normalizedQuery) {
      return data.categories;
    }
    return data.categories.filter(
      (cat) =>
        cat.name.toLowerCase().includes(normalizedQuery) ||
        cat.slug.toLowerCase().includes(normalizedQuery) ||
        cat.description.toLowerCase().includes(normalizedQuery)
    );
  }, [data.categories, normalizedQuery]);

  function handleTabChange(nextTab: CatalogTabKey): void {
    setActiveTab(nextTab);
    setSearchQuery("");
  }

  function handleToggleMachine(machine: CatalogMachineRow): void {
    setTogglingMachineId(machine.id);
    startTransition(async () => {
      const result = await toggleMachineStatusAction({
        machineId: machine.id,
        active: !machine.active,
      });

      setTogglingMachineId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(result.message);
      router.refresh();
    });
  }

  const tabs: readonly {
    readonly key: CatalogTabKey;
    readonly label: string;
    readonly count: number;
    readonly icon: ReactElement;
  }[] = [
    {
      key: "THIRD_PARTIES",
      label: "Clientes y Proveedores",
      count: data.thirdParties.length,
      icon: <Building2 className="h-3.5 w-3.5" />,
    },
    {
      key: "MACHINES",
      label: "Máquinas Extrusoras",
      count: data.machines.length,
      icon: <Cpu className="h-3.5 w-3.5" />,
    },
    {
      key: "LOCATIONS",
      label: "Bodegas y Ubicaciones",
      count: data.locations.length,
      icon: <MapPin className="h-3.5 w-3.5" />,
    },
    {
      key: "CATEGORIES",
      label: "Líneas / Categorías",
      count: data.categories.length,
      icon: <FolderTree className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Catálogo Operativo y Maestros de Planta
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Administra clientes, proveedores, máquinas extrusoras, bodegas y
            líneas de tubería PVC de Tubexcol.
          </p>
        </div>

        {canImportWorldOfficeCatalog ? <ImportWoCatalogDialog /> : null}
      </header>

      <Card className="rounded-md border border-slate-200 bg-white py-0 shadow-none ring-0">
        <CardHeader className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div
              role="tablist"
              aria-label="Secciones del catálogo operativo"
              className="flex flex-wrap gap-1.5"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleTabChange(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                        isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeTab === "THIRD_PARTIES" ? (
                <Select
                  value={thirdPartyFilter}
                  onValueChange={setThirdPartyFilter}
                >
                  <SelectTrigger
                    aria-label="Filtrar terceros por tipo"
                    className="h-9 w-44"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los tipos</SelectItem>
                    <SelectItem value={ThirdPartyType.CLIENTE}>
                      Solo Clientes
                    </SelectItem>
                    <SelectItem value={ThirdPartyType.PROVEEDOR}>
                      Solo Proveedores
                    </SelectItem>
                    <SelectItem value={ThirdPartyType.PRODUCCION_INTERNA}>
                      Producción Interna
                    </SelectItem>
                  </SelectContent>
                </Select>
              ) : null}

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  placeholder="Buscar en esta pestaña..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 pl-8"
                  aria-label="Buscar registros del catálogo"
                />
              </div>

              {activeTab === "THIRD_PARTIES" && canManageThirdParties ? (
                <CreateThirdPartyDialog
                  allowInternalProduction={allowInternalProduction}
                />
              ) : null}

              {activeTab === "MACHINES" && canManageMachines ? (
                <CreateMachineDialog />
              ) : null}

              {activeTab === "LOCATIONS" && canManageAdminCatalogs ? (
                <CreateLocationDialog />
              ) : null}

              {activeTab === "CATEGORIES" && canManageAdminCatalogs ? (
                <CreateCategoryDialog />
              ) : null}
            </div>
          </div>
          <CardDescription className="sr-only">
            Tabla de administración de maestros de Tubexcol
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {activeTab === "THIRD_PARTIES" ? (
            filteredThirdParties.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No se encontraron clientes ni proveedores con ese criterio.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 hover:bg-slate-50">
                      <TableHead className="px-4">
                        Nombre / Razón Social
                      </TableHead>
                      <TableHead className="px-4">Tipo</TableHead>
                      <TableHead className="px-4">NIT / Documento</TableHead>
                      <TableHead className="px-4">Teléfono</TableHead>
                      <TableHead className="px-4 text-right">
                        Documentos Ligados
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredThirdParties.map((tp) => (
                      <TableRow key={tp.id}>
                        <TableCell className="px-4 py-3 font-medium text-slate-900">
                          {tp.name}
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <ThirdPartyTypeBadge type={tp.type} />
                        </TableCell>
                        <TableCell className="px-4 py-3 font-mono text-xs text-slate-700">
                          {tp.documentNit ?? "—"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-xs text-slate-600">
                          {tp.contactPhone ?? "—"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right text-xs font-semibold text-slate-700 tabular-nums">
                          {formatInteger(tp.totalLinkedDocs)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : null}

          {activeTab === "MACHINES" ? (
            filteredMachines.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No se encontraron máquinas extrusoras registradas.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 hover:bg-slate-50">
                      <TableHead className="px-4">Código</TableHead>
                      <TableHead className="px-4">Nombre de Máquina</TableHead>
                      <TableHead className="px-4">Producto en Línea</TableHead>
                      <TableHead className="px-4">Estado</TableHead>
                      <TableHead className="px-4 text-right">
                        Órdenes Históricas
                      </TableHead>
                      {canManageMachines ? (
                        <TableHead className="px-4 text-right">
                          Acción
                        </TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMachines.map((machine) => {
                      const isToggling =
                        isPending && togglingMachineId === machine.id;
                      return (
                        <TableRow key={machine.id}>
                          <TableCell className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                            {machine.code}
                          </TableCell>
                          <TableCell className="px-4 py-3 font-medium text-slate-900">
                            {machine.name}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-xs">
                            {machine.currentItem ? (
                              <div>
                                <span className="font-mono font-semibold text-slate-800">
                                  {machine.currentItem.sku}
                                </span>{" "}
                                · {machine.currentItem.name}
                              </div>
                            ) : (
                              <span className="text-slate-400">
                                Libre / Sin orden activa
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3">
                            {machine.active ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-50 text-emerald-900"
                              >
                                Activa
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-slate-300 bg-slate-100 text-slate-700"
                              >
                                Inactiva
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-right text-xs font-semibold text-slate-700 tabular-nums">
                            {formatInteger(machine.totalOrdersCount)}
                          </TableCell>
                          {canManageMachines ? (
                            <TableCell className="px-4 py-3 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={
                                  isToggling ||
                                  (machine.active && machine.hasRunningOrder)
                                }
                                title={
                                  machine.active && machine.hasRunningOrder
                                    ? "Finaliza la orden EN PROCESO antes de desactivar esta máquina"
                                    : undefined
                                }
                                onClick={() => handleToggleMachine(machine)}
                                className="gap-1.5 border-slate-300 text-xs"
                              >
                                {isToggling ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Power className="h-3.5 w-3.5" />
                                )}
                                {machine.active
                                  ? machine.hasRunningOrder
                                    ? "En Producción"
                                    : "Desactivar"
                                  : "Activar"}
                              </Button>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )
          ) : null}

          {activeTab === "LOCATIONS" ? (
            filteredLocations.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No se encontraron bodegas o ubicaciones con ese criterio.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 hover:bg-slate-50">
                      <TableHead className="px-4">Bodega / Zona</TableHead>
                      <TableHead className="px-4">Descripción</TableHead>
                      <TableHead className="px-4 text-right">Lotes</TableHead>
                      <TableHead className="px-4 text-right">
                        Movimientos Kardex
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLocations.map((loc) => (
                      <TableRow key={loc.id}>
                        <TableCell className="px-4 py-3 font-medium text-slate-900">
                          {loc.name}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-xs text-slate-600">
                          {loc.description || "Sin descripción"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right text-xs font-semibold text-slate-700 tabular-nums">
                          {formatInteger(loc.lotsCount)}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right text-xs font-semibold text-slate-700 tabular-nums">
                          {formatInteger(loc.movementsCount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : null}

          {activeTab === "CATEGORIES" ? (
            filteredCategories.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No se encontraron líneas o categorías con ese criterio.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 hover:bg-slate-50">
                      <TableHead className="px-4">Línea / Categoría</TableHead>
                      <TableHead className="px-4">Slug</TableHead>
                      <TableHead className="px-4">Descripción</TableHead>
                      <TableHead className="px-4 text-right">
                        Ítems Asociados
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCategories.map((cat) => (
                      <TableRow key={cat.id}>
                        <TableCell className="px-4 py-3 font-medium text-slate-900">
                          {cat.name}
                        </TableCell>
                        <TableCell className="px-4 py-3 font-mono text-xs text-slate-500">
                          {cat.slug}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-xs text-slate-600">
                          {cat.description || "Sin descripción"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right text-xs font-semibold text-slate-700 tabular-nums">
                          {formatInteger(cat.itemsCount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
