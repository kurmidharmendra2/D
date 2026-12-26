import type {
  BmrStep,
  ModuleKey,
  ModulePrivileges,
  QualificationStageRecord,
  RoleTemplate,
  UserPrivilegeMatrix,
} from '../types/erp.ts';

/**
 * Full 19-department corporate & plant list required across all tenants.
 */
export const CORPORATE_DEPARTMENTS = [
  'Finance',
  'Warehouse',
  'Operations',
  'Production',
  'QA',
  'QC',
  'Engineering',
  'HR',
  'Admin',
  'Time Office',
  'Security',
  'Purchase',
  'Sales',
  'SCM',
  'R&D',
  'Packing',
  'Planning',
  'Marketing',
  'Services',
] as const;

export type CorporateDepartment = (typeof CORPORATE_DEPARTMENTS)[number];

/**
 * Ordered designation ladder from shop-floor operator to CEO.
 * Index = hierarchy rank (higher number = higher approval authority).
 */
export const DESIGNATION_LADDER = [
  'Operator / Technician',
  'Officer',
  'Sr. Officer',
  'Executive',
  'Sr. Executive',
  'Asst. Manager',
  'Dy. Manager',
  'Manager',
  'Sr. Manager',
  'AGM',
  'Sr. AGM',
  'DGM',
  'GM',
  'VP',
  'Sr. VP',
  'President',
  'MD',
  'CEO',
] as const;

export type DesignationTitle = (typeof DESIGNATION_LADDER)[number];

export function getDesignationRank(title?: string | null): number {
  if (!title) return 0;
  const trimmed = title.trim();
  const exact = DESIGNATION_LADDER.findIndex(
    (d) => d.toLowerCase() === trimmed.toLowerCase()
  );
  if (exact >= 0) return exact;
  const lower = trimmed.toLowerCase();
  if (lower.includes('super-super') || lower.includes('root')) return 100;
  if (lower.includes('super admin') || lower.includes('organisation admin')) return 90;
  if (lower.includes('ceo')) return 17;
  if (lower.includes('md') || lower.includes('managing director')) return 16;
  if (lower.includes('president')) return 15;
  if (lower.includes('sr. vp') || lower.includes('senior vp')) return 14;
  if (lower.includes('vp') || lower.includes('vice president')) return 13;
  if (lower.includes('gm') && !lower.includes('agm') && !lower.includes('dgm')) return 12;
  if (lower.includes('dgm')) return 11;
  if (lower.includes('sr. agm')) return 10;
  if (lower.includes('agm')) return 9;
  if (lower.includes('sr. manager') || lower.includes('head')) return 8;
  if (lower.includes('manager') && !lower.includes('asst') && !lower.includes('dy')) return 7;
  if (lower.includes('dy. manager')) return 6;
  if (lower.includes('asst. manager')) return 5;
  if (lower.includes('sr. executive')) return 4;
  if (lower.includes('executive') || lower.includes('lead') || lower.includes('analyst')) return 3;
  if (lower.includes('sr. officer')) return 2;
  if (lower.includes('officer')) return 1;
  return 0;
}

export function getApprovalTierLabel(rank: number): string {
  if (rank >= 18) return 'Organisation Admin';
  if (rank >= 12) return 'Executive Leadership (GM / VP / President / MD / CEO)';
  if (rank >= 7) return 'Department Head (Manager / AGM / DGM)';
  if (rank >= 3) return 'Mid-Tier Approver (Executive / Asst. Manager / Dy. Manager)';
  return 'Originator (Operator / Officer)';
}

export function buildApprovalChainForDesignation(
  department: string,
  designation: string
): Array<{ tier: string; roles: string[]; department: string }> {
  const rank = getDesignationRank(designation);
  const chain: Array<{ tier: string; roles: string[]; department: string }> = [];
  if (rank < 3) {
    chain.push({
      tier: 'Step 1 · Supervisory Review',
      roles: ['Executive', 'Sr. Executive', 'Asst. Manager', 'Dy. Manager'],
      department,
    });
  }
  if (rank < 7) {
    chain.push({
      tier: `Step ${chain.length + 1} · Dept Head Review`,
      roles: ['Manager', 'Sr. Manager', 'AGM', 'Sr. AGM', 'DGM'],
      department,
    });
  }
  if (rank < 12) {
    chain.push({
      tier: `Step ${chain.length + 1} · Plant / Executive Sign-off`,
      roles: ['GM', 'VP', 'Sr. VP', 'President', 'MD', 'CEO'],
      department,
    });
  }
  chain.push({
    tier: `Step ${chain.length + 1} · Final Governance`,
    roles: ['Organisation Admin / Super Admin'],
    department: 'Admin',
  });
  return chain;
}

