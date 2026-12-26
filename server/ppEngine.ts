import type {
  ErpDatabaseState,
  PpMasterRecipe,
  PpPotencyCalcMethod,
  PpProcessOrderLifecycleStatus,
  PpWorkCenter,
} from '../src/types/erp.ts';
import { calculateAdjustedDispensingQty } from '../src/utils/erpGovernance.ts';
import { isBatchExpired } from './wmEngine.ts';

export const PP_LIFECYCLE_ORDER: PpProcessOrderLifecycleStatus[] = [
  'CRTD',
  'PREL',
  'REL',
  'PCNF',
  'CNF',
  'DLV',
  'TECO',
  'CLSD',
];

export const DEFAULT_PHARMA_PHASES = [
  {
    phaseNo: '0010',
    phaseName: 'Sifting & Dispensing Verification',
    workCenterCode: 'WC-DISP-01',
    stdDurationMin: 45,
    stdLaborMin: 60,
    targetParams: '20-25C, dP 10-25 Pa, Balance Calibrated',
    ipqcRequired: false,
    requiresQaSignoff: true,
  },
  {
    phaseNo: '0020',
    phaseName: 'Wet Granulation',
    workCenterCode: 'WC-GRAN-01',
    stdDurationMin: 90,
    stdLaborMin: 90,
    targetParams: 'Impeller 120 RPM, Chopper 1500 RPM, Ampere 8-14A',
    ipqcRequired: false,
    requiresQaSignoff: false,
  },
  {
    phaseNo: '0030',
    phaseName: 'Fluid Bed Drying',
    workCenterCode: 'WC-GRAN-01',
    stdDurationMin: 120,
    stdLaborMin: 60,
    targetParams: 'Inlet 55-65C, Target LOD 1.5-2.5%',
    ipqcRequired: true,
    requiresQaSignoff: false,
  },
  {
    phaseNo: '0040',
    phaseName: 'Blending & Lubrication',
    workCenterCode: 'WC-GRAN-01',
    stdDurationMin: 40,
    stdLaborMin: 40,
    targetParams: '12-16 RPM, 25 min',
    ipqcRequired: true,
    requiresQaSignoff: false,
  },
  {
    phaseNo: '0050',
    phaseName: 'Compression',
    workCenterCode: 'WC-COMP-01',
    stdDurationMin: 180,
    stdLaborMin: 180,
    targetParams: 'Avg Wt ±5%, Hardness 6-10 kp, DT < 15 min',
    ipqcRequired: true,
    requiresQaSignoff: false,
  },
  {
    phaseNo: '0060',
    phaseName: 'Film Coating',
    workCenterCode: 'WC-COAT-01',
    stdDurationMin: 120,
    stdLaborMin: 120,
    targetParams: 'Bed Temp 38-42C, Weight Gain 2.5-3.5%',
    ipqcRequired: true,
    requiresQaSignoff: false,
  },
  {
    phaseNo: '0070',
    phaseName: 'Blister / Primary & Secondary Packing',
    workCenterCode: 'WC-PACK-01',
    stdDurationMin: 150,
    stdLaborMin: 200,
    targetParams: 'Leak Test Pass, Vision Check 100%, Coding Verified',
    ipqcRequired: true,
    requiresQaSignoff: true,
  },
];

