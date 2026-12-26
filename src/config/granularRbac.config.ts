import type { ErpUser, ModuleKey } from '../types/erp.ts';
import { SUITE_MODULE_KEYS } from './enterpriseSuite.config.ts';

export type GranularAction = 'view' | 'add' | 'edit' | 'delete' | 'print' | 'approve';

export const GRANULAR_ACTIONS: GranularAction[] = [
  'view',
  'add',
  'edit',
  'delete',
  'print',
  'approve',
];

export const GRANULAR_ACTION_LABELS: Record<GranularAction, string> = {
  view: 'View',
  add: 'Add',
  edit: 'Edit',
  delete: 'Delete',
  print: 'Print',
  approve: 'Approve',
};

export type GranularActionFlags = Partial<Record<GranularAction, boolean>>;
export type GranularPrivilegeOverrides = Record<string, GranularActionFlags>;

export interface GranularPermissionQuery {
  module: ModuleKey;
  stage?: string;
  transaction?: string;
  option?: string;
}

export interface GranularNode {
  key: string;
  level: 1 | 2 | 3 | 4;
  label: string;
  module: ModuleKey;
  stage?: string;
  transaction?: string;
  option?: string;
  description?: string;
  children?: GranularNode[];
}

export function buildGranularKey(query: GranularPermissionQuery): string {
  const parts: string[] = [query.module];
  if (query.stage) parts.push(query.stage);
  if (query.stage && query.transaction) parts.push(query.transaction);
  if (query.stage && query.transaction && query.option) parts.push(query.option);
  return parts.join(':');
}

function makeOption(
  module: ModuleKey,
  stage: string,
  transaction: string,
  option: string,
  label: string,
  description?: string
): GranularNode {
  return {
    key: buildGranularKey({ module, stage, transaction, option }),
    level: 4,
    label,
    module,
    stage,
    transaction,
    option,
    description,
  };
}

function makeTx(
  module: ModuleKey,
  stage: string,
  transaction: string,
  label: string,
  options: GranularNode[]
): GranularNode {
  return {
    key: buildGranularKey({ module, stage, transaction }),
    level: 3,
    label,
    module,
    stage,
    transaction,
    children: options,
  };
}

function makeStage(
  module: ModuleKey,
  stage: string,
  label: string,
  transactions: GranularNode[]
): GranularNode {
  return {
    key: buildGranularKey({ module, stage }),
    level: 2,
    label,
    module,
    stage,
    children: transactions,
  };
}

/**
 * 4-Level Granular Privilege Taxonomy:
 * Level 1 (Module) -> Level 2 (Stage) -> Level 3 (Transaction) -> Level 4 (Option / Field Action)
 */