export function mapDepartmentToPrimaryModules(department: string): ModuleKey[] {
  const d = department.toLowerCase();
  if (d.includes('finance') || d.includes('fi/co')) return ['fi', 'co', 'ps'];
  if (d.includes('warehouse') || d.includes('wm')) return ['wm', 'gate'];
  if (d.includes('purchase') || d.includes('mm')) return ['mm', 'wm'];
  if (d.includes('scm')) return ['mm', 'wm', 'sd', 'pp'];
  if (d.includes('production') || d.includes('pp')) return ['pp', 'wm', 'pm'];
  if (d.includes('packing')) return ['pp', 'wm', 'gate'];
  if (d.includes('planning')) return ['pp', 'mm', 'sd', 'wm'];
  if (d.includes('qa') || d.includes('qc') || d.includes('quality')) return ['qm', 'training', 'plm'];
  if (d.includes('engineering') || d.includes('pm')) return ['pm', 'ps'];
  if (d.includes('r&d') || d.includes('plm')) return ['plm', 'qm', 'pp'];
  if (d.includes('security') || d.includes('gate')) return ['gate'];
  if (d.includes('time office')) return ['hcm', 'payroll'];
  if (d.includes('hr') || d.includes('human')) return ['hcm', 'payroll', 'training'];
  if (d.includes('sales') || d.includes('marketing') || d.includes('sd')) return ['sd', 'wm'];
  if (d.includes('services')) return ['sd', 'industry_ops', 'ps'];
  if (d.includes('admin')) return ['admin', 'hcm', 'gate', 'training'];
  if (d.includes('operations')) return ['dashboard', 'e2e', 'pp', 'wm', 'mm', 'sd'];
  return ['dashboard'];
}

export function makeRoleMatrixKey(
  organisationId: string,
  department: string,
  designation: string
): string {
  return `${organisationId.trim().toUpperCase()}::${department.trim()}::${designation.trim()}`;
}

export function buildDefaultMatrixForDeptDesignation(
  department: string,
  designation: string,
  allModuleKeys: ModuleKey[]
): UserPrivilegeMatrix {
  const rank = getDesignationRank(designation);
  const primaries = new Set<ModuleKey>(mapDepartmentToPrimaryModules(department));
  const isSeniorApprover = rank >= 7; // Manager & above
  const isMidEditor = rank >= 3; // Executive & above
  const isOfficer = rank >= 1;
  const isExecLeader = rank >= 12; // GM & above

  const matrix = {} as UserPrivilegeMatrix;
  for (const key of allModuleKeys) {
    if (key === 'purge') {
      matrix[key] = { view: false, add: false, edit: false, delete: false, approve: false };
      continue;
    }
    if (key === 'my_rights') {
      matrix[key] = { view: true, add: false, edit: false, delete: false, approve: false };
      continue;
    }
    if (key === 'admin') {
      const canAudit = isExecLeader || department.toLowerCase() === 'admin' || department.toLowerCase() === 'qa';
      matrix[key] = {
        view: canAudit && rank >= 7,
        add: false,
        edit: false,
        delete: false,
        approve: false,
      };
      continue;
    }
    if (key === 'dashboard' || key === 'e2e') {
      matrix[key] = { view: true, add: false, edit: false, delete: false, approve: false };
      continue;
    }
    if (key === 'training') {
      const isQaOrHr =
        department.toLowerCase() === 'hr' ||
        department.toLowerCase() === 'qa' ||
        department.toLowerCase() === 'admin';
      matrix[key] = {
        view: true,
        add: isQaOrHr && isOfficer,
        edit: isQaOrHr && isMidEditor,
        delete: false,
        approve: isQaOrHr && isSeniorApprover,
      };
      continue;
    }
    const isPrimary = primaries.has(key);
    if (isExecLeader) {
      matrix[key] = {
        view: true,
        add: isPrimary || key === 'industry_ops',
        edit: isPrimary || key === 'industry_ops',
        delete: false,
        approve: true,
      };
    } else if (isPrimary) {
      matrix[key] = {
        view: true,
        add: true,
        edit: isMidEditor || isOfficer,
        delete: false,
        approve: isSeniorApprover,
      };
    } else {
      matrix[key] = {
        view: rank >= 5, // Asst. Manager+ gets cross-dept read visibility
        add: false,
        edit: false,
        delete: false,
        approve: false,
      };
    }
  }
  return matrix;
}

