import type { ModuleKey } from '../types/erp.ts';

export type RootControlSectionId =
  | 'global_settings'
  | 'module_builder'
  | 'master_builder'
  | 'layout_builder'
  | 'form_builder'
  | 'workflow_builder'
  | 'role_builder'
  | 'database_admin'
  | 'integrations'
  | 'dashboard_builder'
  | 'report_builder'
  | 'notifications'
  | 'security_centre'
  | 'backup_recovery'
  | 'system_health'
  | 'audit_history'
  | 'guest_demo_approvals'
  | 'pricing_management';

export const ROOT_CONTROL_SECTIONS: Array<{
  id: RootControlSectionId;
  index: number;
  label: string;
  shortLabel: string;
  description: string;
  requiresReauth?: boolean;
}> = [
  { id: 'global_settings', index: 1, label: 'Global System Configuration', shortLabel: 'Global Config', description: 'Company, plants, FY, currency, language, branding, login & templates.' },
  { id: 'module_builder', index: 2, label: 'Module Builder', shortLabel: 'Modules', description: 'Add, rename, reorder, categorize, enable/disable, merge/split & dependencies.', requiresReauth: true },
  { id: 'master_builder', index: 3, label: 'Master Builder', shortLabel: 'Masters', description: 'Create/edit/restore masters, custom fields, validation, dropdowns & numbering.', requiresReauth: true },
  { id: 'layout_builder', index: 4, label: 'Layout Builder', shortLabel: 'Layout UI', description: 'Drag-and-drop dashboard/sidebar/header/footer, theme, font & live preview.' },
  { id: 'form_builder', index: 5, label: 'Form Builder', shortLabel: 'Forms', description: 'Build forms with 10 field types, rules, visibility, defaults & templates.' },
  { id: 'workflow_builder', index: 6, label: 'Workflow Builder', shortLabel: 'Workflows', description: 'Multi-level approval chains, limits, escalation, delegation & E-Sign rules.', requiresReauth: true },
  { id: 'role_builder', index: 7, label: 'Role & Permission Builder', shortLabel: 'Roles & RBAC', description: '7-tier authority hierarchy, custom roles, data scopes & user controls.', requiresReauth: true },
  { id: 'database_admin', index: 8, label: 'Database Administration', shortLabel: 'Database', description: 'Table stats, validated schema migrations, backup & rollback controls.', requiresReauth: true },
  { id: 'integrations', index: 9, label: 'API & Integration Manager', shortLabel: 'Integrations', description: 'Configure, probe, connect & audit all platform & third-party connectors.' },
  { id: 'dashboard_builder', index: 10, label: 'Dashboard Builder', shortLabel: 'Dashboards', description: 'Create custom dashboards, KPI formulas & chart widget layouts.' },
  { id: 'report_builder', index: 11, label: 'Report Builder', shortLabel: 'Reports', description: 'Custom analytical reports, filters, schedules & export formats.' },
  { id: 'notifications', index: 12, label: 'Notification Manager', shortLabel: 'Notifications', description: 'Alert channels, SLA reminders, escalation templates & quiet hours.' },
  { id: 'security_centre', index: 13, label: 'Security Centre', shortLabel: 'Security', description: 'MFA policy, session TTL, lockouts, audit integrity & Root protection.' },
  { id: 'backup_recovery', index: 14, label: 'Backup & Recovery', shortLabel: 'Backups', description: 'Create verified configuration backups & restore snapshots safely.', requiresReauth: true },
  { id: 'system_health', index: 15, label: 'System Health', shortLabel: 'Health', description: 'Live diagnostics, data integrity checks & atomic store status.' },
  { id: 'audit_history', index: 16, label: 'Audit & Change History', shortLabel: 'Change History', description: 'Versioned config snapshots, before/after JSON diff & one-click rollback.', requiresReauth: true },
  { id: 'guest_demo_approvals', index: 17, label: 'Guest Demo Approvals', shortLabel: 'Guest Demo', description: 'Review visitor applications and issue, reject, or revoke approved Guest Demo access codes.' },
  { id: 'pricing_management', index: 18, label: 'Pricing & Subscription Management', shortLabel: 'Pricing & Plans', description: 'Manage pricing plans, billing cycles, module add-ons, coupons, GST/tax policies, org overrides, subscriptions & billing history.' },
];

export interface AdminHierarchyTier {
  rank: number;
  id:
    | 'SUPER_SUPER_ADMIN'
    | 'SUPER_ADMIN'
    | 'SYSTEM_ADMIN'
    | 'MODULE_ADMIN'
    | 'DEPARTMENT_ADMIN'
    | 'APPROVER'
    | 'USER';
  title: string;
  scope: string;
  canModifyHigher: false;
  protectedFromSubordinates: boolean;
  defaultRoleTemplate: string;
}

