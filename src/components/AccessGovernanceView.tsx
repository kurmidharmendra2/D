import React, { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import {
  ALL_MATERIAL_GROUPS,
  ALL_OPERATIONAL_AREAS,
  INVENTORY_COLUMN_DEFAULTS,
  MFR_COLUMN_DEFAULTS,
  ROLE_LABELS,
  ROLE_RIGHTS_SUMMARY,
} from '../data/governanceDefaults';
import {
  ORGANIZATION_NATURES,
  ORGANIZATION_PROFILES,
} from '../data/organizationProfiles';
import type {
  AllowedUserDoc,
  HeaderColumnConfig,
  OrganizationNature,
  StaffRole,
} from '../types/inventory';

type GovernanceTab = 'users' | 'headers';

export const AccessGovernanceView: React.FC<{
  initialSubTab?: GovernanceTab;
}> = ({ initialSubTab = 'users' }) => {
  const {
    allowedUsers,
    activeStaffUser,
    allWarehouses,
    headerConfig,
    orgProfile,
    organizationId,
    orgMismatchReason,
    permissions,
    pendingApprovalsCount,
    loginAsStaffProfile,
    applyOrganizationProfile,
    addAllowedUser,
    updateAllowedUser,
    removeAllowedUser,
    updateHeaderConfig,
  } = useInventory();

  const [subTab, setSubTab] = useState<GovernanceTab>(initialSubTab);

  // User Modal state
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<AllowedUserDoc | null>(null);
  const [userReason, setUserReason] = useState('Assigned operational access scope');
  const [queueForAdminReview, setQueueForAdminReview] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<AllowedUserDoc | null>(null);
  const [deleteUserReason, setDeleteUserReason] = useState('');
  const [userForm, setUserForm] = useState({
    employeeId: 'OPR-312',
    displayName: 'Warehouse Staff',
    email: 'staff@dharmendra-ops.example',
    role: 'Operator' as StaffRole,
    organizationId: organizationId || 'ORG-PH-183',
    allowedOrganizationsText: '',
    allowedAreas: ['Daily Operations', 'RM Inventory', 'Mobile Floor'] as string[],
    allowedLocations: ['WH01'] as string[],
    allowedGroups: ['Excipient', 'Coating', 'Solvent'] as string[],
    canModifyHeaders: false,
    canRectifyData: false,
    status: 'Active' as 'Active' | 'Suspended',
  });

  // Organization Nature & ID draft state
  const [selectedNature, setSelectedNature] = useState<OrganizationNature>(
    headerConfig?.organizationNature ?? 'Pharma'
  );
  const [draftOrgId, setDraftOrgId] = useState<string>(
    headerConfig?.organizationId ?? organizationId ?? 'ORG-PH-183'
  );
  const [draftOrgTitle, setDraftOrgTitle] = useState<string>(
    headerConfig?.appTitle ?? 'Dharmendra'
  );
  const [orgApplyReason, setOrgApplyReason] = useState<string>(
    'Configured Organization Nature, ID & domain display headers'
  );

  // Header Modification draft state
  const [appTitle, setAppTitle] = useState(headerConfig?.appTitle ?? 'Dharmendra');
  const [workspaceSubtitle, setWorkspaceSubtitle] = useState(
    headerConfig?.workspaceSubtitle ?? orgProfile.defaultSubtitle
  );
  const [entityHeaderLabel, setEntityHeaderLabel] = useState(
    headerConfig?.entityHeaderLabel ?? orgProfile.defaultEntityLabel
  );
  const [divisionHeaderLabel, setDivisionHeaderLabel] = useState(
    headerConfig?.divisionHeaderLabel ?? orgProfile.defaultDivisionLabel
  );
  const [storeHeaderLabel, setStoreHeaderLabel] = useState(
    headerConfig?.storeHeaderLabel ?? orgProfile.defaultStoreLabel
  );
  const [reportFooterNote, setReportFooterNote] = useState(
    headerConfig?.reportFooterNote ?? orgProfile.defaultReportFooter
  );
  const [invCols, setInvCols] = useState<HeaderColumnConfig[]>(
    headerConfig?.inventoryColumns ?? INVENTORY_COLUMN_DEFAULTS
  );
  const [mfrCols, setMfrCols] = useState<HeaderColumnConfig[]>(
    headerConfig?.mfrColumns ?? MFR_COLUMN_DEFAULTS
  );
  const [headerReason, setHeaderReason] = useState('');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!headerConfig) return;
    setAppTitle(headerConfig.appTitle);
    setWorkspaceSubtitle(headerConfig.workspaceSubtitle);
    setEntityHeaderLabel(headerConfig.entityHeaderLabel);
    setDivisionHeaderLabel(headerConfig.divisionHeaderLabel);
    setStoreHeaderLabel(headerConfig.storeHeaderLabel);
    setReportFooterNote(headerConfig.reportFooterNote);
    setInvCols(headerConfig.inventoryColumns);
    setMfrCols(headerConfig.mfrColumns);
    if (headerConfig.organizationNature) {
      setSelectedNature(headerConfig.organizationNature);
    }
    if (headerConfig.organizationId) {
      setDraftOrgId(headerConfig.organizationId);
    }
    setDraftOrgTitle(headerConfig.appTitle);
  }, [headerConfig]);

  const locationOptions = [
    'ALL',
    ...Array.from(new Set(allWarehouses.map((w) => w.code))),
  ];

  const openNewUserModal = () => {
    setEditingUser(null);
    setUserForm({
      employeeId: `OPR-${Math.floor(310 + Math.random() * 680)}`,
      displayName: '',
      email: '',
      role: 'Operator',
      organizationId: organizationId || 'ORG-PH-183',
      allowedOrganizationsText: '',
      allowedAreas: ['Daily Operations', 'RM Inventory', 'Mobile Floor'],
      allowedLocations: [allWarehouses[0]?.code || 'WH01'],
      allowedGroups: ['Excipient', 'Coating'],
      canModifyHeaders: false,
      canRectifyData: false,
      status: 'Active',
    });
    setUserReason('Added limited user access by Organization ID, Area, Location & Employee ID');
    setQueueForAdminReview(false);
    setShowUserModal(true);
  };

  const openEditUserModal = (u: AllowedUserDoc) => {
    setEditingUser(u);
    setUserForm({
      employeeId: u.employeeId,
      displayName: u.displayName,
      email: u.email,
      role: u.role,
      organizationId: u.organizationId || 'ALL',
      allowedOrganizationsText: (u.allowedOrganizations ?? []).join(', '),
      allowedAreas: [...u.allowedAreas],
      allowedLocations: [...u.allowedLocations],
      allowedGroups: [...u.allowedGroups],
      canModifyHeaders: u.canModifyHeaders,
      canRectifyData: u.canRectifyData,
      status: u.status,
    });
    setUserReason(`Updated permissions & organization scope for ${u.employeeId}`);
    setQueueForAdminReview(false);
    setShowUserModal(true);
  };

  const toggleArrayVal = (
    arr: string[],
    val: string,
    setter: (next: string[]) => void
  ) => {
    if (val === 'ALL') {
      setter(arr.includes('ALL') ? [] : ['ALL']);
      return;
    }
    const clean = arr.filter((x) => x !== 'ALL');
    if (clean.includes(val)) {
      setter(clean.filter((x) => x !== val));
    } else {
      setter([...clean, val]);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const extraOrgs = userForm.allowedOrganizationsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const primaryOrg = userForm.organizationId.trim() || organizationId || 'ORG-PH-183';
    const payload = {
      employeeId: userForm.employeeId,
      displayName: userForm.displayName,
      email: userForm.email,
      role: userForm.role,
      organizationId: primaryOrg,
      allowedOrganizations: Array.from(new Set([primaryOrg, ...extraOrgs])),
      allowedAreas: userForm.allowedAreas.length ? userForm.allowedAreas : ['Daily Operations'],
      allowedLocations: userForm.allowedLocations.length ? userForm.allowedLocations : ['WH01'],
      allowedGroups: userForm.allowedGroups.length ? userForm.allowedGroups : ['ALL'],
      canModifyHeaders: userForm.canModifyHeaders,
      canRectifyData: userForm.canRectifyData,
      status: userForm.status,
    };

    const isAdmin = activeStaffUser?.role === 'Admin';
    const opts = isAdmin && queueForAdminReview ? { queueForReview: true } : undefined;
    const ok = editingUser
      ? await updateAllowedUser(editingUser.id, payload, userReason, opts)
      : await addAllowedUser(payload, userReason, opts);

    if (ok) {
      setShowUserModal(false);
    }
  };

  const handleConfirmDeleteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTargetUser) return;
    const ok = await removeAllowedUser(
      deleteTargetUser.id,
      deleteUserReason.trim() || `Removed staff access for ${deleteTargetUser.employeeId}`
    );
    if (ok) {
      setDeleteTargetUser(null);
      setDeleteUserReason('');
    }
  };

  const handleApplyOrgProfile = async () => {
    await applyOrganizationProfile(
      selectedNature,
      draftOrgId.trim() || ORGANIZATION_PROFILES[selectedNature].defaultOrgId,
      draftOrgTitle.trim() || undefined,
      orgApplyReason.trim() ||
        `Switched organization profile to ${selectedNature} (${draftOrgId.trim()})`
    );
  };

  const handleSaveHeaders = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await updateHeaderConfig(
      {
        appTitle,
        workspaceSubtitle,
        entityHeaderLabel,
        divisionHeaderLabel,
        storeHeaderLabel,
        reportFooterNote,
        organizationNature: selectedNature,
        organizationId: draftOrgId.trim() || organizationId,
        inventoryColumns: invCols,
        mfrColumns: mfrCols,
      },
      headerReason
    );
    if (ok) {
      setHeaderReason('');
    }
  };

  const handleResetHeaders = async () => {
    await applyOrganizationProfile(
      'Pharma',
      'ORG-PH-183',
      'Dharmendra',
      headerReason.trim() || 'Restored default Pharma headers (ORG-PH-183)'
    );
    setHeaderReason('');
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'users'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Allowed Users &amp; Roles
          </button>
          <button
            type="button"
            onClick={() => setSubTab('headers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'headers'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Header Modification &amp; Allowed Data
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          Org:{' '}
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {organizationId}
          </span>{' '}
          ({orgProfile.shortLabel}) · Active Staff:{' '}
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {activeStaffUser?.employeeId}
          </span>{' '}
          · {activeStaffUser?.role}
        </div>
      </div>

      {orgMismatchReason && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4 text-xs text-amber-800 dark:text-amber-300">
          {orgMismatchReason}
        </div>
      )}

      {subTab === 'users' && (
        <div className="space-y-6">
          {/* Role Rights Matrix */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Role Permissions &amp; Operational Rights Matrix
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Each staff account combines a Role with explicit Organization ID, Area, Warehouse Location, and Material Group boundaries.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">Role</th>
                    <th className="py-2.5 px-3 font-medium text-center">Manage Users</th>
                    <th className="py-2.5 px-3 font-medium text-center">Modify Headers</th>
                    <th className="py-2.5 px-3 font-medium text-center">Rectify Data (Audit)</th>
                    <th className="py-2.5 px-3 font-medium text-center">QC Release</th>
                    <th className="py-2.5 px-3 font-medium text-center">Receive / Scan</th>
                    <th className="py-2.5 px-3 font-medium text-center">Edit MFR / PO</th>
                    <th className="py-2.5 px-3 font-medium text-center">Delete Lots</th>
                    <th className="py-2.5 px-3 font-medium">Operational Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(Object.keys(ROLE_RIGHTS_SUMMARY) as StaffRole[]).map((role) => {
                    const r = ROLE_RIGHTS_SUMMARY[role];
                    return (
                      <tr key={role} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {role}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canManageUsers ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canModifyHeadersDefault ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canRectifyDefault ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canApproveQc ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canReceiveStock ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canEditMfr || r.canCreatePo ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.canDeleteLot ? 'Yes' : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 min-w-[260px]">
                          {r.summary}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Authorized Users Directory */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Authorized Staff Allowlist (By Organization ID, Employee ID, Area, Location &amp; Group)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mandatory Admin Approval enforced for any new User Adding, Modification, or Deletion. Users only view data matching their assigned Organization ID and allowed Areas/Locations.
                </p>
              </div>
              {permissions.canProposeUserChanges ? (
                <button
                  type="button"
                  onClick={openNewUserModal}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {activeStaffUser?.role === 'Admin' ? 'Add Allowed User' : 'Request New User'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Lock className="w-3.5 h-3.5" />
                  Read-only directory ({pendingApprovalsCount} pending approvals)
                </span>
              )}
            </div>

            {activeStaffUser?.role !== 'Admin' && permissions.canProposeUserChanges && (
              <div className="px-5 py-2.5 bg-amber-50/80 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-900/60 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  Mandatory Admin Approval active: As {activeStaffUser?.role}, any new User Adding, Modification, or Deletion you submit goes to the Admin Approvals queue ({pendingApprovalsCount} pending) before taking effect.
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">Employee ID</th>
                    <th className="py-2.5 px-3 font-medium">Staff Name &amp; Email</th>
                    <th className="py-2.5 px-3 font-medium">Role</th>
                    <th className="py-2.5 px-3 font-medium">Organization ID</th>
                    <th className="py-2.5 px-3 font-medium">Allowed Areas</th>
                    <th className="py-2.5 px-3 font-medium">Allowed Locations</th>
                    <th className="py-2.5 px-3 font-medium">Allowed Groups</th>
                    <th className="py-2.5 px-3 font-medium">Data &amp; Header Rights</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {allowedUsers.map((u) => {
                    const isCurrent = activeStaffUser?.id === u.id;
                    const orgScopeLabel =
                      u.allowedOrganizations && u.allowedOrganizations.length > 0
                        ? u.allowedOrganizations.join(', ')
                        : u.organizationId || 'ALL';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {u.employeeId}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {u.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {u.email}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {u.role}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {orgScopeLabel}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[190px] truncate">
                          {u.allowedAreas.join(', ')}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {u.allowedLocations.join(', ')}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[160px] truncate">
                          {u.allowedGroups.join(', ')}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {u.canRectifyData ? 'Rectify' : 'No Rectify'} ·{' '}
                          {u.canModifyHeaders ? 'Headers' : 'No Headers'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={
                              u.status === 'Active'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : 'text-red-600 dark:text-red-400 font-medium'
                            }
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                          {u.status === 'Active' && (
                            <button
                              type="button"
                              disabled={isCurrent}
                              onClick={() =>
                                void loginAsStaffProfile(
                                  u.id,
                                  `Switched session to ${u.employeeId} (${u.role})`
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap ${
                                isCurrent
                                  ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {isCurrent ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Active
                                </>
                              ) : (
                                <>
                                  <KeyRound className="w-3 h-3" />
                                  Login as Role
                                </>
                              )}
                            </button>
                          )}
                          {permissions.canProposeUserChanges && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditUserModal(u)}
                                aria-label={`Edit ${u.employeeId}`}
                                title={
                                  activeStaffUser?.role === 'Admin'
                                    ? `Edit ${u.employeeId}`
                                    : `Request modification for ${u.employeeId} (Admin Approval required)`
                                }
                                className="inline-flex items-center p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={activeStaffUser?.role !== 'Admin' && u.role === 'Admin'}
                                onClick={() => {
                                  setDeleteTargetUser(u);
                                  setDeleteUserReason(`Revoke staff access for ${u.employeeId} (${u.displayName})`);
                                }}
                                aria-label={`Revoke ${u.employeeId}`}
                                title={
                                  activeStaffUser?.role !== 'Admin' && u.role === 'Admin'
                                    ? 'Only an Admin can remove an Admin account'
                                    : activeStaffUser?.role === 'Admin'
                                      ? `Delete ${u.employeeId}`
                                      : `Request deletion of ${u.employeeId} (Admin Approval required)`
                                }
                                className="inline-flex items-center p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'headers' && (
        <div className="space-y-6">
          {!permissions.canModifyHeaders && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Read-only view: Your active role ({activeStaffUser?.role}) does not allow Header or Organization Profile modification. Switch to Admin or Manager to apply changes.
              </span>
            </div>
          )}

          {/* Multi-Industry Organization Profile (Nature & ID) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Organization Profile — Industry Nature &amp; Organization ID
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure this workspace for Manufacturing, Service, Operations, Pharma, Automobile, Domestic, IT, Grocery, Garments, Electrical, Government, or Custom. Headings, terminology, and Excel/PDF reports update automatically.
                </p>
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                Active: {organizationId} · {orgProfile.shortLabel}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Organization Nature</label>
                <select
                  disabled={!permissions.canModifyHeaders}
                  value={selectedNature}
                  onChange={(e) => {
                    const nextNature = e.target.value as OrganizationNature;
                    setSelectedNature(nextNature);
                    setDraftOrgId(ORGANIZATION_PROFILES[nextNature].defaultOrgId);
                  }}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                >
                  {ORGANIZATION_NATURES.map((nat) => (
                    <option key={nat} value={nat}>
                      {ORGANIZATION_PROFILES[nat].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">Organization ID</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={draftOrgId}
                  onChange={(e) => setDraftOrgId(e.target.value)}
                  placeholder="e.g. ORG-AUTO-401"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">Organization / Brand Title</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={draftOrgTitle}
                  onChange={(e) => setDraftOrgTitle(e.target.value)}
                  placeholder="Dharmendra"
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">Audit Reason</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={orgApplyReason}
                  onChange={(e) => setOrgApplyReason(e.target.value)}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-slate-600 dark:text-slate-300 space-y-0.5">
                <div>
                  Preview Profile:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {ORGANIZATION_PROFILES[selectedNature].label}
                  </strong>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Headings: {ORGANIZATION_PROFILES[selectedNature].terms.inventoryHeading} ·{' '}
                  {ORGANIZATION_PROFILES[selectedNature].terms.bomHeading} · Stages:{' '}
                  {ORGANIZATION_PROFILES[selectedNature].terms.stages.approved} /{' '}
                  {ORGANIZATION_PROFILES[selectedNature].terms.stages.quarantine} /{' '}
                  {ORGANIZATION_PROFILES[selectedNature].terms.stages.undertest}
                </div>
              </div>
              {permissions.canModifyHeaders && (
                <button
                  type="button"
                  onClick={() => void handleApplyOrgProfile()}
                  className="h-9 px-4 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  Apply Organization Nature, ID &amp; Headings
                </button>
              )}
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveHeaders(e)} className="space-y-6">
            {/* Top Workspace & Report Headers */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Top Navigation &amp; Plant Header Labels
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Modify plant title, entity/division/store headers, and PDF report labels. All updates are logged with Audit Trail.
                </p>
              </div>
              {permissions.canModifyHeaders && (
                <button
                  type="button"
                  onClick={() => void handleResetHeaders()}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">App Brand Header</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={appTitle}
                  onChange={(e) => setAppTitle(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Workspace Header Subtitle</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={workspaceSubtitle}
                  onChange={(e) => setWorkspaceSubtitle(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Report Footer Note</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={reportFooterNote}
                  onChange={(e) => setReportFooterNote(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Entity Label</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={entityHeaderLabel}
                  onChange={(e) => setEntityHeaderLabel(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Division Label</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={divisionHeaderLabel}
                  onChange={(e) => setDivisionHeaderLabel(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Store Label</label>
                <input
                  disabled={!permissions.canModifyHeaders}
                  value={storeHeaderLabel}
                  onChange={(e) => setStoreHeaderLabel(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* RM Inventory Column Headers & Allowed Data Toggles */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                RM Inventory Column Headers &amp; Allowed Data Visibility
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rename any spreadsheet column header or disable/restrict specific data columns across tables and exports.
              </p>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {invCols.map((col, idx) => (
                <div
                  key={col.key}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-slate-500">{col.defaultLabel}</span>
                    <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!permissions.canModifyHeaders}
                        checked={col.visible}
                        onChange={(e) => {
                          const next = [...invCols];
                          next[idx] = { ...col, visible: e.target.checked };
                          setInvCols(next);
                        }}
                      />
                      Allowed
                    </label>
                  </div>
                  <input
                    disabled={!permissions.canModifyHeaders}
                    value={col.label}
                    onChange={(e) => {
                      const next = [...invCols];
                      next[idx] = { ...col, label: e.target.value };
                      setInvCols(next);
                    }}
                    className="w-full h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* MFR / BOM Column Headers */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                MFR &amp; BOM Column Headers &amp; Allowed Data Visibility
              </h3>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {mfrCols.map((col, idx) => (
                <div
                  key={col.key}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-slate-500">{col.defaultLabel}</span>
                    <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!permissions.canModifyHeaders}
                        checked={col.visible}
                        onChange={(e) => {
                          const next = [...mfrCols];
                          next[idx] = { ...col, visible: e.target.checked };
                          setMfrCols(next);
                        }}
                      />
                      Allowed
                    </label>
                  </div>
                  <input
                    disabled={!permissions.canModifyHeaders}
                    value={col.label}
                    onChange={(e) => {
                      const next = [...mfrCols];
                      next[idx] = { ...col, label: e.target.value };
                      setMfrCols(next);
                    }}
                    className="w-full h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Mandatory Reason & Commit Bar */}
            {permissions.canModifyHeaders && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Mandatory Audit Reason for Header / Allowed Data Modification
                  </label>
                  <input
                    required
                    value={headerReason}
                    onChange={(e) => setHeaderReason(e.target.value)}
                    placeholder="e.g., Standardized GRN column title & restricted PO rate visibility for floor operators"
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 px-5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  Save Headers &amp; Log Audit Trail
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Add / Edit Authorized User Modal */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveUser(e)}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-slate-500" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingUser
                  ? `Edit Staff Access — ${editingUser.employeeId}`
                  : 'Authorize Limited User by ID, Area & Location'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Employee / User ID</label>
                <input
                  required
                  value={userForm.employeeId}
                  onChange={(e) => setUserForm({ ...userForm, employeeId: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Full Name</label>
                <input
                  required
                  value={userForm.displayName}
                  onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Google / Staff Email</label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Assigned Organization ID (Strict View Boundary)
                </label>
                <div className="flex gap-1.5">
                  <input
                    required
                    value={userForm.organizationId}
                    onChange={(e) =>
                      setUserForm({ ...userForm, organizationId: e.target.value })
                    }
                    placeholder="e.g. ORG-PH-183 or ALL"
                    className="flex-1 h-9 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setUserForm({ ...userForm, organizationId })}
                    className="px-2.5 h-9 text-[11px] font-mono rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    Active ({organizationId})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUserForm({ ...userForm, organizationId: 'ALL' })}
                    className="px-2.5 h-9 text-[11px] font-mono rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    ALL
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Additional Allowed Organization IDs (comma-separated, optional)
                </label>
                <input
                  value={userForm.allowedOrganizationsText}
                  onChange={(e) =>
                    setUserForm({ ...userForm, allowedOrganizationsText: e.target.value })
                  }
                  placeholder="e.g. ORG-MFG-101, ORG-AUTO-401"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Assigned Role</label>
                <select
                  value={userForm.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as StaffRole;
                    const meta = ROLE_RIGHTS_SUMMARY[nextRole];
                    setUserForm({
                      ...userForm,
                      role: nextRole,
                      canModifyHeaders: meta.canModifyHeadersDefault,
                      canRectifyData: meta.canRectifyDefault,
                    });
                  }}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(ROLE_LABELS) as StaffRole[]).map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Account Status</label>
                <select
                  value={userForm.status}
                  onChange={(e) =>
                    setUserForm({
                      ...userForm,
                      status: e.target.value as 'Active' | 'Suspended',
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="Active">Active (Allowed)</option>
                  <option value="Suspended">Suspended (Blocked)</option>
                </select>
              </div>
            </div>

            {/* Allowed Operational Areas */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Allowed Operational Areas
              </label>
              <div className="flex flex-wrap gap-2">
                {['ALL', ...ALL_OPERATIONAL_AREAS].map((area) => {
                  const selected = userForm.allowedAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() =>
                        toggleArrayVal(userForm.allowedAreas, area, (next) =>
                          setUserForm({ ...userForm, allowedAreas: next })
                        )
                      }
                      className={`px-2.5 py-1 text-[11px] rounded-md border ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Allowed Locations */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Allowed Warehouse Locations
              </label>
              <div className="flex flex-wrap gap-2">
                {locationOptions.map((loc) => {
                  const selected = userForm.allowedLocations.includes(loc);
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() =>
                        toggleArrayVal(userForm.allowedLocations, loc, (next) =>
                          setUserForm({ ...userForm, allowedLocations: next })
                        )
                      }
                      className={`px-2.5 py-1 text-[11px] font-mono rounded-md border ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {loc}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Allowed Material Groups */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Allowed Material Groups
              </label>
              <div className="flex flex-wrap gap-2">
                {['ALL', ...ALL_MATERIAL_GROUPS].map((grp) => {
                  const selected = userForm.allowedGroups.includes(grp);
                  return (
                    <button
                      key={grp}
                      type="button"
                      onClick={() =>
                        toggleArrayVal(userForm.allowedGroups, grp, (next) =>
                          setUserForm({ ...userForm, allowedGroups: next })
                        )
                      }
                      className={`px-2.5 py-1 text-[11px] rounded-md border ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {grp}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.canRectifyData}
                  onChange={(e) =>
                    setUserForm({ ...userForm, canRectifyData: e.target.checked })
                  }
                />
                Allow Data Rectification (with Audit Trail)
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.canModifyHeaders}
                  onChange={(e) =>
                    setUserForm({ ...userForm, canModifyHeaders: e.target.checked })
                  }
                />
                Allow Header Modification (with Audit Trail)
              </label>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Mandatory Audit Reason
              </label>
              <input
                required
                value={userReason}
                onChange={(e) => setUserReason(e.target.value)}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  {activeStaffUser?.role === 'Admin'
                    ? 'Admin Approval Governance: Saving executes directly with your Admin Sign-Off and writes an Approved governance record, unless queued for Peer Review below.'
                    : 'Mandatory Admin Approval: Submitting will create a Pending Approval Request for Admin review before user access changes take effect.'}
                </span>
              </div>
              {activeStaffUser?.role === 'Admin' && (
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={queueForAdminReview}
                    onChange={(e) => setQueueForAdminReview(e.target.checked)}
                  />
                  Queue as Pending for Peer Admin Approval instead of applying immediately
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                {activeStaffUser?.role === 'Admin' && !queueForAdminReview
                  ? 'Save with Admin Sign-Off'
                  : 'Submit for Admin Approval'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete / Request Deletion Modal */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleConfirmDeleteUser(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display">
                {activeStaffUser?.role === 'Admin'
                  ? `Delete Staff Account — ${deleteTargetUser.employeeId}`
                  : `Request User Deletion — ${deleteTargetUser.employeeId}`}
              </h3>
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeStaffUser?.role === 'Admin'
                ? `This will permanently remove ${deleteTargetUser.displayName} (${deleteTargetUser.role}) from the allowlist and record an Approved Admin Deletion log.`
                : `User deletion requires mandatory Admin approval. Submitting will queue a Pending Deletion request for ${deleteTargetUser.displayName} (${deleteTargetUser.role}).`}
            </p>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Mandatory Audit Reason
              </label>
              <input
                required
                value={deleteUserReason}
                onChange={(e) => setDeleteUserReason(e.target.value)}
                placeholder="Reason for revoking staff access..."
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                {activeStaffUser?.role === 'Admin'
                  ? 'Confirm Admin Deletion'
                  : 'Submit Deletion Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
