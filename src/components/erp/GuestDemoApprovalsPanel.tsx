import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { DemoIndustryKey, GuestDemoRequestStatus } from '../../types/erp';
import { DEMO_INDUSTRY_CATALOG } from '../../data/demoIndustryPresets';
import { parseApiResponse } from '../../utils/safeFetchJson';

export interface SafeGuestDemoRequest {
  id: string;
  fullName: string;
  organisation: string;
  email: string;
  roleTitle?: string;
  industryKey: DemoIndustryKey;
  purpose?: string;
  status: GuestDemoRequestStatus;
  requestedAt: string;
  updatedAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
  rejectionReason?: string;
  expiresAt?: string;
  maxUses?: number;
  usedCount: number;
  lastUsedAt?: string;
}

interface SummaryCounts {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  revoked: number;
}

const STATUS_BADGE: Record<GuestDemoRequestStatus, { label: string; cls: string }> = {
  PENDING: {
    label: 'Pending Approval',
    cls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700',
  },
  APPROVED: {
    label: 'Approved',
    cls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700',
  },
  REJECTED: {
    label: 'Rejected',
    cls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-700',
  },
  REVOKED: {
    label: 'Revoked',
    cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  },
};

function industryLabel(key: DemoIndustryKey): string {
  return DEMO_INDUSTRY_CATALOG.find((p) => p.key === key)?.label || key;
}