export function inferRoleTemplateFromDesignation(
  department: string,
  designation: string
): RoleTemplate {
  const rank = getDesignationRank(designation);
  const d = department.toLowerCase();
  if (rank >= 7) return 'DEPARTMENT_MANAGER';
  if (d.includes('qa') || d.includes('qc') || d.includes('quality')) return 'QA_QC_LEAD';
  if (d.includes('production') || d.includes('packing') || d.includes('planning')) return 'PRODUCTION_LEAD';
  if (d.includes('warehouse') || d.includes('scm')) return 'WAREHOUSE_OFFICER';
  if (d.includes('finance')) return 'FINANCE_CONTROLLER';
  if (d.includes('hr') || d.includes('time office')) return 'HR_PAYROLL_ADMIN';
  return 'STANDARD_OPERATOR';
}

/**
 * Exact Pharma API Potency & LOD Dispensing Formula:
 * Actual Qty = Standard Qty * (100 / Potency%) * (100 / (100 - LOD%))
 */
export function calculateAdjustedDispensingQty(
  standardQty: number,
  potencyPct: number,
  lodPct: number
): number {
  const std = Number(standardQty);
  const pot = Number(potencyPct);
  const lod = Number(lodPct);
  if (!Number.isFinite(std) || std <= 0) return 0;
  if (!Number.isFinite(pot) || pot <= 0 || pot > 120) return Number(std.toFixed(4));
  if (!Number.isFinite(lod) || lod < 0 || lod >= 99) return Number(std.toFixed(4));
  const actual = std * (100 / pot) * (100 / (100 - lod));
  return Number(actual.toFixed(4));
}

export function normalizePriv(p?: Partial<ModulePrivileges>): ModulePrivileges {
  return {
    view: Boolean(p?.view),
    add: Boolean(p?.add),
    edit: Boolean(p?.edit),
    delete: Boolean(p?.delete),
    approve: Boolean(p?.approve),
  };
}

export type OneClickIndustryPresetKey =
  | 'PHARMA'
  | 'MANUFACTURING'
  | 'TRADING_FMCG'
  | 'IT_SERVICES'
  | 'CONSTRUCTION'
  | 'LOGISTICS_COLD_CHAIN';

export interface OneClickIndustryPresetConfig {
  key: OneClickIndustryPresetKey;
  label: string;
  industryValue: string;
  description: string;
  specializedModuleTitle: string;
  specializedModuleMode:
    | 'PHARMA_STABILITY_PV'
    | 'MFG_PM_CALIBRATION'
    | 'CONSTRUCTION_BOQ_SITE'
    | 'LOGISTICS_FLEET_COLDCHAIN'
    | 'IT_SPRINT_SLA'
    | 'RETAIL_POS_DEALER';
  featureFlags: {
    showPotencyLodAr: boolean;
    showMfrBmr: boolean;
    showGmpTraining: boolean;
    showSkuBarcodes: boolean;
    showMultiWarehouse: boolean;
    showTimesheets: boolean;
    showJobWork: boolean;
    showColdChain: boolean;
    showPosSchemes: boolean;
    showSiteBoq: boolean;
  };
  moduleLabels: Partial<Record<ModuleKey, string>>;
  fieldLabels: Record<string, string>;
  hiddenFields: string[];
  enabledModules: ModuleKey[];
}

const BASE_MODULES: ModuleKey[] = [
  'dashboard',
  'e2e',
  'mm',
  'wm',
  'pp',
  'sd',
  'fi',
  'co',
  'qm',
  'pm',
  'plm',
  'ps',
  'gate',
  'hcm',
  'payroll',
  'training',
  'elog',
  'industry_ops',
  'my_rights',
  'admin',
];