export const ADMIN_AUTHORITY_HIERARCHY: AdminHierarchyTier[] = [
  {
    rank: 1,
    id: 'SUPER_SUPER_ADMIN',
    title: 'SUPER-SUPER ADMIN',
    scope: 'Highest system-owner root authority across all tenants, modules, masters, UI, DB & security.',
    canModifyHigher: false,
    protectedFromSubordinates: true,
    defaultRoleTemplate: 'SUPER_SUPER_DEVELOPER',
  },
  {
    rank: 2,
    id: 'SUPER_ADMIN',
    title: 'SUPER ADMIN',
    scope: 'Delegated enterprise administration within assigned Organisation_ID (no Root modification/purge).',
    canModifyHigher: false,
    protectedFromSubordinates: false,
    defaultRoleTemplate: 'SUPER_ADMIN',
  },
  {
    rank: 3,
    id: 'SYSTEM_ADMIN',
    title: 'SYSTEM ADMIN',
    scope: 'Technical configuration, integration health, backups, sessions & IT tickets.',
    canModifyHigher: false,
    protectedFromSubordinates: false,
    defaultRoleTemplate: 'SYSTEM_ADMIN',
  },
  {
    rank: 4,
    id: 'MODULE_ADMIN',
    title: 'MODULE ADMIN',
    scope: 'Configuration & approvals strictly within assigned ERP modules.',
    canModifyHigher: false,
    protectedFromSubordinates: false,
    defaultRoleTemplate: 'MODULE_ADMIN',
  },
  {
    rank: 5,
    id: 'DEPARTMENT_ADMIN',
    title: 'DEPARTMENT ADMIN',
    scope: 'Department team approvals, password-reset stage-1 review & SOP compliance.',
    canModifyHigher: false,
    protectedFromSubordinates: false,
    defaultRoleTemplate: 'DEPARTMENT_MANAGER',
  },
  {
    rank: 6,
    id: 'APPROVER',
    title: 'APPROVER',
    scope: 'Transaction approval with Maker-Checker separation & password E-Sign verification.',
    canModifyHigher: false,
    protectedFromSubordinates: false,
    defaultRoleTemplate: 'QA_QC_LEAD',
  },
  {
    rank: 7,
    id: 'USER',
    title: 'USER',
    scope: 'Assigned operational access scoped strictly by Privilege Matrix & department.',
    canModifyHigher: false,
    protectedFromSubordinates: false,
    defaultRoleTemplate: 'STANDARD_OPERATOR',
  },
];

export interface RootModuleConfig {
  id: string;
  key: string;
  label: string;
  category: string;
  order: number;
  enabled: boolean;
  isCustom?: boolean;
  parentKey?: string;
  submodules?: string[];
  dependencies?: string[];
  mergedFrom?: string[];
  description?: string;
  deleted?: boolean;
  updatedAt?: string;
}

export type RootFieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'dropdown'
  | 'checkbox'
  | 'radio'
  | 'file'
  | 'qr_barcode'
  | 'signature'
  | 'textarea';

export interface RootFieldDef {
  id: string;
  key: string;
  label: string;
  type: RootFieldType;
  required: boolean;
  defaultValue?: string;
  placeholder?: string;
  options?: string[];
  validationRegex?: string;
  validationMessage?: string;
  min?: number;
  max?: number;
  dependsOnFieldKey?: string;
  visibleWhenValue?: string;
  calculationFormula?: string;
  order: number;
  columnSpan?: 1 | 2;
}

export interface RootMasterDef {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  numberingSeries: string;
  linkedApprovalWorkflowId?: string;
  relationships: string[];
  fields: RootFieldDef[];
  enabled: boolean;
  isCore?: boolean;
  deleted?: boolean;
  deletedAt?: string;
  updatedAt?: string;
}

export interface RootLayoutWidget {
  id: string;
  title: string;
  type: 'KPI_CARD' | 'TABLE' | 'CHART' | 'ALERT_FEED' | 'SHORTCUT' | 'CUSTOM_TEXT';
  visible: boolean;
  span: 1 | 2 | 3 | 4;
  order: number;
  moduleKey?: string;
  accent?: string;
  description?: string;
}

export interface RootLayoutConfig {
  brandName: string;
  headerSubtitle: string;
  footerText: string;
  sidebarStyle: 'DARK_SLATE' | 'MIDNIGHT_BLUE' | 'CARBON';
  density: 'COMPACT' | 'COMFORTABLE' | 'SPACIOUS';
  accentColor: 'blue' | 'indigo' | 'emerald' | 'teal' | 'amber' | 'rose' | 'slate';
  fontFamily: 'INTER' | 'SYSTEM' | 'IBM_PLEX';
  fontScale: 'SM' | 'MD' | 'LG';
  showFavorites: boolean;
  showRecent: boolean;
  showGlobalSearch: boolean;
  showFooter: boolean;
  tableShowGridLines: boolean;
  cardRadius: 'MD' | 'LG' | 'XL';
  moduleUiOverrides: Record<string, { hiddenColumns?: string[]; buttonPosition?: 'TOP_RIGHT' | 'TOP_LEFT' | 'BOTTOM'; bannerNote?: string }>;
  widgets: RootLayoutWidget[];
}

export interface RootFormDef {
  id: string;
  name: string;
  targetModuleKey: string;
  description: string;
  isTemplate: boolean;
  enabled: boolean;
  fields: RootFieldDef[];
  updatedAt?: string;
}

export interface RootWorkflowLevel {
  level: number;
  label: string;
  approverRole: string;
  approvalLimitInr: number | null;
  requireESign: boolean;
  requirePassword: boolean;
  slaHours: number;
}

export interface RootWorkflowDef {
  id: string;
  name: string;
  domain: string;
  moduleKey: string;
  triggerCondition: string;
  rejectionAction: 'RETURN_TO_MAKER' | 'HOLD_AND_NOTIFY' | 'HARD_REJECT';
  escalationRole: string;
  allowDelegation: boolean;
  notifyEmail: boolean;
  notifyInApp: boolean;
  enabled: boolean;
  levels: RootWorkflowLevel[];
  updatedAt?: string;
}

