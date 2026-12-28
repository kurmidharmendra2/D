// rbac.config.ts
// Centralized Role-Based Access Control (RBAC) & Approval Hierarchy Configuration

import type { ActionPrivilege, ErpUser, ModuleKey } from '../types/erp.ts';

export type PermissionAction = 'V' | 'A' | 'E' | 'D' | 'AP';

export type RoleLevelId =
  | 'L1_OPERATOR'
  | 'L2_OFFICER'
  | 'L3_SR_OFFICER'
  | 'L4_EXECUTIVE'
  | 'L5_ASST_MANAGER'
  | 'L6_MANAGER'
  | 'L7_AGM'
  | 'L8_SR_AGM'
  | 'L9_DGM'
  | 'L10_VP'
  | 'L11_PRESIDENT'
  | 'L12_MD_CEO'
  | 'L13_SUPER_SUPER_ADMIN';

export type ModuleId =
  | 'FINANCE_TALLY'
  | 'PURCHASE_SCM'
  | 'WAREHOUSE_GRN'
  | 'SECURITY_WEIGHBRIDGE'
  | 'PRODUCTION_BMR'
  | 'LIMS_QC'
  | 'QMS_QA'
  | 'ENGINEERING_CALIBRATION'
  | 'SALES_BILLING'
  | 'RND_FORMULATION'
  | 'HRMS_EXIT'
  | 'PAYROLL_CTC'
  | 'LMS_TRAINING'
  | 'EDMS_DOCS'
  | 'ORG_ADMIN'
  | 'PLATFORM_SYSTEM';

export interface RoleDefinition {
  id: RoleLevelId;
  tier: number;
  title: string;
  aliases: string[];
  approvalCapUSD: number | null; // null = Unlimited
  isSuperSuperAdmin?: boolean;
  isOrgAdminEligible?: boolean;
}

export interface ModulePrivilegeRule {
  moduleId: ModuleId;
  label: string;
  owningDepartments: string[];
  permissionsByTier: Record<RoleLevelId, PermissionAction[]>;
  makerCheckerRequired: boolean;
  selfOnlyBelowTier?: number; // Restricts lower tiers to own records (e.g., Payslips/Profile)
}

export interface ApprovalWorkflowChain {
  workflowId: string;
  name: string;
  moduleId: ModuleId;
  makerTiers: RoleLevelId[];
  checkerTiers: RoleLevelId[];
  technicalReviewerTiers?: RoleLevelId[];
  finalApproverTiers: RoleLevelId[];
  enforceSegregationOfDuties: boolean;
  requiresCfrPart11Signature: boolean;
  financialCapChecked?: boolean;
}

/** Approximate FX factor for converting INR document totals into USD cap checks. */
export const USD_PER_INR_APPROX = 1 / 84;

