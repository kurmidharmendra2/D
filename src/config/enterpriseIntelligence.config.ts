import type { ErpDatabaseState, ModuleKey } from '../types/erp.ts';

export type EnterpriseModuleGroupId =
  | 'M1'
  | 'M2'
  | 'M3'
  | 'M4'
  | 'M5'
  | 'M6'
  | 'M7'
  | 'M8'
  | 'M9'
  | 'M10'
  | 'M11';

export interface EnterpriseModuleGroupDef {
  id: EnterpriseModuleGroupId;
  title: string;
  shortTitle: string;
  description: string;
  primaryRoute: ModuleKey;
  moduleKeys: ModuleKey[];
  refPrefix: string;
}

export const ENTERPRISE_11_MODULES: EnterpriseModuleGroupDef[] = [
  {
    id: 'M1',
    title: 'Supply Chain & Manufacturing',
    shortTitle: 'SCM & Mfg',
    description: 'Procurement (MM), Warehouse & GRN (WM), Production/eBMR (PP), Sales & E-Way (SD).',
    primaryRoute: 'mm',
    moduleKeys: ['dashboard', 'e2e', 'mm', 'wm', 'pp', 'sd'],
    refPrefix: 'PO / GRN / WO',
  },
  {
    id: 'M2',
    title: 'Finance & Projects',
    shortTitle: 'Finance & PS',
    description: 'GL, AP/AR, GST, E-Way Bill (FI), Cost Centers (CO), CapEx Projects (PS), Bulk Masters.',
    primaryRoute: 'fi',
    moduleKeys: ['fi', 'co', 'ps'],
    refPrefix: 'INV / JV / PRJ',
  },
  {
    id: 'M3',
    title: 'Quality, R&D & Plant Operations',
    shortTitle: 'QM & Plant',
    description: 'QC/QA/CAPA (QM), eLog, Maintenance (PM), SCADA Temp/RH, PLM, Stability & Security Gate.',
    primaryRoute: 'qm',
    moduleKeys: ['qm', 'elog', 'pm', 'plm', 'industry_ops', 'gate'],
    refPrefix: 'QC / DEV / GP',
  },
  {
    id: 'M4',
    title: 'Workforce & Governance',
    shortTitle: 'HR & Admin',
    description: 'HR & Exit (HCM), Payroll, GMP/SOP Training, RBAC, E-Sign Audit & Retention Console.',
    primaryRoute: 'hcm',
    moduleKeys: ['hcm', 'payroll', 'training', 'my_rights', 'admin'],
    refPrefix: 'EMP / PAY / AUD',
  },
  {
    id: 'M5',
    title: 'Security, Identity & IT',
    shortTitle: 'IT & IAM',
    description: 'AMS, PAM360 Privileged Vault, AD Audit, ManageEngine, Citrix & Remote Support.',
    primaryRoute: 'suite_ams',
    moduleKeys: ['suite_ams', 'suite_pam360', 'suite_ad_audit', 'suite_manage_engine', 'suite_citrix', 'suite_screen_share'],
    refPrefix: 'AMS / PAM / SEC',
  },
  {
    id: 'M6',
    title: 'Document & Digital Workspace',
    shortTitle: 'DMS & EDMS',
    description: 'DMS, Regulated EDMS, Drive, File AGO, E-Room & Product E-Leaflet control.',
    primaryRoute: 'suite_edms',
    moduleKeys: ['suite_dms', 'suite_edms', 'suite_drive', 'suite_file_ago', 'suite_eroom', 'suite_eleaflet'],
    refPrefix: 'DOC / SOP / ART',
  },
  {
    id: 'M7',
    title: 'Communication & Collaboration',
    shortTitle: 'Comms',
    description: 'Enterprise Email, Retention Archive / Legal Hold & VCONNECT Messaging.',
    primaryRoute: 'suite_email',
    moduleKeys: ['suite_email', 'suite_email_archive', 'suite_vconnect'],
    refPrefix: 'MSG / ARC / VCN',
  },
  {
    id: 'M8',
    title: 'Quality, Laboratory & Safety',
    shortTitle: 'LIMS & EHS',
    description: 'LIMS Lab, TrackWise QMS Events, KOMRISK, ISAFE EHS & RFXCEL Serialization.',
    primaryRoute: 'suite_lims',
    moduleKeys: ['suite_lims', 'suite_trackwise', 'suite_komrisk', 'suite_isafe', 'suite_rfxcel'],
    refPrefix: 'SMP / CAP / EHS',
  },
  {
    id: 'M9',
    title: 'Projects, Operations & Supply Chain',
    shortTitle: 'Ops & Export',
    description: 'Project Tracker, PMS, Export Freight Documentation & Unified Master Sheet.',
    primaryRoute: 'suite_project_tracker',
    moduleKeys: ['suite_project_tracker', 'suite_pms', 'suite_export_freight', 'suite_master_sheet'],
    refPrefix: 'TSK / EXP / MST',
  },
  {
    id: 'M10',
    title: 'HR, Workforce & Learning',
    shortTitle: 'ESS & LMS',
    description: 'Attendance, My Setu Self-Service, E-Learning Courses & Goal Management.',
    primaryRoute: 'suite_my_setu',
    moduleKeys: ['suite_attendance', 'suite_my_setu', 'suite_elearning', 'suite_goal_mgmt'],
    refPrefix: 'ATT / LMS / GOL',
  },
  {
    id: 'M11',
    title: 'BI, AI & Knowledge',
    shortTitle: 'BI & AI',
    description: 'BI Analytics, Operational Insight, Permission-Scoped GPT Copilot & Knowledge FAQ.',
    primaryRoute: 'suite_bi',
    moduleKeys: ['suite_bi', 'suite_insight', 'suite_gpt', 'suite_faq'],
    refPrefix: 'KPI / INS / FAQ',
  },
];

