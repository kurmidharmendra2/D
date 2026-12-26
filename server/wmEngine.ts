import crypto from 'node:crypto';
import type {
  DispensingBooth,
  ErpDatabaseState,
  WarehouseBin,
  WarehouseStockBatch,
  WarehouseStorageType,
  WarehouseTask,
  WmExceptionEvent,
  WmPutawayStrategy,
  WmWorkflowMode,
} from '../src/types/erp.ts';

function idOf(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Default pharmaceutical SAP WM / EWM storage types (902..999).
 * Seeded safely per organisation without overwriting existing customized types.
 */
export function buildDefaultWmStorageTypes(orgId: string, warehouseCode = 'WH01'): WarehouseStorageType[] {
  const nowIso = new Date().toISOString();
  const defs: Array<Omit<WarehouseStorageType, 'id' | 'organisation_id' | 'warehouseCode' | 'active' | 'updatedAt'>> = [
    { code: '902', name: 'Receiving / De-dusting Bay', gmpClass: 'RECEIVING', allowedQcStatuses: ['QUALITY_HOLD', 'UNRESTRICTED_USE'], tempMinC: 15, tempMaxC: 30, rhMinPct: 30, rhMaxPct: 70, hazmatAllowed: false, putawayStrategy: 'OPEN_STORAGE' },
    { code: 'Q01', name: 'Quarantine / Under Testing', gmpClass: 'QUARANTINE', allowedQcStatuses: ['QUALITY_HOLD'], tempMinC: 15, tempMaxC: 25, rhMinPct: 30, rhMaxPct: 65, hazmatAllowed: false, putawayStrategy: 'NEXT_EMPTY_BIN' },
    { code: 'S01', name: 'Sampling Booth (RLAF)', gmpClass: 'SAMPLING', allowedQcStatuses: ['QUALITY_HOLD'], tempMinC: 18, tempMaxC: 24, rhMinPct: 35, rhMaxPct: 55, hazmatAllowed: false, putawayStrategy: 'FIXED_BIN' },
    { code: 'RM1', name: 'Approved Raw Material Store', gmpClass: 'CONTROLLED', allowedQcStatuses: ['UNRESTRICTED_USE'], tempMinC: 15, tempMaxC: 25, rhMinPct: 30, rhMaxPct: 65, hazmatAllowed: false, putawayStrategy: 'CAPACITY_BASED' },
    { code: 'PM1', name: 'Packaging Material Store', gmpClass: 'CONTROLLED', allowedQcStatuses: ['UNRESTRICTED_USE'], tempMinC: 15, tempMaxC: 30, rhMinPct: 30, rhMaxPct: 70, hazmatAllowed: false, putawayStrategy: 'ADDITION_TO_EXISTING' },
    { code: 'DSP', name: 'Dispensing Booth Zone', gmpClass: 'DISPENSING', allowedQcStatuses: ['UNRESTRICTED_USE'], tempMinC: 18, tempMaxC: 24, rhMinPct: 35, rhMaxPct: 55, hazmatAllowed: false, putawayStrategy: 'FIXED_BIN' },
    { code: 'DSP-IN', name: 'Dispensing Staging Area', gmpClass: 'STAGING', allowedQcStatuses: ['UNRESTRICTED_USE'], tempMinC: 18, tempMaxC: 25, rhMinPct: 35, rhMaxPct: 60, hazmatAllowed: false, putawayStrategy: 'OPEN_STORAGE' },
    { code: 'PSA', name: 'Production Supply Area', gmpClass: 'STAGING', allowedQcStatuses: ['UNRESTRICTED_USE'], tempMinC: 18, tempMaxC: 25, rhMinPct: 35, rhMaxPct: 60, hazmatAllowed: false, putawayStrategy: 'FIXED_BIN' },
    { code: 'REJ', name: 'Rejected / Recall Cage (Locked)', gmpClass: 'REJECTED', allowedQcStatuses: ['REJECTED', 'BLOCKED'], tempMinC: 15, tempMaxC: 30, rhMinPct: 20, rhMaxPct: 75, hazmatAllowed: true, putawayStrategy: 'OPEN_STORAGE' },
    { code: '916', name: 'Goods Issue / Dispatch Dock', gmpClass: 'DISPATCH', allowedQcStatuses: ['UNRESTRICTED_USE'], tempMinC: 15, tempMaxC: 30, rhMinPct: 30, rhMaxPct: 70, hazmatAllowed: false, putawayStrategy: 'OPEN_STORAGE' },
    { code: '999', name: 'Inventory Difference Zone', gmpClass: 'DIFF', allowedQcStatuses: ['UNRESTRICTED_USE', 'QUALITY_HOLD', 'BLOCKED', 'REJECTED'], tempMinC: 15, tempMaxC: 30, rhMinPct: 20, rhMaxPct: 75, hazmatAllowed: false, putawayStrategy: 'OPEN_STORAGE' },
  ];
  return defs.map((d) => ({
    id: idOf('wst'),
    organisation_id: orgId,
    warehouseCode,
    ...d,
    active: true,
    updatedByName: 'System Seed',
    updatedAt: nowIso,
  }));
}

export function buildDefaultWmBins(orgId: string, warehouseCode = 'WH01'): WarehouseBin[] {
  const nowIso = new Date().toISOString();
  const defs = [
    { storageTypeCode: '902', sectionCode: 'RECV', binCode: 'RCV-01', aisle: 'R', rack: '1', level: '1', position: '01', maxWeightKg: 5000, maxVolumeCbm: 15, maxPallets: 8, minStockQty: 0, maxStockQty: 5000 },
    { storageTypeCode: 'Q01', sectionCode: 'QUAR', binCode: 'BIN-Q1-01', aisle: 'Q', rack: '1', level: '1', position: '01', maxWeightKg: 2000, maxVolumeCbm: 8, maxPallets: 4, minStockQty: 0, maxStockQty: 2000 },
    { storageTypeCode: 'Q01', sectionCode: 'QUAR', binCode: 'BIN-Q1-04', aisle: 'Q', rack: '1', level: '2', position: '04', maxWeightKg: 2000, maxVolumeCbm: 8, maxPallets: 4, minStockQty: 0, maxStockQty: 2000 },
    { storageTypeCode: 'RM1', sectionCode: 'API', binCode: 'APP-A1-01', aisle: 'A', rack: '1', level: '1', position: '01', maxWeightKg: 1500, maxVolumeCbm: 6, maxPallets: 3, minStockQty: 200, maxStockQty: 1200 },
    { storageTypeCode: 'RM1', sectionCode: 'API', binCode: 'APP-A1-02', aisle: 'A', rack: '1', level: '2', position: '02', maxWeightKg: 1500, maxVolumeCbm: 6, maxPallets: 3, minStockQty: 200, maxStockQty: 1200 },
    { storageTypeCode: 'RM1', sectionCode: 'EXC', binCode: 'APP-B1-01', aisle: 'B', rack: '1', level: '1', position: '01', maxWeightKg: 2500, maxVolumeCbm: 10, maxPallets: 5, minStockQty: 300, maxStockQty: 2000 },
    { storageTypeCode: 'PM1', sectionCode: 'PACK', binCode: 'PM-P1-01', aisle: 'P', rack: '1', level: '1', position: '01', maxWeightKg: 2000, maxVolumeCbm: 12, maxPallets: 6, minStockQty: 100, maxStockQty: 1500 },
    { storageTypeCode: 'DSP-IN', sectionCode: 'STAGE', binCode: 'DSP-STG-01', aisle: 'D', rack: '1', level: '1', position: '01', maxWeightKg: 800, maxVolumeCbm: 3, maxPallets: 2, minStockQty: 100, maxStockQty: 600 },
    { storageTypeCode: 'PSA', sectionCode: 'LINE1', binCode: 'PSA-L1-01', aisle: 'L', rack: '1', level: '1', position: '01', maxWeightKg: 1000, maxVolumeCbm: 4, maxPallets: 2, minStockQty: 150, maxStockQty: 800 },
    { storageTypeCode: 'REJ', sectionCode: 'CAGE', binCode: 'REJ-CAGE-01', aisle: 'X', rack: '1', level: '1', position: '01', maxWeightKg: 3000, maxVolumeCbm: 10, maxPallets: 6, minStockQty: 0, maxStockQty: 3000 },
    { storageTypeCode: '916', sectionCode: 'GI', binCode: 'GI-DOCK-01', aisle: 'G', rack: '1', level: '1', position: '01', maxWeightKg: 6000, maxVolumeCbm: 20, maxPallets: 10, minStockQty: 0, maxStockQty: 6000 },
  ];
  return defs.map((d) => ({
    id: idOf('bin'),
    organisation_id: orgId,
    warehouseCode,
    ...d,
    occupiedWeightKg: 0,
    occupiedVolumeCbm: 0,
    occupiedPallets: 0,
    putawayBlocked: false,
    pickingBlocked: false,
    inventoryBlocked: false,
    active: true,
    updatedAt: nowIso,
  }));
}

export function buildDefaultDispensingBooths(orgId: string, warehouseCode = 'WH01'): DispensingBooth[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: idOf('bth'),
      organisation_id: orgId,
      boothCode: 'BOOTH-API-01',
      boothName: 'API Weighing & Dispensing Booth 1 (RLAF)',
      warehouseCode,
      tempMinC: 18,
      tempMaxC: 24,
      rhMinPct: 35,
      rhMaxPct: 55,
      rlafStatus: 'OK',
      cleaningStatus: 'CLEANED',
      calibrationStatus: 'VALID',
      previousMaterial: 'None (Fresh Clean)',
      lineClearanceStatus: 'PENDING',
      status: 'AVAILABLE',
      updatedAt: nowIso,
    },
    {
      id: idOf('bth'),
      organisation_id: orgId,
      boothCode: 'BOOTH-EXC-02',
      boothName: 'Excipient Dispensing Booth 2 (RLAF)',
      warehouseCode,
      tempMinC: 18,
      tempMaxC: 25,
      rhMinPct: 35,
      rhMaxPct: 60,
      rlafStatus: 'OK',
      cleaningStatus: 'CLEANED',
      calibrationStatus: 'VALID',
      previousMaterial: 'None (Fresh Clean)',
      lineClearanceStatus: 'PENDING',
      status: 'AVAILABLE',
      updatedAt: nowIso,
    },
  ];
}

