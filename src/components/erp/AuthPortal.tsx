import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Building2,
  Clock,
  Eye,
  Factory,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { parseApiResponse, toSafeErrorText } from '../../utils/safeFetchJson';

const HERO_IMG_PATH = '/src/assets/images/erp_promo_hero_1797614949066.jpg';
const OPS_IMG_PATH = '/src/assets/images/erp_logistics_operations_1797614950233.jpg';

const ERP_FUNCTIONAL_SUITES = [
  {
    code: '01',
    title: 'Finance, GST, Assets & Treasury',
    modules: 'Finance & Accounting · CO · AA · Tax · Treasury',
    summary:
      'General Ledger, AP/AR invoicing, asset depreciation, GST/TDS/e-Way Bill compliance, bank reconciliation, and profit centers.',
    barClass: 'from-blue-700 to-blue-500',
    iconBgClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300',
    accentTextClass: 'text-blue-700 dark:text-sky-400',
    icon: Landmark,
  },
  {
    code: '02',
    title: 'Procurement, Warehouse & Freight',
    modules: 'Procurement & Materials Management · IM · WM · SD · TM',
    summary:
      'PR/RFQ/PO approvals, GRN with QC hold, bin/rack lot tracking, MRP shortage PRs, sales dispatch, and shipment costing.',
    barClass: 'from-sky-600 to-blue-600',
    iconBgClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300',
    accentTextClass: 'text-blue-700 dark:text-sky-400',
    icon: Boxes,
  },
  {
    code: '03',
    title: 'Operations, QA Lab & Plant Ops',
    modules: 'Production Planning · MES · QM · PM · PLM · PS',
    summary:
      'BOM & R&D formula promotion, execution & packing records, inspection release, CAPA, calibration, and CapEx WBS.',
    barClass: 'from-blue-800 to-blue-600',
    iconBgClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300',
    accentTextClass: 'text-blue-700 dark:text-sky-400',
    icon: Factory,
  },
  {
    code: '04',
    title: 'HCM, Payroll Engine, Gate Pass & RBAC',
    modules: 'Human Capital Management · Payroll · Exit · Gate · Admin',
    summary:
      'Biometric attendance, statutory payroll posted to FI, multi-dept Exit FnF settlement, material gate pass, and tenant RBAC.',
    barClass: 'from-slate-800 to-blue-700',
    iconBgClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300',
    accentTextClass: 'text-blue-700 dark:text-sky-400',
    icon: Users,
  },
];