export type ModuleHealthTone = 'HEALTHY' | 'ATTENTION' | 'CRITICAL' | 'RESTRICTED';

export interface Enterprise11ModuleHealth {
  id: EnterpriseModuleGroupId;
  title: string;
  shortTitle: string;
  description: string;
  primaryRoute: ModuleKey;
  refPrefix: string;
  accessible: boolean;
  recordCount: number;
  pendingCount: number;
  alertCount: number;
  status: ModuleHealthTone;
  statusNote: string;
}

export interface WorkflowPolicyRule {
  id: string;
  domain: 'PROCUREMENT' | 'FINANCE' | 'QUALITY' | 'MANUFACTURING' | 'HR_PAYROLL' | 'PROJECTS' | 'DOCUMENTS' | 'SUITE_IT';
  label: string;
  slaHours: number;
  requireESign: boolean;
  makerChecker: boolean;
  escalationRole: string;
  autoReminder: boolean;
  delegationEnabled: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_WORKFLOW_POLICIES: WorkflowPolicyRule[] = [
  {
    id: 'wf-proc',
    domain: 'PROCUREMENT',
    label: 'Procurement (PR / RFQ / PO)',
    slaHours: 48,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'L6_MANAGER / AGM',
    autoReminder: true,
    delegationEnabled: true,
  },
  {
    id: 'wf-fin',
    domain: 'FINANCE',
    label: 'Finance & GST (AP / JV / E-Way)',
    slaHours: 24,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'Finance Controller / CFO',
    autoReminder: true,
    delegationEnabled: false,
  },
  {
    id: 'wf-qm',
    domain: 'QUALITY',
    label: 'Quality (QC Release / Dev / CAPA / CC)',
    slaHours: 24,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'QA Head / Qualified Person',
    autoReminder: true,
    delegationEnabled: false,
  },
  {
    id: 'wf-mfg',
    domain: 'MANUFACTURING',
    label: 'Manufacturing (eBMR / BPR / Yield)',
    slaHours: 12,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'Production Head / QA',
    autoReminder: true,
    delegationEnabled: false,
  },
  {
    id: 'wf-hr',
    domain: 'HR_PAYROLL',
    label: 'HR, Payroll & Exit Settlement',
    slaHours: 48,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'HR Head / VP HR',
    autoReminder: true,
    delegationEnabled: true,
  },
  {
    id: 'wf-proj',
    domain: 'PROJECTS',
    label: 'CapEx Projects & Budgets (PS)',
    slaHours: 72,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'Plant Head / MD',
    autoReminder: true,
    delegationEnabled: true,
  },
  {
    id: 'wf-doc',
    domain: 'DOCUMENTS',
    label: 'Controlled SOPs & EDMS Revisions',
    slaHours: 48,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'QA Document Control',
    autoReminder: true,
    delegationEnabled: false,
  },
  {
    id: 'wf-suite',
    domain: 'SUITE_IT',
    label: 'IT, IAM & Privileged Access (Suite)',
    slaHours: 24,
    requireESign: true,
    makerChecker: true,
    escalationRole: 'IT Head / Super Admin',
    autoReminder: true,
    delegationEnabled: false,
  },
];

export interface CrossModuleAutomationBlueprint {
  id: string;
  number: number;
  title: string;
  trigger: string;
  stages: Array<{ label: string; module: ModuleKey }>;
  requireESign: boolean;
}

export const CROSS_MODULE_AUTOMATIONS_10: CrossModuleAutomationBlueprint[] = [
  {
    id: 'auto-1',
    number: 1,
    title: 'Procure-to-Stock Quality Gate',
    trigger: 'Approved PO',
    requireESign: true,
    stages: [
      { label: 'PO', module: 'mm' },
      { label: 'Security Inward', module: 'gate' },
      { label: 'GRN Checklist', module: 'wm' },
      { label: 'GRN', module: 'wm' },
      { label: 'QC Testing', module: 'qm' },
      { label: 'Approved Stock', module: 'wm' },
    ],
  },
  {
    id: 'auto-2',
    number: 2,
    title: 'Production to Batch Release',
    trigger: 'Production Order',
    requireESign: true,
    stages: [
      { label: 'Prod Order', module: 'pp' },
      { label: 'Reservation', module: 'wm' },
      { label: 'Dispensing', module: 'wm' },
      { label: 'eBMR', module: 'pp' },
      { label: 'QC Lab', module: 'qm' },
      { label: 'Batch Release', module: 'qm' },
    ],
  },
  {
    id: 'auto-3',
    number: 3,
    title: 'Order-to-Cash & E-Way Dispatch',
    trigger: 'Customer Sales Order',
    requireESign: true,
    stages: [
      { label: 'Sales Order', module: 'sd' },
      { label: 'Stock Check', module: 'wm' },
      { label: 'Dispatch', module: 'gate' },
      { label: 'Tax Invoice', module: 'fi' },
      { label: 'E-Way Bill', module: 'fi' },
      { label: 'Payment', module: 'fi' },
    ],
  },
  {
    id: 'auto-4',
    number: 4,
    title: 'Employee Onboarding to Training',
    trigger: 'HR Joining Record',
    requireESign: false,
    stages: [
      { label: 'HR Master', module: 'hcm' },
      { label: 'User Account', module: 'admin' },
      { label: 'Role Matrix', module: 'admin' },
      { label: 'SOP Training', module: 'training' },
    ],
  },
  {
    id: 'auto-5',
    number: 5,
    title: 'SOP Revision to LMS Compliance',
    trigger: 'Document Revision',
    requireESign: true,
    stages: [
      { label: 'SOP Revision', module: 'qm' },
      { label: 'EDMS Approval', module: 'suite_edms' },
      { label: 'Training Assign', module: 'training' },
      { label: 'Quiz & Ack', module: 'training' },
    ],
  },
  {
    id: 'auto-6',
    number: 6,
    title: 'Calibration Due to Re-Qualification',
    trigger: 'Calibration Due Date',
    requireESign: true,
    stages: [
      { label: 'Due Alert', module: 'pm' },
      { label: 'Work Order', module: 'pm' },
      { label: 'Calibration', module: 'pm' },
      { label: 'QA Sign-Off', module: 'qm' },
    ],
  },
  {
    id: 'auto-7',
    number: 7,
    title: 'Temp/RH Excursion to CAPA',
    trigger: 'Sensor Threshold Breach',
    requireESign: true,
    stages: [
      { label: 'Excursion Alert', module: 'elog' },
      { label: 'Deviation', module: 'qm' },
      { label: 'Investigation', module: 'suite_trackwise' },
      { label: 'CAPA Closure', module: 'qm' },
    ],
  },
  {
    id: 'auto-8',
    number: 8,
    title: '3-Way Invoice Match to Payment',
    trigger: 'Vendor Invoice',
    requireESign: true,
    stages: [
      { label: 'AP Invoice', module: 'fi' },
      { label: 'PO/GRN Match', module: 'mm' },
      { label: 'GL Posting', module: 'fi' },
      { label: 'Payment E-Sign', module: 'fi' },
    ],
  },
  {
    id: 'auto-9',
    number: 9,
    title: 'Breakdown to Maintenance Closure',
    trigger: 'Equipment Fault Ticket',
    requireESign: false,
    stages: [
      { label: 'Breakdown', module: 'pm' },
      { label: 'Work Order', module: 'pm' },
      { label: 'Spare Parts', module: 'wm' },
      { label: 'Closure & eLog', module: 'elog' },
    ],
  },
  {
    id: 'auto-10',
    number: 10,
    title: 'Employee Exit to Final Settlement',
    trigger: 'Resignation / Exit',
    requireESign: true,
    stages: [
      { label: 'HR Clearance', module: 'hcm' },
      { label: 'IT Revocation', module: 'admin' },
      { label: 'Asset Return', module: 'pm' },
      { label: 'F&F Settlement', module: 'payroll' },
    ],
  },
];

export type IntelligenceDataBasis = 'ACTUAL' | 'CALCULATED' | 'PREDICTIVE';
export type IntelligenceCategory = 'SHORTAGE' | 'COST_SAVING' | 'ABNORMALITY' | 'RECOMMENDATION';

export interface IntelligenceInsightItem {
  id: string;
  category: IntelligenceCategory;
  dataBasis: IntelligenceDataBasis;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'INFO';
  title: string;
  detail: string;
  metricLabel: string;
  estimatedImpactInr?: number;
  targetModule: ModuleKey;
  refNo?: string;
}

export interface MobileBarcodeOpItem {
  id: string;
  domain: 'WAREHOUSE' | 'QC_LAB' | 'MANUFACTURING' | 'MAINTENANCE' | 'SECURITY_GATE';
  code: string;
  title: string;
  subtitle: string;
  status: string;
  preferredScanType: 'MATERIAL' | 'PRODUCT' | 'MACHINE' | 'EQUIPMENT';
  targetModule: ModuleKey;
}

export function computeEnterprise11ModuleHealth(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  canView: (mod: ModuleKey) => boolean,
  nowMs = Date.now()
): Enterprise11ModuleHealth[] {
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);

