import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { QrCodeSvg } from './QrCodeSvg';
import { parseApiResponse } from '../../utils/safeFetchJson';

interface RootProfileData {
  account: {
    id: string;
    name: string;
    organisationId: string;
    roleTemplate: string;
    roleTitle: string;
    status: string;
    maskedEmail: string;
    maskedMobile: string;
    lastLoginAt: string | null;
    lastFailedLoginAt: string | null;
    passwordLastChangedAt: string | null;
    mustChangePassword: boolean;
    bootstrapCompleted: boolean;
    bootstrapSource: string | null;
    bootstrapCompletedAt: string | null;
  };
  mfa: {
    enabled: boolean;
    enrolledAt: string | null;
    lastVerifiedAt: string | null;
    unusedRecoveryCodesCount: number;
    keyVersion?: string | null;
    keyHealth?: 'NOT_ENROLLED' | 'HEALTHY' | 'NEEDS_KEY_MIGRATION' | 'KEY_MISMATCH';
    policy: string;
  };
  recovery: {
    hint: string;
    recoveryEmailMasked: string;
    recoveryEmailVerified: boolean;
    recoveryMobileMasked: string;
    recoveryMobileVerified: boolean;
    emergencyContactName: string;
    emergencyContactPhoneMasked: string;
    emergencyCodeActive: boolean;
    emergencyCodeExpiresAt: string | null;
    externalDeliveryConfigured: boolean;
  };
  activeSessions: Array<{
    sid: string;
    createdAt: string;
    expiresAt: string;
    lastActiveAt: string;
    ipOrDevice: string;
    deviceInfo: string;
    mfaVerified: boolean;
    isCurrent: boolean;
  }>;
  securityEvents: Array<{
    id: string;
    eventType: string;
    outcome: 'SUCCESS' | 'FAILURE' | 'ALERT';
    summary: string;
    ipAddress?: string;
    serverTimestamp: string;
  }>;
  passwordPolicy: {
    minLength: number;
    requiresUpperLowerDigitSymbol: boolean;
    historyCount: number;
    inactivityTimeoutMinutes: number;
  };
}

function measureStrength(pwd: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pwd.length >= 12) score += 25;
  if (/[A-Z]/.test(pwd)) score += 20;
  if (/[a-z]/.test(pwd)) score += 15;
  if (/\d/.test(pwd)) score += 20;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 20;
  if (score >= 85) return { score, label: 'Strong', color: 'bg-emerald-500' };
  if (score >= 60) return { score, label: 'Moderate', color: 'bg-amber-500' };
  return { score, label: 'Weak', color: 'bg-rose-500' };
}

