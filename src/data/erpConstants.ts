import { CORPORATE_DEPARTMENTS } from '../utils/erpGovernance.ts';
import { ENTERPRISE_SUITE_MODULES, isSuiteModuleKey } from '../config/enterpriseSuite.config.ts';
import type {
  ModuleKey,
  ModulePrivileges,
  RoleTemplate,
  UserPrivilegeMatrix,
} from '../types/erp.ts';

export const ALL_MODULES: Array<{ key: ModuleKey; label: string; group: string }> = [
  { key: 'dashboard', label: 'Executive Cockpit', group: 'Analytics & E2E' },
  { key: 'e2e', label: 'E2E P2P / O2C Tracker', group: 'Analytics & E2E' },
  { key: 'mm', label: 'Procurement & Materials Management', group: 'Core Logistics' },
  { key: 'wm', label: 'Warehouse Management / Advanced Warehouse Management (Warehouse)', group: 'Core Logistics' },
  { key: 'pp', label: 'Production Planning & BMR', group: 'Core Logistics' },
  { key: 'sd', label: 'Sales & Distribution', group: 'Core Logistics' },
  { key: 'fi', label: 'Finance & Accounting (GST)', group: 'Finance & Controlling' },
  { key: 'co', label: 'Cost Management', group: 'Finance & Controlling' },
  { key: 'qm', label: 'Quality Management (QC Lab & QA)', group: 'Quality, Plant & R&D' },
  { key: 'viva_proe', label: 'VIVA-ProE | Drug Testing & Toxicology Lab', group: 'Quality, Plant & R&D' },
  { key: 'pm', label: 'Plant Maintenance & Calibration', group: 'Quality, Plant & R&D' },
  { key: 'plm', label: 'Product Lifecycle Management', group: 'Quality, Plant & R&D' },
  { key: 'ps', label: 'Project Management (CapEx)', group: 'Quality, Plant & R&D' },
  { key: 'gate', label: 'Security & Gate Control', group: 'Site & People' },
  { key: 'hcm', label: 'Human Capital Management', group: 'Site & People' },
  { key: 'payroll', label: 'SAP Payroll Engine', group: 'Site & People' },
  { key: 'training', label: 'GMP / SOP Training', group: 'Site & People' },
  { key: 'elog', label: 'Electronic Logbook (eLog)', group: 'Quality, Plant & R&D' },
  { key: 'industry_ops', label: 'Industry-Specific Ops', group: 'Quality, Plant & R&D' },
  { key: 'my_rights', label: 'My Access & Permissions', group: 'Governance' },
  { key: 'admin', label: 'Admin RBAC & Audit Trail', group: 'Governance' },
  { key: 'purge', label: 'System Purge Console (Root)', group: 'Governance' },
  { key: 'root_control', label: 'Module 12 – Super-Super Admin', group: 'Governance' },
  ...ENTERPRISE_SUITE_MODULES.map((m) => ({
    key: m.key as ModuleKey,
    label: m.label,
    group: m.category,
  })),
];

export const DEPARTMENTS: string[] = [...CORPORATE_DEPARTMENTS];

function makePriv(
  view: boolean,
  add: boolean,
  edit: boolean,
  del: boolean,
  approve: boolean,
  print?: boolean
): ModulePrivileges {
  return { view, add, edit, delete: del, print: typeof print === 'boolean' ? print : view, approve };
}

