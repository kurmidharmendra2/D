import type { ErpDatabaseState, ErpUser, ModuleKey } from '../types/erp.ts';

export interface CentralApprovalItem {
  id: string;
  sourceModule: ModuleKey;
  domain: string;
  refNo: string;
  title: string;
  department: string;
  status: string;
  makerName: string;
  createdAt?: string;
  ageHours: number;
  isOverdue: boolean;
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
  canApprove: boolean;
  isSelfMaker: boolean;
}

export interface CentralNotificationItem {
  id: string;
  category:
    | 'APPROVAL'
    | 'INVENTORY'
    | 'EXPIRY'
    | 'QUALITY'
    | 'CAPA'
    | 'CALIBRATION'
    | 'TRAINING'
    | 'SOP'
    | 'MAINTENANCE';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  detail: string;
  targetModule: ModuleKey;
  refNo?: string;
  timestamp: string;
}

export interface CentralSummaryMetrics {
  organisationId: string;
  totalMaterials: number;
  totalStockBatches: number;
  totalInventoryValue: number;
  lowStockItems: number;
  expiringSoonItems: number;
  totalVendors: number;
  totalCustomers: number;
  totalEmployees: number;
  pendingGrns: number;
  pendingQcSamples: number;
  qcHoldBatches: number;
  pendingQaApprovals: number;
  openDeviations: number;
  openCapas: number;
  overdueCapas: number;
  openChangeControls: number;
  pendingSops: number;
  overdueTraining: number;
  calibrationDue: number;
  pendingPoCount: number;
  pendingPrCount: number;
  activeProductionCount: number;
  openBreakdowns: number;
  openLeaves: number;
  totalRevenue: number;
  latestPayrollCost: number;
  totalApprovalsPending: number;
  overdueApprovalsCount: number;
  suiteRecordsCount: number;
}

export interface Material360Trace {
  query: string;
  matchedMaterialCodes: string[];
  stockBatches: Array<{
    id: string;
    materialCode: string;
    materialName: string;
    batchNumber: string;
    qty: number;
    uom: string;
    unitCost: number;
    binLocation: string;
    expiryDate: string;
    qcStatus: string;
  }>;
  purchaseRequisitions: Array<{
    id: string;
    prNumber: string;
    materialCode: string;
    materialName: string;
    qty: number;
    uom: string;
    status: string;
    requiredDate: string;
  }>;
  purchaseOrders: Array<{
    id: string;
    poNumber: string;
    vendorName: string;
    materialCode: string;
    materialName: string;
    qty: number;
    totalAmount: number;
    status: string;
  }>;
  grns: Array<{
    id: string;
    grnNumber: string;
    poNumber: string;
    batchNumber: string;
    qtyReceived: number;
    uom: string;
    qcLotNumber: string;
    status: string;
  }>;
  qcLots: Array<{
    id: string;
    lotNumber: string;
    batchNumber: string;
    materialName: string;
    status: string;
  }>;
  dispensings: Array<{
    id: string;
    dispenseNumber: string;
    batchNumber: string;
    materialCode: string;
    qtyIssued: number;
    uom: string;
  }>;
  relatedSops: Array<{
    id: string;
    sopNumber: string;
    title: string;
    version: string;
    status: string;
  }>;
}

export interface CrossModuleWorkflowBlueprint {
  id: string;
  title: string;
  description: string;
  steps: Array<{
    label: string;
    module: ModuleKey;
  }>;
}