export function buildDefaultPpWorkCenters(orgId: string, plantCode = 'P100'): PpWorkCenter[] {
  const nowIso = new Date().toISOString();
  const defs: Array<Omit<PpWorkCenter, 'id' | 'organisation_id' | 'updatedAt'>> = [
    {
      code: 'WC-DISP-01',
      name: 'API & Excipient Dispensing Booth',
      plantCode,
      category: 'DISPENSING',
      capacityPerShift: 25000,
      capacityUom: 'Kg',
      shiftsPerDay: 2,
      machineRatePerHr: 450,
      laborRatePerHr: 320,
      overheadRatePerHr: 280,
      areaClass: 'GRADE_D',
      status: 'ACTIVE',
    },
    {
      code: 'WC-GRAN-01',
      name: 'RMG & FBD Granulation Suite',
      plantCode,
      category: 'GRANULATION',
      capacityPerShift: 50000,
      capacityUom: 'Tabs',
      shiftsPerDay: 2,
      machineRatePerHr: 1200,
      laborRatePerHr: 450,
      overheadRatePerHr: 600,
      areaClass: 'GRADE_D',
      status: 'ACTIVE',
    },
    {
      code: 'WC-COMP-01',
      name: 'High-Speed Rotary Tablet Press Line 1',
      plantCode,
      category: 'COMPRESSION',
      capacityPerShift: 120000,
      capacityUom: 'Tabs',
      shiftsPerDay: 2,
      machineRatePerHr: 1600,
      laborRatePerHr: 500,
      overheadRatePerHr: 750,
      areaClass: 'GRADE_D',
      status: 'ACTIVE',
    },
    {
      code: 'WC-COAT-01',
      name: 'Auto-Coater Film Coating Pan',
      plantCode,
      category: 'COATING',
      capacityPerShift: 100000,
      capacityUom: 'Tabs',
      shiftsPerDay: 2,
      machineRatePerHr: 1400,
      laborRatePerHr: 420,
      overheadRatePerHr: 650,
      areaClass: 'GRADE_D',
      status: 'ACTIVE',
    },
    {
      code: 'WC-PACK-01',
      name: 'Alu-Alu & Blister Packing Line',
      plantCode,
      category: 'PACKING',
      capacityPerShift: 10000,
      capacityUom: 'Strips',
      shiftsPerDay: 2,
      machineRatePerHr: 950,
      laborRatePerHr: 600,
      overheadRatePerHr: 450,
      areaClass: 'CNC',
      status: 'ACTIVE',
    },
  ];
  return defs.map((d) => ({
    ...d,
    id: `ppwc_${orgId}_${d.code}`.toLowerCase(),
    organisation_id: orgId,
    updatedAt: nowIso,
  }));
}

/**
 * Configurable API potency & LOD adjustment engine to prevent double-correction
 * when a COA assay basis is already reported on a dried/anhydrous basis.
 */
export function calculateConfigurablePotencyQty(
  standardQty: number,
  potencyPct: number,
  lodPct: number,
  method: PpPotencyCalcMethod = 'STANDARD_BOTH'
): number {
  const std = Number(standardQty);
  const pot = Number(potencyPct);
  const lod = Number(lodPct);
  if (!Number.isFinite(std) || std <= 0) return 0;

  if (method === 'AS_IS') {
    return Number(std.toFixed(4));
  }
  if (method === 'ASSAY_ONLY') {
    if (!Number.isFinite(pot) || pot <= 0 || pot > 120) return Number(std.toFixed(4));
    return Number((std * (100 / pot)).toFixed(4));
  }
  if (method === 'LOD_ONLY') {
    if (!Number.isFinite(lod) || lod < 0 || lod >= 99) return Number(std.toFixed(4));
    return Number((std * (100 / (100 - lod))).toFixed(4));
  }
  return calculateAdjustedDispensingQty(std, pot, lod);
}

export function validatePpLifecycleTransition(
  from: PpProcessOrderLifecycleStatus,
  to: PpProcessOrderLifecycleStatus
): { allowed: boolean; reason?: string } {
  const fromIdx = PP_LIFECYCLE_ORDER.indexOf(from);
  const toIdx = PP_LIFECYCLE_ORDER.indexOf(to);
  if (fromIdx === -1 || toIdx === -1) {
    return { allowed: false, reason: `Unknown lifecycle status transition ${from} -> ${to}.` };
  }
  if (from === 'CLSD') {
    return { allowed: false, reason: 'Closed (CLSD) Process Order cannot transition further.' };
  }
  if (toIdx <= fromIdx) {
    return { allowed: false, reason: `Cannot regress Process Order lifecycle from ${from} to ${to}.` };
  }
  // Allow logical forward step or PCNF->DLV / CNF->DLV / DLV->TECO, but block jumping over REL
  if (fromIdx < PP_LIFECYCLE_ORDER.indexOf('REL') && toIdx > PP_LIFECYCLE_ORDER.indexOf('REL')) {
    return { allowed: false, reason: `Process Order must pass Release (REL) checks before moving to ${to}.` };
  }
  if (to === 'CLSD' && from !== 'TECO') {
    return { allowed: false, reason: 'Process Order must reach Technical Completion (TECO) before Close (CLSD).' };
  }
  return { allowed: true };
}