export function nextWmTaskNumber(existing: WarehouseTask[], orgId: string, docMode: WmWorkflowMode): string {
  const year = new Date().getFullYear();
  const prefix = docMode === 'TRANSFER_ORDER' ? 'TO' : 'WT';
  const count =
    existing.filter((t) => t.organisation_id === orgId && t.taskNo.startsWith(`${prefix}-${year}-`)).length + 1;
  return `${prefix}-${year}-${String(count).padStart(5, '0')}`;
}

export function validateBinCapacity(
  bin: WarehouseBin,
  addWeightKg: number,
  addPallets = 0
): { ok: boolean; reason?: string; alternativeHint?: string } {
  if (!bin.active) return { ok: false, reason: `Bin ${bin.binCode} is inactive.` };
  if (bin.putawayBlocked) {
    return { ok: false, reason: `Bin ${bin.binCode} is blocked for putaway${bin.blockReason ? ` (${bin.blockReason})` : ''}.` };
  }
  if (bin.inventoryBlocked) {
    return { ok: false, reason: `Bin ${bin.binCode} is locked for active physical inventory count.` };
  }
  if (bin.maxWeightKg > 0 && bin.occupiedWeightKg + addWeightKg > bin.maxWeightKg + 0.001) {
    const avail = Math.max(0, Math.round((bin.maxWeightKg - bin.occupiedWeightKg) * 100) / 100);
    return {
      ok: false,
      reason: `Bin ${bin.binCode} capacity exceeded: requested ${addWeightKg} kg, available ${avail} kg (max ${bin.maxWeightKg} kg).`,
    };
  }
  if (bin.maxPallets > 0 && bin.occupiedPallets + addPallets > bin.maxPallets) {
    return {
      ok: false,
      reason: `Bin ${bin.binCode} pallet limit exceeded: max ${bin.maxPallets} pallets.`,
    };
  }
  return { ok: true };
}