export const CROSS_MODULE_WORKFLOWS: CrossModuleWorkflowBlueprint[] = [
  {
    id: 'P2P_FLOW',
    title: 'Procurement to Pay & Quality Release',
    description: 'Single-source material flow from requisition through GRN, QC/LIMS testing, QA release, inventory, and double-entry finance.',
    steps: [
      { label: 'PR / RFQ', module: 'mm' },
      { label: 'PO Approval', module: 'mm' },
      { label: 'Gate Entry', module: 'gate' },
      { label: 'GRN / WMS', module: 'wm' },
      { label: 'QC Sampling', module: 'qm' },
      { label: 'QA Release', module: 'qm' },
      { label: 'AP & GL', module: 'fi' },
    ],
  },
  {
    id: 'MFG_FLOW',
    title: 'Manufacturing & Finished Goods Release',
    description: 'End-to-end production planning, dispensing, batch execution, QC testing, QA disposition, and warehouse putaway.',
    steps: [
      { label: 'MRP / Plan', module: 'pp' },
      { label: 'Dispensing', module: 'wm' },
      { label: 'eBMR / Exec', module: 'pp' },
      { label: 'QC Lab', module: 'qm' },
      { label: 'QA Review', module: 'qm' },
      { label: 'FG Storage', module: 'wm' },
      { label: 'Dispatch / SD', module: 'sd' },
    ],
  },
  {
    id: 'EDMS_LMS_FLOW',
    title: 'Controlled Document & Training Compliance',
    description: 'Controlled SOP authoring, QA review, effective release, employee assignment, assessment, and compliance tracking.',
    steps: [
      { label: 'SOP Draft', module: 'qm' },
      { label: 'QA Review', module: 'qm' },
      { label: 'Effective Date', module: 'suite_edms' },
      { label: 'LMS Assign', module: 'training' },
      { label: 'Assessment', module: 'training' },
      { label: 'Audit Trail', module: 'admin' },
    ],
  },
  {
    id: 'QMS_CAPA_FLOW',
    title: 'Quality Deviation & CAPA Closure',
    description: 'Deviation reporting, root cause analysis, CAPA creation, Maker-Checker closure, and executive oversight.',
    steps: [
      { label: 'Deviation', module: 'qm' },
      { label: 'Investigation', module: 'suite_trackwise' },
      { label: 'CAPA Action', module: 'qm' },
      { label: 'Effectiveness', module: 'qm' },
      { label: 'QA Closure', module: 'qm' },
      { label: 'Executive KPI', module: 'dashboard' },
    ],
  },
  {
    id: 'FI_CO_FLOW',
    title: 'Finance & Statutory Accounting Integration',
    description: 'Automatic balanced double-entry journal posting from procurement, sales dispatch, and payroll into GL and statements.',
    steps: [
      { label: 'PO & GRN', module: 'mm' },
      { label: 'AP / AR', module: 'fi' },
      { label: 'GL Journal', module: 'fi' },
      { label: 'Cost Centers', module: 'co' },
      { label: 'Payroll Sync', module: 'payroll' },
      { label: 'BI Reports', module: 'suite_bi' },
    ],
  },
];