export function buildPpMrpOverview(db: ErpDatabaseState, orgId: string) {
  const boms = db.boms.filter((b) => b.organisation_id === orgId);
  const stock = db.stockBatches.filter((s) => s.organisation_id === orgId);
  const plannedOrders = (db.ppPlannedOrders ?? []).filter((p) => p.organisation_id === orgId);
  const workCenters = (db.ppWorkCenters ?? []).filter((w) => w.organisation_id === orgId);
  const activeOrders = db.productionOrders.filter(
    (o) => o.organisation_id === orgId && o.lifecycleStatus !== 'CLSD' && o.lifecycleStatus !== 'TECO'
  );

  const componentAvailability = boms.flatMap((bom) =>
    bom.components.map((c) => {
      const unrestricted = stock
        .filter(
          (s) =>
            s.materialCode === c.materialCode &&
            s.qcStatus === 'UNRESTRICTED_USE' &&
            !isBatchExpired(s)
        )
        .reduce((sum, s) => sum + s.qty, 0);
      const quarantine = stock
        .filter((s) => s.materialCode === c.materialCode && s.qcStatus === 'QUALITY_HOLD')
        .reduce((sum, s) => sum + s.qty, 0);
      const blocked = stock
        .filter((s) => s.materialCode === c.materialCode && (s.qcStatus === 'REJECTED' || s.qcStatus === 'BLOCKED'))
        .reduce((sum, s) => sum + s.qty, 0);
      return {
        bomCode: bom.bomCode,
        productName: bom.productName,
        materialCode: c.materialCode,
        materialName: c.materialName,
        materialType: c.materialType,
        qtyPerBatch: c.qtyPerBatch,
        uom: c.uom,
        unrestrictedQty: Number(unrestricted.toFixed(4)),
        quarantineQty: Number(quarantine.toFixed(4)),
        blockedQty: Number(blocked.toFixed(4)),
        shortageVsSingleBatch: Math.max(0, Number((c.qtyPerBatch - unrestricted).toFixed(4))),
      };
    })
  );

  const totalOpenDemand = activeOrders.reduce((s, o) => s + o.plannedQty, 0);
  const totalShiftCapacity = workCenters.reduce((s, w) => s + w.capacityPerShift * w.shiftsPerDay, 0);
  const capacityUtilizationPct =
    totalShiftCapacity > 0 ? Math.min(100, Number(((totalOpenDemand / totalShiftCapacity) * 100).toFixed(1))) : 0;

  return {
    bomsCount: boms.length,
    openPlannedOrders: plannedOrders.filter((p) => p.status === 'OPEN' || p.status === 'FIRM').length,
    convertedPlannedOrders: plannedOrders.filter((p) => p.status === 'CONVERTED').length,
    activeProcessOrders: activeOrders.length,
    capacityUtilizationPct,
    shortageLineCount: componentAvailability.filter((c) => c.shortageVsSingleBatch > 0).length,
    componentAvailability,
  };
}