export function buildPrivilegesForRole(role: RoleTemplate): UserPrivilegeMatrix {
  // Lifetime Data Retention: standard roles NEVER receive delete=true.
  const noDeleteFull = (): ModulePrivileges => makePriv(true, true, true, false, true);
  const viewOnly = (): ModulePrivileges => makePriv(true, false, false, false, false);
  const editNoApprove = (): ModulePrivileges => makePriv(true, true, true, false, false);
  const denied = (): ModulePrivileges => makePriv(false, false, false, false, false);

  const matrix = {} as UserPrivilegeMatrix;
  for (const mod of ALL_MODULES) {
    if (mod.key === 'my_rights') {
      matrix[mod.key] = viewOnly();
      continue;
    }
    if (mod.key === 'purge' || mod.key === 'root_control') {
      matrix[mod.key] =
        role === 'SUPER_SUPER_DEVELOPER'
          ? makePriv(true, true, true, true, true)
          : denied();
      continue;
    }

    if (role === 'SUPER_SUPER_DEVELOPER') {
      matrix[mod.key] = makePriv(true, true, true, true, true);
    } else if (role === 'SUPER_ADMIN') {
      matrix[mod.key] = noDeleteFull();
    } else if (role === 'GUEST_VIEWER') {
      matrix[mod.key] = mod.key === 'admin' ? denied() : viewOnly();
    } else if (role === 'DEPARTMENT_MANAGER') {
      // Zero Cross-User Visibility: Department Heads cannot view Admin user directory
      matrix[mod.key] =
        mod.key === 'admin'
          ? denied()
          : mod.key === 'suite_pam360' || mod.key === 'suite_ams'
            ? viewOnly()
            : makePriv(true, true, true, false, true);
    } else if (role === 'AUDITOR_QA') {
      // Auditor / QA Lead: Read-only audit trail + operational logs, QA approve sign-off, zero user-directory edit/add/delete
      matrix[mod.key] =
        mod.key === 'qm' || mod.key === 'viva_proe' || mod.key === 'elog' || mod.key === 'suite_trackwise' || mod.key === 'suite_edms'
          ? makePriv(true, false, false, false, true)
          : mod.key === 'admin' ||
              mod.key === 'dashboard' ||
              mod.key === 'e2e' ||
              mod.key === 'mm' ||
              mod.key === 'wm' ||
              mod.key === 'pp' ||
              mod.key === 'sd' ||
              mod.key === 'fi' ||
              mod.key === 'co' ||
              mod.key === 'pm' ||
              mod.key === 'plm' ||
              mod.key === 'ps' ||
              mod.key === 'gate' ||
              isSuiteModuleKey(mod.key)
            ? viewOnly()
            : denied();
    } else if (role === 'QA_QC_LEAD') {
      matrix[mod.key] =
        mod.key === 'admin'
          ? denied()
          : mod.key === 'qm' ||
              mod.key === 'plm' ||
              mod.key === 'elog' ||
              mod.key === 'suite_lims' ||
              mod.key === 'suite_trackwise' ||
              mod.key === 'suite_edms' ||
              mod.key === 'suite_komrisk' ||
              mod.key === 'suite_isafe' ||
              mod.key === 'suite_rfxcel' ||
              mod.key === 'suite_eleaflet' ||
              mod.key === 'suite_eroom'
            ? noDeleteFull()
            : viewOnly();
    } else if (role === 'PRODUCTION_LEAD') {
      matrix[mod.key] =
        mod.key === 'admin'
          ? denied()
          : mod.key === 'pp' ||
              mod.key === 'wm' ||
              mod.key === 'elog' ||
              mod.key === 'suite_project_tracker' ||
              mod.key === 'suite_isafe' ||
              mod.key === 'suite_vconnect'
            ? noDeleteFull()
            : viewOnly();
    } else if (role === 'WAREHOUSE_OFFICER') {
      matrix[mod.key] =
        mod.key === 'admin'
          ? denied()
          : mod.key === 'wm' ||
              mod.key === 'gate' ||
              mod.key === 'elog' ||
              mod.key === 'suite_rfxcel' ||
              mod.key === 'suite_export_freight' ||
              mod.key === 'suite_drive'
            ? editNoApprove()
            : viewOnly();
    } else if (role === 'FINANCE_CONTROLLER') {
      matrix[mod.key] =
        mod.key === 'admin'
          ? denied()
          : mod.key === 'fi' ||
              mod.key === 'co' ||
              mod.key === 'ps' ||
              mod.key === 'suite_bi' ||
              mod.key === 'suite_pms' ||
              mod.key === 'suite_master_sheet' ||
              mod.key === 'suite_export_freight'
            ? noDeleteFull()
            : viewOnly();
    } else if (role === 'HR_PAYROLL_ADMIN') {
      matrix[mod.key] =
        mod.key === 'admin'
          ? denied()
          : mod.key === 'hcm' ||
              mod.key === 'payroll' ||
              mod.key === 'suite_attendance' ||
              mod.key === 'suite_my_setu' ||
              mod.key === 'suite_elearning' ||
              mod.key === 'suite_goal_mgmt'
            ? noDeleteFull()
            : mod.key === 'fi'
              ? makePriv(true, true, false, false, false)
              : viewOnly();
    } else {
      // STANDARD_OPERATOR
      matrix[mod.key] =
        mod.key === 'admin' ||
        mod.key === 'suite_pam360' ||
        mod.key === 'suite_ams' ||
        mod.key === 'suite_ad_audit'
          ? denied()
          : mod.key === 'wm' ||
              mod.key === 'pp' ||
              mod.key === 'gate' ||
              mod.key === 'hcm' ||
              mod.key === 'elog' ||
              mod.key === 'suite_attendance' ||
              mod.key === 'suite_my_setu' ||
              mod.key === 'suite_isafe' ||
              mod.key === 'suite_vconnect' ||
              mod.key === 'suite_email' ||
              mod.key === 'suite_gpt'
            ? makePriv(true, true, false, false, false)
            : viewOnly();
    }
  }
  return matrix;
}