export const GRANULAR_PRIVILEGE_TREE: GranularNode[] = [
  {
    key: 'mm',
    level: 1,
    label: 'Procurement (MM)',
    module: 'mm',
    children: [
      makeStage('mm', 'draft', 'Draft & Requisition', [
        makeTx('mm', 'draft', 'pr', 'Purchase Requisition (PR)', [
          makeOption('mm', 'draft', 'pr', 'export_excel', 'Export Excel'),
          makeOption('mm', 'draft', 'pr', 'view_costing', 'View Financial Costing'),
          makeOption('mm', 'draft', 'pr', 'cancel_approved', 'Cancel Approved Record'),
        ]),
        makeTx('mm', 'draft', 'rfq', 'RFQ / Vendor Quotation', [
          makeOption('mm', 'draft', 'rfq', 'view_costing', 'View Vendor Rate Comparison'),
          makeOption('mm', 'draft', 'rfq', 'export_excel', 'Export Excel'),
        ]),
      ]),
      makeStage('mm', 'review', 'Under Review & Ordering', [
        makeTx('mm', 'review', 'po', 'Purchase Order (PO)', [
          makeOption('mm', 'review', 'po', 'print_po_pdf', 'Print PO PDF'),
          makeOption('mm', 'review', 'po', 'view_costing', 'View Financial Costing'),
          makeOption('mm', 'review', 'po', 'cancel_approved', 'Cancel Approved Record'),
        ]),
      ]),
    ],
  },
  {
    key: 'wm',
    level: 1,
    label: 'Inventory & Warehouse (WM)',
    module: 'wm',
    children: [
      makeStage('wm', 'receiving', 'Receiving & Quarantine', [
        makeTx('wm', 'receiving', 'grn', 'Goods Receipt Note (GRN)', [
          makeOption('wm', 'receiving', 'grn', 'print_label', 'Print Thermal / ZPL Label'),
          makeOption('wm', 'receiving', 'grn', 'override_tolerance', 'Override Tolerance'),
          makeOption('wm', 'receiving', 'grn', 'view_costing', 'View Valuation Costing'),
        ]),
      ]),
      makeStage('wm', 'dispensing', 'Dispensing & Material Issue', [
        makeTx('wm', 'dispensing', 'material_issue', 'Material Issue / Dispensing', [
          makeOption('wm', 'dispensing', 'material_issue', 'override_tolerance', 'Override Balance Tolerance'),
          makeOption('wm', 'dispensing', 'material_issue', 'print_slip', 'Print Dispensing Slip'),
          makeOption('wm', 'dispensing', 'material_issue', 'export_excel', 'Export Excel'),
        ]),
        makeTx('wm', 'dispensing', 'stock_transfer', 'Store / Location Transfer', [
          makeOption('wm', 'dispensing', 'stock_transfer', 'print_label', 'Print Bin Transfer Label'),
        ]),
      ]),
    ],
  },
  {
    key: 'pp',
    level: 1,
    label: 'Manufacturing & eBMR (PP)',
    module: 'pp',
    children: [
      makeStage('pp', 'execution', 'Batch Execution & eBMR', [
        makeTx('pp', 'execution', 'ebmr', 'Electronic Batch Record (eBMR)', [
          makeOption('pp', 'execution', 'ebmr', 'override_tolerance', 'Override Yield / Potency Tolerance'),
          makeOption('pp', 'execution', 'ebmr', 'print_bmr', 'Print eBMR / BPR PDF'),
          makeOption('pp', 'execution', 'ebmr', 'cancel_approved', 'Cancel Approved Batch'),
        ]),
      ]),
      makeStage('pp', 'qa_release', 'Line Clearance & Release', [
        makeTx('pp', 'qa_release', 'batch_release', 'Batch Release Decision', [
          makeOption('pp', 'qa_release', 'batch_release', 'print_release_cert', 'Print Release Certificate'),
        ]),
      ]),
    ],
  },
  {
    key: 'qm',
    level: 1,
    label: 'QC / LIMS & QA / QMS (QM)',
    module: 'qm',
    children: [
      makeStage('qm', 'qc_sampling', 'QC Sampling & Lab Testing', [
        makeTx('qm', 'qc_sampling', 'qc_lot', 'QC Analytical Lot & A.R. No.', [
          makeOption('qm', 'qc_sampling', 'qc_lot', 'override_tolerance', 'Override Spec Tolerance'),
          makeOption('qm', 'qc_sampling', 'qc_lot', 'export_excel', 'Export Lab Sheet Excel'),
        ]),
        makeTx('qm', 'qc_sampling', 'coa', 'CoA Generation', [
          makeOption('qm', 'qc_sampling', 'coa', 'print_coa', 'Print / Download CoA PDF'),
        ]),
      ]),
      makeStage('qm', 'qa_release', 'QA Release, CAPA & Change Control', [
        makeTx('qm', 'qa_release', 'deviation_capa', 'Deviation & CAPA Workflow', [
          makeOption('qm', 'qa_release', 'deviation_capa', 'cancel_approved', 'Reopen / Cancel Closed CAPA'),
          makeOption('qm', 'qa_release', 'deviation_capa', 'export_excel', 'Export QMS Log Excel'),
        ]),
        makeTx('qm', 'qa_release', 'change_control', 'Change Control (CCF)', [
          makeOption('qm', 'qa_release', 'change_control', 'print_ccf', 'Print Change Control PDF'),
        ]),
      ]),
    ],
  },
  {
    key: 'fi',
    level: 1,
    label: 'Finance & Tally Accounting (FI)',
    module: 'fi',
    children: [
      makeStage('fi', 'settlement', 'Invoices, GL & Settlement', [
        makeTx('fi', 'settlement', 'gl_voucher', 'General Ledger Voucher', [
          makeOption('fi', 'settlement', 'gl_voucher', 'view_costing', 'View Margin / Cost Breakdown'),
          makeOption('fi', 'settlement', 'gl_voucher', 'export_excel', 'Export Tally / Excel'),
        ]),
        makeTx('fi', 'settlement', 'ap_ar', 'AP / AR Invoice Settlement', [
          makeOption('fi', 'settlement', 'ap_ar', 'print_voucher', 'Print Payment Voucher'),
          makeOption('fi', 'settlement', 'ap_ar', 'cancel_approved', 'Cancel Posted Voucher'),
        ]),
      ]),
    ],
  },
  {
    key: 'sd',
    level: 1,
    label: 'Sales, Dispatch & E-Way Bill (SD)',
    module: 'sd',
    children: [
      makeStage('sd', 'dispatch', 'Final Dispatch & Billing', [
        makeTx('sd', 'dispatch', 'sales_order', 'Sales Order & Dispatch', [
          makeOption('sd', 'dispatch', 'sales_order', 'view_costing', 'View Financial Costing'),
          makeOption('sd', 'dispatch', 'sales_order', 'print_invoice', 'Print Tax Invoice PDF'),
        ]),
        makeTx('sd', 'dispatch', 'eway_bill', 'E-Way Bill & Challan', [
          makeOption('sd', 'dispatch', 'eway_bill', 'print_eway', 'Print E-Way Bill'),
          makeOption('sd', 'dispatch', 'eway_bill', 'cancel_approved', 'Cancel E-Way Bill'),
        ]),
      ]),
    ],
  },
  {
    key: 'gate',
    level: 1,
    label: 'Security Gate Pass & Weighbridge',
    module: 'gate',
    children: [
      makeStage('gate', 'gate_ops', 'Inward / Outward Gate Control', [
        makeTx('gate', 'gate_ops', 'gate_pass', 'Material Gate Pass', [
          makeOption('gate', 'gate_ops', 'gate_pass', 'print_gate_pass', 'Print Gate Pass Slip'),
          makeOption('gate', 'gate_ops', 'gate_pass', 'override_tolerance', 'Override Weighbridge Tolerance'),
        ]),
      ]),
    ],
  },
  {
    key: 'hcm',
    level: 1,
    label: 'HRMS & Organization (HCM)',
    module: 'hcm',
    children: [
      makeStage('hcm', 'employee_ops', 'Employee Lifecycle & Leave', [
        makeTx('hcm', 'employee_ops', 'leave_request', 'Leave & Attendance Request', [
          makeOption('hcm', 'employee_ops', 'leave_request', 'export_excel', 'Export Attendance Excel'),
        ]),
        makeTx('hcm', 'employee_ops', 'hr_letter', 'HR Letters & Separation', [
          makeOption('hcm', 'employee_ops', 'hr_letter', 'print_letter', 'Print HR Letter PDF'),
        ]),
      ]),
    ],
  },
  {
    key: 'payroll',
    level: 1,
    label: 'Payroll & CTC Settlement',
    module: 'payroll',
    children: [
      makeStage('payroll', 'settlement', 'Salary Processing & Payslips', [
        makeTx('payroll', 'settlement', 'salary_run', 'Salary Run', [
          makeOption('payroll', 'settlement', 'salary_run', 'view_costing', 'View CTC / Salary Costing'),
          makeOption('payroll', 'settlement', 'salary_run', 'export_excel', 'Export Bank Advice Excel'),
          makeOption('payroll', 'settlement', 'salary_run', 'print_payslip', 'Print Payslip PDF'),
        ]),
      ]),
    ],
  },
  {
    key: 'training',
    level: 1,
    label: 'LMS & SOP Training',
    module: 'training',
    children: [
      makeStage('training', 'qualification', 'SOP Reading & Quiz Qualification', [
        makeTx('training', 'qualification', 'sop_quiz', 'SOP Quiz & Certificate', [
          makeOption('training', 'qualification', 'sop_quiz', 'print_cert', 'Print Training Certificate'),
          makeOption('training', 'qualification', 'sop_quiz', 'export_excel', 'Export Matrix Excel'),
        ]),
      ]),
    ],
  },
  {
    key: 'admin',
    level: 1,
    label: 'EDMS, RBAC & Audit Admin',
    module: 'admin',
    children: [
      makeStage('admin', 'governance', 'Security, Audit & Label Templates', [
        makeTx('admin', 'governance', 'audit_trail', '21 CFR Part 11 Audit Trail', [
          makeOption('admin', 'governance', 'audit_trail', 'export_excel', 'Export Audit Trail'),
          makeOption('admin', 'governance', 'audit_trail', 'print_audit', 'Print Audit Report'),
        ]),
        makeTx('admin', 'governance', 'label_designer', 'ZPL / Thermal Label Templates', [
          makeOption('admin', 'governance', 'label_designer', 'print_test_label', 'Print Test Label'),
        ]),
      ]),
    ],
  },
  {
    key: 'suite_edms',
    level: 1,
    label: 'EDMS (Controlled Docs)',
    module: 'suite_edms',
    children: [
      makeStage('suite_edms', 'lifecycle', 'SOP / STP Lifecycle', [
        makeTx('suite_edms', 'lifecycle', 'sop_control', 'Controlled Document', [
          makeOption('suite_edms', 'lifecycle', 'sop_control', 'print_watermarked', 'Print Controlled Copy'),
          makeOption('suite_edms', 'lifecycle', 'sop_control', 'e_sign_approve', 'Electronic Signature Release'),
        ]),
      ]),
    ],
  },
  {
    key: 'suite_pam360',
    level: 1,
    label: 'PAM360 (Password Vault)',
    module: 'suite_pam360',
    children: [
      makeStage('suite_pam360', 'vault', 'Credential Check-Out', [
        makeTx('suite_pam360', 'vault', 'secret_checkout', 'Time-Bound Check-Out', [
          makeOption('suite_pam360', 'vault', 'secret_checkout', 'approve_checkout', 'Approve Check-Out'),
        ]),
      ]),
    ],
  },
  {
    key: 'suite_master_sheet',
    level: 1,
    label: 'Master Sheet',
    module: 'suite_master_sheet',
    children: [
      makeStage('suite_master_sheet', 'grid', 'Consolidated Master Data', [
        makeTx('suite_master_sheet', 'grid', 'export', 'Excel / CSV Export', [
          makeOption('suite_master_sheet', 'grid', 'export', 'export_excel', 'Export Master Excel'),
        ]),
      ]),
    ],
  },
  {
    key: 'suite_trackwise',
    level: 1,
    label: 'Track Wise (QMS)',
    module: 'suite_trackwise',
    children: [
      makeStage('suite_trackwise', 'qms', 'Deviation / CAPA / Change Control', [
        makeTx('suite_trackwise', 'qms', 'capa', 'CAPA Sign-Off', [
          makeOption('suite_trackwise', 'qms', 'capa', 'qa_close', 'QA Closure Approval'),
        ]),
      ]),
    ],
  },
];