  const pos = scope(db.purchaseOrders);
  const prs = scope(db.purchaseRequisitions);
  const batches = scope(db.stockBatches);
  const prod = scope(db.productionOrders);
  const sos = scope(db.salesOrders);
  const ar = scope(db.arInvoices);
  const ap = scope(db.apInvoices);
  const ccs = scope(db.costCenters);
  const projects = scope(db.capexProjects);
  const qc = scope(db.qcLots);
  const devs = scope(db.deviations);
  const capas = scope(db.capas);
  const sops = scope(db.sops);
  const cals = scope(db.calibrationRecords);
  const brks = scope(db.breakdownTickets);
  const gate = scope(db.materialGatePasses);
  const emps = scope(db.employees);
  const leaves = scope(db.leaveRequests);
  const trn = scope(db.trainingRecords);
  const users = scope(db.users);
  const resets = scope(db.passwordResetTickets);
  const suite = scope(db.suiteRecords).filter((r) => !r.isDeleted);

  return ENTERPRISE_11_MODULES.map((def) => {
    const allowedRoutes = def.moduleKeys.filter((mk) => canView(mk));
    if (allowedRoutes.length === 0) {
      return {
        id: def.id,
        title: def.title,
        shortTitle: def.shortTitle,
        description: def.description,
        primaryRoute: def.primaryRoute,
        refPrefix: def.refPrefix,
        accessible: false,
        recordCount: 0,
        pendingCount: 0,
        alertCount: 0,
        status: 'RESTRICTED',
        statusNote: 'Not assigned in your Privilege Matrix',
      };
    }

    let recordCount = 0;
    let pendingCount = 0;
    let alertCount = 0;

    if (def.id === 'M1') {
      recordCount = prs.length + pos.length + batches.length + prod.length + sos.length;
      pendingCount =
        prs.filter((p) => p.status === 'PENDING_APPROVAL').length +
        pos.filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'GATE_NOTIFIED').length +
        prod.filter((p) => p.status !== 'QC_RELEASED').length;
      alertCount = batches.filter((b) => b.qty <= b.reorderLevel || b.qcStatus === 'QUALITY_HOLD').length;
    } else if (def.id === 'M2') {
      recordCount = ap.length + ar.length + ccs.length + projects.length;
      pendingCount = ap.filter((a) => a.status === 'OPEN').length + ar.filter((a) => a.status === 'UNPAID').length;
      alertCount = ccs.filter((c) => c.annualBudget > 0 && c.actualSpend > c.annualBudget).length;
    } else if (def.id === 'M3') {
      recordCount = qc.length + devs.length + capas.length + cals.length + brks.length + gate.length + sops.length;
      pendingCount =
        qc.filter((q) => q.status === 'PENDING_SAMPLING' || q.status === 'IN_TESTING').length +
        sops.filter((s) => s.status === 'IN_REVIEW' || s.status === 'UNDER_REVISION').length +
        gate.filter((g) => g.status === 'EXPECTED' || g.status === 'AT_GATE_VERIFIED').length;
      alertCount =
        devs.filter((d) => d.status !== 'CLOSED' && d.severity === 'CRITICAL').length +
        capas.filter((c) => c.status !== 'VERIFIED_CLOSED' && c.dueDate < todayStr).length +
        cals.filter((c) => c.overallResult === 'FAIL' || (c.nextDueDate && c.nextDueDate <= todayStr)).length +
        brks.filter((b) => b.status !== 'RESOLVED').length;
    } else if (def.id === 'M4') {
      recordCount = emps.length + leaves.length + trn.length + users.length;
      pendingCount =
        leaves.filter((l) => l.status === 'PENDING').length +
        users.filter((u) => u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_ADMIN_APPROVAL').length +
        resets.filter((r) => r.status === 'PENDING_MANAGER_REVIEW' || r.status === 'PENDING_ADMIN_APPROVAL').length;
      alertCount =
        trn.filter((t) => t.mandatory && t.result === 'PENDING' && t.dueDate < todayStr).length +
        users.filter((u) => Boolean(u.lockedUntil && Date.parse(u.lockedUntil) > nowMs)).length;
    } else {
      const modRecords = suite.filter((r) => allowedRoutes.includes(r.moduleKey));
      recordCount = modRecords.length;
      pendingCount = modRecords.filter((r) => /PENDING|REVIEW|DRAFT|SUBMITTED|PROPOSED/i.test(r.status) && !r.approvedByUserId).length;
      alertCount = modRecords.filter((r) => /CRITICAL|OVERDUE|ALERT|FAIL|EXPIRED|HOLD|OOS|INCIDENT/i.test(r.status)).length;
    }

    const status: ModuleHealthTone = alertCount >= 3 ? 'CRITICAL' : alertCount > 0 || pendingCount >= 3 ? 'ATTENTION' : 'HEALTHY';
    const statusNote =
      status === 'CRITICAL'
        ? `${alertCount} critical alert(s) require action`
        : status === 'ATTENTION'
          ? `${pendingCount} pending · ${alertCount} alert(s)`
          : 'Operating within normal thresholds';

    return {
      id: def.id,
      title: def.title,
      shortTitle: def.shortTitle,
      description: def.description,
      primaryRoute: allowedRoutes[0] || def.primaryRoute,
      refPrefix: def.refPrefix,
      accessible: true,
      recordCount,
      pendingCount,
      alertCount,
      status,
      statusNote,
    };
  });
}