export function suggestPutawayBin(
  bins: WarehouseBin[],
  storageTypeCode: string,
  requiredWeightKg: number,
  strategy: WmPutawayStrategy = 'CAPACITY_BASED'
): WarehouseBin | null {
  const candidates = bins.filter(
    (b) =>
      b.active &&
      b.storageTypeCode === storageTypeCode &&
      !b.putawayBlocked &&
      !b.inventoryBlocked &&
      b.occupiedWeightKg + requiredWeightKg <= b.maxWeightKg
  );
  if (candidates.length === 0) return null;
  if (strategy === 'NEXT_EMPTY_BIN') {
    return candidates.find((b) => b.occupiedWeightKg === 0) || candidates[0];
  }
  if (strategy === 'CAPACITY_BASED' || strategy === 'ADDITION_TO_EXISTING') {
    return [...candidates].sort(
      (a, b) => b.maxWeightKg - b.occupiedWeightKg - (a.maxWeightKg - a.occupiedWeightKg)
    )[0];
  }
  return candidates[0];
}

export function isBatchExpired(batch: WarehouseStockBatch, refDateIso = new Date().toISOString().slice(0, 10)): boolean {
  if (!batch.expiryDate) return false;
  return batch.expiryDate < refDateIso;
}

export interface WmExecutiveSummary {
  organisationId: string;
  totalBatches: number;
  totalQty: number;
  unrestrictedQty: number;
  quarantineQty: number;
  blockedOrRejectedQty: number;
  expiredBatches: number;
  nearExpiryBatches: number;
  totalBins: number;
  blockedBins: number;
  totalCapacityKg: number;
  occupiedWeightKg: number;
  utilizationPct: number;
  openTasks: number;
  openTransferOrders: number;
  openWarehouseTasks: number;
  activeRecalls: number;
  excursionsLast30d: number;
  replenishmentAlerts: Array<{
    binCode: string;
    storageTypeCode: string;
    materialCode: string;
    currentQty: number;
    minQty: number;
    recommendedQty: number;
  }>;
  aiRecommendations: Array<{
    id: string;
    category: 'FEFO' | 'CAPACITY' | 'REPLENISHMENT' | 'EXPIRY' | 'GMP';
    title: string;
    basis: string;
    advisoryNote: string;
  }>;
}