const VALID_MODULE_KEYS = new Set<string>([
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
  'purge',
  ...SUITE_MODULE_KEYS,
]);

export function sanitizeGranularOverrides(
  input: unknown,
  allowAdminDelete = false
): GranularPrivilegeOverrides {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const result: GranularPrivilegeOverrides = {};
  for (const [rawKey, rawFlags] of Object.entries(input as Record<string, unknown>)) {
    const key = rawKey.trim().toLowerCase();
    if (!key || key.length > 140) continue;
    const segments = key.split(':');
    if (segments.length < 1 || segments.length > 4) continue;
    if (!segments.every((seg) => /^[a-z0-9_]+$/.test(seg))) continue;
    const moduleKey = segments[0];
    if (!VALID_MODULE_KEYS.has(moduleKey) || moduleKey === 'purge') continue;
    if (!rawFlags || typeof rawFlags !== 'object' || Array.isArray(rawFlags)) continue;

    const cleanFlags: GranularActionFlags = {};
    for (const action of GRANULAR_ACTIONS) {
      const val = (rawFlags as Record<string, unknown>)[action];
      if (typeof val !== 'boolean') continue;
      if (action === 'delete' && moduleKey === 'admin' && !allowAdminDelete) {
        cleanFlags.delete = false;
      } else {
        cleanFlags[action] = val;
      }
    }
    if (Object.keys(cleanFlags).length > 0) {
      result[key] = cleanFlags;
    }
  }
  return result;
}