export const ONE_CLICK_INDUSTRY_PRESETS: OneClickIndustryPresetConfig[] = [
  {
    key: 'PHARMA',
    label: 'Pharma / Lifesciences',
    industryValue: 'Pharmaceuticals & Healthcare',
    description: 'Enables Potency (%), LOD (%), AR No., Quarantine/QA Release, MFR/BMR, GMP Training & Stability/PV.',
    specializedModuleTitle: 'Stability Studies & Pharmacovigilance',
    specializedModuleMode: 'PHARMA_STABILITY_PV',
    featureFlags: {
      showPotencyLodAr: true,
      showMfrBmr: true,
      showGmpTraining: true,
      showSkuBarcodes: false,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: true,
      showPosSchemes: false,
      showSiteBoq: false,
    },
    moduleLabels: {
      pp: 'Production Planning (MFR / BMR / BPR)',
      qm: 'Quality Management (QC Lab / COA / QA)',
      training: 'GMP & SOP Training',
      industry_ops: 'Stability & Pharmacovigilance',
    },
    fieldLabels: {
      batchNumber: 'Batch No.',
      arNumber: 'AR No.',
      formulaLabel: 'Master Formula Record (MFR)',
      qcStatus: 'Quarantine / QA Status',
    },
    hiddenFields: ['posSchemeCode', 'sprintVelocity', 'boqItemCode'],
    enabledModules: [...BASE_MODULES],
  },
  {
    key: 'MANUFACTURING',
    label: 'General Manufacturing / Engineering',
    industryValue: 'Manufacturing & Industrial',
    description: 'Hides Potency/LOD/AR fields; emphasizes BOM, Job Work, Machine Maintenance & Shift Production.',
    specializedModuleTitle: 'PM & Calibration Logbook',
    specializedModuleMode: 'MFG_PM_CALIBRATION',
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: false,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: true,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: false,
    },
    moduleLabels: {
      pp: 'Shop Floor & Shift Production',
      qm: 'Inspection & Quality Check',
      training: 'Safety & Skill Training',
      industry_ops: 'Preventive Maint. & Calibration',
    },
    fieldLabels: {
      batchNumber: 'Lot / Heat No.',
      formulaLabel: 'Engineering BOM / Job Work',
      qcStatus: 'Inspection Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: [...BASE_MODULES],
  },
  {
    key: 'TRADING_FMCG',
    label: 'Trading / Retail / FMCG',
    industryValue: 'Trading, Wholesale & Distribution',
    description: 'Hides MFR/Potency/LOD; highlights SKU barcodes, Batch/Expiry, Multi-Warehouse Transfers & Store POS.',
    specializedModuleTitle: 'Store POS, Promotions & Dealer Portal',
    specializedModuleMode: 'RETAIL_POS_DEALER',
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: false,
      showPosSchemes: true,
      showSiteBoq: false,
    },
    moduleLabels: {
      wm: 'Multi-Warehouse & SKU Stock',
      sd: 'Distribution, Orders & Billing',
      training: 'Staff & Safety Training',
      industry_ops: 'Store POS & Dealer Schemes',
    },
    fieldLabels: {
      batchNumber: 'SKU / Batch Code',
      formulaLabel: 'Bundle / Kit Spec',
      qcStatus: 'Inward Check Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: BASE_MODULES.filter((m) => m !== 'plm'),
  },
  {
    key: 'IT_SERVICES',
    label: 'IT / Corporate Services',
    industryValue: 'Services, IT & Consulting',
    description: 'Hides shop-floor fields; highlights Project Milestones, Timesheets, Client SLA & Asset Allocation.',
    specializedModuleTitle: 'Projects, Sprints, SLA & Timesheets',
    specializedModuleMode: 'IT_SPRINT_SLA',
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: false,
      showMultiWarehouse: false,
      showTimesheets: true,
      showJobWork: false,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: false,
    },
    moduleLabels: {
      ps: 'Client Projects & Milestones',
      wm: 'IT Asset Allocation',
      sd: 'Client Billing & Contracts',
      training: 'LMS & Certification Tracking',
      industry_ops: 'Sprints, SLA & Timesheets',
    },
    fieldLabels: {
      batchNumber: 'Asset / License ID',
      formulaLabel: 'Scope / Engagement Spec',
      qcStatus: 'Acceptance Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode', 'sealNumber'],
    enabledModules: BASE_MODULES.filter((m) => m !== 'pp' && m !== 'plm' && m !== 'pm'),
  },
  {
    key: 'CONSTRUCTION',
    label: 'Construction / Engineering',
    industryValue: 'Construction, Real Estate & Infrastructure',
    description: 'Enables Site Progress, BOQ & Sub-Contractor Billing with material test certificates.',
    specializedModuleTitle: 'Site Progress, BOQ & Sub-Contractors',
    specializedModuleMode: 'CONSTRUCTION_BOQ_SITE',
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: false,
      showMultiWarehouse: true,
      showTimesheets: true,
      showJobWork: true,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: true,
    },
    moduleLabels: {
      ps: 'Site CapEx & WBS',
      industry_ops: 'Site Progress, BOQ & Billing',
      training: 'Site EHS & Safety Training',
    },
    fieldLabels: {
      batchNumber: 'Heat / Lot Ref',
      formulaLabel: 'BOQ / Mix Design',
      qcStatus: 'Cube / Lab Test Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: [...BASE_MODULES],
  },
  {
    key: 'LOGISTICS_COLD_CHAIN',
    label: 'Logistics / Cold Chain',
    industryValue: 'Logistics, Supply Chain & Warehousing',
    description: 'Enables Fleet Management, Route Tracking & Cold-Storage Temperature Logs.',
    specializedModuleTitle: 'Fleet, Routes & Cold-Storage Logs',
    specializedModuleMode: 'LOGISTICS_FLEET_COLDCHAIN',
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: true,
      showPosSchemes: false,
      showSiteBoq: false,
    },
    moduleLabels: {
      wm: 'Cold / Dry Warehouse & Bins',
      gate: 'Dock Gate Pass & E-Way Bill',
      industry_ops: 'Fleet, Routes & Temp Logs',
    },
    fieldLabels: {
      batchNumber: 'Pallet / Consignment ID',
      formulaLabel: 'Pallet Load Spec',
      qcStatus: 'Dock Integrity Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: BASE_MODULES.filter((m) => m !== 'plm'),
  },
];