export interface RootCustomRoleDef {
  id: string;
  name: string;
  hierarchyTier: AdminHierarchyTier['id'];
  description: string;
  allowedModules: string[];
  allowedActions: Array<'view' | 'add' | 'edit' | 'delete' | 'print' | 'approve'>;
  dataScope: 'OWN_RECORDS' | 'DEPARTMENT' | 'PLANT' | 'ORGANISATION' | 'ALL_TENANTS';
  requiresMfa: boolean;
  isSystemLocked?: boolean;
}

export interface RootSchemaMigration {
  id: string;
  title: string;
  targetEntity: string;
  changeSummary: string;
  fieldChanges: Array<{ action: 'ADD_FIELD' | 'MODIFY_RULE' | 'ADD_INDEX' | 'RENAME_LABEL'; field: string; detail: string }>;
  status: 'DRAFT' | 'VALIDATED' | 'APPLIED' | 'ROLLED_BACK';
  validationPassed: boolean;
  validationNotes: string[];
  preservesHistoricalRecords: true;
  createdBy: string;
  createdAt: string;
  appliedAt?: string;
  appliedBy?: string;
  rolledBackAt?: string;
}

export interface RootDashboardDef {
  id: string;
  name: string;
  targetRole: string;
  description: string;
  kpis: Array<{ id: string; label: string; formula: string; unit: string; moduleKey: string }>;
  charts: Array<{ id: string; title: string; chartType: 'BAR' | 'LINE' | 'PIE' | 'AREA'; metricKey: string }>;
  enabled: boolean;
}

export interface RootReportDef {
  id: string;
  name: string;
  sourceModule: string;
  filters: string[];
  exportFormats: Array<'EXCEL' | 'PDF' | 'CSV' | 'JSON'>;
  schedule: 'MANUAL' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  recipients: string;
  enabled: boolean;
}

export interface RootNotificationSettings {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  slaReminderHoursBefore: number;
  escalationDigestDaily: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  criticalSecurityAlertsOnly: boolean;
}

export interface RootSecuritySettings {
  mfaPolicy: 'OPTIONAL' | 'ADMIN_ONLY' | 'ALL_USERS';
  sessionTtlMinutes: number;
  maxFailedAttempts: number;
  lockoutMinutes: number;
  passwordExpiryDays: number;
  requireReauthForCriticalConfig: boolean;
  protectRootFromSubordinates: true;
  preventLastRootDeletion: true;
  immutableGmpHistoryGuard: true;
}

export interface RootGlobalSettings {
  companyName: string;
  legalEntity: string;
  plants: string[];
  departments: string[];
  financialYear: string;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  language: string;
  dateFormat: 'DD-MM-YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';
  timezone: string;
  numberFormat: 'IN_LAKH_CRORE' | 'INTERNATIONAL';
  loginHeadline: string;
  loginSubtitle: string;
  primaryBrandTag: string;
  emailTemplateHeader: string;
  printTemplateFooter: string;
  pdfWatermarkText: string;
  globalBusinessRules: string[];
}

export interface RootDatabaseSettings {
  retentionPolicyYears: number;
  autoBackupBeforeMigration: boolean;
  allowSoftDeleteRestore: boolean;
  strictSchemaValidation: boolean;
  maxConfigVersionsRetained: number;
  immutableAuditChaining: true;
}

export interface RootControlConfig {
  version: number;
  publishedAt: string;
  publishedBy: string;
  globalSettings: RootGlobalSettings;
  modules: RootModuleConfig[];
  masters: RootMasterDef[];
  layout: RootLayoutConfig;
  forms: RootFormDef[];
  workflows: RootWorkflowDef[];
  roles: RootCustomRoleDef[];
  databaseSettings: RootDatabaseSettings;
  migrations: RootSchemaMigration[];
  dashboards: RootDashboardDef[];
  reports: RootReportDef[];
  notifications: RootNotificationSettings;
  security: RootSecuritySettings;
}

export interface RootConfigVersion {
  versionId: string;
  version: number;
  section: RootControlSectionId | 'FULL_BACKUP' | 'ROLLBACK' | 'MIGRATION';
  summary: string;
  changedBy: string;
  changedById: string;
  changedAt: string;
  sha256: string;
  diffCount: number;
  diffPreview: Array<{ path: string; before: string; after: string }>;
  snapshot: RootControlConfig;
}

export interface RootImpactResult {
  targetType: 'MODULE' | 'MASTER';
  targetKey: string;
  safeToDisable: boolean;
  dependentModules: string[];
  dependentMasters: string[];
  dependentForms: string[];
  dependentWorkflows: string[];
  warnings: string[];
}