export function buildPpAiAdvisoryInsights(db: ErpDatabaseState, orgId: string) {
  const insights: Array<{
    id: string;
    category: 'BOTTLENECK' | 'SHORTAGE' | 'YIELD' | 'QUALITY_HOLD' | 'VARIANCE' | 'DEVIATION';
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    title: string;
    recommendation: string;
    advisoryOnly: true;
  }> = [];

  const orders = db.productionOrders.filter((o) => o.organisation_id === orgId);
  const holds = orders.filter((o) => o.qualityHoldActive);
  if (holds.length > 0) {
    insights.push({
      id: 'adv-qhold',
      category: 'QUALITY_HOLD',
      severity: 'HIGH',
      title: `${holds.length} process order(s) under active Quality Hold`,
      recommendation: `Review IPQC failures and linked deviations for ${holds.map((h) => h.orderNumber).join(', ')}. QA disposition is mandatory before resuming.`,
      advisoryOnly: true,
    });
  }

  const openCrits = (db.ppDeviations ?? []).filter(
    (d) => d.organisation_id === orgId && d.severity === 'CRITICAL' && d.status !== 'CLOSED'
  );
  if (openCrits.length > 0) {
    insights.push({
      id: 'adv-dev',
      category: 'DEVIATION',
      severity: 'HIGH',
      title: `${openCrits.length} open CRITICAL production deviation(s)`,
      recommendation: `Complete root-cause investigation and CAPA link for ${openCrits.map((d) => d.deviationNo).join(', ')} prior to QA batch release.`,
      advisoryOnly: true,
    });
  }

  const mrp = buildPpMrpOverview(db, orgId);
  if (mrp.shortageLineCount > 0) {
    insights.push({
      id: 'adv-short',
      category: 'SHORTAGE',
      severity: 'MEDIUM',
      title: `${mrp.shortageLineCount} BOM component line(s) below single-batch stock`,
      recommendation: 'Run MRP shortage check and convert draft PRs to POs in SAP MM before scheduling additional batches.',
      advisoryOnly: true,
    });
  }

  const lowYieldOrders = orders.filter((o) => o.yieldPct > 0 && o.yieldPct < 95);
  if (lowYieldOrders.length > 0) {
    insights.push({
      id: 'adv-yield',
      category: 'YIELD',
      severity: 'MEDIUM',
      title: `${lowYieldOrders.length} batch(es) recorded yield below 95%`,
      recommendation: `Audit granulation/compression losses on ${lowYieldOrders.map((o) => `${o.orderNumber} (${o.yieldPct}%)`).join(', ')}.`,
      advisoryOnly: true,
    });
  }

  const highVarCosts = (db.ppOrderCostings ?? []).filter(
    (c) => c.organisation_id === orgId && Math.abs(c.variancePct) > 5
  );
  if (highVarCosts.length > 0) {
    insights.push({
      id: 'adv-var',
      category: 'VARIANCE',
      severity: 'LOW',
      title: `${highVarCosts.length} order(s) exceed ±5% cost variance`,
      recommendation: `Inspect material/overage consumption and conversion hours on ${highVarCosts.map((c) => `${c.productionOrderNo} (${c.variancePct}%)`).join(', ')}.`,
      advisoryOnly: true,
    });
  }

  if (insights.length === 0) {
    insights.push({
      id: 'adv-ok',
      category: 'BOTTLENECK',
      severity: 'LOW',
      title: 'Production health nominal',
      recommendation: 'No active quality holds, critical deviations, or single-batch material shortages detected. Continue standard monitoring.',
      advisoryOnly: true,
    });
  }

  return insights;
}

