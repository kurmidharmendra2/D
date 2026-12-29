import React, { useMemo, useState } from 'react';
import {
  Archive,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LockOpen,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { ALL_MODULES, buildPrivilegesForRole, DEPARTMENTS } from '../../data/erpConstants';
import { useErp } from '../../context/ErpContext';
import { exportAuditTrail } from '../../utils/erpPdfExcel';
import {
  buildApprovalChainForDesignation,
  buildDefaultMatrixForDeptDesignation,
  CORPORATE_DEPARTMENTS,
  DESIGNATION_LADDER,
  inferRoleTemplateFromDesignation,
  makeRoleMatrixKey,
  ONE_CLICK_INDUSTRY_PRESETS,
  type OneClickIndustryPresetKey,
} from '../../utils/erpGovernance';
import { InventoryBulkImportTool } from './InventoryBulkImportTool';
import { MasterOverridePanel } from './MasterOverridePanel';
import { SystemDiagnosticsPanel } from './SystemDiagnosticsPanel';
import { WeighingBalanceSetupPanel } from './WeighingBalanceSetupPanel';
import { LabelTemplateDesignerPanel } from './LabelTemplateDesignerPanel';
import { CentralControlCentrePanel } from './CentralControlCentrePanel';
import { SuperIntegrationHubPanel } from './SuperIntegrationHubPanel';
import { ESignVerificationReportPanel } from './ESignVerificationReportPanel';
import {
  GRANULAR_ACTIONS,
  GRANULAR_ACTION_LABELS,
  GRANULAR_PRIVILEGE_TREE,
  type GranularAction,
  type GranularNode,
  type GranularPrivilegeOverrides,
} from '../../config/granularRbac.config';
import {
  INDUSTRY_PRESETS,
  type ErpUser,
  type ModuleKey,
  type OrganisationSchemaConfig,
  type RoleTemplate,
  type UserPrivilegeMatrix,
  type UserStatus,
} from '../../types/erp';

const ROLE_PRESETS: Array<{ value: RoleTemplate; label: string }> = [
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'DEPARTMENT_MANAGER', label: 'Department Manager' },
  { value: 'AUDITOR_QA', label: 'Auditor / QA Lead' },
  { value: 'QA_QC_LEAD', label: 'QA / QC Lead' },
  { value: 'PRODUCTION_LEAD', label: 'Production Lead' },
  { value: 'WAREHOUSE_OFFICER', label: 'Warehouse Officer' },
  { value: 'FINANCE_CONTROLLER', label: 'Finance Controller' },
  { value: 'HR_PAYROLL_ADMIN', label: 'HR & Payroll Admin' },
  { value: 'STANDARD_OPERATOR', label: 'Standard Operator' },
  { value: 'GUEST_VIEWER', label: 'View-Only User' },
];

type AdminTab = 'control_centre' | 'approvals' | 'matrix' | 'role_templates' | 'schema' | 'resets' | 'audit' | 'esign_report' | 'organisations' | 'bulk_import' | 'master_override' | 'balance_setup' | 'label_designer' | 'diagnostics' | 'integrations';

const ASSIGNABLE_MODULES: ModuleKey[] = ALL_MODULES.filter(
  (m) => m.key !== 'purge'
).map((m) => m.key);