function computeAgeHours(dateStr?: string, nowMs = Date.now()): number {
  if (!dateStr) return 0;
  const parsed = Date.parse(dateStr);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.round((nowMs - parsed) / 3600000));
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function buildCentralSummary(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  nowMs = Date.now()
): CentralSummaryMetrics {
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);

  const stockBatches = scope(db.stockBatches);
  const vendors = scope(db.vendors);
  const customers = scope(db.customers);
  const employees = scope(db.employees);
  const grns = scope(db.grns);
  const qcLots = scope(db.qcLots);
  const deviations = scope(db.deviations);
  const capas = scope(db.capas);
  const changeControls = scope(db.changeControls);
  const sops = scope(db.sops);
  const trainingRecords = scope(db.trainingRecords);
  const calibrationRecords = scope(db.calibrationRecords);
  const purchaseOrders = scope(db.purchaseOrders);
  const purchaseRequisitions = scope(db.purchaseRequisitions);
  const productionOrders = scope(db.productionOrders);
  const breakdownTickets = scope(db.breakdownTickets);
  const leaveRequests = scope(db.leaveRequests);
  const arInvoices = scope(db.arInvoices);
  const payrollRuns = scope(db.payrollRuns);
  const suiteRecords = scope(db.suiteRecords).filter((r) => !r.isDeleted);

  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  const sixtyDaysMs = 60 * 86400000;

  const uniqueMaterials = new Set<string>();
  stockBatches.forEach((b) => uniqueMaterials.add(b.materialCode));
  purchaseOrders.forEach((p) => uniqueMaterials.add(p.materialCode));
  purchaseRequisitions.forEach((p) => uniqueMaterials.add(p.materialCode));

  const totalInventoryValue = round2(stockBatches.reduce((s, b) => s + b.qty * b.unitCost, 0));
  const lowStockItems = stockBatches.filter((b) => b.qty <= b.reorderLevel).length;
  const expiringSoonItems = stockBatches.filter((b) => {
    const exp = Date.parse(b.expiryDate);
    return Number.isFinite(exp) && exp - nowMs <= sixtyDaysMs && exp >= nowMs - 30 * 86400000;
  }).length;
  const qcHoldBatches = stockBatches.filter((b) => b.qcStatus === 'QUALITY_HOLD').length;
  const pendingGrns = grns.filter((g) => g.status === 'POSTED_QC_HOLD').length;
  const pendingQcSamples = qcLots.filter(
    (l) => l.status === 'PENDING_SAMPLING' || l.status === 'IN_TESTING'
  ).length;
  const openDeviations = deviations.filter((d) => d.status !== 'CLOSED').length;
  const openCapas = capas.filter((c) => c.status !== 'VERIFIED_CLOSED').length;
  const overdueCapas = capas.filter((c) => c.status !== 'VERIFIED_CLOSED' && c.dueDate < todayStr).length;
  const openChangeControls = changeControls.filter((c) => c.status === 'PROPOSED').length;
  const pendingSops = sops.filter(
    (s) => s.status === 'IN_REVIEW' || s.status === 'UNDER_REVISION'
  ).length;
  const overdueTraining = trainingRecords.filter(
    (t) => t.mandatory && t.result === 'PENDING' && t.dueDate < todayStr
  ).length;
  const calibrationDue = calibrationRecords.filter(
    (c) => c.overallResult === 'FAIL' || (c.nextDueDate && c.nextDueDate <= todayStr)
  ).length;
  const pendingPoCount = purchaseOrders.filter(
    (p) => p.status === 'PENDING_APPROVAL' || p.status === 'DRAFT' || p.status === 'GATE_NOTIFIED'
  ).length;
  const pendingPrCount = purchaseRequisitions.filter((p) => p.status === 'PENDING_APPROVAL').length;
  const activeProductionCount = productionOrders.filter(
    (p) => p.status !== 'COMPLETED_FG_HOLD' && p.status !== 'QC_RELEASED'
  ).length;
  const openBreakdowns = breakdownTickets.filter((b) => b.status !== 'RESOLVED').length;
  const openLeaves = leaveRequests.filter((l) => l.status === 'PENDING').length;
  const totalRevenue = round2(arInvoices.reduce((s, a) => s + a.totalReceivable, 0));
  const latestPayrollCost = round2(payrollRuns[0]?.totalGross ?? 0);
  const pendingQaApprovals = pendingQcSamples + openChangeControls + pendingSops;

  const approvals = buildUniversalApprovals(db, orgId, null, () => true, () => true, nowMs);

  return {
    organisationId: orgId,
    totalMaterials: uniqueMaterials.size,
    totalStockBatches: stockBatches.length,
    totalInventoryValue,
    lowStockItems,
    expiringSoonItems,
    totalVendors: vendors.length,
    totalCustomers: customers.length,
    totalEmployees: employees.length,
    pendingGrns,
    pendingQcSamples,
    qcHoldBatches,
    pendingQaApprovals,
    openDeviations,
    openCapas,
    overdueCapas,
    openChangeControls,
    pendingSops,
    overdueTraining,
    calibrationDue,
    pendingPoCount,
    pendingPrCount,
    activeProductionCount,
    openBreakdowns,
    openLeaves,
    totalRevenue,
    latestPayrollCost,
    totalApprovalsPending: approvals.length,
    overdueApprovalsCount: approvals.filter((a) => a.isOverdue).length,
    suiteRecordsCount: suiteRecords.length,
  };
}