export function getIndustryPresetForIndustry(industry?: string | null): OneClickIndustryPresetConfig {
  const lower = (industry || '').toLowerCase();
  if (lower.includes('pharma') || lower.includes('health') || lower.includes('chem')) {
    return ONE_CLICK_INDUSTRY_PRESETS[0];
  }
  if (lower.includes('construct') || lower.includes('real estate') || lower.includes('infra')) {
    return ONE_CLICK_INDUSTRY_PRESETS[4];
  }
  if (lower.includes('logistic') || lower.includes('cold') || lower.includes('warehous')) {
    return ONE_CLICK_INDUSTRY_PRESETS[5];
  }
  if (lower.includes('it') || lower.includes('consult') || lower.includes('service')) {
    return ONE_CLICK_INDUSTRY_PRESETS[3];
  }
  if (lower.includes('trading') || lower.includes('retail') || lower.includes('fmcg') || lower.includes('commerce')) {
    return ONE_CLICK_INDUSTRY_PRESETS[2];
  }
  return ONE_CLICK_INDUSTRY_PRESETS[1];
}

export function inferDefaultStoreType(
  materialType: 'RM' | 'PM' | 'FG',
  qcStatus?: string,
  rackZone?: string
):
  | 'RM_STORE'
  | 'PM_STORE'
  | 'QUARANTINE'
  | 'APPROVED_STORE'
  | 'REJECTED_STORE'
  | 'FG_STORE'
  | 'ENG_SPARES'
  | 'COLD_STORAGE'
  | 'SOLVENT_HAZ' {
  const z = (rackZone || '').toLowerCase();
  if (z.includes('cold') || z.includes('2-8')) return 'COLD_STORAGE';
  if (z.includes('solvent') || z.includes('haz') || z.includes('flam')) return 'SOLVENT_HAZ';
  if (z.includes('eng') || z.includes('spare')) return 'ENG_SPARES';
  if (qcStatus === 'REJECTED' || qcStatus === 'BLOCKED') return 'REJECTED_STORE';
  if (qcStatus === 'QUALITY_HOLD' || z.includes('quarantine')) return 'QUARANTINE';
  if (materialType === 'FG') return 'FG_STORE';
  if (materialType === 'PM') return 'PM_STORE';
  return 'APPROVED_STORE';
}