export interface GranularResolutionResult {
  allowed: boolean;
  source: 'super_super_admin' | 'retention_lock' | 'override_l4' | 'override_l3' | 'override_l2' | 'override_l1' | 'module_matrix' | 'module_print_default' | 'view_blocked' | 'guest_lock' | 'inactive';
  matchedKey?: string;
}

/**
 * Resolves effective permission with strict 4-level inheritance and child overrides:
 * Module (L1) -> Stage (L2) -> Transaction (L3) -> Option (L4).
 * Explicit child overrides take precedence over parent flags; legacy missing `print`
 * defaults cleanly to `view` so existing deployments never lose print buttons unexpectedly.
 */
export function resolveGranularPermission(
  user: ErpUser | null | undefined,
  query: GranularPermissionQuery,
  action: GranularAction
): GranularResolutionResult {
  if (!user || user.status !== 'ACTIVE') {
    return { allowed: false, source: 'inactive' };
  }
  if (
    user.isSuperDeveloper ||
    user.roleTemplate === 'SUPER_SUPER_DEVELOPER' ||
    user.roleLevelId === 'L13_SUPER_SUPER_ADMIN'
  ) {
    return { allowed: true, source: 'super_super_admin' };
  }

  // Lifetime Data Retention hard locks
  if (query.module === 'purge') {
    return { allowed: false, source: 'retention_lock' };
  }
  if (action === 'delete' && query.module === 'admin') {
    return { allowed: false, source: 'retention_lock' };
  }
  if ((user.isGuest || user.roleTemplate === 'GUEST_VIEWER') && (query.module === 'admin' || action === 'delete')) {
    return { allowed: false, source: 'guest_lock' };
  }

  const overrides = user.granularPrivileges ?? {};
  const candidateKeys: Array<{ key: string; source: GranularResolutionResult['source'] }> = [];
  if (query.stage && query.transaction && query.option) {
    candidateKeys.push({
      key: buildGranularKey({ module: query.module, stage: query.stage, transaction: query.transaction, option: query.option }),
      source: 'override_l4',
    });
  }
  if (query.stage && query.transaction) {
    candidateKeys.push({
      key: buildGranularKey({ module: query.module, stage: query.stage, transaction: query.transaction }),
      source: 'override_l3',
    });
  }
  if (query.stage) {
    candidateKeys.push({
      key: buildGranularKey({ module: query.module, stage: query.stage }),
      source: 'override_l2',
    });
  }
  candidateKeys.push({
    key: buildGranularKey({ module: query.module }),
    source: 'override_l1',
  });

  // Explicit node-level override wins (most specific first)
  for (const candidate of candidateKeys) {
    const flag = overrides[candidate.key]?.[action];
    if (typeof flag === 'boolean') {
      return { allowed: flag, source: candidate.source, matchedKey: candidate.key };
    }
  }

  // Check if View was explicitly denied at the same or parent level when checking another action
  if (action !== 'view') {
    for (const candidate of candidateKeys) {
      const viewFlag = overrides[candidate.key]?.view;
      if (viewFlag === false) {
        return { allowed: false, source: 'view_blocked', matchedKey: candidate.key };
      }
      if (viewFlag === true) {
        break;
      }
    }
  }

  // Fall back to base Module Privilege Matrix
  const modEntry = user.privileges?.[query.module];
  if (user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN') {
    if (action === 'delete') {
      return { allowed: Boolean(modEntry?.delete), source: 'module_matrix', matchedKey: query.module };
    }
    if (action === 'print' && typeof modEntry?.print === 'boolean') {
      return { allowed: modEntry.print, source: 'module_matrix', matchedKey: query.module };
    }
    return { allowed: true, source: 'module_matrix', matchedKey: query.module };
  }

  if (query.module === 'my_rights') {
    return { allowed: action === 'view' || action === 'print', source: 'module_matrix', matchedKey: 'my_rights' };
  }
  if (query.module === 'admin') {
    if (user.roleTemplate === 'AUDITOR_QA' && (action === 'view' || action === 'print')) {
      const canViewAdmin = Boolean(modEntry?.view);
      const printVal = typeof modEntry?.print === 'boolean' ? modEntry.print : canViewAdmin;
      return {
        allowed: action === 'view' ? canViewAdmin : printVal,
        source: 'module_matrix',
        matchedKey: 'admin',
      };
    }
    return { allowed: false, source: 'module_matrix', matchedKey: 'admin' };
  }

  if (action === 'print') {
    if (typeof modEntry?.print === 'boolean') {
      return { allowed: modEntry.print, source: 'module_matrix', matchedKey: query.module };
    }
    // Backward compatibility: legacy stored matrices without `print` inherit from `view`
    return { allowed: Boolean(modEntry?.view), source: 'module_print_default', matchedKey: query.module };
  }

  return {
    allowed: Boolean(modEntry?.[action]),
    source: 'module_matrix',
    matchedKey: query.module,
  };
}