export function computeAiDecisionIntelligence(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  canView: (mod: ModuleKey) => boolean,
  nowMs = Date.now()
): IntelligenceInsightItem[] {
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);
  const items: IntelligenceInsightItem[] = [];
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);

  if (canView('wm')) {
    const batches = scope(db.stockBatches);
    const dispensings = scope(db.dispensings);

    // 1. Predictive Shortage Analysis (based on real stock + reorder + dispensing rate)
    for (const b of batches) {
      const recentIssued = dispensings
        .filter((d) => d.materialCode === b.materialCode)
        .reduce((s, d) => s + Number(d.qtyIssued || 0), 0);
      const estDailyBurn = recentIssued > 0 ? Math.max(0.5, recentIssued / 30) : Math.max(0.5, b.reorderLevel / 14);
      const daysCover = Math.round(b.qty / estDailyBurn);
      if (b.qty <= b.reorderLevel || daysCover <= 21) {
        items.push({
          id: `ai-short-${b.id}`,
          category: 'SHORTAGE',
          dataBasis: recentIssued > 0 ? 'PREDICTIVE' : 'CALCULATED',
          severity: b.qty <= 0 || daysCover <= 7 ? 'CRITICAL' : 'HIGH',
          title: `Shortage Risk: ${b.materialName} (${b.materialCode})`,
          detail: `On-hand ${b.qty.toLocaleString('en-IN')} ${b.uom} vs reorder level ${b.reorderLevel.toLocaleString('en-IN')} ${b.uom}. Estimated cover ~${daysCover} day(s) based on ${recentIssued > 0 ? 'recorded dispensing volume' : 'reorder safety buffer'}.`,
          metricLabel: `~${daysCover}d cover`,
          estimatedImpactInr: Math.round(Math.max(b.reorderLevel - b.qty, 0) * b.unitCost),
          targetModule: 'mm',
          refNo: b.materialCode,
        });
      }

      // Expiry value exposure
      const expMs = Date.parse(b.expiryDate);
      if (Number.isFinite(expMs)) {
        const daysToExp = Math.round((expMs - nowMs) / 86400000);
        if (daysToExp <= 60 && b.qty > 0) {
          const valAtRisk = Math.round(b.qty * b.unitCost);
          items.push({
            id: `ai-exp-${b.id}`,
            category: 'COST_SAVING',
            dataBasis: 'CALCULATED',
            severity: daysToExp <= 15 ? 'CRITICAL' : 'HIGH',
            title: `FEFO Value at Risk: Batch ${b.batchNumber}`,
            detail: `${b.materialName} expires on ${b.expiryDate} (${daysToExp <= 0 ? 'EXPIRED' : `${daysToExp}d left`}). Prioritize issue or quarantine review to avoid ₹${valAtRisk.toLocaleString('en-IN')} write-off.`,
            metricLabel: `₹${valAtRisk.toLocaleString('en-IN')} exposure`,
            estimatedImpactInr: valAtRisk,
            targetModule: 'wm',
            refNo: b.batchNumber,
          });
        }
      }
    }
  }

  // 2. Cost-Saving Opportunities from Procurement & Cost Centers
  if (canView('mm')) {
    const pos = scope(db.purchaseOrders);
    const byMaterial = new Map<string, Array<{ vendor: string; unitPrice: number; poNo: string; qty: number }>>();
    for (const po of pos) {
      if (po.unitPrice > 0) {
        const list = byMaterial.get(po.materialCode) ?? [];
        list.push({ vendor: po.vendorName, unitPrice: po.unitPrice, poNo: po.poNumber, qty: po.qty });
        byMaterial.set(po.materialCode, list);
      }
    }
    for (const [matCode, quotes] of byMaterial.entries()) {
      if (quotes.length >= 2) {
        const prices = quotes.map((q) => q.unitPrice);
        const minP = Math.min(...prices);
        const maxP = Math.max(...prices);
        if (maxP > minP * 1.05) {
          const variancePct = Math.round(((maxP - minP) / maxP) * 100);
          const estSaving = Math.round((maxP - minP) * quotes[0].qty);
          items.push({
            id: `ai-var-${matCode}`,
            category: 'COST_SAVING',
            dataBasis: 'CALCULATED',
            severity: variancePct >= 15 ? 'HIGH' : 'MEDIUM',
            title: `Vendor Price Variance: ${matCode} (${variancePct}%)`,
            detail: `Unit price ranges from ₹${minP.toLocaleString('en-IN')} to ₹${maxP.toLocaleString('en-IN')} across ${quotes.length} POs. Consolidating volume with the lowest-rate qualified vendor may reduce spend.`,
            metricLabel: `-${variancePct}% potential`,
            estimatedImpactInr: estSaving,
            targetModule: 'mm',
            refNo: matCode,
          });
        }
      }
    }
  }

  if (canView('co')) {
    for (const cc of scope(db.costCenters)) {
      if (cc.annualBudget > 0 && cc.actualSpend > cc.annualBudget * 0.9) {
        const pct = Math.round((cc.actualSpend / cc.annualBudget) * 100);
        items.push({
          id: `ai-cc-${cc.id}`,
          category: 'ABNORMALITY',
          dataBasis: 'ACTUAL',
          severity: pct >= 100 ? 'CRITICAL' : 'HIGH',
          title: `Budget Threshold: ${cc.code} ${cc.name}`,
          detail: `Actual spend ₹${cc.actualSpend.toLocaleString('en-IN')} has reached ${pct}% of ₹${cc.annualBudget.toLocaleString('en-IN')} annual budget.`,
          metricLabel: `${pct}% utilized`,
          estimatedImpactInr: Math.max(0, Math.round(cc.actualSpend - cc.annualBudget)),
          targetModule: 'co',
          refNo: cc.code,
        });
      }
    }
  }

  // 3. Abnormality Detection (Quality, Yield, Calibration, Breakdowns)
  if (canView('pp')) {
    for (const bmr of scope(db.bmrs)) {
      if (bmr.yieldPct > 0 && bmr.yieldPct < 96) {
        items.push({
          id: `ai-yld-${bmr.id}`,
          category: 'ABNORMALITY',
          dataBasis: 'ACTUAL',
          severity: bmr.yieldPct < 92 ? 'CRITICAL' : 'HIGH',
          title: `Low Batch Yield: ${bmr.batchNumber} (${bmr.yieldPct}%)`,
          detail: `${bmr.productName} recorded yield below the 96% target band. Review dispensing losses, line clearance, and process parameters.`,
          metricLabel: `${bmr.yieldPct}% yield`,
          targetModule: 'pp',
          refNo: bmr.batchNumber,
        });
      }
    }
  }

  if (canView('qm')) {
    for (const dev of scope(db.deviations).filter((d) => d.status !== 'CLOSED' && (d.severity === 'CRITICAL' || d.severity === 'MAJOR'))) {
      items.push({
        id: `ai-dev-${dev.id}`,
        category: 'ABNORMALITY',
        dataBasis: 'ACTUAL',
        severity: dev.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        title: `Open ${dev.severity} Deviation: ${dev.devNumber}`,
        detail: `${dev.department} · ${dev.description.slice(0, 120)}`,
        metricLabel: dev.severity,
        targetModule: 'qm',
        refNo: dev.devNumber,
      });
    }
    const overdueCapas = scope(db.capas).filter((c) => c.status !== 'VERIFIED_CLOSED' && c.dueDate < todayStr);
    if (overdueCapas.length > 0) {
      items.push({
        id: 'ai-capa-ovd',
        category: 'RECOMMENDATION',
        dataBasis: 'ACTUAL',
        severity: 'CRITICAL',
        title: `Prioritize ${overdueCapas.length} Overdue CAPA Closure(s)`,
        detail: `CAPAs past due: ${overdueCapas.slice(0, 3).map((c) => c.capaNumber).join(', ')}. Verify effectiveness and execute Maker-Checker QA sign-off.`,
        metricLabel: `${overdueCapas.length} overdue`,
        targetModule: 'qm',
      });
    }
  }

  if (canView('pm')) {
    const failedCal = scope(db.calibrationRecords).filter((c) => c.overallResult === 'FAIL' || (c.nextDueDate && c.nextDueDate <= todayStr));
    if (failedCal.length > 0) {
      items.push({
        id: 'ai-cal-risk',
        category: 'ABNORMALITY',
        dataBasis: 'ACTUAL',
        severity: 'HIGH',
        title: `${failedCal.length} Instrument Calibration(s) Due / Failed`,
        detail: `Affected equipment: ${failedCal.slice(0, 3).map((c) => c.equipmentCode).join(', ')}. Out-of-calibration assets should be locked until re-qualified.`,
        metricLabel: `${failedCal.length} asset(s)`,
        targetModule: 'pm',
      });
    }
    const openBrk = scope(db.breakdownTickets).filter((b) => b.status !== 'RESOLVED');
    if (openBrk.length > 0) {
      items.push({
        id: 'ai-brk-rec',
        category: 'RECOMMENDATION',
        dataBasis: 'PREDICTIVE',
        severity: 'HIGH',
        title: `Maintenance Risk: ${openBrk.length} Active Breakdown(s)`,
        detail: `Review spare parts availability and schedule preventive check on recurring assets (${openBrk.slice(0, 2).map((b) => b.equipmentCode).join(', ')}).`,
        metricLabel: `${openBrk.length} open WO`,
        targetModule: 'pm',
      });
    }
  }

  if (canView('training')) {
    const overdueTrn = scope(db.trainingRecords).filter((t) => t.mandatory && t.result === 'PENDING' && t.dueDate < todayStr);
    if (overdueTrn.length > 0) {
      items.push({
        id: 'ai-trn-rec',
        category: 'RECOMMENDATION',
        dataBasis: 'ACTUAL',
        severity: 'MEDIUM',
        title: `Compliance Action: ${overdueTrn.length} Overdue GMP/SOP Training(s)`,
        detail: `Assign reminder notices and complete assessments before next regulatory audit cycle.`,
        metricLabel: `${overdueTrn.length} pending`,
        targetModule: 'training',
      });
    }
  }

  if (items.length === 0) {
    items.push({
      id: 'ai-healthy',
      category: 'RECOMMENDATION',
      dataBasis: 'CALCULATED',
      severity: 'INFO',
      title: 'No critical anomalies detected across authorized modules',
      detail: 'Stock levels, calibration schedules, CAPA timelines, and budgets are operating within configured thresholds.',
      metricLabel: 'Optimal',
      targetModule: 'dashboard',
    });
  }

  const sevRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, INFO: 3 };
  return items.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
}

