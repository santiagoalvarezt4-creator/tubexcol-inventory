import {
  LotStatus,
  MaintenanceStatus,
  MaintenanceType,
  Prisma,
  ProductionOrderStatus,
  QualityVerdict,
} from "../../generated/prisma/client";
import { prisma } from "../prisma";

export interface QualityInspectionRow {
  readonly id: string;
  readonly inspectionCode: string;
  readonly lotId: string | null;
  readonly lotBarcode: string | null;
  readonly lotStatus: LotStatus | null;
  readonly orderCode: string | null;
  readonly itemSku: string | null;
  readonly itemName: string | null;
  readonly outerDiameterMm: string;
  readonly wallThicknessMm: string;
  readonly weightPerMeterKg: string;
  readonly pressureTestPassed: boolean;
  readonly verdict: QualityVerdict;
  readonly notes: string | null;
  readonly inspectorName: string;
  readonly inspectedAtIso: string;
}

export interface InspectableLotOption {
  readonly id: string;
  readonly lotBarcode: string;
  readonly status: LotStatus;
  readonly itemSku: string;
  readonly itemName: string;
  readonly productionOrderId: string | null;
  readonly orderCode: string | null;
}

export interface InspectableOrderOption {
  readonly id: string;
  readonly orderCode: string;
  readonly itemSku: string;
  readonly itemName: string;
  readonly status: ProductionOrderStatus;
}

export interface MachineMaintenanceLogRow {
  readonly id: string;
  readonly machineId: string;
  readonly machineCode: string;
  readonly machineName: string;
  readonly type: MaintenanceType;
  readonly machineHours: string;
  readonly description: string;
  readonly technicianName: string;
  readonly status: MaintenanceStatus;
  readonly scheduledAtIso: string;
  readonly completedAtIso: string | null;
  readonly recordedByName: string;
}

export interface MachineMaintenanceSummary {
  readonly machineId: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  readonly hasRunningOrder: boolean;
  readonly latestHours: string;
  readonly scheduledCount: number;
  readonly lastCompletedPreventiveIso: string | null;
  readonly needsPreventiveReview: boolean;
  readonly alertLabel: string | null;
}

export interface PlantOpsData {
  readonly inspections: readonly QualityInspectionRow[];
  readonly inspectableLots: readonly InspectableLotOption[];
  readonly inspectableOrders: readonly InspectableOrderOption[];
  readonly maintenanceLogs: readonly MachineMaintenanceLogRow[];
  readonly machineSummaries: readonly MachineMaintenanceSummary[];
}

const PREVENTIVE_INTERVAL_HOURS = new Prisma.Decimal("500.0");

/**
 * Consulta de Control de Calidad NTC y Mantenimiento de Extrusoras.
 * Seguridad: nunca selecciona ni expone `unitCost` de ningún ítem.
 */