export const ROLE_HIERARCHY: Record<RoleLevelId, RoleDefinition> = {
  L1_OPERATOR: {
    id: 'L1_OPERATOR',
    tier: 1,
    title: 'Operator / Technician / Clerk',
    aliases: ['operator', 'technician', 'clerk', 'helper', 'security guard', 'weighbridge operator', 'packer'],
    approvalCapUSD: 0,
  },
  L2_OFFICER: {
    id: 'L2_OFFICER',
    tier: 2,
    title: 'Officer / Chemist / Analyst',
    aliases: ['officer', 'chemist', 'analyst', 'junior analyst', 'store officer', 'guest viewer', 'viewer'],
    approvalCapUSD: 0,
  },
  L3_SR_OFFICER: {
    id: 'L3_SR_OFFICER',
    tier: 3,
    title: 'Senior Officer / Sr. Analyst',
    aliases: ['sr officer', 'senior officer', 'sr analyst', 'senior analyst', 'qa/qc analyst', 'qc analyst', 'qa officer'],
    approvalCapUSD: 1000,
  },
  L4_EXECUTIVE: {
    id: 'L4_EXECUTIVE',
    tier: 4,
    title: 'Executive / Engineer',
    aliases: ['executive', 'engineer', 'shift executive', 'purchase executive', 'sales executive', 'hr executive'],
    approvalCapUSD: 2500,
  },
  L5_ASST_MANAGER: {
    id: 'L5_ASST_MANAGER',
    tier: 5,
    title: 'Assistant Manager / Supervisor',
    aliases: ['assistant manager', 'asst manager', 'supervisor', 'shift supervisor', 'deputy manager', 'team lead'],
    approvalCapUSD: 10000,
  },
  L6_MANAGER: {
    id: 'L6_MANAGER',
    tier: 6,
    title: 'Department Manager / HOD',
    aliases: ['manager', 'department manager', 'hod', 'head of department', 'plant manager', 'qa manager', 'qc manager', 'auditor'],
    approvalCapUSD: 50000,
  },
  L7_AGM: {
    id: 'L7_AGM',
    tier: 7,
    title: 'Assistant General Manager (AGM)',
    aliases: ['agm', 'assistant general manager'],
    approvalCapUSD: 100000,
  },
  L8_SR_AGM: {
    id: 'L8_SR_AGM',
    tier: 8,
    title: 'Senior AGM',
    aliases: ['sr agm', 'senior agm', 'senior assistant general manager'],
    approvalCapUSD: 200000,
  },
  L9_DGM: {
    id: 'L9_DGM',
    tier: 9,
    title: 'Deputy General Manager (DGM)',
    aliases: ['dgm', 'deputy general manager', 'gm', 'general manager'],
    approvalCapUSD: 500000,
  },
  L10_VP: {
    id: 'L10_VP',
    tier: 10,
    title: 'Vice President (VP)',
    aliases: ['vp', 'vice president', 'svp', 'senior vice president', 'avp'],
    approvalCapUSD: 1500000,
    isOrgAdminEligible: true,
  },
  L11_PRESIDENT: {
    id: 'L11_PRESIDENT',
    tier: 11,
    title: 'President / COO / CFO',
    aliases: ['president', 'coo', 'cfo', 'chief operating officer', 'chief financial officer', 'director'],
    approvalCapUSD: 5000000,
    isOrgAdminEligible: true,
  },
  L12_MD_CEO: {
    id: 'L12_MD_CEO',
    tier: 12,
    title: 'MD / CEO / Org Super Admin',
    aliases: ['md', 'ceo', 'managing director', 'chief executive officer', 'super admin', 'org admin', 'organisation admin'],
    approvalCapUSD: null,
    isOrgAdminEligible: true,
  },
  L13_SUPER_SUPER_ADMIN: {
    id: 'L13_SUPER_SUPER_ADMIN',
    tier: 13,
    title: 'Root Platform Developer (Super-Super Admin)',
    aliases: ['super super admin', 'super-super admin', 'super_super_developer', 'root developer', 'platform admin'],
    approvalCapUSD: null,
    isSuperSuperAdmin: true,
    isOrgAdminEligible: true,
  },
};