export function buildUniversalApprovals(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  user: ErpUser | null,
  canView: (mod: ModuleKey) => boolean,
  canApprove: (mod: ModuleKey) => boolean,
  nowMs = Date.now()
): CentralApprovalItem[] {
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);
  const items: CentralApprovalItem[] = [];
  const uid = user?.id ?? '';

  if (canView('mm')) {
    for (const pr of scope(db.purchaseRequisitions)) {
      if (pr.status === 'PENDING_APPROVAL') {
        const ageHours = computeAgeHours(pr.createdAt, nowMs);
        items.push({
          id: `pr-${pr.id}`,
          sourceModule: 'mm',
          domain: 'Procurement (PR)',
          refNo: pr.prNumber,
          title: `${pr.materialName} (${pr.qty} ${pr.uom})`,
          department: pr.department,
          status: pr.status,
          makerName: pr.createdByName || 'Requester',
          createdAt: pr.createdAt,
          ageHours,
          isOverdue: ageHours >= 48,
          priority: ageHours >= 48 ? 'HIGH' : 'NORMAL',
          canApprove: canApprove('mm'),
          isSelfMaker: Boolean(uid && pr.createdByUserId === uid),
        });
      }
    }
    for (const po of scope(db.purchaseOrders)) {
      if (po.status === 'PENDING_APPROVAL') {
        const ageHours = computeAgeHours(po.createdAt, nowMs);
        items.push({
          id: `po-${po.id}`,
          sourceModule: 'mm',
          domain: 'Procurement (PO)',
          refNo: po.poNumber,
          title: `${po.materialName} — ${po.vendorName} (₹${po.totalAmount.toLocaleString('en-IN')})`,
          department: 'Procurement',
          status: po.status,
          makerName: po.createdByName || 'Buyer',
          createdAt: po.createdAt,
          ageHours,
          isOverdue: ageHours >= 48,
          priority: po.totalAmount >= 100000 || ageHours >= 48 ? 'HIGH' : 'NORMAL',
          canApprove: canApprove('mm'),
          isSelfMaker: Boolean(uid && po.createdByUserId === uid),
        });
      }
    }
  }

  if (canView('qm')) {
    for (const lot of scope(db.qcLots)) {
      if (lot.status === 'PENDING_SAMPLING' || lot.status === 'IN_TESTING') {
        items.push({
          id: `qc-${lot.id}`,
          sourceModule: 'qm',
          domain: 'QC / LIMS Release',
          refNo: lot.lotNumber,
          title: `${lot.materialName} (Batch ${lot.batchNumber})`,
          department: 'QC / QA',
          status: lot.status,
          makerName: lot.analystName || 'QC Analyst',
          ageHours: 0,
          isOverdue: false,
          priority: 'HIGH',
          canApprove: canApprove('qm'),
          isSelfMaker: false,
        });
      }
    }
    for (const ccf of scope(db.changeControls)) {
      if (ccf.status === 'PROPOSED') {
        items.push({
          id: `ccf-${ccf.id}`,
          sourceModule: 'qm',
          domain: 'Change Control',
          refNo: ccf.ccfNumber,
          title: ccf.title,
          department: ccf.category,
          status: ccf.status,
          makerName: ccf.createdByName || ccf.requestedBy,
          ageHours: 0,
          isOverdue: false,
          priority: 'HIGH',
          canApprove: canApprove('qm'),
          isSelfMaker: Boolean(uid && ccf.createdByUserId === uid),
        });
      }
    }
    for (const capa of scope(db.capas)) {
      if (capa.status === 'IMPLEMENTED') {
        const overdue = Boolean(capa.dueDate && capa.dueDate < new Date(nowMs).toISOString().slice(0, 10));
        items.push({
          id: `capa-${capa.id}`,
          sourceModule: 'qm',
          domain: 'CAPA Verification',
          refNo: capa.capaNumber,
          title: capa.actionPlan,
          department: 'QA / QMS',
          status: capa.status,
          makerName: capa.createdByName || capa.ownerName,
          ageHours: 0,
          isOverdue: overdue,
          priority: overdue ? 'CRITICAL' : 'HIGH',
          canApprove: canApprove('qm'),
          isSelfMaker: Boolean(uid && capa.createdByUserId === uid),
        });
      }
    }
    for (const sop of scope(db.sops)) {
      if (sop.status === 'IN_REVIEW' || sop.status === 'UNDER_REVISION') {
        items.push({
          id: `sop-${sop.id}`,
          sourceModule: 'qm',
          domain: 'Controlled SOP',
          refNo: sop.sopNumber,
          title: `${sop.title} (v${sop.version})`,
          department: sop.department,
          status: sop.status,
          makerName: sop.preparedByName || 'Author',
          createdAt: sop.preparedAt,
          ageHours: computeAgeHours(sop.preparedAt, nowMs),
          isOverdue: computeAgeHours(sop.preparedAt, nowMs) >= 48,
          priority: 'NORMAL',
          canApprove: canApprove('qm'),
          isSelfMaker: Boolean(uid && sop.preparedByUserId === uid),
        });
      }
    }
  }

  if (canView('hcm')) {
    for (const lv of scope(db.leaveRequests)) {
      if (lv.status === 'PENDING') {
        items.push({
          id: `lv-${lv.id}`,
          sourceModule: 'hcm',
          domain: 'HR Leave Request',
          refNo: lv.leaveNo,
          title: `${lv.empName} · ${lv.days} day(s) (${lv.leaveType.replace(/_/g, ' ')})`,
          department: lv.department,
          status: lv.status,
          makerName: lv.empName,
          ageHours: 0,
          isOverdue: false,
          priority: 'NORMAL',
          canApprove: canApprove('hcm'),
          isSelfMaker: Boolean(uid && lv.createdByUserId === uid),
        });
      }
    }
  }

  if (canView('admin')) {
    for (const u of scope(db.users)) {
      if (u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_ADMIN_APPROVAL') {
        const ageHours = computeAgeHours(u.createdAt, nowMs);
        items.push({
          id: `usr-${u.id}`,
          sourceModule: 'admin',
          domain: 'User Onboarding',
          refNo: u.roleTitle || 'NEW USER',
          title: `${u.name} (${u.email || u.mobile || 'New account'})`,
          department: u.department,
          status: u.status,
          makerName: u.name,
          createdAt: u.createdAt,
          ageHours,
          isOverdue: ageHours >= 24,
          priority: 'HIGH',
          canApprove: canApprove('admin'),
          isSelfMaker: false,
        });
      }
    }
    for (const tk of scope(db.passwordResetTickets)) {
      if (tk.status === 'PENDING_MANAGER_REVIEW' || tk.status === 'PENDING_ADMIN_APPROVAL') {
        items.push({
          id: `rst-${tk.id}`,
          sourceModule: 'admin',
          domain: 'Password Reset Ticket',
          refNo: tk.id,
          title: `${tk.userName} (${tk.department})`,
          department: tk.department,
          status: tk.status,
          makerName: tk.userName,
          createdAt: tk.requestedAt,
          ageHours: computeAgeHours(tk.requestedAt, nowMs),
          isOverdue: computeAgeHours(tk.requestedAt, nowMs) >= 24,
          priority: 'HIGH',
          canApprove: canApprove('admin'),
          isSelfMaker: false,
        });
      }
    }
  }

  for (const sr of scope(db.suiteRecords)) {
    if (
      !sr.isDeleted &&
      /PENDING|UNDER_REVIEW|SUBMITTED|DRAFT|PROPOSED/i.test(sr.status) &&
      canView(sr.moduleKey) &&
      !sr.approvedAt
    ) {
      const ageHours = computeAgeHours(sr.createdAt, nowMs);
      items.push({
        id: `suite-${sr.id}`,
        sourceModule: sr.moduleKey,
        domain: sr.recordCode.split('-')[0] || 'Suite',
        refNo: sr.recordCode,
        title: sr.title,
        department: sr.department,
        status: sr.status,
        makerName: sr.createdByName || 'Submitter',
        createdAt: sr.createdAt,
        ageHours,
        isOverdue: ageHours >= 48,
        priority: ageHours >= 48 ? 'HIGH' : 'NORMAL',
        canApprove: canApprove(sr.moduleKey),
        isSelfMaker: Boolean(uid && sr.createdByUserId === uid),
      });
    }
  }

  const rank = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };
  return items.sort((a, b) => rank[a.priority] - rank[b.priority] || b.ageHours - a.ageHours);
}