export function buildMobileBarcodeOpsItems(
  db: Partial<ErpDatabaseState>,
  orgId: string,
  canView: (mod: ModuleKey) => boolean
): MobileBarcodeOpItem[] {
  const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
    (arr ?? []).filter((r) => r.organisation_id === orgId);
  const items: MobileBarcodeOpItem[] = [];

  if (canView('wm')) {
    for (const b of scope(db.stockBatches).slice(0, 6)) {
      items.push({
        id: `mb-wm-${b.id}`,
        domain: 'WAREHOUSE',
        code: b.batchNumber,
        title: `${b.materialCode} — ${b.materialName}`,
        subtitle: `Bin ${b.binLocation} · ${b.qty} ${b.uom} · Exp ${b.expiryDate}`,
        status: b.qcStatus,
        preferredScanType: 'MATERIAL',
        targetModule: 'wm',
      });
    }
  }
  if (canView('qm')) {
    for (const q of scope(db.qcLots).slice(0, 4)) {
      items.push({
        id: `mb-qc-${q.id}`,
        domain: 'QC_LAB',
        code: q.batchNumber,
        title: `${q.lotNumber} — ${q.materialName}`,
        subtitle: `Analyst: ${q.analystName || 'Pending'}`,
        status: q.status,
        preferredScanType: 'MATERIAL',
        targetModule: 'qm',
      });
    }
  }
  if (canView('pp')) {
    for (const p of scope(db.productionOrders).slice(0, 4)) {
      items.push({
        id: `mb-pp-${p.id}`,
        domain: 'MANUFACTURING',
        code: p.batchNumber,
        title: `${p.orderNumber} — ${p.productName}`,
        subtitle: `Planned ${p.plannedQty} ${p.uom || ''}`,
        status: p.status,
        preferredScanType: 'PRODUCT',
        targetModule: 'pp',
      });
    }
  }
  if (canView('pm')) {
    for (const eq of scope(db.equipment).slice(0, 5)) {
      items.push({
        id: `mb-pm-${eq.id}`,
        domain: 'MAINTENANCE',
        code: eq.equipmentCode,
        title: eq.name,
        subtitle: `${eq.location} · Cal Due ${eq.calibrationDue}`,
        status: eq.operationalStatus,
        preferredScanType: 'EQUIPMENT',
        targetModule: 'pm',
      });
    }
  }
  if (canView('gate')) {
    for (const gp of scope(db.materialGatePasses).slice(0, 4)) {
      items.push({
        id: `mb-gt-${gp.id}`,
        domain: 'SECURITY_GATE',
        code: gp.gatePassNo,
        title: `${gp.partyName} (${gp.vehicleNumber})`,
        subtitle: `${gp.passType || gp.direction} · Ref ${gp.linkedDocNo || '—'}`,
        status: gp.status,
        preferredScanType: 'MATERIAL',
        targetModule: 'gate',
      });
    }
  }
  return items;
}