export const RootSecurityProfilePanel: React.FC = () => {
  const { authToken, notify, signOut } = useErp();
  const [profile, setProfile] = useState<RootProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Change password state
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  // Profile / Recovery metadata state
  const [profName, setProfName] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recMobile, setRecMobile] = useState('');
  const [recHint, setRecHint] = useState('');
  const [emName, setEmName] = useState('');
  const [emPhone, setEmPhone] = useState('');
  const [profPwd, setProfPwd] = useState('');

  // MFA Enrollment state
  const [mfaPwd, setMfaPwd] = useState('');
  const [mfaUri, setMfaUri] = useState('');
  const [mfaManualKey, setMfaManualKey] = useState('');
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [oneTimeCodes, setOneTimeCodes] = useState<string[]>([]);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // MFA Manage / Regenerate / Disable state
  const [actionPwd, setActionPwd] = useState('');
  const [actionTotp, setActionTotp] = useState('');
  const [actionReason, setActionReason] = useState('');

  // Emergency single-use code state
  const [emergencyPwd, setEmergencyPwd] = useState('');
  const [emergencyTotp, setEmergencyTotp] = useState('');
  const [emergencyReason, setEmergencyReason] = useState('');
  const [issuedEmergency, setIssuedEmergency] = useState<{ code: string; expiresAt: string } | null>(null);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    }),
    [authToken]
  );

  const loadProfile = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/root-auth/profile', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await parseApiResponse<RootProfileData>(res);
      if (data.ok) {
        setProfile(data as RootProfileData);
        setProfName(data.account.name || '');
        setRecHint(data.recovery.hint || '');
        setEmName(data.recovery.emergencyContactName || '');
      } else {
        notify(data.error || 'Could not load root security profile.', 'error');
      }
    } catch {
      notify('Could not load root security profile.', 'error');
    } finally {
      setLoading(false);
    }
  }, [authToken, notify]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const postJson = async (url: string, body: Record<string, unknown>) => {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { ...authHeaders(), 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await parseApiResponse<Record<string, any>>(res) };
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd !== confirmPwd) {
      notify('New password confirmation does not match.', 'error');
      return;
    }
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/change-password', {
        currentPassword: curPwd,
        newPassword: newPwd,
      });
      if (!data.ok) {
        notify(data.error || 'Password change failed.', 'error');
        return;
      }
      setCurPwd('');
      setNewPwd('');
      setConfirmPwd('');
      notify(data.message || 'Root password rotated.', 'success');
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/root-auth/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: { ...authHeaders(), 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          currentPassword: profPwd,
          name: profName,
          recoveryEmail: recEmail || undefined,
          recoveryMobile: recMobile || undefined,
          recoveryHint: recHint,
          emergencyContactName: emName,
          emergencyContactPhone: emPhone || undefined,
        }),
      });
      const data = await parseApiResponse(res);
      if (!data.ok) {
        notify(data.error || 'Profile update failed.', 'error');
        return;
      }
      setProfPwd('');
      notify('Security & recovery profile updated.', 'success');
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const handleStartMfaEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/mfa/enroll', { currentPassword: mfaPwd });
      if (!data.ok) {
        notify(data.error || 'MFA enrollment failed to start.', 'error');
        return;
      }
      setMfaUri(data.otpauthUri);
      setMfaManualKey(data.manualKey);
      setMfaPwd('');
      notify('Scan the QR code with your Authenticator app and confirm below.', 'info');
    } finally {
      setBusy(false);
    }
  };

  const handleStartMfaReplace = async (confirmReplaceUnreadable = false) => {
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/mfa/enroll', {
        currentPassword: confirmReplaceUnreadable ? mfaPwd : actionPwd,
        ...(!confirmReplaceUnreadable ? { totpCode: actionTotp } : { confirmReplaceUnreadableMfa: true }),
      });
      if (!data.ok) {
        notify(data.error || 'Could not start MFA replacement.', 'error');
        return;
      }
      setMfaUri(data.otpauthUri);
      setMfaManualKey(data.manualKey);
      setMfaPwd('');
      setActionPwd('');
      setActionTotp('');
      notify(data.message || 'Scan the new QR code and confirm with the 6-digit code.', 'info');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/mfa/confirm', { code: mfaVerifyCode });
      if (!data.ok) {
        notify(data.error || 'Invalid Authenticator code.', 'error');
        return;
      }
      setOneTimeCodes(data.recoveryCodes || []);
      setMfaUri('');
      setMfaManualKey('');
      setMfaVerifyCode('');
      notify(
        data.message || 'Authenticator MFA enabled! Save your 10 backup codes offline now.',
        'success'
      );
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCodes = async () => {
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/mfa/regenerate-codes', {
        currentPassword: actionPwd,
        totpCode: actionTotp,
      });
      if (!data.ok) {
        notify(data.error || 'Could not regenerate backup codes.', 'error');
        return;
      }
      setOneTimeCodes(data.recoveryCodes || []);
      setActionPwd('');
      setActionTotp('');
      notify('10 fresh single-use backup codes generated.', 'success');
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = async () => {
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/mfa/disable', {
        currentPassword: actionPwd,
        totpCode: actionTotp,
        reason: actionReason,
      });
      if (!data.ok) {
        notify(data.error || 'Could not disable MFA.', 'error');
        return;
      }
      setActionPwd('');
      setActionTotp('');
      setActionReason('');
      notify('MFA disabled. Re-enroll Authenticator MFA immediately.', 'info');
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (opts: { sid?: string; revokeAllOthers?: boolean; revokeAll?: boolean }) => {
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/sessions/revoke', opts);
      if (!data.ok) {
        notify(data.error || 'Session revocation failed.', 'error');
        return;
      }
      if (opts.revokeAll) {
        notify('All root sessions revoked.', 'info');
        await signOut();
        return;
      }
      notify('Session(s) revoked.', 'success');
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const handleIssueEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await postJson('/api/root-auth/emergency-access/issue', {
        currentPassword: emergencyPwd,
        totpCode: emergencyTotp,
        reason: emergencyReason,
      });
      if (!data.ok) {
        notify(data.error || 'Emergency access code issuance failed.', 'error');
        return;
      }
      setIssuedEmergency({ code: data.emergencyCode, expiresAt: data.expiresAt });
      setEmergencyPwd('');
      setEmergencyTotp('');
      setEmergencyReason('');
      notify('Single-use 15-minute emergency code issued and audited.', 'info');
      await loadProfile();
    } finally {
      setBusy(false);
    }
  };

  const copyBackupCodes = () => {
    navigator.clipboard.writeText(oneTimeCodes.join('\n')).then(() => {
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 2000);
    });
  };

  if (loading && !profile) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs text-slate-500">
        Loading Super-Super Admin Security &amp; Account Recovery console...
      </div>
    );
  }

  if (!profile) return null;

  const strength = measureStrength(newPwd);

  return (
    <div className="space-y-5">
      {/* Top Status Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0A6ED1]" />
              Security &amp; Account Recovery (SUPER_SUPER_DEVELOPER)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Single root account governance · RFC 6238 Authenticator MFA · {profile.passwordPolicy.inactivityTimeoutMinutes}-min idle session timeout · Last-{profile.passwordPolicy.historyCount} password history enforced.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadProfile()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">MFA Status</div>
            <div
              className={`font-bold mt-0.5 ${
                profile.mfa.keyHealth === 'KEY_MISMATCH'
                  ? 'text-rose-600'
                  : profile.mfa.enabled
                    ? 'text-emerald-600'
                    : 'text-amber-600'
              }`}
            >
              {profile.mfa.keyHealth === 'KEY_MISMATCH'
                ? 'Key Mismatch'
                : profile.mfa.enabled
                  ? `Enabled (${profile.mfa.keyVersion || 'v1'})`
                  : 'Not Enrolled'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Backup Codes</div>
            <div className="font-mono font-bold mt-0.5 text-slate-900 dark:text-slate-100">
              {profile.mfa.unusedRecoveryCodesCount} unused
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">Active Sessions</div>
            <div className="font-mono font-bold mt-0.5 text-slate-900 dark:text-slate-100">
              {profile.activeSessions.length}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">External OTP Relay</div>
            <div className={`font-bold mt-0.5 ${profile.recovery.externalDeliveryConfigured ? 'text-emerald-600' : 'text-amber-600'}`}>
              {profile.recovery.externalDeliveryConfigured ? 'Configured' : 'Pending SMTP/SMS'}
            </div>
          </div>
        </div>

        {!profile.mfa.enabled && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Action required: Enroll an Authenticator app below so every future root login enforces 2-step MFA verification and issues 10 single-use backup recovery codes.
            </span>
          </div>
        )}
      </div>

      {/* One-time display of Backup Recovery Codes */}
      {oneTimeCodes.length > 0 && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Save These 10 Single-Use Backup Recovery Codes Now
              </h4>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                Each code works exactly once and is stored SHA-256 hashed on the server. They will not be shown again.
              </p>
            </div>
            <button
              type="button"
              onClick={copyBackupCodes}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
            >
              {copiedCodes ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCodes ? 'Copied' : 'Copy All'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {oneTimeCodes.map((code) => (
              <div
                key={code}
                className="font-mono text-xs font-bold text-center py-2 px-2 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-slate-900 dark:text-slate-100"
              >
                {code}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Authenticator MFA Panel */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#0A6ED1]" />
            Authenticator App (TOTP MFA)
          </h4>

          {!profile.mfa.enabled && !mfaUri && (
            <form onSubmit={(e) => void handleStartMfaEnroll(e)} className="space-y-3">
              <p className="text-[11px] text-slate-500">
                Supports Google Authenticator, Microsoft Authenticator, and Authy. Re-enter your current password to begin enrollment.
              </p>
              <input
                required
                type="password"
                value={mfaPwd}
                onChange={(e) => setMfaPwd(e.target.value)}
                placeholder="Current root password"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full h-9 rounded-lg bg-[#0A6ED1] text-white font-semibold hover:bg-[#085CAF] disabled:opacity-60"
              >
                Start MFA Enrollment
              </button>
            </form>
          )}

          {mfaUri && (
            <form onSubmit={(e) => void handleConfirmMfa(e)} className="space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <QrCodeSvg value={mfaUri} size={132} />
                <div className="space-y-1.5 text-[11px]">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Manual Setup Key</div>
                  <div className="font-mono break-all px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                    {mfaManualKey}
                  </div>
                  <p className="text-slate-500">Enter the 6-digit code generated by your app to confirm.</p>
                </div>
              </div>
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={mfaVerifyCode}
                onChange={(e) => setMfaVerifyCode(e.target.value.replace(/\D/g, ''))}
                placeholder="6-digit Authenticator code"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tracking-widest"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full h-9 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
              >
                Verify Code &amp; Enable MFA
              </button>
            </form>
          )}

          {profile.mfa.enabled && !mfaUri && profile.mfa.keyHealth === 'KEY_MISMATCH' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-200">
                Stored Authenticator MFA secret cannot be decrypted with the current server key. Restore the historical key in <span className="font-mono">SESSION_PREVIOUS_SECRETS</span> or re-enroll a new Authenticator app below.
              </div>
              <input
                required
                type="password"
                value={mfaPwd}
                onChange={(e) => setMfaPwd(e.target.value)}
                placeholder="Current root password to confirm replacement"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <button
                type="button"
                disabled={busy || !mfaPwd}
                onClick={() => void handleStartMfaReplace(true)}
                className="w-full h-9 rounded-lg bg-[#0A6ED1] text-white font-semibold hover:bg-[#085CAF] disabled:opacity-60"
              >
                Re-enroll New Authenticator App
              </button>
            </div>
          )}

          {profile.mfa.enabled && !mfaUri && profile.mfa.keyHealth !== 'KEY_MISMATCH' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200">
                MFA active since {profile.mfa.enrolledAt ? new Date(profile.mfa.enrolledAt).toLocaleString() : 'verified'} ({profile.mfa.keyVersion || 'v1'}). Unused backup codes: <strong>{profile.mfa.unusedRecoveryCodesCount}</strong>.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={actionPwd}
                  onChange={(e) => setActionPwd(e.target.value)}
                  placeholder="Current password"
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <input
                  type="text"
                  maxLength={16}
                  value={actionTotp}
                  onChange={(e) => setActionTotp(e.target.value.replace(/[^A-Za-z0-9-]/g, '').toUpperCase())}
                  placeholder="6-digit TOTP or backup code"
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Reason (required only to disable MFA, min 8 chars)"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartMfaReplace(false)}
                  className="flex-1 h-9 px-3 rounded-lg bg-[#0A6ED1] text-white font-semibold hover:bg-[#085CAF] disabled:opacity-60"
                >
                  Replace Authenticator
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRegenerateCodes()}
                  className="flex-1 h-9 px-3 rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 font-semibold disabled:opacity-60"
                >
                  Regenerate 10 Backup Codes
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisableMfa()}
                  className="h-9 px-3 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 font-semibold disabled:opacity-60"
                >
                  Disable MFA
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Strong Root Password Rotation */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0A6ED1]" />
            Rotate Strong Root Password (12+ Chars)
          </h4>
          <p className="text-[11px] text-slate-500">
            Requires current password, uppercase, lowercase, digit, symbol, and cannot reuse the last 5 passwords. Automatically revokes all other active sessions.
          </p>
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-2.5">
            <input
              required
              type="password"
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
              placeholder="Current root password"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            <input
              required
              type="password"
              minLength={12}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="New strong password (min 12 chars)"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            {newPwd && (
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full transition-all ${strength.color}`} style={{ width: `${strength.score}%` }} />
                </div>
                <div className="text-[10px] text-slate-500">
                  Strength: <strong>{strength.label}</strong> ({newPwd.length} chars)
                </div>
              </div>
            )}
            <input
              required
              type="password"
              minLength={12}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder="Confirm new strong password"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full h-9 rounded-lg bg-[#0A6ED1] text-white font-semibold hover:bg-[#085CAF] disabled:opacity-60"
            >
              Update Strong Password &amp; Revoke Other Sessions
            </button>
          </form>
        </div>

        {/* Recovery Metadata & Hint (Secret-Free) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-600" />
            Recovery Contacts &amp; Emergency Contact
          </h4>
          <form onSubmit={(e) => void handleUpdateProfile(e)} className="space-y-2.5">
            <input
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              placeholder="Owner display name"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="email"
                value={recEmail}
                onChange={(e) => setRecEmail(e.target.value)}
                placeholder={profile.recovery.recoveryEmailMasked || 'Recovery email'}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                value={recMobile}
                onChange={(e) => setRecMobile(e.target.value)}
                placeholder={profile.recovery.recoveryMobileMasked || 'Recovery mobile (+91...)'}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <input
              value={recHint}
              onChange={(e) => setRecHint(e.target.value)}
              placeholder="Non-secret recovery hint (no passwords/OTPs allowed)"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={emName}
                onChange={(e) => setEmName(e.target.value)}
                placeholder="Emergency contact name"
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                value={emPhone}
                onChange={(e) => setEmPhone(e.target.value)}
                placeholder={profile.recovery.emergencyContactPhoneMasked || 'Emergency contact phone'}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <input
              required
              type="password"
              value={profPwd}
              onChange={(e) => setProfPwd(e.target.value)}
              placeholder="Re-enter current password to save"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full h-9 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
            >
              Save Recovery Profile
            </button>
          </form>
        </div>

        {/* Single-Use 15-Minute Emergency Access Code */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            Emergency Break-Glass Code (15-Min Single-Use)
          </h4>
          <p className="text-[11px] text-slate-500">
            Replaces predictable daily root passwords. Generates one audited, single-use code valid for 15 minutes; forces immediate password rotation upon login.
          </p>
          {issuedEmergency && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700">
              <div className="text-[10px] uppercase font-bold text-amber-800 dark:text-amber-300">
                Store Offline Now — Shown Once
              </div>
              <div className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {issuedEmergency.code}
              </div>
              <div className="text-[10px] text-amber-700 dark:text-amber-400">
                Expires {new Date(issuedEmergency.expiresAt).toLocaleTimeString()}
              </div>
            </div>
          )}
          <form onSubmit={(e) => void handleIssueEmergency(e)} className="space-y-2.5">
            <input
              required
              type="password"
              value={emergencyPwd}
              onChange={(e) => setEmergencyPwd(e.target.value)}
              placeholder="Current root password"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            {profile.mfa.enabled && (
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={emergencyTotp}
                onChange={(e) => setEmergencyTotp(e.target.value.replace(/\D/g, ''))}
                placeholder="Live 6-digit Authenticator code"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            )}
            <input
              required
              minLength={8}
              value={emergencyReason}
              onChange={(e) => setEmergencyReason(e.target.value)}
              placeholder="Audit reason (min 8 characters)"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full h-9 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-semibold disabled:opacity-60"
            >
              Issue Audited 15-Min Emergency Code
            </button>
          </form>
        </div>
      </div>

      {/* Active Sessions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Active Root Sessions ({profile.activeSessions.length})
          </h4>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRevokeSession({ revokeAllOthers: true })}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              Revoke Others
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRevokeSession({ revokeAll: true })}
              className="px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-medium inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Sign Out All
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-2 px-4 font-semibold">Session / Device</th>
                <th className="py-2 px-3 font-semibold">IP</th>
                <th className="py-2 px-3 font-semibold">MFA</th>
                <th className="py-2 px-3 font-semibold">Last Active</th>
                <th className="py-2 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {profile.activeSessions.map((s) => (
                <tr key={s.sid}>
                  <td className="py-2 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-xs">
                      {s.deviceInfo} {s.isCurrent && <span className="text-[10px] font-bold text-emerald-600">(Current)</span>}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">{s.sid}</div>
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400">{s.ipOrDevice}</td>
                  <td className="py-2 px-3">
                    <span className={s.mfaVerified ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                      {s.mfaVerified ? 'Verified' : 'Pending'}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-500">{new Date(s.lastActiveAt).toLocaleString()}</td>
                  <td className="py-2 px-3 text-right">
                    {!s.isCurrent && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeSession({ sid: s.sid })}
                        className="text-rose-600 hover:underline font-medium"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Security Activity Audit */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Root Security Events (Append-Only Audit)
          </h4>
        </div>
        <div className="overflow-x-auto max-h-64">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-2 px-4 font-semibold">Timestamp</th>
                <th className="py-2 px-3 font-semibold">Event</th>
                <th className="py-2 px-3 font-semibold">Outcome</th>
                <th className="py-2 px-3 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {profile.securityEvents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-slate-500">
                    No security events recorded yet.
                  </td>
                </tr>
              ) : (
                profile.securityEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(ev.serverTimestamp).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      {ev.eventType}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`text-[10px] font-bold ${
                          ev.outcome === 'SUCCESS'
                            ? 'text-emerald-600'
                            : ev.outcome === 'ALERT'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {ev.outcome}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{ev.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