export function buildPpExecutiveSummary(db: ErpDatabaseState, orgId: string) {
  const orders = db.productionOrders.filter((o) => o.organisation_id === orgId);
  const mrns = (db.ppMrns ?? []).filter((m) => m.organisation_id === orgId);
  const ipqcs = (db.ppIpqcChecks ?? []).filter((c) => c.organisation_id === orgId);
  const handovers = (db.ppFgHandovers ?? []).filter((h) => h.organisation_id === orgId);
  const costings = (db.ppOrderCostings ?? []).filter((c) => c.organisation_id === orgId);
  const deviations = (db.ppDeviations ?? []).filter((d) => d.organisation_id === orgId);
  const recipes = (db.ppMasterRecipes ?? []).filter((r) => r.organisation_id === orgId);
  const versions = (db.ppProductionVersions ?? []).filter((v) => v.organisation_id === orgId);
  const workCenters = (db.ppWorkCenters ?? []).filter((w) => w.organisation_id === orgId);

  const lifecycleBreakdown: Record<string, number> = {};
  for (const st of PP_LIFECYCLE_ORDER) lifecycleBreakdown[st] = 0;
  for (const o of orders) {
    const lc = o.lifecycleStatus || (o.status === 'QC_RELEASED' ? 'DLV' : o.status === 'COMPLETED_FG_HOLD' ? 'DLV' : 'REL');
    lifecycleBreakdown[lc] = (lifecycleBreakdown[lc] || 0) + 1;
  }

  const yields = orders.filter((o) => o.yieldPct > 0).map((o) => o.yieldPct);
  const avgYieldPct = yields.length > 0 ? Number((yields.reduce((a, b) => a + b, 0) / yields.length).toFixed(2)) : 0;

  return {
    totalOrders: orders.length,
    qualityHoldOrders: orders.filter((o) => o.qualityHoldActive).length,
    activeWorkCenters: workCenters.filter((w) => w.status === 'ACTIVE').length,
    approvedRecipes: recipes.filter((r) => r.status === 'APPROVED').length,
    activeProductionVersions: versions.filter((v) => v.status === 'ACTIVE').length,
    issuedMrns: mrns.filter((m) => m.status === 'ISSUED').length,
    ipqcPassRatePct:
      ipqcs.length > 0
        ? Number(((ipqcs.filter((i) => i.result === 'PASS').length / ipqcs.length) * 100).toFixed(1))
        : 100,
    fgHandoversCount: handovers.length,
    settledOrdersCount: costings.filter((c) => c.status === 'SETTLED' || c.status === 'CLOSED').length,
    openDeviations: deviations.filter((d) => d.status !== 'CLOSED').length,
    avgYieldPct,
    lifecycleBreakdown,
    advisoryInsights: buildPpAiAdvisoryInsights(db, orgId),
  };
}

export function buildPpOrderTrace(db: ErpDatabaseState, orgId: string, orderNo: string) {
  const order = db.productionOrders.find((o) => o.organisation_id === orgId && o.orderNumber === orderNo);
  if (!order) return null;
  const bmr = db.bmrs.find((b) => b.organisation_id === orgId && b.productionOrderNo === orderNo) ?? null;
  const bpr = db.bprs.find((b) => b.organisation_id === orgId && b.productionOrderNo === orderNo) ?? null;
  const mrns = (db.ppMrns ?? []).filter((m) => m.organisation_id === orgId && m.productionOrderNo === orderNo);
  const confirmations = (db.ppPhaseConfirmations ?? []).filter(
    (c) => c.organisation_id === orgId && c.productionOrderNo === orderNo
  );
  const ipqcs = (db.ppIpqcChecks ?? []).filter((c) => c.organisation_id === orgId && c.productionOrderNo === orderNo);
  const handovers = (db.ppFgHandovers ?? []).filter(
    (h) => h.organisation_id === orgId && h.productionOrderNo === orderNo
  );
  const costing =
    (db.ppOrderCostings ?? []).find((c) => c.organisation_id === orgId && c.productionOrderNo === orderNo) ?? null;
  const deviations = (db.ppDeviations ?? []).filter(
    (d) => d.organisation_id === orgId && d.productionOrderNo === orderNo
  );
  const matDocs = (db.materialDocuments ?? []).filter(
    (m) => m.organisation_id === orgId && m.poNumber === orderNo
  );
  const recipe: PpMasterRecipe | null = order.recipeCode
    ? (db.ppMasterRecipes ?? []).find((r) => r.organisation_id === orgId && r.recipeCode === order.recipeCode) ?? null
    : null;
  return {
    order,
    recipe,
    bmr,
    bpr,
    mrns,
    confirmations,
    ipqcs,
    handovers,
    costing,
    deviations,
    matDocs,
  };
}