export const MODULE_PRIVILEGE_MATRIX: Record<ModuleId, ModulePrivilegeRule> = {
  FINANCE_TALLY: {
    moduleId: 'FINANCE_TALLY',
    label: 'Finance, Accounting & Treasury',
    owningDepartments: ['Finance', 'Accounts', 'Treasury', 'Management'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: [],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'A', 'E', 'AP'],
      L9_DGM: ['V', 'A', 'E', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  PURCHASE_SCM: {
    moduleId: 'PURCHASE_SCM',
    label: 'Procurement & Supply Chain',
    owningDepartments: ['Purchase', 'Procurement', 'SCM', 'Supply Chain', 'Materials'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'A', 'E', 'AP'],
      L9_DGM: ['V', 'A', 'E', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  WAREHOUSE_GRN: {
    moduleId: 'WAREHOUSE_GRN',
    label: 'Warehouse, GRN & Dispensing',
    owningDepartments: ['Warehouse', 'Stores', 'Inventory', 'Logistics'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V', 'A'],
      L2_OFFICER: ['V', 'A', 'E'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'A', 'E', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  SECURITY_WEIGHBRIDGE: {
    moduleId: 'SECURITY_WEIGHBRIDGE',
    label: 'Security Gate & Weighbridge',
    owningDepartments: ['Security', 'Admin', 'Stores', 'Logistics'],
    makerCheckerRequired: false,
    permissionsByTier: {
      L1_OPERATOR: ['V', 'A'],
      L2_OFFICER: ['V', 'A', 'E'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V'],
      L10_VP: ['V'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  PRODUCTION_BMR: {
    moduleId: 'PRODUCTION_BMR',
    label: 'Production, eBMR & eLog',
    owningDepartments: ['Production', 'Manufacturing', 'Operations', 'Packing'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V', 'A'],
      L2_OFFICER: ['V', 'A', 'E'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'A', 'E', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  LIMS_QC: {
    moduleId: 'LIMS_QC',
    label: 'LIMS & Quality Control (QC)',
    owningDepartments: ['QC', 'Quality Control', 'Laboratory', 'Analytical'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V', 'A', 'E'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  QMS_QA: {
    moduleId: 'QMS_QA',
    label: 'QMS, Quality Assurance & Batch Release',
    owningDepartments: ['QA', 'Quality Assurance', 'Regulatory', 'Compliance'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'A', 'E', 'AP'],
      L9_DGM: ['V', 'A', 'E', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  ENGINEERING_CALIBRATION: {
    moduleId: 'ENGINEERING_CALIBRATION',
    label: 'Engineering, Maintenance & Calibration',
    owningDepartments: ['Engineering', 'Maintenance', 'Utilities', 'Instrumentation'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V', 'A'],
      L2_OFFICER: ['V', 'A', 'E'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  SALES_BILLING: {
    moduleId: 'SALES_BILLING',
    label: 'Sales, Dispatch & Billing',
    owningDepartments: ['Sales', 'Marketing', 'Commercial', 'Dispatch'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'A', 'E', 'AP'],
      L9_DGM: ['V', 'A', 'E', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  RND_FORMULATION: {
    moduleId: 'RND_FORMULATION',
    label: 'R&D, PLM & Formulation',
    owningDepartments: ['R&D', 'F&D', 'Formulation', 'PLM', 'Technical'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: [],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  HRMS_EXIT: {
    moduleId: 'HRMS_EXIT',
    label: 'HRMS, Attendance & Exit Clearance',
    owningDepartments: ['HR', 'Human Resources', 'HRMS', 'Admin'],
    makerCheckerRequired: true,
    selfOnlyBelowTier: 3,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  PAYROLL_CTC: {
    moduleId: 'PAYROLL_CTC',
    label: 'Payroll, CTC & Compensation',
    owningDepartments: ['HR', 'Payroll', 'Finance', 'Accounts'],
    makerCheckerRequired: true,
    selfOnlyBelowTier: 3,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V'],
      L3_SR_OFFICER: ['V', 'A'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  LMS_TRAINING: {
    moduleId: 'LMS_TRAINING',
    label: 'LMS & Competency Training',
    owningDepartments: ['HR', 'QA', 'Training', 'L&D'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V', 'A'],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V'],
      L10_VP: ['V'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  EDMS_DOCS: {
    moduleId: 'EDMS_DOCS',
    label: 'EDMS & Controlled SOPs',
    owningDepartments: ['QA', 'Quality Assurance', 'Regulatory', 'Document Control'],
    makerCheckerRequired: true,
    permissionsByTier: {
      L1_OPERATOR: ['V'],
      L2_OFFICER: ['V', 'A'],
      L3_SR_OFFICER: ['V', 'A', 'E'],
      L4_EXECUTIVE: ['V', 'A', 'E'],
      L5_ASST_MANAGER: ['V', 'A', 'E', 'AP'],
      L6_MANAGER: ['V', 'A', 'E', 'AP'],
      L7_AGM: ['V', 'A', 'E', 'AP'],
      L8_SR_AGM: ['V', 'AP'],
      L9_DGM: ['V', 'AP'],
      L10_VP: ['V', 'AP'],
      L11_PRESIDENT: ['V'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  ORG_ADMIN: {
    moduleId: 'ORG_ADMIN',
    label: 'Organisation Administration & RBAC',
    owningDepartments: ['Admin', 'IT', 'Management'],
    makerCheckerRequired: false,
    permissionsByTier: {
      L1_OPERATOR: [],
      L2_OFFICER: [],
      L3_SR_OFFICER: [],
      L4_EXECUTIVE: [],
      L5_ASST_MANAGER: [],
      L6_MANAGER: ['V'],
      L7_AGM: ['V'],
      L8_SR_AGM: ['V'],
      L9_DGM: ['V'],
      L10_VP: ['V', 'A', 'E'],
      L11_PRESIDENT: ['V', 'A', 'E', 'AP'],
      L12_MD_CEO: ['V', 'A', 'E', 'AP'],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
  PLATFORM_SYSTEM: {
    moduleId: 'PLATFORM_SYSTEM',
    label: 'Platform System & Root Purge Console',
    owningDepartments: ['Platform', 'Root'],
    makerCheckerRequired: false,
    permissionsByTier: {
      L1_OPERATOR: [],
      L2_OFFICER: [],
      L3_SR_OFFICER: [],
      L4_EXECUTIVE: [],
      L5_ASST_MANAGER: [],
      L6_MANAGER: [],
      L7_AGM: [],
      L8_SR_AGM: [],
      L9_DGM: [],
      L10_VP: [],
      L11_PRESIDENT: [],
      L12_MD_CEO: [],
      L13_SUPER_SUPER_ADMIN: ['V', 'A', 'E', 'D', 'AP'],
    },
  },
};

export const APPROVAL_WORKFLOW_CHAINS: ApprovalWorkflowChain[] = [
  {
    workflowId: 'WF_PO_PR',
    name: 'Purchase Requisition & Purchase Order Approval',
    moduleId: 'PURCHASE_SCM',
    makerTiers: ['L2_OFFICER', 'L3_SR_OFFICER', 'L4_EXECUTIVE'],
    checkerTiers: ['L5_ASST_MANAGER', 'L6_MANAGER'],
    finalApproverTiers: ['L6_MANAGER', 'L7_AGM', 'L8_SR_AGM', 'L9_DGM', 'L10_VP', 'L11_PRESIDENT', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: false,
    financialCapChecked: true,
  },
  {
    workflowId: 'WF_FINANCE_AP',
    name: 'Accounts Payable Invoice & Payment Release',
    moduleId: 'FINANCE_TALLY',
    makerTiers: ['L2_OFFICER', 'L3_SR_OFFICER', 'L4_EXECUTIVE'],
    checkerTiers: ['L5_ASST_MANAGER', 'L6_MANAGER'],
    finalApproverTiers: ['L6_MANAGER', 'L7_AGM', 'L8_SR_AGM', 'L9_DGM', 'L10_VP', 'L11_PRESIDENT', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: false,
    financialCapChecked: true,
  },
  {
    workflowId: 'WF_WAREHOUSE_DISPENSING',
    name: 'GRN Posting & BOM-Driven Dispensing Confirmation',
    moduleId: 'WAREHOUSE_GRN',
    makerTiers: ['L1_OPERATOR', 'L2_OFFICER', 'L3_SR_OFFICER'],
    checkerTiers: ['L4_EXECUTIVE', 'L5_ASST_MANAGER'],
    finalApproverTiers: ['L5_ASST_MANAGER', 'L6_MANAGER', 'L7_AGM', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: true,
  },
  {
    workflowId: 'WF_PRODUCTION_ELOG',
    name: 'Electronic Logbook (eLog) & eBMR Sign-Off',
    moduleId: 'PRODUCTION_BMR',
    makerTiers: ['L1_OPERATOR', 'L2_OFFICER', 'L3_SR_OFFICER'],
    checkerTiers: ['L4_EXECUTIVE', 'L5_ASST_MANAGER', 'L6_MANAGER'],
    technicalReviewerTiers: ['L5_ASST_MANAGER', 'L6_MANAGER'],
    finalApproverTiers: ['L6_MANAGER', 'L7_AGM', 'L8_SR_AGM', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: true,
  },
  {
    workflowId: 'WF_QC_LIMS_RELEASE',
    name: 'QC Testing & CoA / Batch Disposition',
    moduleId: 'LIMS_QC',
    makerTiers: ['L2_OFFICER', 'L3_SR_OFFICER'],
    checkerTiers: ['L4_EXECUTIVE', 'L5_ASST_MANAGER'],
    finalApproverTiers: ['L6_MANAGER', 'L7_AGM', 'L8_SR_AGM', 'L9_DGM', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: true,
  },
  {
    workflowId: 'WF_EDMS_SOP',
    name: 'Controlled SOP Multi-Stage Approval',
    moduleId: 'EDMS_DOCS',
    makerTiers: ['L2_OFFICER', 'L3_SR_OFFICER', 'L4_EXECUTIVE'],
    checkerTiers: ['L5_ASST_MANAGER', 'L6_MANAGER'],
    technicalReviewerTiers: ['L6_MANAGER', 'L7_AGM'],
    finalApproverTiers: ['L6_MANAGER', 'L7_AGM', 'L8_SR_AGM', 'L9_DGM', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: true,
  },
  {
    workflowId: 'WF_PAYROLL_RUN',
    name: 'Payroll Processing & Disbursement Release',
    moduleId: 'PAYROLL_CTC',
    makerTiers: ['L3_SR_OFFICER', 'L4_EXECUTIVE', 'L5_ASST_MANAGER'],
    checkerTiers: ['L6_MANAGER'],
    finalApproverTiers: ['L6_MANAGER', 'L7_AGM', 'L10_VP', 'L11_PRESIDENT', 'L12_MD_CEO'],
    enforceSegregationOfDuties: true,
    requiresCfrPart11Signature: true,
    financialCapChecked: true,
  },
];

export function mapModuleKeyToRbacId(moduleKey: ModuleKey): ModuleId | null {
  switch (moduleKey) {
    case 'fi':
    case 'co':
      return 'FINANCE_TALLY';
    case 'mm':
      return 'PURCHASE_SCM';
    case 'wm':
      return 'WAREHOUSE_GRN';
    case 'gate':
      return 'SECURITY_WEIGHBRIDGE';
    case 'pp':
    case 'elog':
    case 'ps':
      return 'PRODUCTION_BMR';
    case 'qm':
    case 'viva_proe':
      return 'LIMS_QC';
    case 'pm':
    case 'industry_ops':
      return 'ENGINEERING_CALIBRATION';
    case 'sd':
      return 'SALES_BILLING';
    case 'plm':
      return 'RND_FORMULATION';
    case 'hcm':
      return 'HRMS_EXIT';
    case 'payroll':
      return 'PAYROLL_CTC';
    case 'training':
      return 'LMS_TRAINING';
    case 'admin':
      return 'ORG_ADMIN';
    case 'purge':
      return 'PLATFORM_SYSTEM';
    case 'dashboard':
    case 'e2e':
    case 'my_rights':
      return null;
    case 'suite_ams':
    case 'suite_pam360':
    case 'suite_ad_audit':
    case 'suite_manage_engine':
    case 'suite_citrix':
    case 'suite_screen_share':
      return 'ORG_ADMIN';
    case 'suite_dms':
    case 'suite_edms':
    case 'suite_drive':
    case 'suite_file_ago':
    case 'suite_eroom':
    case 'suite_eleaflet':
    case 'suite_email':
    case 'suite_email_archive':
    case 'suite_vconnect':
      return 'EDMS_DOCS';
    case 'suite_lims':
      return 'LIMS_QC';
    case 'suite_trackwise':
    case 'suite_komrisk':
    case 'suite_isafe':
    case 'suite_rfxcel':
      return 'QMS_QA';
    case 'suite_project_tracker':
    case 'suite_pms':
    case 'suite_master_sheet':
      return 'PRODUCTION_BMR';
    case 'suite_export_freight':
      return 'SALES_BILLING';
    case 'suite_attendance':
    case 'suite_my_setu':
    case 'suite_goal_mgmt':
      return 'HRMS_EXIT';
    case 'suite_elearning':
      return 'LMS_TRAINING';
    case 'suite_bi':
    case 'suite_insight':
    case 'suite_gpt':
    case 'suite_faq':
      return null;
    default:
      return null;
  }
}

export function mapActionToPermission(action: ActionPrivilege): PermissionAction {
  switch (action) {
    case 'view':
      return 'V';
    case 'add':
      return 'A';
    case 'edit':
      return 'E';
    case 'delete':
      return 'D';
    case 'approve':
      return 'AP';
  }
}

export function resolveRoleLevel(
  user?: Pick<ErpUser, 'roleTemplate' | 'roleTitle' | 'isSuperAdmin' | 'isSuperDeveloper' | 'isGuest' | 'roleLevelId'> | null
): RoleLevelId {
  if (!user) return 'L1_OPERATOR';
  if (!user.isGuest && user.isSuperDeveloper && user.roleTemplate === 'SUPER_SUPER_DEVELOPER') {
    return 'L13_SUPER_SUPER_ADMIN';
  }
  if (!user.isGuest && (user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN')) {
    return 'L12_MD_CEO';
  }
  if (
    user.roleLevelId &&
    ROLE_HIERARCHY[user.roleLevelId] &&
    user.roleLevelId !== 'L13_SUPER_SUPER_ADMIN' &&
    user.roleLevelId !== 'L12_MD_CEO'
  ) {
    return user.roleLevelId;
  }

  const normalizedTitle = String(user.roleTitle || '').trim().toLowerCase();
  if (normalizedTitle) {
    const orderedLevels = Object.values(ROLE_HIERARCHY).sort((a, b) => b.tier - a.tier);
    for (const def of orderedLevels) {
      if (def.id === 'L13_SUPER_SUPER_ADMIN' || def.id === 'L12_MD_CEO') continue;
      if (def.aliases.some((alias) => normalizedTitle.includes(alias))) {
        return def.id;
      }
    }
  }

  switch (user.roleTemplate) {
    case 'SUPER_SUPER_DEVELOPER':
      return !user.isGuest && user.isSuperDeveloper ? 'L13_SUPER_SUPER_ADMIN' : 'L1_OPERATOR';
    case 'SUPER_ADMIN':
      return user.isGuest ? 'L2_OFFICER' : 'L12_MD_CEO';
    case 'FINANCE_CONTROLLER':
      return 'L7_AGM';
    case 'DEPARTMENT_MANAGER':
    case 'AUDITOR_QA':
    case 'HR_PAYROLL_ADMIN':
      return 'L6_MANAGER';
    case 'QA_QC_LEAD':
    case 'PRODUCTION_LEAD':
      return 'L5_ASST_MANAGER';
    case 'WAREHOUSE_OFFICER':
    case 'GUEST_VIEWER':
      return 'L2_OFFICER';
    case 'STANDARD_OPERATOR':
    default:
      return 'L1_OPERATOR';
  }
}

export function getRoleDefinition(
  userOrLevel?: RoleLevelId | Pick<ErpUser, 'roleTemplate' | 'roleTitle' | 'isSuperAdmin' | 'isSuperDeveloper' | 'isGuest' | 'roleLevelId'> | null
): RoleDefinition {
  if (typeof userOrLevel === 'string' && ROLE_HIERARCHY[userOrLevel]) {
    return ROLE_HIERARCHY[userOrLevel];
  }
  return ROLE_HIERARCHY[resolveRoleLevel(typeof userOrLevel === 'object' ? userOrLevel : null)];
}

export function hasRbacPermission(
  user: ErpUser | null | undefined,
  moduleIdOrKey: ModuleId | ModuleKey,
  action: PermissionAction | ActionPrivilege,
  options?: {
    targetOwnerUserId?: string;
    enforceDepartmentOwnership?: boolean;
  }
): boolean {
  if (!user || user.status !== 'ACTIVE') return false;
  const levelId = resolveRoleLevel(user);
  const roleDef = ROLE_HIERARCHY[levelId];
  if (roleDef.isSuperSuperAdmin) return true;

  const moduleId = (MODULE_PRIVILEGE_MATRIX[moduleIdOrKey as ModuleId]
    ? (moduleIdOrKey as ModuleId)
    : mapModuleKeyToRbacId(moduleIdOrKey as ModuleKey));

  const perm: PermissionAction = ['V', 'A', 'E', 'D', 'AP'].includes(action)
    ? (action as PermissionAction)
    : mapActionToPermission(action as ActionPrivilege);

  if (!moduleId) {
    return perm === 'V';
  }

  const rule = MODULE_PRIVILEGE_MATRIX[moduleId];
  if (!rule) return false;
  if (moduleId === 'PLATFORM_SYSTEM') return false;

  if (
    rule.selfOnlyBelowTier &&
    roleDef.tier < rule.selfOnlyBelowTier &&
    options?.targetOwnerUserId &&
    options.targetOwnerUserId !== user.id
  ) {
    return false;
  }

  if (
    options?.enforceDepartmentOwnership &&
    roleDef.tier < 10 &&
    rule.owningDepartments.length > 0 &&
    user.department
  ) {
    const dept = user.department.trim().toLowerCase();
    const matchesDept = rule.owningDepartments.some((d) => dept.includes(d.toLowerCase()) || d.toLowerCase().includes(dept));
    if (!matchesDept && perm !== 'V') return false;
  }

  const tierPerms = rule.permissionsByTier[levelId] ?? [];
  return tierPerms.includes(perm);
}

export function checkApprovalCapUSD(
  user: ErpUser,
  amountUSD: number
): {
  allowed: boolean;
  capUSD: number | null;
  amountUSD: number;
  roleLevelId: RoleLevelId;
  roleTitle: string;
} {
  const roleDef = getRoleDefinition(user);
  if (roleDef.approvalCapUSD === null) {
    return {
      allowed: true,
      capUSD: null,
      amountUSD,
      roleLevelId: roleDef.id,
      roleTitle: roleDef.title,
    };
  }
  return {
    allowed: amountUSD <= roleDef.approvalCapUSD,
    capUSD: roleDef.approvalCapUSD,
    amountUSD,
    roleLevelId: roleDef.id,
    roleTitle: roleDef.title,
  };
}

export function assertMakerCheckerSeparation(
  actor: ErpUser,
  makerUserIds: Array<string | undefined | null>
): { conflict: boolean; matchedMakerId?: string; isOverrideEligible: boolean } {
  const matched = makerUserIds.find((id) => Boolean(id) && id === actor.id);
  const roleDef = getRoleDefinition(actor);
  const isOverrideEligible = Boolean(
    !actor.isGuest && (roleDef.isSuperSuperAdmin || actor.isSuperAdmin || actor.roleTemplate === 'SUPER_ADMIN')
  );
  return {
    conflict: Boolean(matched),
    matchedMakerId: matched ?? undefined,
    isOverrideEligible,
  };
}

export function buildCfrPart11AuditMeta(
  actor: ErpUser,
  options?: {
    cfrPart11Meaning?: string;
    makerUserId?: string;
    checkerUserId?: string;
    timestampUtc?: string;
  }
): {
  roleLevelId: RoleLevelId;
  roleTier: number;
  cfrPart11Meaning?: string;
  makerUserId?: string;
  checkerUserId?: string;
  serverTimestampUtc: string;
} {
  const roleDef = getRoleDefinition(actor);
  return {
    roleLevelId: roleDef.id,
    roleTier: roleDef.tier,
    ...(options?.cfrPart11Meaning ? { cfrPart11Meaning: options.cfrPart11Meaning } : {}),
    ...(options?.makerUserId ? { makerUserId: options.makerUserId } : {}),
    ...(options?.checkerUserId ? { checkerUserId: options.checkerUserId } : {}),
    serverTimestampUtc: options?.timestampUtc || new Date().toISOString(),
  };
}