export async function getPlantOpsData(): Promise<PlantOpsData> {
  const [rawInspections, rawLots, rawOrders, rawMachines, rawMaintenanceLogs] =
    await Promise.all([
      prisma.qualityInspection.findMany({
        select: {
          id: true,
          inspectionCode: true,
          lotId: true,
          outerDiameterMm: true,
          wallThicknessMm: true,
          weightPerMeterKg: true,
          pressureTestPassed: true,
          verdict: true,
          notes: true,
          inspectedAt: true,
          inspector: { select: { name: true } },
          lot: {
            select: {
              lotBarcode: true,
              status: true,
              item: { select: { sku: true, name: true } },
            },
          },
          productionOrder: {
            select: {
              orderCode: true,
              item: { select: { sku: true, name: true } },
            },
          },
        },
        orderBy: [{ inspectedAt: "desc" }, { id: "desc" }],
        take: 120,
      }),
      prisma.inventoryLot.findMany({
        where: {
          status: { in: [LotStatus.EN_ALMACEN, LotStatus.EN_PRODUCCION] },
        },
        select: {
          id: true,
          lotBarcode: true,
          status: true,
          productionOrderId: true,
          item: { select: { sku: true, name: true } },
          productionOrder: { select: { orderCode: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
      prisma.productionOrder.findMany({
        where: {
          status: {
            in: [
              ProductionOrderStatus.EN_PROCESO,
              ProductionOrderStatus.FINALIZADA,
            ],
          },
        },
        select: {
          id: true,
          orderCode: true,
          status: true,
          item: { select: { sku: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
      prisma.machine.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          active: true,
          productionOrders: {
            where: { status: ProductionOrderStatus.EN_PROCESO },
            select: { id: true },
            take: 1,
          },
        },
        orderBy: { code: "asc" },
      }),
      prisma.machineMaintenanceLog.findMany({
        select: {
          id: true,
          machineId: true,
          type: true,
          machineHours: true,
          description: true,
          technicianName: true,
          status: true,
          scheduledAt: true,
          completedAt: true,
          machine: { select: { code: true, name: true } },
          recordedBy: { select: { name: true } },
        },
        orderBy: [{ status: "asc" }, { scheduledAt: "desc" }],
        take: 120,
      }),
    ]);

  const inspections: QualityInspectionRow[] = rawInspections.map((row) => ({
    id: row.id,
    inspectionCode: row.inspectionCode,
    lotId: row.lotId,
    lotBarcode: row.lot?.lotBarcode ?? null,
    lotStatus: row.lot?.status ?? null,
    orderCode: row.productionOrder?.orderCode ?? null,
    itemSku: row.lot?.item.sku ?? row.productionOrder?.item.sku ?? null,
    itemName: row.lot?.item.name ?? row.productionOrder?.item.name ?? null,
    outerDiameterMm: row.outerDiameterMm.toFixed(2),
    wallThicknessMm: row.wallThicknessMm.toFixed(2),
    weightPerMeterKg: row.weightPerMeterKg.toFixed(3),
    pressureTestPassed: row.pressureTestPassed,
    verdict: row.verdict,
    notes: row.notes,
    inspectorName: row.inspector.name,
    inspectedAtIso: row.inspectedAt.toISOString(),
  }));

  const inspectableLots: InspectableLotOption[] = rawLots.map((lot) => ({
    id: lot.id,
    lotBarcode: lot.lotBarcode,
    status: lot.status,
    itemSku: lot.item.sku,
    itemName: lot.item.name,
    productionOrderId: lot.productionOrderId,
    orderCode: lot.productionOrder?.orderCode ?? null,
  }));

  const inspectableOrders: InspectableOrderOption[] = rawOrders.map(
    (order) => ({
      id: order.id,
      orderCode: order.orderCode,
      itemSku: order.item.sku,
      itemName: order.item.name,
      status: order.status,
    })
  );

  const maintenanceLogs: MachineMaintenanceLogRow[] = rawMaintenanceLogs.map(
    (log) => ({
      id: log.id,
      machineId: log.machineId,
      machineCode: log.machine.code,
      machineName: log.machine.name,
      type: log.type,
      machineHours: log.machineHours.toFixed(1),
      description: log.description,
      technicianName: log.technicianName,
      status: log.status,
      scheduledAtIso: log.scheduledAt.toISOString(),
      completedAtIso: log.completedAt ? log.completedAt.toISOString() : null,
      recordedByName: log.recordedBy.name,
    })
  );

  const machineSummaries: MachineMaintenanceSummary[] = rawMachines.map(
    (machine) => {
      const logsForMachine = rawMaintenanceLogs.filter(
        (l) => l.machineId === machine.id
      );

      let maxHours = new Prisma.Decimal("0.0");
      let lastCompletedPrevHours = new Prisma.Decimal("0.0");
      let lastCompletedPrevIso: string | null = null;
      let scheduledCount = 0;

      for (const log of logsForMachine) {
        if (log.machineHours.comparedTo(maxHours) > 0) {
          maxHours = log.machineHours;
        }
        if (log.status === MaintenanceStatus.PROGRAMADO) {
          scheduledCount += 1;
        }
        if (
          log.type === MaintenanceType.PREVENTIVO &&
          log.status === MaintenanceStatus.COMPLETADO
        ) {
          if (log.machineHours.comparedTo(lastCompletedPrevHours) > 0) {
            lastCompletedPrevHours = log.machineHours;
          }
          const completedIso = (
            log.completedAt ?? log.scheduledAt
          ).toISOString();
          if (!lastCompletedPrevIso || completedIso > lastCompletedPrevIso) {
            lastCompletedPrevIso = completedIso;
          }
        }
      }

      const hoursSinceLastPreventive = maxHours.sub(lastCompletedPrevHours);
      const dueByHours =
        hoursSinceLastPreventive.comparedTo(PREVENTIVE_INTERVAL_HOURS) >= 0;
      const needsPreventiveReview = scheduledCount > 0 || dueByHours;
      const alertLabel =
        scheduledCount > 0
          ? `${scheduledCount} preventivo programado`
          : dueByHours
            ? `Revisión preventiva (${hoursSinceLastPreventive.toFixed(0)} h acumuladas)`
            : null;

      return {
        machineId: machine.id,
        code: machine.code,
        name: machine.name,
        active: machine.active,
        hasRunningOrder: machine.productionOrders.length > 0,
        latestHours: maxHours.toFixed(1),
        scheduledCount,
        lastCompletedPreventiveIso: lastCompletedPrevIso,
        needsPreventiveReview,
        alertLabel,
      };
    }
  );

  return {
    inspections,
    inspectableLots,
    inspectableOrders,
    maintenanceLogs,
    machineSummaries,
  };
}