export function buildCentralNotifications(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  user: ErpUser | null,
  canView: (mod: ModuleKey) => boolean,
  canApprove: (mod: ModuleKey) => boolean,
  nowMs = Date.now()
): CentralNotificationItem[] {
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);
  const alerts: CentralNotificationItem[] = [];
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  const nowIso = new Date(nowMs).toISOString();
  const sixtyDaysMs = 60 * 86400000;

  // Overdue & pending approvals
  const approvals = buildUniversalApprovals(db, orgId, user, canView, canApprove, nowMs);
  for (const ap of approvals.filter((a) => a.isOverdue).slice(0, 5)) {
    alerts.push({
      id: `n-ovd-${ap.id}`,
      category: 'APPROVAL',
      severity: 'CRITICAL',
      title: `Overdue Approval: ${ap.refNo}`,
      detail: `${ap.domain} · ${ap.title} (${ap.ageHours}h pending)`,
      targetModule: ap.sourceModule,
      refNo: ap.refNo,
      timestamp: ap.createdAt || nowIso,
    });
  }

  if (canView('wm')) {
    for (const b of scope(db.stockBatches)) {
      if (b.qty <= b.reorderLevel) {
        alerts.push({
          id: `n-low-${b.id}`,
          category: 'INVENTORY',
          severity: b.qty <= 0 ? 'CRITICAL' : 'WARNING',
          title: `Low Stock: ${b.materialName}`,
          detail: `${b.qty} ${b.uom} remaining (Reorder: ${b.reorderLevel}) · Bin ${b.binLocation}`,
          targetModule: 'wm',
          refNo: b.materialCode,
          timestamp: nowIso,
        });
      }
      const expMs = Date.parse(b.expiryDate);
      if (Number.isFinite(expMs) && expMs - nowMs <= sixtyDaysMs && expMs >= nowMs - 30 * 86400000) {
        alerts.push({
          id: `n-exp-${b.id}`,
          category: 'EXPIRY',
          severity: expMs <= nowMs + 15 * 86400000 ? 'CRITICAL' : 'WARNING',
          title: `Expiry Alert: ${b.materialName}`,
          detail: `Batch ${b.batchNumber} expires on ${b.expiryDate} · ${b.qty} ${b.uom}`,
          targetModule: 'wm',
          refNo: b.batchNumber,
          timestamp: nowIso,
        });
      }
    }
  }

  if (canView('qm')) {
    for (const d of scope(db.deviations)) {
      if (d.status !== 'CLOSED') {
        alerts.push({
          id: `n-dev-${d.id}`,
          category: 'QUALITY',
          severity: d.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
          title: `Open Deviation: ${d.devNumber}`,
          detail: `${d.severity} · ${d.department} · ${d.description.slice(0, 72)}`,
          targetModule: 'qm',
          refNo: d.devNumber,
          timestamp: d.reportedDate || nowIso,
        });
      }
    }
    for (const c of scope(db.capas)) {
      if (c.status !== 'VERIFIED_CLOSED' && c.dueDate < todayStr) {
        alerts.push({
          id: `n-capa-${c.id}`,
          category: 'CAPA',
          severity: 'CRITICAL',
          title: `Overdue CAPA: ${c.capaNumber}`,
          detail: `Due ${c.dueDate} · Owner: ${c.ownerName}`,
          targetModule: 'qm',
          refNo: c.capaNumber,
          timestamp: c.dueDate,
        });
      }
    }
    for (const s of scope(db.sops)) {
      if (s.status === 'IN_REVIEW' || s.status === 'UNDER_REVISION') {
        alerts.push({
          id: `n-sop-${s.id}`,
          category: 'SOP',
          severity: 'INFO',
          title: `SOP Pending Review: ${s.sopNumber}`,
          detail: `${s.title} (v${s.version}) · ${s.department}`,
          targetModule: 'qm',
          refNo: s.sopNumber,
          timestamp: s.preparedAt || nowIso,
        });
      }
    }
  }

  if (canView('pm')) {
    for (const cal of scope(db.calibrationRecords)) {
      if (cal.overallResult === 'FAIL' || (cal.nextDueDate && cal.nextDueDate <= todayStr)) {
        alerts.push({
          id: `n-cal-${cal.id}`,
          category: 'CALIBRATION',
          severity: cal.overallResult === 'FAIL' ? 'CRITICAL' : 'WARNING',
          title: `Calibration Due: ${cal.equipmentCode}`,
          detail: `${cal.equipmentName} · Result: ${cal.overallResult} · Due ${cal.nextDueDate}`,
          targetModule: 'pm',
          refNo: cal.calibrationNo,
          timestamp: cal.nextDueDate || nowIso,
        });
      }
    }
    for (const br of scope(db.breakdownTickets)) {
      if (br.status !== 'RESOLVED') {
        alerts.push({
          id: `n-brk-${br.id}`,
          category: 'MAINTENANCE',
          severity: 'WARNING',
          title: `Equipment Breakdown: ${br.equipmentCode}`,
          detail: `${br.equipmentName} · Status: ${br.status}`,
          targetModule: 'pm',
          refNo: br.ticketNumber,
          timestamp: br.reportedAt || nowIso,
        });
      }
    }
  }

  if (canView('training')) {
    for (const tr of scope(db.trainingRecords)) {
      if (tr.mandatory && tr.result === 'PENDING' && tr.dueDate < todayStr) {
        alerts.push({
          id: `n-trn-${tr.id}`,
          category: 'TRAINING',
          severity: 'WARNING',
          title: `Overdue Training: ${tr.empName}`,
          detail: `${tr.topicTitle || tr.sopRef || tr.trainingNo} · Due ${tr.dueDate}`,
          targetModule: 'training',
          refNo: tr.sopRef || tr.trainingNo,
          timestamp: tr.dueDate,
        });
      }
    }
  }

  if (approvals.length > 0 && !alerts.some((a) => a.category === 'APPROVAL')) {
    alerts.unshift({
      id: 'n-apr-summary',
      category: 'APPROVAL',
      severity: 'INFO',
      title: `${approvals.length} Pending Workflow Approval${approvals.length === 1 ? '' : 's'}`,
      detail: 'Open the Executive Command Centre or source modules to review and approve.',
      targetModule: 'dashboard',
      timestamp: nowIso,
    });
  }

  const sevRank = { CRITICAL: 0, WARNING: 1, INFO: 2 };
  return alerts.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]).slice(0, 40);
}