export function buildDefaultBmrSteps(theoreticalYield: number, lineCleared = false, lineClearanceBy = ''): BmrStep[] {
  return [
    {
      stepNo: 1,
      key: 'line_clearance',
      title: 'Line Clearance & Equipment Hygiene Check',
      stage: 'LINE_CLEARANCE' as const,
      requiredParameterLabel: 'Room / Line Temp (°C) & dP (Pa)',
      expectedRange: '20–25°C, dP 10–25 Pa',
      enteredValue: lineCleared ? '22.0°C / 16 Pa (Clean)' : undefined,
      operatorBy: lineCleared ? lineClearanceBy || 'Operator' : undefined,
      operatorAt: lineCleared ? new Date().toISOString() : undefined,
      supervisorBy: lineCleared ? lineClearanceBy || 'QA Officer' : undefined,
      supervisorAt: lineCleared ? new Date().toISOString() : undefined,
      status: (lineCleared ? 'COMPLETED' : 'PENDING') as 'PENDING' | 'COMPLETED',
    },
    {
      stepNo: 2,
      key: 'dispensing_check',
      title: 'Dispensing Verification & Balance Check',
      stage: 'DISPENSING' as const,
      requiredParameterLabel: 'Dispensed Gross Weight & Balance ID',
      expectedRange: '100% matched to Issue Slip',
      status: 'PENDING' as const,
    },
    {
      stepNo: 3,
      key: 'sifting_blending',
      title: 'Sifting, Granulation & Blending',
      stage: 'PROCESSING' as const,
      requiredParameterLabel: 'Blending RPM & Duration (min)',
      expectedRange: '12–18 RPM, 20–30 min',
      status: 'PENDING' as const,
    },
    {
      stepNo: 4,
      key: 'ipc_checks',
      title: 'Compression / Filling In-Process Checks (IPC)',
      stage: 'IPC' as const,
      requiredParameterLabel: 'Avg Weight (mg) / Hardness / DT',
      expectedRange: '±5% target weight',
      status: 'PENDING' as const,
    },
    {
      stepNo: 5,
      key: 'yield_reconciliation',
      title: 'Yield Reconciliation & Loss Justification',
      stage: 'YIELD' as const,
      requiredParameterLabel: 'Actual Yield Qty & Yield %',
      expectedRange: `Target ${theoreticalYield} (95–102%)`,
      status: 'PENDING' as const,
    },
    {
      stepNo: 6,
      key: 'qa_final_release',
      title: 'QA Batch Review & Electronic Release Sign-Off',
      stage: 'QA_RELEASE' as const,
      requiredParameterLabel: 'QA Disposition Note',
      expectedRange: 'PASS / Release to FG Hold',
      status: 'PENDING' as const,
    },
  ];
}

export function buildDefaultQualificationStages(eq: {
  ursStatus?: 'PASSED' | 'PENDING';
  dqStatus: 'PASSED' | 'PENDING';
  fatStatus?: 'PASSED' | 'PENDING';
  satStatus?: 'PASSED' | 'PENDING';
  iqStatus: 'PASSED' | 'PENDING';
  oqStatus: 'PASSED' | 'PENDING';
  pqStatus: 'PASSED' | 'PENDING';
  equipmentCode: string;
}): QualificationStageRecord[] {
  const map: Record<string, 'PASSED' | 'PENDING'> = {
    URS: eq.ursStatus ?? (eq.dqStatus === 'PASSED' ? 'PASSED' : 'PENDING'),
    DQ: eq.dqStatus,
    FAT: eq.fatStatus ?? (eq.iqStatus === 'PASSED' ? 'PASSED' : 'PENDING'),
    SAT: eq.satStatus ?? (eq.iqStatus === 'PASSED' ? 'PASSED' : 'PENDING'),
    IQ: eq.iqStatus,
    OQ: eq.oqStatus,
    PQ: eq.pqStatus,
  };
  return (['URS', 'DQ', 'FAT', 'SAT', 'IQ', 'OQ', 'PQ'] as const).map((stage) => ({
    stage,
    status: map[stage] as 'PENDING' | 'PASSED' | 'FAILED',
    protocolNo: `${stage}-${eq.equipmentCode}-001`,
    executionDate: map[stage] === 'PASSED' ? '2026-06-15' : undefined,
    executedBy: map[stage] === 'PASSED' ? 'Validation Eng.' : undefined,
    qaApprovedBy: map[stage] === 'PASSED' ? 'QA Head' : undefined,
    qaApprovedAt: map[stage] === 'PASSED' ? '2026-06-16T10:00:00.000Z' : undefined,
  }));
}

export function computeNextDueDate(
  fromDate: string,
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'
): string {
  const base = new Date(fromDate || Date.now());
  if (Number.isNaN(base.getTime())) return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const days =
    frequency === 'DAILY' ? 1
    : frequency === 'WEEKLY' ? 7
    : frequency === 'MONTHLY' ? 30
    : frequency === 'QUARTERLY' ? 90
    : 365;
  return new Date(base.getTime() + days * 86400000).toISOString().slice(0, 10);
}