export function buildWmExecutiveSummary(db: ErpDatabaseState, orgId: string): WmExecutiveSummary {
  const todayIso = new Date().toISOString().slice(0, 10);
  const batches = (db.stockBatches ?? []).filter((b) => b.organisation_id === orgId);
  const bins = (db.wmBins ?? []).filter((b) => b.organisation_id === orgId);
  const tasks = (db.warehouseTasks ?? []).filter((t) => t.organisation_id === orgId);
  const recalls = (db.batchRecalls ?? []).filter((r) => r.organisation_id === orgId && r.status !== 'CLOSED');
  const tempLogs = (db.tempRhLogs ?? []).filter((l) => l.organisation_id === orgId);

  const unrestrictedQty = batches
    .filter((b) => b.qcStatus === 'UNRESTRICTED_USE')
    .reduce((s, b) => s + Number(b.qty || 0), 0);
  const quarantineQty = batches
    .filter((b) => b.qcStatus === 'QUALITY_HOLD')
    .reduce((s, b) => s + Number(b.qty || 0), 0);
  const blockedOrRejectedQty = batches
    .filter((b) => b.qcStatus === 'REJECTED' || b.qcStatus === 'BLOCKED')
    .reduce((s, b) => s + Number(b.qty || 0), 0);
  const totalQty = batches.reduce((s, b) => s + Number(b.qty || 0), 0);

  const expiredBatches = batches.filter((b) => isBatchExpired(b, todayIso) && b.qty > 0).length;
  const nearExpiryBatches = batches.filter((b) => {
    if (!b.expiryDate || b.qty <= 0) return false;
    const days = Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / 86400000);
    return days >= 0 && days <= 120;
  }).length;

  const totalCapacityKg = bins.reduce((s, b) => s + Number(b.maxWeightKg || 0), 0);
  const occupiedWeightKg = bins.reduce((s, b) => s + Number(b.occupiedWeightKg || 0), 0);
  const utilizationPct = totalCapacityKg > 0 ? Math.min(100, Math.round((occupiedWeightKg / totalCapacityKg) * 1000) / 10) : 0;

  const openTasksList = tasks.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS');
  const openTransferOrders = openTasksList.filter((t) => t.docMode === 'TRANSFER_ORDER').length;
  const openWarehouseTasks = openTasksList.filter((t) => t.docMode === 'WAREHOUSE_TASK').length;

  const replenishmentAlerts: WmExecutiveSummary['replenishmentAlerts'] = [];
  for (const bin of bins) {
    if (!bin.minStockQty || bin.minStockQty <= 0) continue;
    const binBatches = batches.filter((b) => b.binLocation === bin.binCode && b.qcStatus === 'UNRESTRICTED_USE');
    const currentQty = binBatches.reduce((s, b) => s + Number(b.qty || 0), 0);
    if (currentQty < bin.minStockQty) {
      const targetMax = bin.maxStockQty && bin.maxStockQty > bin.minStockQty ? bin.maxStockQty : bin.minStockQty * 2;
      replenishmentAlerts.push({
        binCode: bin.binCode,
        storageTypeCode: bin.storageTypeCode,
        materialCode: binBatches[0]?.materialCode || 'REPLENISH',
        currentQty: Math.round(currentQty * 100) / 100,
        minQty: bin.minStockQty,
        recommendedQty: Math.round((targetMax - currentQty) * 100) / 100,
      });
    }
  }

  const aiRecommendations: WmExecutiveSummary['aiRecommendations'] = [];
  if (nearExpiryBatches > 0) {
    aiRecommendations.push({
      id: 'ai-fefo',
      category: 'FEFO',
      title: `Prioritize ${nearExpiryBatches} near-expiry batch(es) under FEFO`,
      basis: `${nearExpiryBatches} stock batch(es) expire within 120 days.`,
      advisoryNote: 'Advisory only — human supervisor authorization required for batch allocation.',
    });
  }
  if (expiredBatches > 0) {
    aiRecommendations.push({
      id: 'ai-exp',
      category: 'EXPIRY',
      title: `Segregate ${expiredBatches} expired batch(es) to REJ cage`,
      basis: `Expiry date precedes ${todayIso}. Dispensing interlock is active.`,
      advisoryNote: 'Advisory only — QA disposition & e-signature required before destruction.',
    });
  }
  if (replenishmentAlerts.length > 0) {
    aiRecommendations.push({
      id: 'ai-replen',
      category: 'REPLENISHMENT',
      title: `Replenish ${replenishmentAlerts.length} picking/staging bin(s)`,
      basis: `Bin stock dropped below configured minimum threshold.`,
      advisoryNote: 'Advisory only — confirm generated Warehouse Task before moving stock.',
    });
  }
  if (utilizationPct >= 80) {
    aiRecommendations.push({
      id: 'ai-cap',
      category: 'CAPACITY',
      title: `High warehouse utilization (${utilizationPct}%) — plan slotting`,
      basis: `${occupiedWeightKg} kg occupied out of ${totalCapacityKg} kg configured capacity.`,
      advisoryNote: 'Advisory only — review bin assignments before next inbound PO.',
    });
  }
  if (recalls.length > 0) {
    aiRecommendations.push({
      id: 'ai-recall',
      category: 'GMP',
      title: `${recalls.length} active batch recall(s) requiring reconciliation`,
      basis: `Linked stock is locked under recall hold.`,
      advisoryNote: 'Advisory only — complete QA forward/backward trace before closure.',
    });
  }

  return {
    organisationId: orgId,
    totalBatches: batches.length,
    totalQty: Math.round(totalQty * 100) / 100,
    unrestrictedQty: Math.round(unrestrictedQty * 100) / 100,
    quarantineQty: Math.round(quarantineQty * 100) / 100,
    blockedOrRejectedQty: Math.round(blockedOrRejectedQty * 100) / 100,
    expiredBatches,
    nearExpiryBatches,
    totalBins: bins.length,
    blockedBins: bins.filter((b) => b.putawayBlocked || b.pickingBlocked || b.inventoryBlocked).length,
    totalCapacityKg: Math.round(totalCapacityKg * 100) / 100,
    occupiedWeightKg: Math.round(occupiedWeightKg * 100) / 100,
    utilizationPct,
    openTasks: openTasksList.length,
    openTransferOrders,
    openWarehouseTasks,
    activeRecalls: recalls.length,
    excursionsLast30d: tempLogs.filter((l) => l.isExcursion).length,
    replenishmentAlerts,
    aiRecommendations,
  };
}