export function createDefaultRootControlConfig(orgName = 'Dharmendra Enterprise ERP'): RootControlConfig {
  const nowIso = new Date().toISOString();
  const coreMasters: Array<{ code: string; name: string; category: string; prefix: string; fields: string[]; rels: string[] }> = [
    { code: 'MATERIAL', name: 'Material Master', category: 'Supply Chain', prefix: 'MAT-2026-', fields: ['Material Code', 'Material Name', 'HSN Code', 'Base UOM', 'Reorder Level', 'Storage Condition'], rels: ['UOM', 'TAX', 'VENDOR'] },
    { code: 'VENDOR', name: 'Vendor Master', category: 'Procurement', prefix: 'VND-2026-', fields: ['Vendor Code', 'Vendor Name', 'GSTIN', 'Payment Terms', 'Approval Status'], rels: ['TAX', 'MATERIAL'] },
    { code: 'CUSTOMER', name: 'Customer Master', category: 'Sales', prefix: 'CUS-2026-', fields: ['Customer Code', 'Customer Name', 'GSTIN', 'Credit Limit', 'Shipping Address'], rels: ['TAX', 'PRODUCT'] },
    { code: 'EMPLOYEE', name: 'Employee Master', category: 'HRMS', prefix: 'EMP-2026-', fields: ['Employee Code', 'Full Name', 'Department', 'Designation', 'Reporting Manager'], rels: ['DEPARTMENT', 'LOCATION'] },
    { code: 'EQUIPMENT', name: 'Equipment Master', category: 'Maintenance', prefix: 'EQP-2026-', fields: ['Equipment Code', 'Asset Name', 'Location', 'Calibration Due', 'Operational Status'], rels: ['LOCATION', 'ASSET'] },
    { code: 'ASSET', name: 'Fixed Asset Master', category: 'Finance', prefix: 'AST-2026-', fields: ['Asset Code', 'Category', 'Acquisition Cost', 'Depreciation Rate', 'Custodian'], rels: ['DEPARTMENT', 'LOCATION'] },
    { code: 'DEPARTMENT', name: 'Department Master', category: 'Organisation', prefix: 'DEP-2026-', fields: ['Dept Code', 'Department Name', 'Cost Center', 'HOD Role'], rels: ['EMPLOYEE'] },
    { code: 'LOCATION', name: 'Location / Plant Bin Master', category: 'Warehouse', prefix: 'LOC-2026-', fields: ['Location Code', 'Plant', 'Zone', 'Temp Range', 'Bin Type'], rels: ['EQUIPMENT', 'MATERIAL'] },
    { code: 'UOM', name: 'Unit of Measure (UOM)', category: 'Core', prefix: 'UOM-', fields: ['Code', 'Description', 'Conversion Factor', 'Decimals'], rels: ['MATERIAL'] },
    { code: 'TAX', name: 'Tax / GST Code Master', category: 'Finance', prefix: 'TAX-', fields: ['Tax Code', 'CGST %', 'SGST %', 'IGST %', 'Effective From'], rels: ['MATERIAL', 'VENDOR', 'CUSTOMER'] },
    { code: 'PRODUCT', name: 'Finished Product Master', category: 'Manufacturing', prefix: 'PRD-2026-', fields: ['Product Code', 'Product Name', 'Pack Size', 'Shelf Life (Months)', 'MRP'], rels: ['BOM', 'TAX', 'CUSTOMER'] },
  ];

  return {
    version: 1,
    publishedAt: nowIso,
    publishedBy: 'System Bootstrap',
    globalSettings: {
      companyName: orgName,
      legalEntity: `${orgName} Pvt. Ltd.`,
      plants: ['Plant-01 (Main GMP Unit)', 'Plant-02 (Packaging & Warehouse)'],
      departments: ['Production', 'Quality Assurance', 'Quality Control', 'Warehouse', 'Procurement', 'Finance', 'Engineering', 'HR & Admin', 'IT & Security', 'Sales & Dispatch'],
      financialYear: 'FY 2026-27',
      currency: 'INR',
      language: 'en',
      dateFormat: 'DD-MM-YYYY',
      timezone: 'Asia/Kolkata',
      numberFormat: 'IN_LAKH_CRORE',
      loginHeadline: 'Unified Enterprise Operations & GMP Platform',
      loginSubtitle: 'One Centralized ERP · Immutable Audit Trails · Role-Scoped Controls',
      primaryBrandTag: 'M12 ROOT GOVERNED',
      emailTemplateHeader: `${orgName} — Automated ERP Notification`,
      printTemplateFooter: 'System-generated controlled document. Verify signature & audit hash before external release.',
      pdfWatermarkText: 'CONTROLLED COPY',
      globalBusinessRules: [
        'Enforce Maker-Checker separation on all regulated approvals.',
        'Require verified password E-Sign on QA release, CAPA closure, and financial posting.',
        'Preserve historical GMP/GxP and statutory financial records under lifetime retention.',
        'Auto-link every transaction to a traceable reference ID and chained SHA-256 audit entry.',
      ],
    },
    modules: [
      { id: 'mod-dashboard', key: 'dashboard', label: 'Executive Cockpit', category: 'MODULE 1 – Supply Chain & Manufacturing', order: 1, enabled: true, submodules: ['Command Centre', '11-Module Matrix', 'Barcode Ops', 'AI Intelligence', 'Workflow Engine', 'Security Centre'], dependencies: [] },
      { id: 'mod-e2e', key: 'e2e', label: 'E2E Pipeline (O2C/P2P)', category: 'MODULE 1 – Supply Chain & Manufacturing', order: 2, enabled: true, dependencies: ['mm', 'wm', 'pp', 'sd', 'fi'] },
      { id: 'mod-mm', key: 'mm', label: 'Procurement & Materials Management', category: 'MODULE 1 – Supply Chain & Manufacturing', order: 3, enabled: true, dependencies: ['wm', 'fi'] },
      { id: 'mod-wm', key: 'wm', label: 'Warehouse Management', category: 'MODULE 1 – Supply Chain & Manufacturing', order: 4, enabled: true, dependencies: ['mm', 'qm'] },
      { id: 'mod-pp', key: 'pp', label: 'Production Planning', category: 'MODULE 1 – Supply Chain & Manufacturing', order: 5, enabled: true, dependencies: ['wm', 'qm', 'pm'] },
      { id: 'mod-sd', key: 'sd', label: 'Sales & Distribution', category: 'MODULE 1 – Supply Chain & Manufacturing', order: 6, enabled: true, dependencies: ['wm', 'fi'] },
      { id: 'mod-fi', key: 'fi', label: 'Finance & Accounting (GST)', category: 'MODULE 2 – Finance & Projects', order: 7, enabled: true, dependencies: ['mm', 'sd'] },
      { id: 'mod-co', key: 'co', label: 'Cost Management', category: 'MODULE 2 – Finance & Projects', order: 8, enabled: true, dependencies: ['fi'] },
      { id: 'mod-ps', key: 'ps', label: 'Project Management (CapEx)', category: 'MODULE 2 – Finance & Projects', order: 9, enabled: true, dependencies: ['fi', 'co'] },
      { id: 'mod-bulk', key: 'bulk_masters', label: 'Bulk Master Hub (20)', category: 'MODULE 2 – Finance & Projects', order: 10, enabled: true, dependencies: ['admin'] },
      { id: 'mod-qm', key: 'qm', label: 'Quality Management (QA & QC Lab)', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 11, enabled: true, dependencies: ['wm', 'pp'] },
      { id: 'mod-elog', key: 'elog', label: 'Electronic Logbook (eLog)', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 12, enabled: true, dependencies: ['qm', 'pm'] },
      { id: 'mod-pm', key: 'pm', label: 'Plant Maintenance', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 13, enabled: true, dependencies: ['qm'] },
      { id: 'mod-scada', key: 'scada_monitor', label: 'SCADA Temp & RH Monitor', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 14, enabled: true, dependencies: ['pm', 'wm'] },
      { id: 'mod-plm', key: 'plm', label: 'Product Lifecycle Management', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 15, enabled: true, dependencies: ['pp', 'qm'] },
      { id: 'mod-ind', key: 'industry_ops', label: 'Industry Operations', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 16, enabled: true, dependencies: ['pp'] },
      { id: 'mod-gate', key: 'gate', label: 'Security & Gate Pass', category: 'MODULE 3 – Quality, R&D & Plant Operations', order: 17, enabled: true, dependencies: ['wm', 'mm'] },
      { id: 'mod-hcm', key: 'hcm', label: 'Human Capital Management', category: 'MODULE 4 – Workforce & Governance', order: 18, enabled: true, dependencies: [] },
      { id: 'mod-pay', key: 'payroll', label: 'Payroll Engine', category: 'MODULE 4 – Workforce & Governance', order: 19, enabled: true, dependencies: ['hcm', 'fi'] },
      { id: 'mod-trn', key: 'training', label: 'GMP & SOP Training', category: 'MODULE 4 – Workforce & Governance', order: 20, enabled: true, dependencies: ['hcm', 'qm'] },
      { id: 'mod-rights', key: 'my_rights', label: 'Profile & Settings', category: 'MODULE 4 – Workforce & Governance', order: 21, enabled: true, dependencies: [] },
      { id: 'mod-admin', key: 'admin', label: 'Admin RBAC & Audit', category: 'MODULE 4 – Workforce & Governance', order: 22, enabled: true, dependencies: [] },
    ],
    masters: coreMasters.map((m, idx) => ({
      id: `mst-${m.code.toLowerCase()}`,
      code: m.code,
      name: m.name,
      category: m.category,
      description: `Centralized ${m.name} shared across all 12 ERP modules.`,
      numberingSeries: `${m.prefix}0001`,
      linkedApprovalWorkflowId: idx < 4 ? 'wf-master-gov' : undefined,
      relationships: m.rels,
      enabled: true,
      isCore: true,
      fields: m.fields.map((label, fIdx) => ({
        id: `fld-${m.code.toLowerCase()}-${fIdx + 1}`,
        key: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
        label,
        type: /cost|rate|limit|level|pct|%|factor|decimals|life|mrp/i.test(label)
          ? 'number'
          : /date|due|from/i.test(label)
            ? 'date'
            : /status|condition|type|uom/i.test(label)
              ? 'dropdown'
              : 'text',
        required: fIdx < 2,
        options: /status/i.test(label) ? ['ACTIVE', 'UNDER_REVIEW', 'HOLD', 'ARCHIVED'] : undefined,
        order: fIdx + 1,
        columnSpan: 1,
      })),
    })),
    layout: {
      brandName: 'Dharmendra ERP',
      headerSubtitle: 'Unified Enterprise Command',
      footerText: '© 2026 Dharmendra Enterprise ERP · Governed by Module 12 Root Control · Immutable SHA-256 Audit Chain',
      sidebarStyle: 'DARK_SLATE',
      density: 'COMFORTABLE',
      accentColor: 'blue',
      fontFamily: 'INTER',
      fontScale: 'MD',
      showFavorites: true,
      showRecent: true,
      showGlobalSearch: true,
      showFooter: true,
      tableShowGridLines: true,
      cardRadius: 'LG',
      moduleUiOverrides: {},
      widgets: [
        { id: 'w-kpi-ops', title: '11-Module Live Health Matrix', type: 'KPI_CARD', visible: true, span: 4, order: 1, moduleKey: 'dashboard', description: 'Status across M1–M11 integrated modules.' },
        { id: 'w-kpi-appr', title: 'Pending Approvals & SLA Queue', type: 'TABLE', visible: true, span: 2, order: 2, moduleKey: 'admin', description: 'Cross-module Maker-Checker approvals.' },
        { id: 'w-alert-feed', title: 'Critical Alerts & CAPA Watch', type: 'ALERT_FEED', visible: true, span: 2, order: 3, moduleKey: 'qm', description: 'High-priority compliance & stock alerts.' },
        { id: 'w-chart-fin', title: 'Procurement vs Sales & Cost Trend', type: 'CHART', visible: true, span: 2, order: 4, moduleKey: 'fi', description: 'Live tenant financial velocity.' },
        { id: 'w-shortcuts', title: 'Quick Barcode & Field Ops', type: 'SHORTCUT', visible: true, span: 2, order: 5, moduleKey: 'wm', description: 'Direct launcher for QR/Barcode workflows.' },
      ],
    },
    forms: [
      {
        id: 'frm-change-req',
        name: 'Enterprise Change Request Form',
        targetModuleKey: 'qm',
        description: 'Reusable controlled form with QR tag, impact assessment & E-Sign capture.',
        isTemplate: true,
        enabled: true,
        fields: [
          { id: 'cf-1', key: 'change_title', label: 'Change Title', type: 'text', required: true, placeholder: 'Brief description', order: 1, columnSpan: 2 },
          { id: 'cf-2', key: 'change_type', label: 'Change Type', type: 'dropdown', required: true, options: ['PROCESS', 'EQUIPMENT', 'DOCUMENT', 'MASTER_DATA', 'IT_CONFIG'], order: 2, columnSpan: 1 },
          { id: 'cf-3', key: 'target_date', label: 'Target Implementation Date', type: 'date', required: true, order: 3, columnSpan: 1 },
          { id: 'cf-4', key: 'asset_qr', label: 'Linked Equipment / Batch QR', type: 'qr_barcode', required: false, order: 4, columnSpan: 1 },
          { id: 'cf-5', key: 'gmp_impact', label: 'GMP / Financial Impact?', type: 'checkbox', required: false, order: 5, columnSpan: 1 },
          { id: 'cf-6', key: 'justification', label: 'Technical Justification', type: 'textarea', required: true, dependsOnFieldKey: 'gmp_impact', visibleWhenValue: 'true', order: 6, columnSpan: 2 },
          { id: 'cf-7', key: 'initiator_sign', label: 'Initiator Digital Acknowledgement', type: 'signature', required: true, order: 7, columnSpan: 2 },
        ],
      },
    ],
    workflows: [
      {
        id: 'wf-master-gov',
        name: 'Master Data Change Governance',
        domain: 'MASTER_DATA',
        moduleKey: 'admin',
        triggerCondition: 'Any creation or critical field change on regulated masters',
        rejectionAction: 'RETURN_TO_MAKER',
        escalationRole: 'SUPER_ADMIN',
        allowDelegation: true,
        notifyEmail: true,
        notifyInApp: true,
        enabled: true,
        levels: [
          { level: 1, label: 'Department Reviewer', approverRole: 'DEPARTMENT_ADMIN', approvalLimitInr: null, requireESign: false, requirePassword: false, slaHours: 12 },
          { level: 2, label: 'QA / Finance Controller', approverRole: 'APPROVER', approvalLimitInr: 500000, requireESign: true, requirePassword: true, slaHours: 24 },
          { level: 3, label: 'Enterprise Super Admin', approverRole: 'SUPER_ADMIN', approvalLimitInr: null, requireESign: true, requirePassword: true, slaHours: 48 },
        ],
      },
      {
        id: 'wf-po-approval',
        name: 'Purchase Order Multi-Tier Approval',
        domain: 'PROCUREMENT',
        moduleKey: 'mm',
        triggerCondition: 'PO Value > ₹50,000',
        rejectionAction: 'RETURN_TO_MAKER',
        escalationRole: 'SUPER_ADMIN',
        allowDelegation: true,
        notifyEmail: true,
        notifyInApp: true,
        enabled: true,
        levels: [
          { level: 1, label: 'Procurement Manager', approverRole: 'DEPARTMENT_ADMIN', approvalLimitInr: 250000, requireESign: true, requirePassword: true, slaHours: 12 },
          { level: 2, label: 'Finance Controller / VP', approverRole: 'APPROVER', approvalLimitInr: 2000000, requireESign: true, requirePassword: true, slaHours: 24 },
          { level: 3, label: 'Managing Director', approverRole: 'SUPER_ADMIN', approvalLimitInr: null, requireESign: true, requirePassword: true, slaHours: 48 },
        ],
      },
    ],
    roles: ADMIN_AUTHORITY_HIERARCHY.map((t) => ({
      id: `role-${t.id.toLowerCase()}`,
      name: t.title,
      hierarchyTier: t.id,
      description: t.scope,
      allowedModules: t.id === 'SUPER_SUPER_ADMIN' ? ['*'] : t.id === 'SUPER_ADMIN' ? ['dashboard', 'e2e', 'mm', 'wm', 'pp', 'sd', 'fi', 'co', 'ps', 'qm', 'pm', 'plm', 'gate', 'hcm', 'payroll', 'training', 'elog', 'admin'] : ['dashboard', 'my_rights'],
      allowedActions:
        t.id === 'SUPER_SUPER_ADMIN'
          ? ['view', 'add', 'edit', 'delete', 'print', 'approve']
          : t.id === 'SUPER_ADMIN'
            ? ['view', 'add', 'edit', 'print', 'approve']
            : t.id === 'APPROVER'
              ? ['view', 'print', 'approve']
              : ['view', 'add', 'edit', 'print'],
      dataScope:
        t.id === 'SUPER_SUPER_ADMIN'
          ? 'ALL_TENANTS'
          : t.id === 'SUPER_ADMIN' || t.id === 'SYSTEM_ADMIN'
            ? 'ORGANISATION'
            : t.id === 'DEPARTMENT_ADMIN'
              ? 'DEPARTMENT'
              : 'OWN_RECORDS',
      requiresMfa: t.rank <= 3,
      isSystemLocked: t.id === 'SUPER_SUPER_ADMIN',
    })),
    databaseSettings: {
      retentionPolicyYears: 10,
      autoBackupBeforeMigration: true,
      allowSoftDeleteRestore: true,
      strictSchemaValidation: true,
      maxConfigVersionsRetained: 40,
      immutableAuditChaining: true,
    },
    migrations: [
      {
        id: 'mig-init-001',
        title: 'Baseline Module 12 Governance Schema',
        targetEntity: 'rootControlConfig',
        changeSummary: 'Initialized versioned config store with non-destructive historical retention guards.',
        fieldChanges: [{ action: 'ADD_FIELD', field: 'rootControlConfig', detail: 'Stores dynamic modules, masters, layout, forms, workflows & roles.' }],
        status: 'APPLIED',
        validationPassed: true,
        validationNotes: ['Zero destructive mutations on operational GMP or financial collections.'],
        preservesHistoricalRecords: true,
        createdBy: 'System Bootstrap',
        createdAt: nowIso,
        appliedAt: nowIso,
        appliedBy: 'System Bootstrap',
      },
    ],
    dashboards: [
      {
        id: 'dsh-exec',
        name: 'Executive 11-Module Board View',
        targetRole: 'SUPER_ADMIN',
        description: 'Top-level operational, quality & financial pulse.',
        enabled: true,
        kpis: [
          { id: 'kpi-1', label: 'Open Purchase Orders', formula: 'COUNT(po WHERE status != CLOSED)', unit: 'POs', moduleKey: 'mm' },
          { id: 'kpi-2', label: 'QC Release Cycle', formula: 'AVG(qc.releasedAt - qc.sampledAt)', unit: 'hrs', moduleKey: 'qm' },
          { id: 'kpi-3', label: 'Receivables Outstanding', formula: 'SUM(ar.total WHERE status = UNPAID)', unit: 'INR', moduleKey: 'fi' },
        ],
        charts: [
          { id: 'ch-1', title: 'Monthly Spend vs Revenue', chartType: 'BAR', metricKey: 'fi_spend_vs_rev' },
          { id: 'ch-2', title: 'Deviations & CAPA Aging', chartType: 'LINE', metricKey: 'qm_capa_aging' },
        ],
      },
    ],
    reports: [
      {
        id: 'rpt-audit-esig',
        name: '21 CFR Part 11 E-Sign & Change Register',
        sourceModule: 'admin',
        filters: ['Organisation', 'Date Range', 'Module', 'Approver Role'],
        exportFormats: ['EXCEL', 'PDF', 'CSV'],
        schedule: 'WEEKLY',
        recipients: 'qa-head@enterprise.local',
        enabled: true,
      },
      {
        id: 'rpt-stock-fefo',
        name: 'FEFO Expiry Risk & Reorder Report',
        sourceModule: 'wm',
        filters: ['Plant', 'Storage Zone', 'Days to Expiry', 'QC Status'],
        exportFormats: ['EXCEL', 'PDF'],
        schedule: 'DAILY',
        recipients: 'warehouse@enterprise.local',
        enabled: true,
      },
    ],
    notifications: {
      inAppEnabled: true,
      emailEnabled: false,
      smsEnabled: false,
      whatsappEnabled: false,
      slaReminderHoursBefore: 4,
      escalationDigestDaily: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      criticalSecurityAlertsOnly: false,
    },
    security: {
      mfaPolicy: 'ADMIN_ONLY',
      sessionTtlMinutes: 480,
      maxFailedAttempts: 5,
      lockoutMinutes: 180,
      passwordExpiryDays: 90,
      requireReauthForCriticalConfig: true,
      protectRootFromSubordinates: true,
      preventLastRootDeletion: true,
      immutableGmpHistoryGuard: true,
    },
  };
}

