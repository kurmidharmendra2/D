import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Lock,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import type { ApprovalCategory, ApprovalStatus } from '../types/inventory';
import {
  exportApprovalRequestsExcel,
  exportApprovalRequestsPdf,
  type ExportActorContext,
} from '../utils/exportReports';

type StatusFilter = 'ALL' | ApprovalStatus;
type CategoryFilter = 'ALL' | ApprovalCategory;

export const ApprovalsQueueView: React.FC = () => {
  const {
    workspace,
    approvalRequests,
    pendingApprovalsCount,
    activeStaffUser,
    permissions,
    headerConfig,
    orgProfile,
    organizationId,
    orgMismatchReason,
    approveRequest,
    rejectRequest,
    updateHeaderConfig,
  } = useInventory();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Pending');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [search, setSearch] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const exportCtx: ExportActorContext = useMemo(
    () => ({
      workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
      headerConfig,
      activeStaffUser,
      orgProfile,
      organizationId,
    }),
    [headerConfig, workspace?.name, activeStaffUser, orgProfile, organizationId]
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approvalRequests.filter((req) => {
      if (statusFilter !== 'ALL' && req.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && req.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        req.requestCode.toLowerCase().includes(q) ||
        req.targetLabel.toLowerCase().includes(q) ||
        req.requestedByEmployeeId.toLowerCase().includes(q) ||
        req.requestedByName.toLowerCase().includes(q) ||
        req.reason.toLowerCase().includes(q)
      );
    });
  }, [approvalRequests, statusFilter, categoryFilter, search]);

  const approvedCount = useMemo(
    () => approvalRequests.filter((r) => r.status === 'Approved').length,
    [approvalRequests]
  );
  const rejectedCount = useMemo(
    () => approvalRequests.filter((r) => r.status === 'Rejected').length,
    [approvalRequests]
  );
  const userGovPendingCount = useMemo(
    () =>
      approvalRequests.filter(
        (r) => r.status === 'Pending' && r.category === 'UserGovernance'
      ).length,
    [approvalRequests]
  );

  const handleToggleDataApprovalPolicy = async (enabled: boolean) => {
    await updateHeaderConfig(
      { requireAdminApprovalForData: enabled },
      enabled
        ? 'Enabled mandatory Admin Approval for all non-Admin operational data changes'
        : 'Disabled operational data maker-checker queue (User Governance remains mandatory)'
    );
  };

  const handleApprove = async (id: string) => {
    setBusyId(id);
    try {
      const note = reviewNotes[id]?.trim() || `Approved by ${activeStaffUser?.employeeId || 'Admin'}`;
      await approveRequest(id, note);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    try {
      const note = reviewNotes[id]?.trim() || '';
      await rejectRequest(id, note);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {orgMismatchReason && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4 text-xs text-amber-800 dark:text-amber-300">
          {orgMismatchReason}
        </div>
      )}

      {/* Mandatory Admin Approval Policy Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Mandatory Admin Approval &amp; Maker-Checker Queue
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
            Any new <strong className="text-slate-900 dark:text-slate-100">User Adding, Modification, or Deletion</strong> and Worker Pool change by non-Admins is held pending here until an <strong className="text-slate-900 dark:text-slate-100">Admin</strong> approves and applies it. Direct Admin governance actions are also signed and logged to this ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {permissions.canExport && (
            <>
              <button
                type="button"
                onClick={() => exportApprovalRequestsExcel(filteredRequests, exportCtx)}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => exportApprovalRequestsPdf(filteredRequests, exportCtx)}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                Export PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Policy & Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pending Admin Review</div>
          <div className="mt-1.5 text-2xl font-bold tabular-data text-amber-600 dark:text-amber-400">
            {pendingApprovalsCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            {userGovPendingCount} user add/edit/delete request(s)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Approved &amp; Signed Off</div>
          <div className="mt-1.5 text-2xl font-bold tabular-data text-emerald-600 dark:text-emerald-400">
            {approvedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Executed with Admin verification
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rejected Requests</div>
          <div className="mt-1.5 text-2xl font-bold tabular-data text-red-600 dark:text-red-400">
            {rejectedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Blocked without live mutation
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Operational Data Gate (Optional)
          </div>
          <label className="mt-2 flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              disabled={!permissions.canApproveRequests}
              checked={Boolean(headerConfig?.requireAdminApprovalForData)}
              onChange={(e) => void handleToggleDataApprovalPolicy(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Require Admin approval for non-Admin RM Inventory, MFR &amp; Header edits
            </span>
          </label>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {permissions.canApproveRequests
              ? 'Admin control active'
              : 'Managed by Admin only'}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {(['Pending', 'Approved', 'Rejected', 'ALL'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {status === 'ALL' ? 'All Status' : status}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
            className="h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Categories</option>
            <option value="UserGovernance">User Add / Modify / Delete</option>
            <option value="WorkerPool">Worker Pools</option>
            <option value="OperationalData">Operational Data</option>
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search request code, user ID, reason..."
            className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {!permissions.canApproveRequests && (
        <div className="bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            Signed in as <strong className="font-mono">{activeStaffUser?.employeeId}</strong> ({activeStaffUser?.role}). Only an <strong className="text-slate-900 dark:text-slate-100">Admin</strong> can approve or reject pending requests.
          </span>
        </div>
      )}

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          No approval requests match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const isPending = req.status === 'Pending';
            const statusColor =
              req.status === 'Approved'
                ? 'text-emerald-600 dark:text-emerald-400'
                : req.status === 'Rejected'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-amber-600 dark:text-amber-400';
            const opColor =
              req.operation === 'Delete'
                ? 'text-red-600 dark:text-red-400'
                : req.operation === 'Add'
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-amber-600 dark:text-amber-400';

            return (
              <div
                key={req.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {req.requestCode}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className={`font-semibold ${opColor}`}>
                        {req.operation} {req.category}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className={`inline-flex items-center gap-1 font-semibold ${statusColor}`}>
                        {req.status === 'Approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : req.status === 'Rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {req.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {req.targetLabel}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Requested by{' '}
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {req.requestedByEmployeeId}
                      </span>{' '}
                      ({req.requestedByName} · {req.requestedByRole}) · Org {req.organizationId} ·{' '}
                      {req.area} · {req.location} ·{' '}
                      <span className="tabular-data">{req.createdAtText || 'Just now'}</span>
                    </div>
                  </div>

                  {!isPending && req.reviewedByEmployeeId && (
                    <div className="text-xs text-right text-slate-500 dark:text-slate-400">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        Reviewed by {req.reviewedByEmployeeId} ({req.reviewedByName})
                      </div>
                      <div className="tabular-data">{req.reviewedAtText}</div>
                      {req.reviewNote && (
                        <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                          Note: {req.reviewNote}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Reason:</span>{' '}
                  {req.reason}
                </div>

                {req.changes.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-1.5 px-3 font-medium">Field</th>
                          <th className="py-1.5 px-3 font-medium">Before</th>
                          <th className="py-1.5 px-3 font-medium">Proposed / After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {req.changes.map((c, idx) => (
                          <tr key={`${req.id}-diff-${idx}`}>
                            <td className="py-1.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                              {c.field}
                            </td>
                            <td className="py-1.5 px-3 text-slate-500 dark:text-slate-400">
                              {c.before}
                            </td>
                            <td className="py-1.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                              {c.after}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {isPending && permissions.canApproveRequests && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      value={reviewNotes[req.id] ?? ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Admin sign-off note (mandatory if rejecting)..."
                      className="flex-1 h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleApprove(req.id)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Apply
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleReject(req.id)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