export function buildWmExceptionsList(db: ErpDatabaseState, orgId: string): WmExceptionEvent[] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const persisted = (db.wmExceptions ?? []).filter((e) => e.organisation_id === orgId);
  const live: WmExceptionEvent[] = [...persisted];

  const batches = (db.stockBatches ?? []).filter((b) => b.organisation_id === orgId);
  for (const b of batches) {
    if (b.qty > 0 && isBatchExpired(b, todayIso)) {
      const exists = live.some((e) => e.exceptionType === 'EXPIRED_MATERIAL' && e.batchNumber === b.batchNumber);
      if (!exists) {
        live.push({
          id: `live-exp-${b.id}`,
          organisation_id: orgId,
          exceptionType: 'EXPIRED_MATERIAL',
          severity: 'HIGH',
          referenceDoc: b.batchNumber,
          materialCode: b.materialCode,
          batchNumber: b.batchNumber,
          message: `${b.materialName} (${b.batchNumber}) expired on ${b.expiryDate} — picking/dispensing blocked.`,
          status: 'OPEN',
          createdAt: new Date().toISOString(),
        });
      }
    }
    if (b.qcStatus === 'QUALITY_HOLD') {
      const exists = live.some((e) => e.exceptionType === 'QUARANTINE_BLOCK' && e.batchNumber === b.batchNumber);
      if (!exists) {
        live.push({
          id: `live-qc-${b.id}`,
          organisation_id: orgId,
          exceptionType: 'QUARANTINE_BLOCK',
          severity: 'MEDIUM',
          referenceDoc: b.batchNumber,
          materialCode: b.materialCode,
          batchNumber: b.batchNumber,
          message: `${b.materialName} (${b.batchNumber}) is in Quarantine / Quality Hold — issue locked pending QC release.`,
          status: 'OPEN',
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  return live.slice(0, 100);
}

export interface BatchGenealogyTrace {
  batchQuery: string;
  matchedBatches: WarehouseStockBatch[];
  storageUnits: NonNullable<ErpDatabaseState['storageUnits']>;
  partialDrums: NonNullable<ErpDatabaseState['partialDrumRecords']>;
  grns: NonNullable<ErpDatabaseState['grns']>;
  qcLots: NonNullable<ErpDatabaseState['qcLots']>;
  dispensings: NonNullable<ErpDatabaseState['dispensings']>;
  productionOrders: NonNullable<ErpDatabaseState['productionOrders']>;
  dispatches: NonNullable<ErpDatabaseState['dispatches']>;
  tasks: WarehouseTask[];
  recalls: NonNullable<ErpDatabaseState['batchRecalls']>;
}

export function buildBatchGenealogy(db: ErpDatabaseState, orgId: string, batchQuery: string): BatchGenealogyTrace {
  const q = batchQuery.trim().toLowerCase();
  const matchedBatches = (db.stockBatches ?? []).filter(
    (b) =>
      b.organisation_id === orgId &&
      (!q || b.batchNumber.toLowerCase().includes(q) || b.materialCode.toLowerCase().includes(q) || b.materialName.toLowerCase().includes(q))
  );
  const batchSet = new Set(matchedBatches.map((b) => b.batchNumber.toLowerCase()));
  const hasBatch = (val?: string) => Boolean(val && (batchSet.has(val.toLowerCase()) || (q && val.toLowerCase().includes(q))));

  const storageUnits = (db.storageUnits ?? []).filter(
    (s) => s.organisation_id === orgId && (hasBatch(s.batchNumber) || (q && s.lenum.toLowerCase().includes(q)))
  );
  const partialDrums = (db.partialDrumRecords ?? []).filter(
    (d) =>
      d.organisation_id === orgId &&
      (hasBatch(d.batchNumber) || (q && (d.parentLenum.toLowerCase().includes(q) || d.childLenum.toLowerCase().includes(q))))
  );
  const grns = (db.grns ?? []).filter((g) => g.organisation_id === orgId && hasBatch(g.batchNumber));
  const qcLots = (db.qcLots ?? []).filter((l) => l.organisation_id === orgId && hasBatch(l.batchNumber));
  const dispensings = (db.dispensings ?? []).filter((d) => d.organisation_id === orgId && hasBatch(d.batchNumber));
  const prodOrderNos = new Set(dispensings.map((d) => d.productionOrderNo));
  const productionOrders = (db.productionOrders ?? []).filter(
    (p) => p.organisation_id === orgId && (prodOrderNos.has(p.orderNumber) || hasBatch(p.batchNumber))
  );
  const fgBatches = new Set(productionOrders.map((p) => p.batchNumber.toLowerCase()));
  const dispatches = (db.dispatches ?? []).filter(
    (d) => d.organisation_id === orgId && (hasBatch(d.batchNumber) || fgBatches.has((d.batchNumber || '').toLowerCase()))
  );
  const tasks = (db.warehouseTasks ?? []).filter((t) => t.organisation_id === orgId && hasBatch(t.batchNumber));
  const recalls = (db.batchRecalls ?? []).filter((r) => r.organisation_id === orgId && hasBatch(r.batchNumber));

  return {
    batchQuery,
    matchedBatches,
    storageUnits,
    partialDrums,
    grns,
    qcLots,
    dispensings,
    productionOrders,
    dispatches,
    tasks,
    recalls,
  };
}