export const GuestDemoApprovalsPanel: React.FC<{
  authToken: string | null;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onPendingCountChange?: (count: number) => void;
}> = ({ authToken, notify, onPendingCountChange }) => {
  const [requests, setRequests] = useState<SafeGuestDemoRequest[]>([]);
  const [summary, setSummary] = useState<SummaryCounts>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    revoked: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'ALL' | GuestDemoRequestStatus>('ALL');

  // Approve dialog
  const [approveTarget, setApproveTarget] = useState<SafeGuestDemoRequest | null>(null);
  const [expiryHours, setExpiryHours] = useState(24);
  const [maxUses, setMaxUses] = useState(3);

  // Issued one-time access code banner
  const [issuedPass, setIssuedPass] = useState<{
    applicant: string;
    email: string;
    accessCode: string;
    expiresAt: string;
    maxUses: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Reject dialog
  const [rejectTarget, setRejectTarget] = useState<SafeGuestDemoRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const apiFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const resp = await fetch(url, {
        credentials: 'include',
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(init?.headers ?? {}),
        },
      });
      const json = await parseApiResponse<T>(resp);
      if (!resp.ok || json.ok === false) {
        throw new Error(json.error || `Request failed (${resp.status})`);
      }
      return json as T;
    },
    [authToken]
  );

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch<{
        ok: true;
        requests: SafeGuestDemoRequest[];
        summary: SummaryCounts;
      }>('/api/root-control/guest-demo-requests');
      setRequests(data.requests);
      setSummary(data.summary);
      onPendingCountChange?.(data.summary.pending);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load Guest Demo requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, notify, onPendingCountChange]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const filteredRequests = useMemo(
    () => (filterStatus === 'ALL' ? requests : requests.filter((r) => r.status === filterStatus)),
    [requests, filterStatus]
  );

  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    try {
      setBusyId(approveTarget.id);
      const res = await apiFetch<{
        ok: true;
        accessCode: string;
        request: SafeGuestDemoRequest;
        summary: SummaryCounts;
        message: string;
      }>(`/api/root-control/guest-demo-requests/${encodeURIComponent(approveTarget.id)}/approve`, {
        method: 'POST',
        body: JSON.stringify({ expiryHours, maxUses }),
      });
      setRequests((prev) => prev.map((r) => (r.id === res.request.id ? res.request : r)));
      setSummary(res.summary);
      onPendingCountChange?.(res.summary.pending);
      setIssuedPass({
        applicant: res.request.fullName,
        email: res.request.email,
        accessCode: res.accessCode,
        expiresAt: res.request.expiresAt || '',
        maxUses: res.request.maxUses || maxUses,
      });
      setCopiedCode(false);
      setApproveTarget(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    try {
      setBusyId(rejectTarget.id);
      const res = await apiFetch<{
        ok: true;
        request: SafeGuestDemoRequest;
        summary: SummaryCounts;
        message: string;
      }>(`/api/root-control/guest-demo-requests/${encodeURIComponent(rejectTarget.id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setRequests((prev) => prev.map((r) => (r.id === res.request.id ? res.request : r)));
      setSummary(res.summary);
      onPendingCountChange?.(res.summary.pending);
      setRejectTarget(null);
      setRejectReason('');
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Rejection failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (target: SafeGuestDemoRequest) => {
    try {
      setBusyId(target.id);
      const res = await apiFetch<{
        ok: true;
        request: SafeGuestDemoRequest;
        summary: SummaryCounts;
        message: string;
      }>(`/api/root-control/guest-demo-requests/${encodeURIComponent(target.id)}/revoke`, {
        method: 'POST',
      });
      setRequests((prev) => prev.map((r) => (r.id === res.request.id ? res.request : r)));
      setSummary(res.summary);
      onPendingCountChange?.(res.summary.pending);
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Revocation failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyCode = async () => {
    if (!issuedPass) return;
    try {
      await navigator.clipboard.writeText(issuedPass.accessCode);
      setCopiedCode(true);
      notify('Guest Demo access code copied to clipboard.', 'success');
    } catch {
      notify('Select and copy the access code manually.', 'info');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* One-time issued access code callout */}
      {issuedPass && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-700 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-bold">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>Approved Guest Demo Pass Issued (Shown Once)</span>
            </div>
            <button
              type="button"
              onClick={() => setIssuedPass(null)}
              aria-label="Dismiss code banner"
              className="text-emerald-700 dark:text-emerald-300 hover:opacity-80"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
            Share this code securely with <strong>{issuedPass.applicant}</strong> ({issuedPass.email}). The server stores only its encrypted hash and will not display it again.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-emerald-300 dark:border-emerald-600 font-mono text-sm font-bold tracking-wider text-slate-900 dark:text-white select-all">
              {issuedPass.accessCode}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
            <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
              Max uses: <strong>{issuedPass.maxUses}</strong> · Expires:{' '}
              <strong>{issuedPass.expiresAt ? new Date(issuedPass.expiresAt).toLocaleString() : '—'}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Pending Review', value: summary.pending, cls: 'text-amber-700 dark:text-amber-300' },
          { label: 'Approved Passes', value: summary.approved, cls: 'text-emerald-700 dark:text-emerald-300' },
          { label: 'Rejected', value: summary.rejected, cls: 'text-rose-700 dark:text-rose-300' },
          { label: 'Revoked', value: summary.revoked, cls: 'text-slate-600 dark:text-slate-300' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
            <div className="text-[10px] font-medium text-slate-500">{kpi.label}</div>
            <div className={`text-xl font-mono font-bold mt-0.5 tabular-data ${kpi.cls}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Filter & Refresh toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                filterStatus === status
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
              }`}
            >
              {status === 'ALL' ? `All (${summary.total})` : status.charAt(0) + status.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadRequests()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Requests List */}
      {loading && requests.length === 0 ? (
        <div className="py-10 text-center text-slate-500">Loading Guest Demo applications...</div>
      ) : filteredRequests.length === 0 ? (
        <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 space-y-1">
          <Eye className="w-6 h-6 mx-auto opacity-50" />
          <div className="font-semibold text-slate-700 dark:text-slate-300">No Guest Demo requests found</div>
          <p className="text-[11px]">Visitor applications submitted on the public homepage appear here for your approval.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRequests.map((req) => {
            const badge = STATUS_BADGE[req.status];
            const isExpired = req.expiresAt ? Date.now() > Date.parse(req.expiresAt) : false;
            const busy = busyId === req.id;
            return (
              <div
                key={req.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{req.fullName}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {req.id}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${badge.cls}`}>
                        {badge.label}
                        {req.status === 'APPROVED' && isExpired ? ' (Expired)' : ''}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {req.organisation} · <span className="font-mono">{req.email}</span>
                      {req.roleTitle ? ` · ${req.roleTitle}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(req.status === 'PENDING' || req.status === 'REJECTED' || req.status === 'REVOKED' || isExpired) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setApproveTarget(req);
                          setExpiryHours(24);
                          setMaxUses(3);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {req.status === 'PENDING' ? 'Approve' : 'Re-Approve'}
                      </button>
                    )}
                    {req.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectTarget(req);
                          setRejectReason('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    )}
                    {req.status === 'APPROVED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevoke(req)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-[11px] font-semibold disabled:opacity-60"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                </div>

                {req.purpose && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 rounded-lg px-3 py-2 border border-slate-100 dark:border-slate-800">
                    {req.purpose}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Industry: <strong className="text-slate-700 dark:text-slate-300">{industryLabel(req.industryKey)}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Applied: {new Date(req.requestedAt).toLocaleString()}
                  </span>
                  {req.status === 'APPROVED' && (
                    <>
                      <span>Uses: <strong>{req.usedCount} / {req.maxUses ?? 3}</strong></span>
                      {req.expiresAt && <span>Expires: <strong>{new Date(req.expiresAt).toLocaleString()}</strong></span>}
                    </>
                  )}
                  {req.reviewedByName && (
                    <span>Reviewed by: <strong>{req.reviewedByName}</strong></span>
                  )}
                  {req.rejectionReason && (
                    <span className="text-rose-600 dark:text-rose-400">Reason: {req.rejectionReason}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Approve Modal */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                Approve Guest Demo Access
              </div>
              <button type="button" onClick={() => setApproveTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Issue a time-limited Guest Demo access code for <strong>{approveTarget.fullName}</strong> ({approveTarget.organisation}).
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-400">Validity (hours)</span>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={expiryHours}
                  onChange={(e) => setExpiryHours(Math.min(168, Math.max(1, Number(e.target.value) || 24)))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-400">Max Uses</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxUses}
                  onChange={(e) => setMaxUses(Math.min(10, Math.max(1, Number(e.target.value) || 3)))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setApproveTarget(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === approveTarget.id}
                onClick={() => void handleConfirmApprove()}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60"
              >
                Approve &amp; Issue Code
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                Reject Guest Demo Request
              </div>
              <button type="button" onClick={() => setRejectTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Decline the Guest Demo request from <strong>{rejectTarget.fullName}</strong> ({rejectTarget.email}).
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Optional reason for rejection..."
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => void handleConfirmReject()}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-60"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