export function buildMaterial360Trace(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  rawQuery: string,
  canView: (mod: ModuleKey) => boolean
): Material360Trace {
  const q = rawQuery.trim().toLowerCase();
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);

  if (!q) {
    return {
      query: '',
      matchedMaterialCodes: [],
      stockBatches: [],
      purchaseRequisitions: [],
      purchaseOrders: [],
      grns: [],
      qcLots: [],
      dispensings: [],
      relatedSops: [],
    };
  }

  const hit = (val?: string) => Boolean(val && val.toLowerCase().includes(q));
  const codes = new Set<string>();

  const batches = canView('wm')
    ? scope(db.stockBatches).filter(
        (b) => hit(b.materialCode) || hit(b.materialName) || hit(b.batchNumber) || hit(b.binLocation)
      )
    : [];
  batches.forEach((b) => codes.add(b.materialCode));

  const prs = canView('mm')
    ? scope(db.purchaseRequisitions).filter(
        (p) => hit(p.materialCode) || hit(p.materialName) || hit(p.prNumber) || codes.has(p.materialCode)
      )
    : [];
  prs.forEach((p) => codes.add(p.materialCode));

  const pos = canView('mm')
    ? scope(db.purchaseOrders).filter(
        (p) => hit(p.materialCode) || hit(p.materialName) || hit(p.poNumber) || hit(p.vendorName) || codes.has(p.materialCode)
      )
    : [];
  pos.forEach((p) => codes.add(p.materialCode));

  const grns = canView('wm')
    ? scope(db.grns).filter(
        (g) => hit(g.materialCode) || hit(g.materialName) || hit(g.grnNumber) || hit(g.batchNumber) || codes.has(g.materialCode)
      )
    : [];

  const qcLots = canView('qm')
    ? scope(db.qcLots).filter(
        (l) => hit(l.materialName) || hit(l.lotNumber) || hit(l.batchNumber) || batches.some((b) => b.batchNumber === l.batchNumber)
      )
    : [];

  const dispensings = canView('wm')
    ? scope(db.dispensings).filter(
        (d) => hit(d.materialCode) || hit(d.materialName) || hit(d.batchNumber) || codes.has(d.materialCode)
      )
    : [];

  const relatedSops = canView('qm') || canView('training')
    ? scope(db.sops).filter(
        (s) => hit(s.sopNumber) || hit(s.title) || hit(s.department)
      )
    : [];

  return {
    query: rawQuery.trim(),
    matchedMaterialCodes: Array.from(codes),
    stockBatches: batches.slice(0, 12).map((b) => ({
      id: b.id,
      materialCode: b.materialCode,
      materialName: b.materialName,
      batchNumber: b.batchNumber,
      qty: b.qty,
      uom: b.uom,
      unitCost: b.unitCost,
      binLocation: b.binLocation,
      expiryDate: b.expiryDate,
      qcStatus: b.qcStatus,
    })),
    purchaseRequisitions: prs.slice(0, 10).map((p) => ({
      id: p.id,
      prNumber: p.prNumber,
      materialCode: p.materialCode,
      materialName: p.materialName,
      qty: p.qty,
      uom: p.uom,
      status: p.status,
      requiredDate: p.requiredDate,
    })),
    purchaseOrders: pos.slice(0, 10).map((p) => ({
      id: p.id,
      poNumber: p.poNumber,
      vendorName: p.vendorName,
      materialCode: p.materialCode,
      materialName: p.materialName,
      qty: p.qty,
      totalAmount: p.totalAmount,
      status: p.status,
    })),
    grns: grns.slice(0, 10).map((g) => ({
      id: g.id,
      grnNumber: g.grnNumber,
      poNumber: g.poNumber,
      batchNumber: g.batchNumber,
      qtyReceived: g.qtyReceived,
      uom: g.uom,
      qcLotNumber: g.qcLotNumber,
      status: g.status,
    })),
    qcLots: qcLots.slice(0, 10).map((l) => ({
      id: l.id,
      lotNumber: l.lotNumber,
      batchNumber: l.batchNumber,
      materialName: l.materialName,
      status: l.status,
    })),
    dispensings: dispensings.slice(0, 10).map((d) => ({
      id: d.id,
      dispenseNumber: d.dispenseNumber,
      batchNumber: d.batchNumber,
      materialCode: d.materialCode,
      qtyIssued: d.qtyIssued,
      uom: d.uom,
    })),
    relatedSops: relatedSops.slice(0, 8).map((s) => ({
      id: s.id,
      sopNumber: s.sopNumber,
      title: s.title,
      version: s.version,
      status: s.status,
    })),
  };
}