export const AdminRbacView: React.FC = () => {
  const {
    activeUser,
    activeOrganisation,
    industryProfile,
    orgUsers,
    passwordResetTickets,
    auditLogs,
    knownOrganisations,
    roleMatrices,
    isGuestMode,
    isBusy,
    can,
    directCreateUser,
    approvePendingUser,
    rejectPendingUser,
    unlockUserAccount,
    updateUserPrivileges,
    toggleArchiveUser,
    managerApproveResetTicket,
    adminApproveResetTicket,
    rejectResetTicket,
    createOrganisation,
    saveRoleMatrix,
    saveOrganisationSchema,
  } = useErp();

  const isSuperDev = Boolean(
    activeUser?.isSuperDeveloper && activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );
  const isAdminAuthorized = Boolean(
    activeUser?.status === 'ACTIVE' &&
      !activeUser.isGuest &&
      (activeUser.isSuperDeveloper || activeUser.isSuperAdmin || activeUser.roleTemplate === 'SUPER_ADMIN')
  );
  const isDeptManager = Boolean(
    activeUser?.status === 'ACTIVE' &&
      !activeUser.isGuest &&
      activeUser.roleTemplate === 'DEPARTMENT_MANAGER'
  );
  const isAuditorOnly = Boolean(
    activeUser?.roleTemplate === 'AUDITOR_QA' && !isAdminAuthorized
  );
  const canViewAuditOnly = Boolean(isAuditorOnly && can('admin', 'view'));

  const defaultTab: AdminTab = isAdminAuthorized
    ? 'control_centre'
    : isDeptManager
      ? 'resets'
      : 'audit';

  const [tab, setTab] = useState<AdminTab>(defaultTab);
  const [selectedUserId, setSelectedUserId] = useState<string>(orgUsers[0]?.id ?? '');
  const [approvalDrafts, setApprovalDrafts] = useState<
    Record<string, { dept: string; role: RoleTemplate }>
  >({});
  const [auditSearch, setAuditSearch] = useState('');

  // Direct Create User modal state
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [createUserForm, setCreateUserForm] = useState({
    name: '',
    email: '',
    mobile: '',
    department: CORPORATE_DEPARTMENTS[0] as string,
    designation: 'Executive' as string,
    roleTemplate: 'STANDARD_OPERATOR' as RoleTemplate,
    password: '',
  });
  const [createUserErr, setCreateUserErr] = useState('');
  const [issuedActivation, setIssuedActivation] = useState<{
    name: string;
    token: string;
    expiresAt?: string;
    copied?: boolean;
  } | null>(null);

  // Independent Department + Designation Role Matrix Template state
  const [tplDept, setTplDept] = useState<string>(CORPORATE_DEPARTMENTS[0]);
  const [tplDesignation, setTplDesignation] = useState<string>(DESIGNATION_LADDER[3]);
  const [tplApplyExisting, setTplApplyExisting] = useState(false);
  const [tplMatrixDraft, setTplMatrixDraft] = useState<UserPrivilegeMatrix>(() =>
    buildDefaultMatrixForDeptDesignation(CORPORATE_DEPARTMENTS[0], DESIGNATION_LADDER[3], ASSIGNABLE_MODULES)
  );

  const loadRoleTemplateDraft = (dept: string, desig: string) => {
    setTplDept(dept);
    setTplDesignation(desig);
    const orgId = activeOrganisation?.organisation_id || 'ORG-DEMO';
    const key = makeRoleMatrixKey(orgId, dept, desig);
    const existing = roleMatrices[key];
    if (existing) {
      setTplMatrixDraft(JSON.parse(JSON.stringify(existing)) as UserPrivilegeMatrix);
    } else {
      setTplMatrixDraft(buildDefaultMatrixForDeptDesignation(dept, desig, ASSIGNABLE_MODULES));
    }
  };

  // Schema & Industry Preset Customizer state
  const [schemaEnabledModules, setSchemaEnabledModules] = useState<ModuleKey[]>(
    () => activeOrganisation?.enabledModules ?? [...ASSIGNABLE_MODULES]
  );
  const [schemaPresetKey, setSchemaPresetKey] = useState<OrganisationSchemaConfig['presetKey']>(
    () => activeOrganisation?.schemaConfig?.presetKey ?? 'PHARMA'
  );
  const [schemaModuleLabels, setSchemaModuleLabels] = useState<Partial<Record<ModuleKey, string>>>(
    () => activeOrganisation?.schemaConfig?.moduleLabels ?? {}
  );
  const [schemaFieldLabels, setSchemaFieldLabels] = useState<Record<string, string>>(
    () => activeOrganisation?.schemaConfig?.fieldLabels ?? {}
  );
  const [schemaHiddenFields, setSchemaHiddenFields] = useState<string[]>(
    () => activeOrganisation?.schemaConfig?.hiddenFields ?? []
  );
  const [schemaSpecializedTitle, setSchemaSpecializedTitle] = useState<string>(
    () => activeOrganisation?.schemaConfig?.specializedModuleTitle ?? 'Stability Studies & Pharmacovigilance'
  );
  const [schemaSpecializedMode, setSchemaSpecializedMode] = useState<OrganisationSchemaConfig['specializedModuleMode']>(
    () => activeOrganisation?.schemaConfig?.specializedModuleMode ?? 'PHARMA_STABILITY_PV'
  );
  const [schemaFeatureFlags, setSchemaFeatureFlags] = useState<NonNullable<OrganisationSchemaConfig['featureFlags']>>(
    () =>
      activeOrganisation?.schemaConfig?.featureFlags ?? {
        showPotencyLodAr: industryProfile.showPotencyLodAr,
        showMfrBmr: industryProfile.showMfrBmr,
        showGmpTraining: industryProfile.showGmpTraining,
        showSkuBarcodes: !industryProfile.isPharma,
        showMultiWarehouse: true,
        showTimesheets: !industryProfile.isPharma,
        showJobWork: false,
        showColdChain: industryProfile.showCleanroomLogs,
        showPosSchemes: false,
        showSiteBoq: false,
        requireWeighingBalance: industryProfile.requireWeighingBalance,
      }
  );

  const loadSchemaFromOrg = () => {
    const sc = activeOrganisation?.schemaConfig;
    setSchemaEnabledModules(activeOrganisation?.enabledModules ?? [...ASSIGNABLE_MODULES]);
    setSchemaPresetKey(sc?.presetKey ?? 'PHARMA');
    setSchemaModuleLabels({ ...(sc?.moduleLabels ?? {}) });
    setSchemaFieldLabels({ ...(sc?.fieldLabels ?? {}) });
    setSchemaHiddenFields([...(sc?.hiddenFields ?? [])]);
    setSchemaSpecializedTitle(sc?.specializedModuleTitle ?? 'Industry Operations');
    setSchemaSpecializedMode(sc?.specializedModuleMode ?? 'PHARMA_STABILITY_PV');
    if (sc?.featureFlags) setSchemaFeatureFlags({ ...sc.featureFlags });
  };

  const applyOneClickPreset = (presetKey: OneClickIndustryPresetKey) => {
    const preset = ONE_CLICK_INDUSTRY_PRESETS.find((p) => p.key === presetKey);
    if (!preset) return;
    setSchemaPresetKey(preset.key);
    setSchemaEnabledModules([...preset.enabledModules]);
    setSchemaModuleLabels({ ...preset.moduleLabels });
    setSchemaFieldLabels({ ...preset.fieldLabels });
    setSchemaHiddenFields([...preset.hiddenFields]);
    setSchemaSpecializedTitle(preset.specializedModuleTitle);
    setSchemaSpecializedMode(preset.specializedModuleMode);
    setSchemaFeatureFlags({ ...preset.featureFlags });
  };

  // Register New Organisation form (Super-Super Developer only)
  const [orgForm, setOrgForm] = useState({
    organisation_id: '',
    name: '',
    industry: INDUSTRY_PRESETS[0] as string,
    city: '',
    gstin: '',
    enabledModules: [...ASSIGNABLE_MODULES] as ModuleKey[],
    adminName: '',
    adminEmail: '',
    adminMobile: '',
    adminPassword: '',
  });
  const [orgMsg, setOrgMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  // Local editable copy for Privilege Matrix
  const selectedUser: ErpUser | null = useMemo(
    () => orgUsers.find((u) => u.id === selectedUserId) ?? orgUsers[0] ?? null,
    [orgUsers, selectedUserId]
  );

  const [editDept, setEditDept] = useState<string>(selectedUser?.department ?? DEPARTMENTS[0]);
  const [editRoleTitle, setEditRoleTitle] = useState<string>(selectedUser?.roleTitle ?? '');
  const [editStatus, setEditStatus] = useState<UserStatus>(selectedUser?.status ?? 'ACTIVE');
  const [editMatrix, setEditMatrix] = useState<UserPrivilegeMatrix>(
    selectedUser?.privileges ?? buildPrivilegesForRole('STANDARD_OPERATOR')
  );
  const [editGranular, setEditGranular] = useState<GranularPrivilegeOverrides>(
    () => (selectedUser?.granularPrivileges ? JSON.parse(JSON.stringify(selectedUser.granularPrivileges)) : {})
  );
  const [showGranularHierarchy, setShowGranularHierarchy] = useState(false);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

  const selectUserForEdit = (u: ErpUser) => {
    setSelectedUserId(u.id);
    setEditDept(u.department);
    setEditRoleTitle(u.roleTitle);
    setEditStatus(u.status);
    setEditMatrix(JSON.parse(JSON.stringify(u.privileges)) as UserPrivilegeMatrix);
    setEditGranular(
      u.granularPrivileges ? (JSON.parse(JSON.stringify(u.granularPrivileges)) as GranularPrivilegeOverrides) : {}
    );
  };

  const toggleNodeExpand = (key: string) => {
    setExpandedNodes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const cycleGranularFlag = (nodeKey: string, action: GranularAction) => {
    setEditGranular((prev) => {
      const currentNode = prev[nodeKey] ?? {};
      const currentVal = currentNode[action];
      // 3-state cycle: Inherited (undefined) -> Allow (true) -> Deny (false) -> Inherited (undefined)
      const nextVal = currentVal === undefined ? true : currentVal === true ? false : undefined;
      const nextNode = { ...currentNode };
      if (nextVal === undefined) {
        delete nextNode[action];
      } else {
        nextNode[action] = nextVal;
      }
      const nextAll = { ...prev };
      if (Object.keys(nextNode).length === 0) {
        delete nextAll[nodeKey];
      } else {
        nextAll[nodeKey] = nextNode;
      }
      return nextAll;
    });
  };

  const pendingUsers = orgUsers.filter(
    (u) => u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_ADMIN_APPROVAL'
  );
  const openResetTickets = passwordResetTickets.filter(
    (t) => t.status === 'PENDING_MANAGER_REVIEW' || t.status === 'PENDING_ADMIN_APPROVAL'
  );

  const canApproveUsers = can('admin', 'approve') || isAdminAuthorized;
  const canEditMatrix = can('admin', 'edit') || isAdminAuthorized;

  const isLocked = (u: ErpUser) =>
    Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now());

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (a) =>
        a.userName.toLowerCase().includes(q) ||
        a.module.toLowerCase().includes(q) ||
        a.recordRef.toLowerCase().includes(q) ||
        a.newValue.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const actions: GranularAction[] = GRANULAR_ACTIONS;

  if (!isAdminAuthorized && !canViewAuditOnly && !isDeptManager) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
        <Shield className="w-7 h-7 text-amber-600 mx-auto" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Zero Cross-User Visibility Enforced
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Only Organisation Super Admin or Super-Super Developer may view the user directory or edit role matrices. Open &quot;My Assigned Rights&quot; to inspect your permissions or request a new user registration.
        </p>
      </div>
    );
  }

  const handleDirectCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateUserErr('');
    if (!createUserForm.name.trim()) {
      setCreateUserErr('Full name is required.');
      return;
    }
    if (!createUserForm.email.trim() && !createUserForm.mobile.trim()) {
      setCreateUserErr('Enter either an Email ID or a Mobile Number.');
      return;
    }
    if (createUserForm.password && (createUserForm.password.length !== 8 || createUserForm.password === '123')) {
      setCreateUserErr('Custom password must be an 8-character password (or leave blank to issue a one-time activation token).');
      return;
    }
    const createdName = createUserForm.name.trim();
    const res = await directCreateUser({
      name: createdName,
      email: createUserForm.email.trim() || undefined,
      mobile: createUserForm.mobile.trim() || undefined,
      department: createUserForm.department,
      roleTemplate: createUserForm.roleTemplate,
      password: createUserForm.password || undefined,
    });
    if (res.ok) {
      if (res.activationToken) {
        setIssuedActivation({
          name: createdName,
          token: res.activationToken,
          expiresAt: res.activationExpiresAt,
        });
      }
      setCreateUserForm({
        name: '',
        email: '',
        mobile: '',
        department: CORPORATE_DEPARTMENTS[0],
        designation: 'Executive',
        roleTemplate: 'STANDARD_OPERATOR',
        password: '',
      });
      setShowCreateUserModal(false);
    }
  };

  const handleCreateOrgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrgMsg(null);
    if (!orgForm.organisation_id.trim() || !orgForm.name.trim()) {
      setOrgMsg({ text: 'Organisation ID and Organisation Name are required.', tone: 'err' });
      return;
    }
    if (!orgForm.adminName.trim() || (!orgForm.adminEmail.trim() && !orgForm.adminMobile.trim())) {
      setOrgMsg({ text: 'Primary Org Admin name and email or mobile are required.', tone: 'err' });
      return;
    }
    if (orgForm.adminPassword.length !== 8) {
      setOrgMsg({ text: 'Primary Org Admin password must be exactly 8 characters.', tone: 'err' });
      return;
    }
    if (orgForm.enabledModules.length === 0) {
      setOrgMsg({ text: 'Select at least one active module.', tone: 'err' });
      return;
    }
    const res = await createOrganisation({
      organisation_id: orgForm.organisation_id.trim().toUpperCase(),
      name: orgForm.name.trim(),
      industry: orgForm.industry,
      city: orgForm.city.trim(),
      gstin: orgForm.gstin.trim(),
      enabledModules: orgForm.enabledModules,
      adminName: orgForm.adminName.trim(),
      adminEmail: orgForm.adminEmail.trim() || undefined,
      adminMobile: orgForm.adminMobile.trim() || undefined,
      adminPassword: orgForm.adminPassword,
    });
    if (res.ok) {
      setOrgMsg({ text: res.message || 'Organisation registered successfully.', tone: 'ok' });
      setOrgForm({
        organisation_id: '',
        name: '',
        industry: INDUSTRY_PRESETS[0],
        city: '',
        gstin: '',
        enabledModules: [...ASSIGNABLE_MODULES],
        adminName: '',
        adminEmail: '',
        adminMobile: '',
        adminPassword: '',
      });
    } else {
      setOrgMsg({ text: res.error || 'Failed to register organisation.', tone: 'err' });
    }
  };

  const toggleOrgModule = (modKey: ModuleKey) => {
    setOrgForm((prev) => ({
      ...prev,
      enabledModules: prev.enabledModules.includes(modKey)
        ? prev.enabledModules.filter((m) => m !== modKey)
        : [...prev.enabledModules, modKey],
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
            {isAdminAuthorized
              ? 'Admin, Multi-Tenant RBAC & Immutable Audit Trail'
              : isDeptManager
                ? 'Department Manager — Password Reset Review Queue'
                : 'Auditor Read-Only Compliance & Audit Ledger'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organisation ID:{' '}
            <span className="font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">
              {activeOrganisation?.organisation_id}
            </span>{' '}
            · Strict data isolation active
            {isAdminAuthorized
              ? ` · ${orgUsers.length} total users (${pendingUsers.length} pending, ${openResetTickets.length} reset tickets)`
              : isDeptManager
                ? ` · ${openResetTickets.length} department ticket(s) pending`
                : ' · Read-Only Audit Access'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdminAuthorized && canApproveUsers && (
            <button
              type="button"
              onClick={() => {
                setCreateUserErr('');
                setShowCreateUserModal(true);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Direct Create User
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {isAdminAuthorized && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('control_centre')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'control_centre'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Control Centre
                </button>
                <button
                  type="button"
                  onClick={() => setTab('approvals')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'approvals'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Pending Approvals ({pendingUsers.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('matrix');
                    if (selectedUser) selectUserForEdit(selectedUser);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'matrix'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Users &amp; Privilege Matrix
                </button>
                <button
                  type="button"
                  onClick={() => {
                    loadRoleTemplateDraft(tplDept, tplDesignation);
                    setTab('role_templates');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'role_templates'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Role Matrix Templates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    loadSchemaFromOrg();
                    setTab('schema');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'schema'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Schema &amp; Presets
                </button>
              </>
            )}
            {(isAdminAuthorized || isDeptManager) && (
              <button
                type="button"
                onClick={() => setTab('resets')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  tab === 'resets'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Reset Tickets ({openResetTickets.length})
              </button>
            )}
            {(isAdminAuthorized || canViewAuditOnly) && (
              <button
                type="button"
                onClick={() => setTab('audit')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  tab === 'audit'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Audit Trail ({auditLogs.length})
              </button>
            )}
            {isAdminAuthorized && (
              <button
                type="button"
                onClick={() => setTab('esign_report')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  tab === 'esign_report'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                E-Sign Report
              </button>
            )}
            {isAdminAuthorized && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('label_designer')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'label_designer'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Label Template Designer
                </button>
                <button
                  type="button"
                  onClick={() => setTab('integrations')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'integrations'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Integrations &amp; Services
                </button>
                {!isSuperDev && (
                  <button
                    type="button"
                    onClick={() => setTab('master_override')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      tab === 'master_override'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Master Override
                  </button>
                )}
              </>
            )}
            {isSuperDev && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('organisations')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'organisations'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Register Organisation
                </button>
                <button
                  type="button"
                  onClick={() => setTab('bulk_import')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'bulk_import'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Bulk Inventory Import
                </button>
                <button
                  type="button"
                  onClick={() => setTab('master_override')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'master_override'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Master Override
                </button>
                <button
                  type="button"
                  onClick={() => setTab('balance_setup')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'balance_setup'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Weighing Balances
                </button>
                <button
                  type="button"
                  onClick={() => setTab('diagnostics')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    tab === 'diagnostics'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  System Diagnostics
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* TAB 0: CENTRAL ENTERPRISE CONTROL CENTRE */}
      {isAdminAuthorized && tab === 'control_centre' && (
        <CentralControlCentrePanel
          isSuperDev={isSuperDev}
          onOpenTab={(nextTab) => setTab(nextTab as AdminTab)}
        />
      )}

      {/* TAB 1: PENDING USER APPROVAL QUEUE */}
      {isAdminAuthorized && tab === 'approvals' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pending Registration Requests — {activeUser?.organisation_id}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mandatory Admin Approval for all staff-requested registrations (`PENDING_ADMIN_APPROVAL`). Approved users receive a single-use activation token to set their own 8-character password.
              </p>
            </div>
          </div>

          {issuedActivation && (
            <div className="mx-5 mt-4 p-4 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-emerald-900 dark:text-emerald-200">
                  One-Time Activation Token for {issuedActivation.name}
                </strong>
                <button
                  type="button"
                  onClick={() => setIssuedActivation(null)}
                  className="text-emerald-700 dark:text-emerald-300 hover:underline font-medium"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-emerald-800 dark:text-emerald-300">
                Shown once only — share this token securely so the user can activate their account on the sign-in screen
                {issuedActivation.expiresAt
                  ? ` before ${new Date(issuedActivation.expiresAt).toLocaleString()}`
                  : ''}
                .
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-950 border border-emerald-300 dark:border-emerald-800 font-mono text-[11px] break-all">
                  {issuedActivation.token}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(issuedActivation.token);
                    setIssuedActivation({ ...issuedActivation, copied: true });
                  }}
                  className="h-8 px-3 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                >
                  {issuedActivation.copied ? 'Copied' : 'Copy Token'}
                </button>
              </div>
            </div>
          )}

          {pendingUsers.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No pending registration approvals for {activeUser?.organisation_id}.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pendingUsers.map((u) => {
                const draft = approvalDrafts[u.id] ?? {
                  dept: u.department,
                  role: u.roleTemplate,
                };
                return (
                  <div
                    key={u.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                          {u.name}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">
                          {u.email || u.mobile}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-amber-600 dark:text-amber-400 font-semibold">
                          {u.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Applied: {new Date(u.createdAt).toLocaleString()} · Org:{' '}
                        <span className="font-mono">{u.organisation_id}</span>
                        {u.requestedByName ? (
                          <>
                            {' '}
                            · Requested by: <span className="font-semibold text-slate-700 dark:text-slate-200">{u.requestedByName}</span>
                          </>
                        ) : null}
                      </p>
                      {u.requestedModules && u.requestedModules.length > 0 && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Requested Modules:{' '}
                          <span className="font-mono text-[#0A6ED1] dark:text-sky-400">
                            {u.requestedModules.join(', ')}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        disabled={!canApproveUsers}
                        value={draft.dept}
                        onChange={(e) =>
                          setApprovalDrafts({
                            ...approvalDrafts,
                            [u.id]: { ...draft, dept: e.target.value },
                          })
                        }
                        className="h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                      >
                        {DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <select
                        disabled={!canApproveUsers}
                        value={draft.role}
                        onChange={(e) =>
                          setApprovalDrafts({
                            ...approvalDrafts,
                            [u.id]: { ...draft, role: e.target.value as RoleTemplate },
                          })
                        }
                        className="h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                      >
                        {ROLE_PRESETS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      {canApproveUsers && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await approvePendingUser(u.id, draft.dept, draft.role);
                              if (res.ok && res.activationToken) {
                                setIssuedActivation({
                                  name: u.name,
                                  token: res.activationToken,
                                  expiresAt: res.activationExpiresAt,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void rejectPendingUser(u.id)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: USERS & GRANULAR PRIVILEGE MATRIX */}
      {isAdminAuthorized && tab === 'matrix' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* User Selector List */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0A6ED1]" />
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Organisation Directory ({orgUsers.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {orgUsers.map((u) => {
                const active = selectedUser?.id === u.id;
                const locked = isLocked(u);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => selectUserForEdit(u)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      active
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {u.name}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold shrink-0 ${
                          locked
                            ? 'text-rose-600'
                            : u.status === 'ACTIVE'
                              ? 'text-emerald-600'
                              : u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_ADMIN_APPROVAL'
                                ? 'text-amber-600'
                                : 'text-red-600'
                        }`}
                      >
                        {locked ? 'LOCKED' : u.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {u.roleTitle} · {u.department}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">
                      {u.email || u.mobile}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Granular Privilege Matrix Editor */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {selectedUser ? (
              <>
                <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <SlidersHorizontal className="w-4 h-4 text-[#0A6ED1]" />
                        Privilege Matrix — {selectedUser.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Configure module-by-module View, Add, Edit, Delete, Print, and Approve rights.
                        {selectedUser.failedLoginAttempts
                          ? ` · Failed password attempts: ${selectedUser.failedLoginAttempts}/3`
                          : ''}
                      </p>
                    </div>
                    {canEditMatrix && (
                      <div className="flex flex-wrap items-center gap-2">
                        {isLocked(selectedUser) && (
                          <button
                            type="button"
                            onClick={() => void unlockUserAccount(selectedUser.id)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <LockOpen className="w-3.5 h-3.5" />
                            Unlock Account
                          </button>
                        )}
                        {selectedUser.id !== activeUser?.id && !selectedUser.isSuperDeveloper && (
                          <button
                            type="button"
                            onClick={() => void toggleArchiveUser(selectedUser.id)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            {selectedUser.status === 'SUSPENDED' ? 'Reactivate User' : 'Soft-Archive (Suspend)'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void updateUserPrivileges(
                              selectedUser.id,
                              editDept,
                              editRoleTitle,
                              editMatrix,
                              editStatus,
                              isSuperDev ? editGranular : undefined
                            )
                          }
                          className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF]"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          Save Privilege Matrix
                        </button>
                      </div>
                    )}
                  </div>

                  {isLocked(selectedUser) && selectedUser.lockedUntil && (
                    <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
                      <span>
                        Account locked after 3 failed password attempts until{' '}
                        <span className="font-mono font-semibold">
                          {new Date(selectedUser.lockedUntil).toLocaleString()}
                        </span>
                        .
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Department</label>
                      <select
                        disabled={!canEditMatrix}
                        value={editDept}
                        onChange={(e) => setEditDept(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                      >
                        {DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Role Title</label>
                      <input
                        disabled={!canEditMatrix}
                        value={editRoleTitle}
                        onChange={(e) => setEditRoleTitle(e.target.value)}
                        className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Account Status</label>
                      <select
                        disabled={!canEditMatrix}
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as UserStatus)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                        <option value="PENDING_ADMIN_APPROVAL">PENDING_ADMIN_APPROVAL</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                        <option value="REJECTED">REJECTED</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-4 font-semibold">SAP ERP Module</th>
                        {actions.map((act) => (
                          <th key={act} className="py-2.5 px-3 font-semibold text-center capitalize">
                            {act}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {ALL_MODULES.filter((m) => m.key !== 'purge').map((mod) => (
                        <tr key={mod.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {mod.label}
                            </div>
                            <div className="text-[11px] text-slate-500">{mod.group}</div>
                          </td>
                          {actions.map((act) => {
                            const isDeleteLocked =
                              act === 'delete' && (mod.key === 'admin' || mod.key === 'purge');
                            const isPrintDefaulted =
                              act === 'print' && typeof editMatrix[mod.key]?.print !== 'boolean';
                            const isChecked = isDeleteLocked
                              ? false
                              : isPrintDefaulted
                                ? Boolean(editMatrix[mod.key]?.view)
                                : Boolean(editMatrix[mod.key]?.[act]);
                            return (
                              <td key={act} className="py-2.5 px-3 text-center">
                                <input
                                  type="checkbox"
                                  disabled={!canEditMatrix || isDeleteLocked || selectedUser.isSuperDeveloper}
                                  checked={isChecked}
                                  title={
                                    isDeleteLocked
                                      ? 'Locked by Lifetime Data Retention (Admin/Purge records cannot be deleted)'
                                      : act === 'print'
                                        ? 'Controls PDF, ZPL/ESC-POS thermal labels, Gate Passes, CoAs, and Slip prints'
                                        : act === 'delete'
                                          ? 'Controls action-level Delete buttons inside this module (Org history purge remains Super-Super Admin only)'
                                          : undefined
                                  }
                                  onChange={(e) => {
                                    if (isDeleteLocked) return;
                                    setEditMatrix({
                                      ...editMatrix,
                                      [mod.key]: {
                                        ...editMatrix[mod.key],
                                        [act]: e.target.checked,
                                      },
                                    });
                                  }}
                                  className="w-4 h-4 accent-[#0A6ED1] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Expandable 4-Level Granular Hierarchy (Super-Super Admin Configurable) */}
                {isSuperDev && (
                  <div className="border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowGranularHierarchy((v) => !v)}
                      className="w-full px-5 py-3 bg-slate-50/80 dark:bg-slate-950/60 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2 text-left transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {showGranularHierarchy ? (
                          <ChevronDown className="w-4 h-4 text-[#0A6ED1] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[#0A6ED1] shrink-0" />
                        )}
                        <Layers className="w-4 h-4 text-[#0A6ED1] shrink-0" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          4-Level Granular Overrides (Module → Stage → Transaction → Option)
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        {Object.keys(editGranular).length} active override(s)
                      </span>
                    </button>

                    {showGranularHierarchy && (
                      <div className="p-4 space-y-2">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                          Module permissions cascade down automatically. Click any cell to cycle: <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">INH</span> (Inherit) → <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">ALW</span> (Allow Override) → <span className="font-mono font-semibold text-rose-700 dark:text-rose-400">DNY</span> (Deny Override).
                        </p>
                        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                                <th className="py-2 px-3 font-semibold">Hierarchy Node (L1 → L4)</th>
                                {actions.map((act) => (
                                  <th key={act} className="py-2 px-2 font-semibold text-center whitespace-nowrap">
                                    {GRANULAR_ACTION_LABELS[act]}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {(() => {
                                const rows: React.ReactNode[] = [];
                                const renderNode = (node: GranularNode) => {
                                  const hasChildren = Boolean(node.children && node.children.length > 0);
                                  const isOpen = Boolean(expandedNodes[node.key]);
                                  const padClass =
                                    node.level === 1
                                      ? 'pl-3'
                                      : node.level === 2
                                        ? 'pl-7'
                                        : node.level === 3
                                          ? 'pl-11'
                                          : 'pl-14';
                                  rows.push(
                                    <tr
                                      key={node.key}
                                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                                    >
                                      <td className={`py-2 pr-3 ${padClass}`}>
                                        <div className="flex items-center gap-1.5">
                                          {hasChildren ? (
                                            <button
                                              type="button"
                                              onClick={() => toggleNodeExpand(node.key)}
                                              aria-label={`Toggle ${node.label}`}
                                              className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                                            >
                                              {isOpen ? (
                                                <ChevronDown className="w-3.5 h-3.5" />
                                              ) : (
                                                <ChevronRight className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                          ) : (
                                            <span className="w-4 inline-block shrink-0" />
                                          )}
                                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                            L{node.level}
                                          </span>
                                          <span
                                            className={
                                              node.level === 1
                                                ? 'font-semibold text-slate-900 dark:text-slate-100'
                                                : node.level === 2
                                                  ? 'font-medium text-slate-800 dark:text-slate-200'
                                                  : 'text-slate-700 dark:text-slate-300'
                                            }
                                          >
                                            {node.label}
                                          </span>
                                        </div>
                                      </td>
                                      {actions.map((act) => {
                                        const isAdminDelLock =
                                          act === 'delete' && node.module === 'admin';
                                        const flag = editGranular[node.key]?.[act];
                                        const label = isAdminDelLock
                                          ? 'LOCK'
                                          : flag === true
                                            ? 'ALW'
                                            : flag === false
                                              ? 'DNY'
                                              : 'INH';
                                        const tone = isAdminDelLock
                                          ? 'text-slate-400 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 cursor-not-allowed'
                                          : flag === true
                                            ? 'text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 font-semibold'
                                            : flag === false
                                              ? 'text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 font-semibold'
                                              : 'text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#0A6ED1]';
                                        return (
                                          <td key={act} className="py-1.5 px-1.5 text-center">
                                            <button
                                              type="button"
                                              disabled={!canEditMatrix || isAdminDelLock || selectedUser.isSuperDeveloper}
                                              onClick={() => cycleGranularFlag(node.key, act)}
                                              title={`${node.key} · ${GRANULAR_ACTION_LABELS[act]}: ${label}`}
                                              className={`min-w-[38px] px-1.5 py-0.5 rounded border font-mono text-[10px] transition-colors ${tone}`}
                                            >
                                              {label}
                                            </button>
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                  if (hasChildren && isOpen) {
                                    node.children?.forEach(renderNode);
                                  }
                                };
                                GRANULAR_PRIVILEGE_TREE.forEach(renderNode);
                                return rows;
                              })()}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="p-10 text-center text-xs text-slate-500">Select a user to configure privileges.</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2B: DEPARTMENT + DESIGNATION INDEPENDENT ROLE MATRIX TEMPLATES */}
      {isAdminAuthorized && tab === 'role_templates' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#0A6ED1]" />
                  Department × Designation Default Privilege Matrix
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure independent default View/Add/Edit/Delete/Approve rights for every department and designation tier in {activeOrganisation?.organisation_id}.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void saveRoleMatrix({
                    department: tplDept,
                    designation: tplDesignation,
                    matrix: tplMatrixDraft,
                    applyToExisting: tplApplyExisting,
                  })
                }
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                Save Role Template
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Department (19 Corporate Functions)</label>
                <select
                  value={tplDept}
                  onChange={(e) => loadRoleTemplateDraft(e.target.value, tplDesignation)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {CORPORATE_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Designation Tier (18-Step Ladder)</label>
                <select
                  value={tplDesignation}
                  onChange={(e) => loadRoleTemplateDraft(tplDept, e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {DESIGNATION_LADDER.map((des) => (
                    <option key={des} value={des}>{des}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplApplyExisting}
                    onChange={(e) => setTplApplyExisting(e.target.checked)}
                    className="accent-[#0A6ED1]"
                  />
                  Apply to existing users in this Dept &amp; Designation
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-[11px] flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Upward Approval Chain:</span>
              {buildApprovalChainForDesignation(tplDept, tplDesignation).map((step, i, arr) => (
                <React.Fragment key={step.tier}>
                  <span className="font-mono text-[#0A6ED1] dark:text-sky-400">
                    {step.tier} ({step.roles[0]} → {step.roles[step.roles.length - 1]})
                  </span>
                  {i < arr.length - 1 && <span className="text-slate-400">→</span>}
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4 font-semibold">Module</th>
                  {actions.map((act) => (
                    <th key={act} className="py-2.5 px-3 font-semibold text-center capitalize">{act}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {ALL_MODULES.filter((m) => m.key !== 'purge').map((mod) => (
                  <tr key={mod.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{mod.label}</div>
                      <div className="text-[11px] text-slate-500">{mod.group}</div>
                    </td>
                    {actions.map((act) => {
                      const locked = act === 'delete' && (mod.key === 'admin' || mod.key === 'purge');
                      return (
                        <td key={act} className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={locked ? false : Boolean(tplMatrixDraft[mod.key]?.[act])}
                            onChange={(e) => {
                              if (locked) return;
                              setTplMatrixDraft((prev) => ({
                                ...prev,
                                [mod.key]: {
                                  ...(prev[mod.key] || { view: false, add: false, edit: false, delete: false, approve: false }),
                                  [act]: e.target.checked,
                                },
                              }));
                            }}
                            className="w-4 h-4 accent-[#0A6ED1] disabled:opacity-40"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2C: DYNAMIC SCHEMA CUSTOMIZER & ONE-CLICK INDUSTRY PRESETS */}
      {isAdminAuthorized && tab === 'schema' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#0A6ED1]" />
                  Dynamic Schema Customizer &amp; One-Click Industry Presets
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tailor active modules, rename headers/fields, hide unused columns, and auto-configure the specialized Industry Operations module for {activeOrganisation?.organisation_id}.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void saveOrganisationSchema({
                    orgId: activeOrganisation?.organisation_id,
                    presetKey: schemaPresetKey,
                    enabledModules: schemaEnabledModules,
                    schemaConfig: {
                      presetKey: schemaPresetKey,
                      moduleLabels: schemaModuleLabels,
                      fieldLabels: schemaFieldLabels,
                      hiddenFields: schemaHiddenFields,
                      specializedModuleTitle: schemaSpecializedTitle,
                      specializedModuleMode: schemaSpecializedMode,
                      featureFlags: schemaFeatureFlags,
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                Save Tenant Schema &amp; Preset
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {ONE_CLICK_INDUSTRY_PRESETS.map((preset) => {
                const selected = schemaPresetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyOneClickPreset(preset.key)}
                    className={`text-left p-3.5 rounded-lg border transition-colors text-xs space-y-1 ${
                      selected
                        ? 'border-[#0A6ED1] bg-sky-50/70 dark:bg-sky-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                      <span>{preset.label}</span>
                      {selected && <span className="text-[10px] font-mono text-[#0A6ED1]">ACTIVE</span>}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{preset.description}</p>
                    <div className="text-[10px] font-mono text-[#0A6ED1] dark:text-sky-400 pt-1">
                      + {preset.specializedModuleTitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Active Modules & Renamed Headers */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                Enabled Modules &amp; Custom Sidebar Headers
              </h4>
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {ALL_MODULES.filter((m) => m.key !== 'purge').map((mod) => {
                  const enabled = schemaEnabledModules.includes(mod.key);
                  return (
                    <div key={mod.key} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => {
                          setSchemaEnabledModules((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, mod.key]))
                              : prev.filter((k) => k !== mod.key)
                          );
                        }}
                        className="accent-[#0A6ED1] shrink-0"
                      />
                      <span className="w-20 font-mono text-[10px] text-slate-500 uppercase shrink-0">{mod.key}</span>
                      <input
                        value={schemaModuleLabels[mod.key] ?? ''}
                        onChange={(e) =>
                          setSchemaModuleLabels((prev) => ({
                            ...prev,
                            [mod.key]: e.target.value,
                          }))
                        }
                        placeholder={mod.label}
                        className="flex-1 h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Field Label Overrides & Hidden Field Toggles */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  Specialized Industry Module Header
                </h4>
                <input
                  value={schemaSpecializedTitle}
                  onChange={(e) => setSchemaSpecializedTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  Custom Field Labels
                </h4>
                {[
                  { key: 'batchNumber', fallback: 'Batch No.' },
                  { key: 'arNumber', fallback: 'AR No.' },
                  { key: 'formulaLabel', fallback: 'Master Formula / BOM' },
                  { key: 'qcStatus', fallback: 'QC / Quarantine Status' },
                ].map((f) => (
                  <div key={f.key} className="flex items-center gap-2">
                    <span className="w-28 font-mono text-[10px] text-slate-500 shrink-0">{f.key}</span>
                    <input
                      value={schemaFieldLabels[f.key] ?? ''}
                      onChange={(e) =>
                        setSchemaFieldLabels((prev) => ({
                          ...prev,
                          [f.key]: e.target.value,
                        }))
                      }
                      placeholder={f.fallback}
                      className="flex-1 h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  Hide Unused Fields (Per Organisation)
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'potencyPct', label: 'Potency (%)' },
                    { key: 'lodPct', label: 'LOD (%)' },
                    { key: 'arNumber', label: 'AR No.' },
                    { key: 'mfrCode', label: 'MFR Code' },
                    { key: 'sealNumber', label: 'Gate Seal No.' },
                    { key: 'posSchemeCode', label: 'POS Scheme Code' },
                    { key: 'sprintVelocity', label: 'Sprint Velocity' },
                    { key: 'boqItemCode', label: 'BOQ Item Code' },
                  ].map((f) => {
                    const hidden = schemaHiddenFields.includes(f.key);
                    return (
                      <label key={f.key} className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hidden}
                          onChange={(e) =>
                            setSchemaHiddenFields((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, f.key]))
                                : prev.filter((k) => k !== f.key)
                            )
                          }
                          className="accent-[#0A6ED1]"
                        />
                        <span className="text-[11px]">{f.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: HIERARCHICAL PASSWORD RESET TICKETS */}
      {(isAdminAuthorized || isDeptManager) && tab === 'resets' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0A6ED1]" />
              Hierarchical Forgot Password Approval Queue
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zero email/OTP recovery: Department Managers recommend pending tickets, and Organisation Admin final approval sets the new 8-character password and clears any active 3-hour lockout.
            </p>
          </div>

          {passwordResetTickets.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No password reset requests found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4 font-semibold">User &amp; Dept</th>
                    <th className="py-2.5 px-3 font-semibold">Org ID</th>
                    <th className="py-2.5 px-3 font-semibold">Requested At</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Manager / Admin Review</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {passwordResetTickets.map((t) => {
                    const isPending = t.status === 'PENDING_MANAGER_REVIEW';
                    const isMgrApproved = t.status === 'PENDING_ADMIN_APPROVAL';
                    const tone =
                      t.status === 'APPROVED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : t.status === 'REJECTED'
                          ? 'text-rose-600 dark:text-rose-400'
                          : t.status === 'PENDING_ADMIN_APPROVAL'
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-amber-600 dark:text-amber-400';

                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {t.userName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {t.userIdentifier} · {t.department}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">
                          {t.organisation_id}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {new Date(t.requestedAt).toLocaleString()}
                        </td>
                        <td className={`py-3 px-3 font-mono text-[11px] font-semibold ${tone}`}>
                          {t.status}
                        </td>
                        <td className="py-3 px-3 text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                          {t.managerReviewedBy && (
                            <div>Manager: {t.managerReviewedBy}</div>
                          )}
                          {t.managerNote && (
                            <div className="italic">{t.managerNote}</div>
                          )}
                          {t.adminDecidedBy && (
                            <div>Admin: {t.adminDecidedBy}</div>
                          )}
                          {t.adminNote && (
                            <div className="italic">{t.adminNote}</div>
                          )}
                          {!t.managerReviewedBy && !t.adminDecidedBy && <span>Awaiting review</span>}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {isPending && (isDeptManager || isAdminAuthorized) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void managerApproveResetTicket(t.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-sky-600 text-white hover:bg-sky-700 whitespace-nowrap"
                              >
                                Manager Recommend
                              </button>
                            )}
                            {(isPending || isMgrApproved) && isAdminAuthorized && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void adminApproveResetTicket(t.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                              >
                                Admin Final Approve
                              </button>
                            )}
                            {(isPending || isMgrApproved) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void rejectResetTicket(t.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                              >
                                Reject
                              </button>
                            )}
                            {!isPending && !isMgrApproved && (
                              <span className="text-[11px] text-slate-400">Closed</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT TRAIL LOG */}
      {(isAdminAuthorized || canViewAuditOnly) && tab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Immutable Enterprise Audit Trail — {activeOrganisation?.organisation_id}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Records every user sign-in, transaction, approval, and cross-module automation with Old Value → New Value.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter user, module, ref..."
                  className="h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              {!isGuestMode && (
                <>
                  <button
                    type="button"
                    onClick={() => exportAuditTrail(filteredAudit, activeOrganisation?.organisation_id || 'ORG', 'excel')}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => exportAuditTrail(filteredAudit, activeOrganisation?.organisation_id || 'ORG', 'pdf')}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Timestamp</th>
                  <th className="py-2.5 px-3 font-semibold">User &amp; Role</th>
                  <th className="py-2.5 px-3 font-semibold">Module</th>
                  <th className="py-2.5 px-3 font-semibold">Action</th>
                  <th className="py-2.5 px-3 font-semibold">Record Ref</th>
                  <th className="py-2.5 px-3 font-semibold">Old Value</th>
                  <th className="py-2.5 px-3 font-semibold">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredAudit.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-data">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{log.userName}</div>
                      <div className="text-[11px] text-slate-500">{log.userRole}</div>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {log.module}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] font-semibold whitespace-nowrap">
                      <span
                        className={
                          log.action === 'AUTOMATION'
                            ? 'text-[#0A6ED1] dark:text-sky-400'
                            : log.action === 'APPROVE'
                              ? 'text-emerald-600'
                              : log.action === 'REJECT'
                                ? 'text-red-600'
                                : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {log.recordRef}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                      {log.oldValue}
                    </td>
                    <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 max-w-[280px]">
                      {log.newValue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: REGISTER NEW ORGANISATION (SUPER-SUPER DEVELOPER EXCLUSIVE) */}
      {isSuperDev && tab === 'organisations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleCreateOrgSubmit(e)}
            className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 text-xs"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#0A6ED1]" />
                Register New Tenant Organisation (Super-Super Developer Only)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Provision an isolated Organisation ID, select its Industry Type preset, assign active ERP modules, and create its primary Organisation Admin.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Organisation ID *
                </label>
                <input
                  required
                  value={orgForm.organisation_id}
                  onChange={(e) => setOrgForm({ ...orgForm, organisation_id: e.target.value.toUpperCase() })}
                  placeholder="e.g., ORG-205"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Industry Type *
                </label>
                <select
                  value={orgForm.industry}
                  onChange={(e) => setOrgForm({ ...orgForm, industry: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {INDUSTRY_PRESETS.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Organisation Legal Name *
                </label>
                <input
                  required
                  value={orgForm.name}
                  onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  placeholder="e.g., Apex Industrial Solutions Pvt Ltd"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">City</label>
                <input
                  value={orgForm.city}
                  onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })}
                  placeholder="e.g., Pune"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">GSTIN</label>
                <input
                  value={orgForm.gstin}
                  onChange={(e) => setOrgForm({ ...orgForm, gstin: e.target.value.toUpperCase() })}
                  placeholder="27AAAAA0000A1Z5"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Primary Organisation Admin Account
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Admin Full Name *
                  </label>
                  <input
                    required
                    value={orgForm.adminName}
                    onChange={(e) => setOrgForm({ ...orgForm, adminName: e.target.value })}
                    placeholder="e.g., Rajesh Sharma"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Admin Password (Exact 8 chars) *
                  </label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={8}
                    value={orgForm.adminPassword}
                    onChange={(e) => setOrgForm({ ...orgForm, adminPassword: e.target.value })}
                    placeholder="8 characters"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Admin Email ID
                  </label>
                  <input
                    type="email"
                    value={orgForm.adminEmail}
                    onChange={(e) => setOrgForm({ ...orgForm, adminEmail: e.target.value })}
                    placeholder="admin@company.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Admin Mobile Number
                  </label>
                  <input
                    value={orgForm.adminMobile}
                    onChange={(e) => setOrgForm({ ...orgForm, adminMobile: e.target.value })}
                    placeholder="+9198XXXXXXXX"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Active ERP Modules ({orgForm.enabledModules.length}/{ASSIGNABLE_MODULES.length})
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOrgForm({ ...orgForm, enabledModules: [...ASSIGNABLE_MODULES] })}
                    className="text-[11px] font-semibold text-[#0A6ED1] hover:underline"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrgForm({ ...orgForm, enabledModules: ['dashboard', 'my_rights', 'admin'] })}
                    className="text-[11px] font-semibold text-slate-500 hover:underline"
                  >
                    Core Only
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {ALL_MODULES.filter((m) => m.key !== 'purge').map((mod) => (
                  <label
                    key={mod.key}
                    className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={orgForm.enabledModules.includes(mod.key)}
                      onChange={() => toggleOrgModule(mod.key)}
                      className="accent-[#0A6ED1]"
                    />
                    <span className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                      {mod.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {orgMsg && (
              <div
                className={`text-xs font-medium px-3 py-2 rounded-lg ${
                  orgMsg.tone === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                }`}
              >
                {orgMsg.text}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                Register Organisation
              </button>
            </div>
          </form>

          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100">
              Registered Tenants ({knownOrganisations.length})
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
              {knownOrganisations.map((org) => (
                <div key={org.organisation_id} className="px-4 py-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">
                      {org.organisation_id}
                    </span>
                    <span className="text-[10px] text-slate-500">{org.city || '—'}</span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{org.name}</div>
                  <div className="text-[11px] text-slate-500">{org.industry}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: DIRECT INVENTORY BULK IMPORT (SUPER-SUPER DEVELOPER EXCLUSIVE) */}
      {isSuperDev && tab === 'bulk_import' && <InventoryBulkImportTool />}

      {/* TAB 7: MASTER OVERRIDE CONSOLE (SUPER ADMIN & SUPER-SUPER ADMIN) */}
      {isAdminAuthorized && tab === 'master_override' && <MasterOverridePanel />}

      {/* TAB 7A: LABEL TEMPLATE DESIGNER (SUPER ADMIN & SUPER-SUPER ADMIN) */}
      {isAdminAuthorized && tab === 'label_designer' && <LabelTemplateDesignerPanel />}

      {/* TAB 7B: WEIGHING BALANCE HARDWARE SETUP (SUPER-SUPER DEVELOPER EXCLUSIVE) */}
      {isSuperDev && tab === 'balance_setup' && <WeighingBalanceSetupPanel />}

      {/* TAB 8: SYSTEM DIAGNOSTICS & RECTIFICATION (SUPER-SUPER DEVELOPER EXCLUSIVE) */}
      {isSuperDev && tab === 'diagnostics' && <SystemDiagnosticsPanel />}

      {/* TAB 8B: E-SIGN VERIFICATION REPORT (ADMIN & SUPER-SUPER DEVELOPER) */}
      {isAdminAuthorized && tab === 'esign_report' && <ESignVerificationReportPanel />}

      {/* TAB 9: CENTRALIZED INTEGRATION MANAGEMENT & DELEGATION HUB (SUPER-SUPER ADMIN + DELEGATED ADMINS) */}
      {(isSuperDev || isAdminAuthorized) && tab === 'integrations' && <SuperIntegrationHubPanel />}

      {/* MODAL: DIRECT CREATE USER BY ORGANISATION ADMIN */}
      {showCreateUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleDirectCreateSubmit(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0A6ED1]" />
                Direct Create Active User — {activeOrganisation?.organisation_id}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateUserModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  required
                  value={createUserForm.name}
                  onChange={(e) => setCreateUserForm({ ...createUserForm, name: e.target.value })}
                  placeholder="e.g., Anita Verma"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Email ID
                  </label>
                  <input
                    type="email"
                    value={createUserForm.email}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, email: e.target.value })}
                    placeholder="user@org.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Mobile Number
                  </label>
                  <input
                    value={createUserForm.mobile}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, mobile: e.target.value })}
                    placeholder="+9198XXXXXXXX"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <select
                    value={createUserForm.department}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      setCreateUserForm({
                        ...createUserForm,
                        department: nextDept,
                        roleTemplate: inferRoleTemplateFromDesignation(nextDept, createUserForm.designation),
                      });
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {CORPORATE_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Designation Tier
                  </label>
                  <select
                    value={createUserForm.designation}
                    onChange={(e) => {
                      const nextDes = e.target.value;
                      setCreateUserForm({
                        ...createUserForm,
                        designation: nextDes,
                        roleTemplate: inferRoleTemplateFromDesignation(createUserForm.department, nextDes),
                      });
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {DESIGNATION_LADDER.map((des) => (
                      <option key={des} value={des}>
                        {des}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Role Preset
                </label>
                <select
                  value={createUserForm.roleTemplate}
                  onChange={(e) =>
                    setCreateUserForm({
                      ...createUserForm,
                      roleTemplate: e.target.value as RoleTemplate,
                    })
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ROLE_PRESETS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-2.5 py-2 text-[10px] text-slate-500">
                <strong className="text-slate-700 dark:text-slate-300">Escalation Chain:</strong>{' '}
                {buildApprovalChainForDesignation(createUserForm.department, createUserForm.designation)
                  .map((s) => s.tier)
                  .join(' → ')}
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Password (Optional — 8 chars, or leave blank for one-time activation token)
                </label>
                <input
                  type="password"
                  maxLength={8}
                  value={createUserForm.password}
                  onChange={(e) => setCreateUserForm({ ...createUserForm, password: e.target.value })}
                  placeholder="Leave blank to issue activation token"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              {createUserErr && (
                <div className="text-rose-600 dark:text-rose-400 font-medium">{createUserErr}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateUserModal(false)}
                className="h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="h-9 px-4 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-60"
              >
                Create &amp; Activate User
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