export function computeConfigDiffEntries(
  before: unknown,
  after: unknown,
  prefix = ''
): Array<{ path: string; before: string; after: string }> {
  const diffs: Array<{ path: string; before: string; after: string }> = [];
  const walk = (a: unknown, b: unknown, p: string) => {
    if (diffs.length >= 40) return;
    if (Object.is(a, b)) return;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) {
      const sa = JSON.stringify(a);
      const sb = JSON.stringify(b);
      if (sa !== sb) {
        diffs.push({
          path: p || 'root',
          before: sa ? sa.slice(0, 120) : String(a),
          after: sb ? sb.slice(0, 120) : String(b),
        });
      }
      return;
    }
    const keys = new Set([...Object.keys(a as Record<string, unknown>), ...Object.keys(b as Record<string, unknown>)]);
    for (const k of keys) {
      if (k === 'publishedAt' || k === 'publishedBy' || k === 'version' || k === 'updatedAt') continue;
      walk(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        p ? `${p}.${k}` : k
      );
    }
  };
  walk(before, after, prefix);
  return diffs;
}

export function analyzeModuleImpact(
  config: RootControlConfig,
  targetType: 'MODULE' | 'MASTER',
  targetKey: string
): RootImpactResult {
  const key = targetKey.trim();
  const keyUpper = key.toUpperCase();
  const warnings: string[] = [];

  if (targetType === 'MODULE') {
    const protectedKeys = new Set(['admin', 'my_rights', 'root_control', 'purge']);
    if (protectedKeys.has(key)) {
      warnings.push(`Core governance module "${key}" is locked and cannot be deleted or disabled.`);
    }
    const dependentModules = config.modules
      .filter((m) => m.enabled && !m.deleted && m.key !== key && (m.dependencies ?? []).includes(key))
      .map((m) => m.label);
    const dependentForms = config.forms.filter((f) => f.enabled && f.targetModuleKey === key).map((f) => f.name);
    const dependentWorkflows = config.workflows.filter((w) => w.enabled && w.moduleKey === key).map((w) => w.name);
    if (dependentModules.length > 0) {
      warnings.push(`${dependentModules.length} active module(s) depend on "${key}". Disabling it may interrupt downstream workflows.`);
    }
    if (dependentWorkflows.length > 0) {
      warnings.push(`${dependentWorkflows.length} approval workflow(s) target "${key}".`);
    }
    return {
      targetType,
      targetKey: key,
      safeToDisable: !protectedKeys.has(key) && dependentModules.length === 0,
      dependentModules,
      dependentMasters: [],
      dependentForms,
      dependentWorkflows,
      warnings,
    };
  }

  const dependentMasters = config.masters
    .filter((m) => !m.deleted && m.code !== keyUpper && (m.relationships ?? []).includes(keyUpper))
    .map((m) => m.name);
  if (dependentMasters.length > 0) {
    warnings.push(`${dependentMasters.length} master(s) reference "${keyUpper}". Deletion will soft-archive only to protect historical transactions.`);
  }
  const master = config.masters.find((m) => m.code === keyUpper);
  if (master?.isCore) {
    warnings.push(`"${master.name}" is a core ERP master. Soft-archive preserves historical GMP/financial records.`);
  }
  return {
    targetType,
    targetKey: keyUpper,
    safeToDisable: dependentMasters.length === 0,
    dependentModules: [],
    dependentMasters,
    dependentForms: [],
    dependentWorkflows: [],
    warnings,
  };
}

