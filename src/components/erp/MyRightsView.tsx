import React, { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  Lock,
  LogOut,
  Moon,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { ALL_MODULES, DEPARTMENTS } from '../../data/erpConstants';
import { useErp } from '../../context/ErpContext';
import type { ModuleKey } from '../../types/erp';
import { RootSecurityProfilePanel } from './RootSecurityProfilePanel';

export interface MyRightsViewProps {
  darkMode?: boolean;
  onToggleDark?: () => void;
  onNavigateModule?: (module: ModuleKey) => void;
}

const REQUESTABLE_MODULES = ALL_MODULES.filter(
  (m) => m.key !== 'purge' && m.key !== 'my_rights'
);

export const MyRightsView: React.FC<MyRightsViewProps> = ({
  darkMode = false,
  onToggleDark,
  onNavigateModule,
}) => {
  const {
    activeUser,
    selfRights,
    refreshMyRights,
    changePassword,
    submitUserRegistrationRequest,
    can,
    pendingUsersCount,
    signOut,
    isGuestMode,
    isBusy,
  } = useErp();

  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');

  // New User Registration Request state (for existing active non-guest users)
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqMobile, setReqMobile] = useState('');
  const [reqDept, setReqDept] = useState<string>(activeUser?.department || DEPARTMENTS[0]);
  const [reqModules, setReqModules] = useState<ModuleKey[]>(['dashboard', 'wm']);
  const [reqStatus, setReqStatus] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    void refreshMyRights();
  }, [refreshMyRights]);

  const isSuperDev = Boolean(
    activeUser?.isSuperDeveloper && activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );
  const canViewAdmin = can('admin', 'view');
  const canManageRbac = can('admin', 'edit') || can('admin', 'approve');
  const rights = selfRights?.privileges ?? activeUser?.privileges;
  const visibleModules = ALL_MODULES.filter((m) => m.key !== 'purge' || isSuperDev);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg('');
    if (newPwd.length !== 8) {
      setPwdMsg('New password must be exactly 8 characters/digits.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg('Password confirmation does not match.');
      return;
    }
    const ok = await changePassword(newPwd);
    if (ok) {
      setNewPwd('');
      setConfirmPwd('');
      setPwdMsg('8-character password rotated successfully.');
    }
  };

  const toggleReqModule = (key: ModuleKey) => {
    setReqModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleUserRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqStatus(null);
    if (!reqName.trim()) {
      setReqStatus({ text: 'Enter the new user full name.', tone: 'err' });
      return;
    }
    if (!reqEmail.trim() && !reqMobile.trim()) {
      setReqStatus({ text: 'Provide either an Email ID or Mobile Number.', tone: 'err' });
      return;
    }
    if (reqModules.length === 0) {
      setReqStatus({ text: 'Select at least one requested ERP module.', tone: 'err' });
      return;
    }
    const res = await submitUserRegistrationRequest({
      name: reqName.trim(),
      email: reqEmail.trim() || undefined,
      mobile: reqMobile.trim() || undefined,
      department: reqDept,
      requestedModules: reqModules,
    });
    if (res.ok) {
      setReqStatus({
        text:
          res.message ||
          'Request submitted in PENDING_ADMIN_APPROVAL status for Organisation Admin review.',
        tone: 'ok',
      });
      setReqName('');
      setReqEmail('');
      setReqMobile('');
    } else {
      setReqStatus({ text: res.error || 'Could not submit user request.', tone: 'err' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#0A6ED1]" />
            Profile, Preferences &amp; Role-Scoped Settings
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Settings and controls rendered strictly according to your assigned role privileges ({activeUser?.roleTitle}).
          </p>
        </div>
        <div className="text-right text-xs">
          <div className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">
            {selfRights?.organisation_id ?? activeUser?.organisation_id}
          </div>
          <div className="text-slate-500">{selfRights?.roleTitle ?? activeUser?.roleTitle}</div>
        </div>
      </div>

      {/* Super-Super Admin Exclusive Governance Shortcuts */}
      {isSuperDev && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Server className="w-4 h-4 text-[#0A6ED1]" />
                Super-Super Developer Console Shortcuts
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dedicated root account protection active: strong 12+ character password policy, TOTP Authenticator MFA, single-use backup codes, audited emergency codes, and 30-minute idle session timeout.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onNavigateModule && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateModule('admin')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Open Admin &amp; Tenant Console
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateModule('purge')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Password-Verified System Purge
                  </button>
                </>
              )}
            </div>
          </div>

          <RootSecurityProfilePanel />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Appearance, Identity Summary, Role Governance, Password & Registration Request */}
        <div className="lg:col-span-4 space-y-5">
          {/* Workspace Appearance (Available to Every User) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              {darkMode ? <Moon className="w-4 h-4 text-sky-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
              Workspace Preferences
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Personal display theme saved locally for your workspace view.
            </p>
            {onToggleDark && (
              <button
                type="button"
                onClick={onToggleDark}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                <span className="flex items-center gap-2">
                  {darkMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  Interface Theme
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#0A6ED1] dark:text-sky-400">
                  {darkMode ? 'Dark Mode' : 'Light Mode'}
                </span>
              </button>
            )}
          </div>

          {/* Identity Summary (Self-Only) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-600" />
              Identity Summary (Self-Only)
            </h3>
            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Name</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {selfRights?.name ?? activeUser?.name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Organisation ID</span>
                <span className="font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">
                  {selfRights?.organisation_id ?? activeUser?.organisation_id}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Department</span>
                <span className="text-slate-800 dark:text-slate-200 text-right">
                  {selfRights?.department ?? activeUser?.department}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Assigned Role</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {selfRights?.roleTitle ?? activeUser?.roleTitle}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Last Password Change</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {selfRights?.passwordLastChangedAt
                    ? new Date(selfRights.passwordLastChangedAt).toLocaleDateString()
                    : isGuestMode
                      ? 'Guest Read-Only'
                      : 'Pending Setup'}
                </span>
              </div>
            </div>
          </div>

          {/* Role-Scoped Admin / Audit Quick Settings */}
          {(canViewAdmin || activeUser?.roleTemplate === 'DEPARTMENT_MANAGER') && onNavigateModule && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0A6ED1]" />
                {canManageRbac
                  ? 'Organisation Governance Settings'
                  : activeUser?.roleTemplate === 'DEPARTMENT_MANAGER'
                    ? 'Password Reset Review Queue'
                    : 'Audit & Compliance Settings'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {canManageRbac
                  ? 'Approve pending staff registrations, manage department privileges, unlock locked accounts, and review password reset tickets.'
                  : activeUser?.roleTemplate === 'DEPARTMENT_MANAGER'
                    ? 'Review and recommend department forgot-password reset tickets for final Organisation Admin approval.'
                    : 'Your Auditor QA role has read-only access to the immutable Audit Trail Ledger.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigateModule('admin')}
                className="w-full h-9 px-3 rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 font-semibold hover:opacity-90 flex items-center justify-between text-xs whitespace-nowrap"
              >
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {canManageRbac
                    ? 'Open Admin RBAC & User Approvals'
                    : activeUser?.roleTemplate === 'DEPARTMENT_MANAGER'
                      ? 'Open Reset Approval Queue'
                      : 'Open Audit Trail Ledger'}
                </span>
                {canManageRbac && pendingUsersCount > 0 && (
                  <span className="font-mono text-[11px] font-bold">+{pendingUsersCount}</span>
                )}
              </button>
            </div>
          )}

          {/* Guest View-Only Notice */}
          {isGuestMode && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <Eye className="w-4 h-4 shrink-0" />
                Guest View-Only Rights Active
              </h3>
              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                You are exploring <span className="font-mono font-semibold">ORG-DEMO</span> with read-only permissions. Password changes, user requests, and approvals are disabled.
              </p>
              <button
                type="button"
                onClick={signOut}
                className="w-full h-9 px-3 rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out to Staff Login
              </button>
            </div>
          )}

          {/* Active Non-Root Staff Only: 8-Char Password Rotation (Root uses strong 12+ char panel above) */}
          {!isGuestMode && !isSuperDev && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0A6ED1]" />
                Rotate 8-Character Password
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mandatory 30-day rotation policy. Passwords must be exactly 8 characters/digits and are stored hashed on the server.
              </p>
              <form onSubmit={(e) => void handlePasswordChange(e)} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">New 8-Character Password</label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={8}
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder="8 characters/digits"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Confirm 8-Character Password</label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={8}
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    placeholder="Re-enter 8 characters"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                {pwdMsg && <div className="text-[11px] text-[#0A6ED1] font-medium">{pwdMsg}</div>}
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full h-9 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-60"
                >
                  Update 8-Character Password
                </button>
              </form>
            </div>
          )}

          {/* Active Non-Guest Staff: New User Registration Request */}
          {!isGuestMode && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-600" />
                New User Registration Request
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Submit a colleague request for{' '}
                <span className="font-mono font-semibold">{activeUser?.organisation_id}</span>. Accounts remain in{' '}
                <span className="font-mono font-semibold">PENDING_ADMIN_APPROVAL</span> until approved by the Organisation Admin.
              </p>
              <form onSubmit={(e) => void handleUserRequestSubmit(e)} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Full Name *</label>
                  <input
                    required
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    placeholder="Colleague full name"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-500 mb-1">Email ID</label>
                    <input
                      type="email"
                      value={reqEmail}
                      onChange={(e) => setReqEmail(e.target.value)}
                      placeholder="name@org.com"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Mobile No.</label>
                    <input
                      value={reqMobile}
                      onChange={(e) => setReqMobile(e.target.value)}
                      placeholder="+9198XXXXXXXX"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Department</label>
                  <select
                    value={reqDept}
                    onChange={(e) => setReqDept(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1.5">
                    Requested Module Rights ({reqModules.length})
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950">
                    {REQUESTABLE_MODULES.map((m) => (
                      <label
                        key={m.key}
                        className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={reqModules.includes(m.key)}
                          onChange={() => toggleReqModule(m.key)}
                          className="accent-[#0A6ED1]"
                        />
                        <span className="truncate">{m.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                {reqStatus && (
                  <div
                    className={`text-[11px] font-medium px-2.5 py-2 rounded-lg ${
                      reqStatus.tone === 'ok'
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    }`}
                  >
                    {reqStatus.text}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full h-9 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  Submit Registration Request
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right: Own Module Permission Matrix */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Your Module Access &amp; Action Matrix
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lifetime Data Retention is enabled across all tenants: standard DELETE actions remain locked for all standard accounts.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4 font-semibold">Module</th>
                  <th className="py-2.5 px-3 font-semibold text-center">VIEW</th>
                  <th className="py-2.5 px-3 font-semibold text-center">CREATE</th>
                  <th className="py-2.5 px-3 font-semibold text-center">EDIT</th>
                  <th className="py-2.5 px-3 font-semibold text-center">APPROVE</th>
                  <th className="py-2.5 px-3 font-semibold text-center">DELETE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleModules.map((mod) => {
                  const p = rights?.[mod.key];
                  const isSuper = Boolean(
                    activeUser?.isSuperDeveloper ||
                      activeUser?.isSuperAdmin ||
                      activeUser?.roleTemplate === 'SUPER_ADMIN'
                  );
                  const allowView =
                    mod.key === 'my_rights' ? true : isSuper && mod.key !== 'purge' ? true : Boolean(p?.view);
                  const allowAdd = isGuestMode
                    ? false
                    : mod.key === 'my_rights'
                      ? false
                      : isSuper && mod.key !== 'purge'
                        ? true
                        : Boolean(p?.add);
                  const allowEdit = isGuestMode
                    ? false
                    : mod.key === 'my_rights'
                      ? false
                      : isSuper && mod.key !== 'purge'
                        ? true
                        : Boolean(p?.edit);
                  const allowApprove = isGuestMode
                    ? false
                    : mod.key === 'my_rights'
                      ? false
                      : isSuper && mod.key !== 'purge'
                        ? true
                        : Boolean(p?.approve);

                  return (
                    <tr key={mod.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{mod.label}</div>
                        <div className="text-[11px] text-slate-500">{mod.group}</div>
                      </td>
                      {[allowView, allowAdd, allowEdit, allowApprove, false].map((val, idx) => (
                        <td key={idx} className="py-2.5 px-3 text-center">
                          {val ? (
                            <Check className="w-4 h-4 text-emerald-600 inline" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700 inline" />
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