const PROMO_METRICS = [
  {
    value: '15+ Modules',
    label: 'Unified Finance, SCM, Ops, QA & HR',
    colorClass: 'text-blue-800 dark:text-sky-300',
  },
  {
    value: '12+ Industries',
    label: 'Manufacturing, Pharma, Retail, IT, Auto & More',
    colorClass: 'text-blue-800 dark:text-sky-300',
  },
  {
    value: 'Excel & PDF',
    label: 'Stock, BOM, Vendors, PO, Ledger & Bulk Import',
    colorClass: 'text-blue-800 dark:text-sky-300',
  },
  {
    value: 'Audit Ready',
    label: 'Multi-Tenant RBAC & Tamper-Evident Logs',
    colorClass: 'text-blue-800 dark:text-sky-300',
  },
];

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const AuthPortal: React.FC<{
  darkMode: boolean;
  onToggleDark: () => void;
}> = ({ darkMode, onToggleDark }) => {
  const {
    loginWithPassword,
    completeExternalLogin,
    submitForgotPasswordRequest,
    activateAccountWithToken,
    loginAsGuestDemo,
    knownOrganisations,
    isBusy,
  } = useErp();

  const [organisationId, setOrganisationId] = useState('ORG-DEMO');
  const [identifier, setIdentifier] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [localError, setLocalError] = useState('');
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [lockedUntilIso, setLockedUntilIso] = useState<string | null>(null);
  const [nowTs, setNowTs] = useState(() => Date.now());

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [opsImgFailed, setOpsImgFailed] = useState(false);

  // Hierarchical Forgot Password Approval Modal (No Email/OTP)
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [fpOrgId, setFpOrgId] = useState('ORG-DEMO');
  const [fpIdentifier, setFpIdentifier] = useState('');
  const [fpNewPassword, setFpNewPassword] = useState('');
  const [fpConfirmPassword, setFpConfirmPassword] = useState('');
  const [fpError, setFpError] = useState('');
  const [fpSuccessMsg, setFpSuccessMsg] = useState('');

  // Single-Use Activation Token Modal
  const [showActivateModal, setShowActivateModal] = useState(false);
  const [actToken, setActToken] = useState('');
  const [actPassword, setActPassword] = useState('');
  const [actConfirm, setActConfirm] = useState('');
  const [actError, setActError] = useState('');
  const [actSuccess, setActSuccess] = useState('');

  // Corner Super-Super Admin Protected Login Modal (Bootstrap + Password + TOTP MFA + Recovery)
  const [showSuperAdminModal, setShowSuperAdminModal] = useState(false);
  const [saMode, setSaMode] = useState<'login' | 'mfa' | 'bootstrap' | 'recover'>('login');
  const [saBootstrapRequired, setSaBootstrapRequired] = useState(false);
  const [saExternalDelivery, setSaExternalDelivery] = useState(false);
  const [saIdentifier, setSaIdentifier] = useState('');
  const [saPassword, setSaPassword] = useState('');
  const [saName, setSaName] = useState('');
  const [saMobile, setSaMobile] = useState('');
  const [saMfaChallengeToken, setSaMfaChallengeToken] = useState('');
  const [saMfaCode, setSaMfaCode] = useState('');
  const [saRecOtp, setSaRecOtp] = useState('');
  const [saRecMfa, setSaRecMfa] = useState('');
  const [saRecNewPwd, setSaRecNewPwd] = useState('');
  const [saRecInitiated, setSaRecInitiated] = useState(false);
  const [saCanResetUnreadableMfa, setSaCanResetUnreadableMfa] = useState(false);
  const [saConfirmResetMfa, setSaConfirmResetMfa] = useState(false);
  const [saMfaKeyMismatch, setSaMfaKeyMismatch] = useState(false);
  const [saStatusMsg, setSaStatusMsg] = useState('');
  const [saError, setSaError] = useState('');
  const [saLockedUntilIso, setSaLockedUntilIso] = useState<string | null>(null);
  const [saLocalBusy, setSaLocalBusy] = useState(false);

  const authPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showSuperAdminModal) return;
    setSaError('');
    setSaStatusMsg('');
    void fetch('/api/root-auth/status', { credentials: 'include' })
      .then((r) => parseApiResponse(r))
      .then((data) => {
        if (data?.ok) {
          setSaBootstrapRequired(Boolean(data.bootstrapRequired));
          setSaExternalDelivery(Boolean(data.externalDeliveryConfigured));
          if (data.bootstrapRequired) {
            setSaMode('bootstrap');
          } else if (saMode === 'bootstrap') {
            setSaMode('login');
          }
        }
      })
      .catch(() => {
        // Keep standard login mode if status check fails transiently
      });
  }, [showSuperAdminModal]);

  // Live countdown tick for 3-hour lockout
  useEffect(() => {
    if (!lockedUntilIso && !saLockedUntilIso) return;
    const timer = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [lockedUntilIso, saLockedUntilIso]);

  const remainingLockMs = useMemo(() => {
    if (!lockedUntilIso) return 0;
    return Math.max(0, Date.parse(lockedUntilIso) - nowTs);
  }, [lockedUntilIso, nowTs]);

  const saRemainingLockMs = useMemo(() => {
    if (!saLockedUntilIso) return 0;
    return Math.max(0, Date.parse(saLockedUntilIso) - nowTs);
  }, [saLockedUntilIso, nowTs]);

  const isLocked = remainingLockMs > 0;
  const isSaLocked = saRemainingLockMs > 0;

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setRemainingAttempts(null);
    const res = await loginWithPassword({
      organisationId: organisationId.trim().toUpperCase(),
      identifier: identifier.trim(),
      password: passwordInput,
    });
    if (!res.ok) {
      if (res.lockedUntil) {
        setLockedUntilIso(res.lockedUntil);
        setNowTs(Date.now());
      } else if (typeof res.remainingAttempts === 'number') {
        setRemainingAttempts(res.remainingAttempts);
      }
      setLocalError(toSafeErrorText(res.error, 'Sign-in failed.'));
    } else {
      setLockedUntilIso(null);
      setRemainingAttempts(null);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError('');
    setFpSuccessMsg('');

    if (fpNewPassword.length !== 8 || fpNewPassword === '123') {
      setFpError('New desired password must be exactly 8 characters/digits (cannot be "123").');
      return;
    }
    if (fpNewPassword !== fpConfirmPassword) {
      setFpError('New password confirmation does not match.');
      return;
    }

    const res = await submitForgotPasswordRequest({
      organisationId: fpOrgId.trim().toUpperCase(),
      identifier: fpIdentifier.trim(),
      newPassword: fpNewPassword,
    });
    if (!res.ok) {
      setFpError(toSafeErrorText(res.error, 'Could not create password reset approval ticket.'));
      return;
    }
    setFpSuccessMsg(
      res.message || 'Password reset ticket submitted up the approval hierarchy.'
    );
    setFpNewPassword('');
    setFpConfirmPassword('');
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActError('');
    setActSuccess('');
    if (!actToken.trim()) {
      setActError('Enter the one-time activation token provided by your Organisation Admin.');
      return;
    }
    if (actPassword.length !== 8 || actPassword === '123') {
      setActError('Choose an exact 8-character password (cannot be "123").');
      return;
    }
    if (actPassword !== actConfirm) {
      setActError('Password confirmation does not match.');
      return;
    }
    const res = await activateAccountWithToken({
      token: actToken.trim(),
      newPassword: actPassword,
    });
    if (!res.ok) {
      setActError(toSafeErrorText(res.error, 'Could not activate account.'));
      return;
    }
    setActSuccess(res.message || 'Account activated. You may now sign in with your new password.');
    setActToken('');
    setActPassword('');
    setActConfirm('');
  };

  const handleSuperAdminPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError('');
    setSaStatusMsg('');
    const res = await loginWithPassword({
      organisationId: '',
      identifier: saIdentifier.trim(),
      password: saPassword,
      isRootPortal: true,
    });
    if (res.ok && res.requiresMfa && res.mfaChallengeToken) {
      setSaMfaChallengeToken(res.mfaChallengeToken);
      setSaMfaCode('');
      setSaMode('mfa');
      setSaStatusMsg('Step 2: Enter the 6-digit Authenticator code or a single-use Backup Recovery Code.');
      return;
    }
    if (res.ok) {
      setShowSuperAdminModal(false);
      setSaPassword('');
      setSaLockedUntilIso(null);
      setSaMode('login');
    } else {
      if (res.lockedUntil) {
        setSaLockedUntilIso(res.lockedUntil);
        setNowTs(Date.now());
      }
      setSaError(toSafeErrorText(res.error, 'Invalid credentials.'));
    }
  };

  const handleSuperAdminMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError('');
    setSaMfaKeyMismatch(false);
    setSaLocalBusy(true);
    try {
      const res = await fetch('/api/root-auth/verify-mfa', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          mfaChallengeToken: saMfaChallengeToken,
          code: saMfaCode.trim(),
        }),
      });
      const data = await parseApiResponse<{
        ok?: boolean;
        token?: string;
        user?: Parameters<typeof completeExternalLogin>[1];
        usedRecoveryCode?: boolean;
        error?: string;
        code?: string;
      }>(res);
      if (!res.ok || !data.ok || !data.token || !data.user) {
        if (data?.code === 'MFA_KEY_MISMATCH') {
          setSaMfaKeyMismatch(true);
        }
        setSaError(toSafeErrorText(data.error, 'MFA verification failed.'));
        return;
      }
      await completeExternalLogin(
        data.token,
        data.user,
        data.usedRecoveryCode
          ? 'Signed in with single-use backup code. Consider regenerating codes in Profile -> Security.'
          : 'Root MFA verified. Welcome back.'
      );
      setShowSuperAdminModal(false);
      setSaPassword('');
      setSaMfaCode('');
      setSaMfaChallengeToken('');
      setSaMode('login');
    } catch {
      setSaError('Unable to reach MFA verification endpoint.');
    } finally {
      setSaLocalBusy(false);
    }
  };

  const handleSuperAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError('');
    setSaStatusMsg('');
    setSaLocalBusy(true);
    try {
      const res = await fetch('/api/root-auth/bootstrap-claim', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          name: saName.trim(),
          email: saIdentifier.trim(),
          mobile: saMobile.trim() || undefined,
          password: saPassword,
        }),
      });
      const data = await parseApiResponse<{ ok?: boolean; error?: string; message?: string }>(res);
      if (!res.ok || !data.ok) {
        setSaError(toSafeErrorText(data.error, 'Bootstrap initialization failed.'));
        return;
      }
      setSaBootstrapRequired(false);
      setSaPassword('');
      setSaMode('login');
      setSaStatusMsg(data.message || 'Root account initialized and locked. Sign in and enroll MFA immediately.');
    } catch {
      setSaError('Unable to reach bootstrap endpoint.');
    } finally {
      setSaLocalBusy(false);
    }
  };

  const handleRootRecoveryInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError('');
    setSaStatusMsg('');
    setSaLocalBusy(true);
    try {
      const res = await fetch('/api/root-auth/recovery/initiate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ identifier: saIdentifier.trim() }),
      });
      const data = await parseApiResponse<{ ok?: boolean; error?: string; message?: string }>(res);
      if (!res.ok || !data.ok) {
        setSaError(toSafeErrorText(data.error, 'Could not initiate recovery.'));
        return;
      }
      setSaRecInitiated(true);
      setSaStatusMsg(
        data.message || 'If the registered contact matches a protected root account, a recovery code has been prepared.'
      );
    } catch {
      setSaError('Unable to reach recovery service.');
    } finally {
      setSaLocalBusy(false);
    }
  };

  const handleRootRecoveryComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError('');
    setSaStatusMsg('');
    setSaLocalBusy(true);
    try {
      const res = await fetch('/api/root-auth/recovery/complete', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          otp: saRecOtp.trim(),
          mfaOrBackupCode: saRecMfa.trim(),
          newPassword: saRecNewPwd,
          ...(saConfirmResetMfa ? { resetUnreadableMfa: true } : {}),
        }),
      });
      const data = await parseApiResponse<{
        ok?: boolean;
        error?: string;
        code?: string;
        canResetWithOtp?: boolean;
        message?: string;
      }>(res);
      if (!res.ok || !data.ok) {
        if (data.code === 'MFA_KEY_MISMATCH' && data.canResetWithOtp) {
          setSaCanResetUnreadableMfa(true);
        }
        setSaError(toSafeErrorText(data.error, 'Recovery failed.'));
        return;
      }
      setSaRecInitiated(false);
      setSaCanResetUnreadableMfa(false);
      setSaConfirmResetMfa(false);
      setSaRecOtp('');
      setSaRecMfa('');
      setSaRecNewPwd('');
      setSaMode('login');
      setSaStatusMsg(data.message || 'Password updated and prior sessions revoked. Sign in now.');
    } catch {
      setSaError('Unable to reach recovery service.');
    } finally {
      setSaLocalBusy(false);
    }
  };

  const openForgotModal = () => {
    setFpOrgId(organisationId.trim().toUpperCase() || 'ORG-DEMO');
    setFpIdentifier(identifier.trim());
    setFpNewPassword('');
    setFpConfirmPassword('');
    setFpError('');
    setFpSuccessMsg('');
    setShowForgotModal(true);
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] dark:bg-[#060d1a] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Navigation Bar with Corner Super-Super Admin Direct Login */}
      <header className="px-6 py-3.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-4">
        <span className="text-lg font-bold tracking-tight font-display whitespace-nowrap shrink-0 bg-gradient-to-r from-blue-900 via-blue-700 to-sky-600 dark:from-white dark:to-sky-400 bg-clip-text text-transparent">
          Dharmendra ERP
        </span>

        <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-300">
          <a href="#erp-suites" className="hover:text-blue-700 dark:hover:text-sky-400 whitespace-nowrap shrink-0 transition-colors">
            ERP Modules
          </a>
          <a href="#operations-showcase" className="hover:text-blue-700 dark:hover:text-sky-400 whitespace-nowrap shrink-0 transition-colors">
            Exports &amp; Industries
          </a>
          <a href="#tenant-directory" className="hover:text-blue-700 dark:hover:text-sky-400 whitespace-nowrap shrink-0 transition-colors">
            Organisations
          </a>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle theme"
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void loginAsGuestDemo()}
            className="erp-btn-primary px-3.5 py-2"
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Login as Guest (Demo Mode)</span>
            <span className="sm:hidden">Guest Demo</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-8 space-y-8">
        {/* Top Promotional Hero + Right Strict Password Login Card */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
          {/* Left 7 Cols: Corporate Blue Promotional Showcase Banner */}
          <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl overflow-hidden erp-hero-gradient text-white border border-blue-900/30 shadow-[0_12px_32px_rgba(11,31,59,0.2)]">
            <div className="relative flex-1 min-h-[260px] flex flex-col justify-end p-7 sm:p-8 overflow-hidden">
              {!heroImgFailed && (
                <img
                  src={HERO_IMG_PATH}
                  alt="Smart manufacturing and enterprise ERP operations hub"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#081529]/95 via-[#0b2347]/72 to-[#0a4aa8]/35" />

              <div className="relative z-10 space-y-3 max-w-2xl">
                <p className="text-xs font-semibold tracking-wide text-sky-200">
                  All-in-One Multi-Tenant Enterprise Cloud Suite
                </p>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight font-display text-balance leading-[1.15] text-white">
                  Unify Finance, Warehouse, Operations, QA &amp; Payroll in One Platform.
                </h1>
                <p className="text-sm text-slate-100/90 leading-relaxed max-w-xl">
                  Built for Manufacturing, Pharma, Trading, Retail, FMCG, IT Services, Construction, Logistics, Automotive, and more with strict <span className="font-mono font-semibold text-sky-200">Organisation_ID</span> isolation, Admin-governed access, Excel &amp; PDF exports, and compliance readiness.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void loginAsGuestDemo()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg bg-white text-blue-900 hover:bg-blue-50 shadow-sm whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    Explore Live Guest Demo (ORG-DEMO)
                  </button>
                  <button
                    type="button"
                    onClick={() => authPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Building2 className="w-4 h-4" />
                    Staff Sign In
                  </button>
                </div>
              </div>
            </div>

            {/* 4-Column Quantitative Proof Strip Inside Hero Footer */}
            <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
              {PROMO_METRICS.map((m) => (
                <div key={m.value} className="p-4 space-y-0.5">
                  <div className={`text-sm font-bold font-display ${m.colorClass}`}>{m.value}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {m.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right 5 Cols: Clean Password-Only Login Card */}
          <div
            ref={authPanelRef}
            className="lg:col-span-5 erp-card rounded-2xl p-6 sm:p-7 space-y-5 flex flex-col justify-between shadow-[0_8px_28px_rgba(15,23,42,0.06)]"
          >
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-blue-700 dark:text-sky-400">
                  <Lock className="w-4 h-4 shrink-0" />
                  <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                    Organisation Staff Sign In
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Restricted to pre-registered, Admin-approved users. 3 wrong attempts trigger a 3-hour lockout.
                </p>
              </div>

              {isLocked && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Account Temporarily Locked (3-Attempt Policy)
                  </div>
                  <div className="font-mono font-bold text-sm tabular-data">
                    Unlock in {formatCountdown(remainingLockMs)}
                  </div>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">
                    Submit a hierarchical Forgot Password request below so your Admin can approve a reset and clear this lockout.
                  </p>
                </div>
              )}

              {localError && !isLocked && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {localError}
                  {remainingAttempts !== null && remainingAttempts > 0 && (
                    <div className="mt-1 font-mono font-semibold text-[11px]">
                      Remaining attempts before lockout: {remainingAttempts} / 3
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={(e) => void handlePasswordSignIn(e)} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Organisation ID
                  </label>
                  <input
                    required
                    list="known-org-ids"
                    value={organisationId}
                    onChange={(e) => setOrganisationId(e.target.value.toUpperCase())}
                    placeholder="e.g., ORG-DEMO"
                    className="w-full h-10 px-3 text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <datalist id="known-org-ids">
                    {knownOrganisations.map((o) => (
                      <option key={o.organisation_id} value={o.organisation_id}>
                        {o.name}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    User ID (Email or Mobile Number)
                  </label>
                  <input
                    required
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="user@company.com or +919876543210"
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    required
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-10 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={openForgotModal}
                      className="font-semibold text-indigo-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Forgot Password?
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActError('');
                        setActSuccess('');
                        setShowActivateModal(true);
                      }}
                      className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Activate Account
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || isLocked}
                  className="w-full h-10 px-4 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isBusy ? 'Verifying...' : 'Sign In to Workspace'}
                </button>
              </form>

              <div className="pt-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void loginAsGuestDemo()}
                  className="w-full h-9 px-3 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2"
                >
                  <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
                  Try Read-Only Guest Demo (ORG-DEMO)
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
              <p>
                Need an account? Ask your Organisation Admin to create your account directly or submit a request via an existing active user inside <strong>Profile &amp; Settings</strong>.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: 4 Vibrant Functional ERP Suite Cards */}
        <section id="erp-suites" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight font-display text-slate-900 dark:text-white">
                Complete Enterprise Workflows Built for Speed and Auditability
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Every module adapts headings and KPIs to your organisation&apos;s industry nature and exports clean Excel and PDF reports.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {ERP_FUNCTIONAL_SUITES.map((suite) => {
              const Icon = suite.icon;
              return (
                <div
                  key={suite.code}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
                >
                  <div className={`h-1.5 w-full bg-gradient-to-r ${suite.barClass}`} />
                  <div className="p-5 space-y-2.5 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-mono text-xs font-bold ${suite.accentTextClass}`}>
                        {suite.code}.
                      </span>
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${suite.iconBgClass}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {suite.title}
                    </h3>
                    <div className={`text-[11px] font-mono font-semibold ${suite.accentTextClass}`}>
                      {suite.modules}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {suite.summary}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 3: Operations Visual + Exports/Industries + Tenant Directory */}
        <section id="operations-showcase" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-5 relative min-h-[220px] bg-gradient-to-br from-emerald-600 to-teal-700">
              {!opsImgFailed && (
                <img
                  src={OPS_IMG_PATH}
                  loading="lazy"
                  alt="Modern warehouse inventory verification and quality inspection lab"
                  referrerPolicy="no-referrer"
                  onError={() => setOpsImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <FileSpreadsheet className="w-4 h-4" />
                  Instant Excel &amp; PDF Reporting Across Every Register
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display leading-snug">
                  Export Stock, BOM, Vendors, Retest, GRN, PO &amp; Ledger Data — Plus Bulk Inventory Import.
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Configure your Organisation Industry across 12 business presets—Manufacturing, Pharma, Trading, Retail, FMCG, IT Services, Construction, Logistics, Automotive, Agriculture, Hospitality, or Multi-Industry.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void loginAsGuestDemo()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview Reports in ORG-DEMO
                </button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Read-only exploration with zero setup
                </span>
              </div>
            </div>
          </div>

          {/* Registered Organisations Reference Directory */}
          <div
            id="tenant-directory"
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Active Registered Organisations ({knownOrganisations.length})
                </h3>
                <span className="text-[11px] font-medium text-indigo-600 dark:text-sky-400">
                  Click to pre-fill ID
                </span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs max-h-48 overflow-y-auto">
                {knownOrganisations.map((org) => (
                  <button
                    key={org.organisation_id}
                    type="button"
                    onClick={() => {
                      setOrganisationId(org.organisation_id);
                      authPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {org.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {org.industry} · {org.city}
                      </div>
                    </div>
                    <span className="font-mono text-indigo-600 dark:text-sky-400 font-bold shrink-0">
                      {org.organisation_id}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Need help navigating or fixing an issue? Click <strong>Sahayak · Voice &amp; AI</strong> at bottom-right anytime.
            </p>
          </div>
        </section>
      </main>

      {/* Footer with Corner Super-Super Admin Direct Login */}
      <footer className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>
          Dharmendra ERP · Lifetime Data Retention &amp; Multi-Tenant Organisation Isolation
        </span>
        <button
          type="button"
          onClick={() => {
            setSaError('');
            setShowSuperAdminModal(true);
          }}
          className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Super-Super Admin Login &rarr;
        </button>
      </footer>

      {/* Hierarchical Forgot Password Approval Modal (No Email/OTP) */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">Hierarchical Password Reset Request</h3>
                  <p className="text-[11px] text-white/85">
                    Routed to Manager &rarr; Organisation Admin (no OTP or email)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                aria-label="Close modal"
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleForgotPasswordSubmit(e)} className="p-5 space-y-3.5 text-xs">
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Enter your Organisation ID, registered User ID, and desired exact 8-character password. Once approved by your Organisation Admin, your password updates and any active 3-hour lockout is cleared.
              </p>

              {fpError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                  {fpError}
                </div>
              )}

              {fpSuccessMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px] leading-relaxed">
                  {fpSuccessMsg}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Organisation ID
                </label>
                <input
                  required
                  value={fpOrgId}
                  onChange={(e) => setFpOrgId(e.target.value.toUpperCase())}
                  placeholder="e.g., ORG-DEMO"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  User ID (Email or Mobile Number)
                </label>
                <input
                  required
                  value={fpIdentifier}
                  onChange={(e) => setFpIdentifier(e.target.value)}
                  placeholder="user@company.com or +919876543210"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  New Desired Password (Exact 8 Characters/Digits)
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={8}
                  value={fpNewPassword}
                  onChange={(e) => setFpNewPassword(e.target.value)}
                  placeholder="Exactly 8 characters/digits"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <div className="text-[10px] text-slate-400 mt-0.5 tabular-data">
                  Length: {fpNewPassword.length} / 8
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Confirm New Password
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={8}
                  value={fpConfirmPassword}
                  onChange={(e) => setFpConfirmPassword(e.target.value)}
                  placeholder="Re-enter 8 characters/digits"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="h-9 px-4 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
                >
                  Submit Reset Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Single-Use Activation Token Modal */}
      {showActivateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">Activate Staff Account</h3>
                  <p className="text-[11px] text-white/85">
                    Redeem your single-use activation token to set your password
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowActivateModal(false)}
                aria-label="Close activation modal"
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleActivateSubmit(e)} className="p-5 space-y-3.5 text-xs">
              {actSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                  {actSuccess}
                </div>
              )}
              {actError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  {actError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  One-Time Activation Token
                </label>
                <input
                  required
                  type="text"
                  value={actToken}
                  onChange={(e) => setActToken(e.target.value)}
                  placeholder="Paste the activation token from your Admin"
                  className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  New 8-Character Password
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={8}
                  value={actPassword}
                  onChange={(e) => setActPassword(e.target.value)}
                  placeholder="Exactly 8 characters/digits"
                  className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Confirm Password
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={8}
                  value={actConfirm}
                  onChange={(e) => setActConfirm(e.target.value)}
                  placeholder="Re-enter your 8-character password"
                  className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowActivateModal(false)}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="h-9 px-4 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
                >
                  Activate Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Corner Super-Super Admin Protected Login Modal (Bootstrap + Password + TOTP MFA + Recovery) */}
      {showSuperAdminModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">
                    {saMode === 'bootstrap'
                      ? 'One-Time Root Account Setup'
                      : saMode === 'mfa'
                        ? 'Two-Step MFA Verification'
                        : saMode === 'recover'
                          ? 'Root Account Recovery'
                          : 'Super-Super Admin Login'}
                  </h3>
                  <p className="text-[11px] text-white/85">
                    Protected root governance · TOTP MFA &amp; 30-min idle lock
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSuperAdminModal(false);
                  setSaError('');
                  setSaStatusMsg('');
                }}
                aria-label="Close modal"
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {saStatusMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px]">
                  {saStatusMsg}
                </div>
              )}

              {isSaLocked && saMode === 'login' && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="font-bold">Account locked (3 wrong attempts)</div>
                  <div className="font-mono font-bold tabular-data">
                    Unlock in {formatCountdown(saRemainingLockMs)}
                  </div>
                </div>
              )}

              {saError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                  {saError}
                </div>
              )}

              {saMode === 'bootstrap' && saBootstrapRequired && (
                <form onSubmit={(e) => void handleSuperAdminBootstrap(e)} className="space-y-3">
                  <p className="text-[11px] text-slate-500">
                    No Super-Super Admin credential has been initialized yet. Complete this one-time claim to provision the single root account and lock bootstrap permanently.
                  </p>
                  <input
                    required
                    value={saName}
                    onChange={(e) => setSaName(e.target.value)}
                    placeholder="Owner full name"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    required
                    type="email"
                    value={saIdentifier}
                    onChange={(e) => setSaIdentifier(e.target.value)}
                    placeholder="Owner email address"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    value={saMobile}
                    onChange={(e) => setSaMobile(e.target.value)}
                    placeholder="Recovery mobile (optional, +91...)"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    required
                    type="password"
                    minLength={12}
                    value={saPassword}
                    onChange={(e) => setSaPassword(e.target.value)}
                    placeholder="Strong password (min 12 chars, upper/lower/digit/symbol)"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <button
                    type="submit"
                    disabled={saLocalBusy}
                    className="w-full h-9 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
                  >
                    Initialize Single Root Account
                  </button>
                </form>
              )}

              {saMode === 'login' && (
                <form onSubmit={(e) => void handleSuperAdminPasswordLogin(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Admin Email ID or Mobile Number
                    </label>
                    <input
                      required
                      type="text"
                      value={saIdentifier}
                      onChange={(e) => setSaIdentifier(e.target.value)}
                      placeholder="Enter admin email or mobile"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Password or Emergency Code
                    </label>
                    <input
                      required
                      type="password"
                      value={saPassword}
                      onChange={(e) => setSaPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isBusy || isSaLocked}
                    className="w-full h-9 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
                  >
                    Continue to Super-Super Admin Profile
                  </button>
                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSaError('');
                        setSaStatusMsg('');
                        setSaMode('recover');
                      }}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                    >
                      Forgot root password?
                    </button>
                    {saBootstrapRequired && (
                      <button
                        type="button"
                        onClick={() => setSaMode('bootstrap')}
                        className="text-slate-500 hover:underline"
                      >
                        First-time setup
                      </button>
                    )}
                  </div>
                </form>
              )}

              {saMode === 'mfa' && (
                <form onSubmit={(e) => void handleSuperAdminMfaVerify(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      6-Digit Authenticator Code or Backup Recovery Code
                    </label>
                    <input
                      required
                      type="text"
                      value={saMfaCode}
                      onChange={(e) => setSaMfaCode(e.target.value)}
                      placeholder="123456 or XXXX-XXXX-XXXX"
                      className="w-full h-10 px-3 font-mono text-center tracking-widest rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saLocalBusy}
                    className="w-full h-9 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
                  >
                    Verify &amp; Enter Root Console
                  </button>
                  {saMfaKeyMismatch && (
                    <button
                      type="button"
                      onClick={() => {
                        setSaMode('recover');
                        setSaMfaKeyMismatch(false);
                        setSaMfaCode('');
                        setSaMfaChallengeToken('');
                        setSaError('');
                        setSaStatusMsg('Verify ownership with your registered email or mobile OTP to reset unreadable MFA and re-enroll.');
                      }}
                      className="w-full text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Recover account &amp; re-enroll MFA via verified OTP
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSaMode('login');
                      setSaMfaKeyMismatch(false);
                      setSaMfaCode('');
                      setSaMfaChallengeToken('');
                    }}
                    className="w-full text-[11px] text-slate-500 hover:underline"
                  >
                    Back to password step
                  </button>
                </form>
              )}

              {saMode === 'recover' && (
                <div className="space-y-3">
                  {!saExternalDelivery && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200">
                      Live SMTP/SMS relay is not yet configured in this environment. Recovery tokens are generated server-side and hashed; configure SMTP_HOST or SMS_API_KEY in production for automated delivery.
                    </div>
                  )}
                  {!saRecInitiated ? (
                    <form onSubmit={(e) => void handleRootRecoveryInitiate(e)} className="space-y-3">
                      <input
                        required
                        value={saIdentifier}
                        onChange={(e) => setSaIdentifier(e.target.value)}
                        placeholder="Registered root email or mobile"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="submit"
                        disabled={saLocalBusy}
                        className="w-full h-9 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
                      >
                        Request Recovery Verification Code
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={(e) => void handleRootRecoveryComplete(e)} className="space-y-2.5">
                      <input
                        required
                        value={saRecOtp}
                        onChange={(e) => setSaRecOtp(e.target.value)}
                        placeholder="6-digit recovery OTP"
                        className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <input
                        value={saRecMfa}
                        onChange={(e) => setSaRecMfa(e.target.value)}
                        placeholder="Authenticator TOTP or Backup Recovery Code"
                        className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <input
                        required
                        type="password"
                        minLength={12}
                        value={saRecNewPwd}
                        onChange={(e) => setSaRecNewPwd(e.target.value)}
                        placeholder="New strong password (min 12 chars)"
                        className="w-full h-9 px-3 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      {saCanResetUnreadableMfa && (
                        <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={saConfirmResetMfa}
                            onChange={(e) => setSaConfirmResetMfa(e.target.checked)}
                            className="mt-0.5 accent-amber-600"
                          />
                          <span>
                            Reset unreadable MFA enrollment using my verified recovery OTP. All existing sessions will be revoked and fresh Authenticator setup will be required.
                          </span>
                        </label>
                      )}
                      <button
                        type="submit"
                        disabled={saLocalBusy}
                        className="w-full h-9 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
                      >
                        Reset Password &amp; Revoke All Sessions
                      </button>
                    </form>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSaMode('login');
                      setSaRecInitiated(false);
                      setSaCanResetUnreadableMfa(false);
                      setSaConfirmResetMfa(false);
                      setSaError('');
                      setSaStatusMsg('');
                    }}
                    className="w-full text-[11px] text-slate-500 hover:underline"
                  >
                    Back to Root Sign In
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ForcePasswordChangeScreen: React.FC = () => {
  const { activeUser, changePassword, signOut, isBusy } = useErp();
  const [pwd, setPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [localError, setLocalError] = useState('');

  if (!activeUser) return null;
  const isRoot = Boolean(activeUser.isSuperDeveloper && activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (isRoot) {
      if (pwd.length < 12) {
        setLocalError('Super-Super Admin password must be at least 12 characters long.');
        return;
      }
      if (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/\d/.test(pwd) || !/[^A-Za-z0-9]/.test(pwd)) {
        setLocalError('Include uppercase, lowercase, a number, and a special character.');
        return;
      }
    } else {
      if (pwd.length !== 8) {
        setLocalError('Password must be exactly 8 characters/digits.');
        return;
      }
      if (pwd === '123') {
        setLocalError('Default passcode "123" cannot be reused.');
        return;
      }
    }
    if (pwd !== confirmPwd) {
      setLocalError('Password confirmation does not match.');
      return;
    }
    await changePassword(pwd);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <Lock className="w-6 h-6 text-[#0A6ED1] shrink-0 mt-0.5" />
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
              {activeUser.mustChangePassword
                ? isRoot
                  ? 'Mandatory Root First-Login Password Setup'
                  : 'Mandatory First-Login Password Setup'
                : '30-Day Password Rotation Required'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {isRoot ? (
                <>
                  SUPER_SUPER_DEVELOPER policy requires replacing your bootstrap/emergency credential with a strong password (minimum 12 characters, uppercase, lowercase, digit, and special character). Previous 5 passwords cannot be reused.
                </>
              ) : (
                <>
                  Security Governance Policy requires rotating passwords every 30 days with an exact 8-character/digit credential before entering <span className="font-mono">{activeUser.organisation_id}</span>.
                </>
              )}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {isRoot ? 'New Strong Password (Min 12 Characters)' : 'New 8-Character Password'}
            </label>
            <input
              required
              type="password"
              minLength={isRoot ? 12 : 8}
              maxLength={isRoot ? 128 : 8}
              value={pwd}
              onChange={(e) => setPwd(e.target.value)}
              placeholder={isRoot ? 'Min 12 chars (A-z, 0-9, symbol)' : 'Exactly 8 characters/digits'}
              className="w-full h-10 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="text-[11px] text-slate-400 mt-1 tabular-data">
              {isRoot ? `Character count: ${pwd.length} / 12+ min` : `Character count: ${pwd.length} / 8`}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {isRoot ? 'Confirm New Strong Password' : 'Confirm 8-Character Password'}
            </label>
            <input
              required
              type="password"
              minLength={isRoot ? 12 : 8}
              maxLength={isRoot ? 128 : 8}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder={isRoot ? 'Re-enter strong password' : 'Re-enter 8-character password'}
              className="w-full h-10 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          {localError && <div className="text-xs text-red-600 font-medium">{localError}</div>}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={signOut}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="flex-1 h-10 px-4 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-60"
            >
              {isRoot ? 'Save Strong Password & Enter ERP' : 'Save 8-Character Password & Enter ERP'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PendingApprovalScreen: React.FC = () => {
  const { activeUser, refreshActiveUserStatus, signOut } = useErp();
  if (!activeUser) return null;
  const isRejected = activeUser.status === 'REJECTED';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          {isRejected ? (
            <ShieldAlert className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <Clock className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
              {isRejected
                ? 'Organisation Access Request Rejected'
                : 'Waiting for Organisation Admin Approval'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {isRejected
                ? `Your request to join Organisation ${activeUser.organisation_id} was declined by the Organisation Admin.`
                : `Your account is in ${activeUser.status} state until the Organisation Admin of ${activeUser.organisation_id} grants final approval and issues a single-use activation token.`}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Applicant Name</span>
            <span className="font-medium text-slate-900 dark:text-slate-100">{activeUser.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Contact</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {activeUser.email || activeUser.mobile}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Organisation ID</span>
            <span className="font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">
              {activeUser.organisation_id}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Requested Department</span>
            <span className="text-slate-800 dark:text-slate-200">{activeUser.department}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Account Status</span>
            <span className={`font-mono font-semibold ${isRejected ? 'text-red-600' : 'text-amber-600'}`}>
              {activeUser.status}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void refreshActiveUserStatus()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Check Approval Status
          </button>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out / Switch Account
          </button>
        </div>
      </div>
    </div>
  );
};