export const ACCENT_COLOR_CLASSES: Record<
  RootLayoutConfig['accentColor'],
  { bg: string; text: string; ring: string; hex: string }
> = {
  blue: { bg: 'bg-blue-600', text: 'text-blue-700 dark:text-sky-400', ring: 'border-blue-600', hex: '#2563eb' },
  indigo: { bg: 'bg-indigo-600', text: 'text-indigo-700 dark:text-indigo-400', ring: 'border-indigo-600', hex: '#4f46e5' },
  emerald: { bg: 'bg-emerald-600', text: 'text-emerald-700 dark:text-emerald-400', ring: 'border-emerald-600', hex: '#059669' },
  teal: { bg: 'bg-teal-600', text: 'text-teal-700 dark:text-teal-400', ring: 'border-teal-600', hex: '#0d9488' },
  amber: { bg: 'bg-amber-600', text: 'text-amber-700 dark:text-amber-400', ring: 'border-amber-600', hex: '#d97706' },
  rose: { bg: 'bg-rose-600', text: 'text-rose-700 dark:text-rose-400', ring: 'border-rose-600', hex: '#e11d48' },
  slate: { bg: 'bg-slate-700', text: 'text-slate-700 dark:text-slate-300', ring: 'border-slate-600', hex: '#334155' },
};

export interface PublicRootUiConfig {
  version: number;
  publishedAt: string;
  globalSettings: Pick<
    RootGlobalSettings,
    'companyName' | 'financialYear' | 'currency' | 'dateFormat' | 'timezone' | 'loginHeadline' | 'loginSubtitle' | 'primaryBrandTag' | 'printTemplateFooter' | 'pdfWatermarkText'
  >;
  layout: RootLayoutConfig;
  modules: RootModuleConfig[];
  forms: RootFormDef[];
}

export function isKnownBaseModuleKey(key: string): key is ModuleKey {
  return (
    [
      'dashboard', 'e2e', 'mm', 'wm', 'pp', 'sd', 'fi', 'co', 'qm', 'pm', 'plm', 'ps',
      'gate', 'hcm', 'payroll', 'training', 'elog', 'industry_ops', 'my_rights', 'admin', 'purge', 'root_control',
    ].includes(key) || key.startsWith('suite_')
  );
}
