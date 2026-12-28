import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Database,
  FileWarning,
  Lock,
  RefreshCw,
  Unlock,
  Wrench,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { parseApiResponse } from '../../utils/safeFetchJson';

interface DiagnosticsPayload {
  dbStatus: {
    mode: 'SUPABASE_POSTGRES' | 'LOCAL_ATOMIC_STORE';
    configured: boolean;
    lastSyncAt: string | null;
    lastSyncError: string | null;
  };
  organisations: Array<{ organisation_id: string; name: string }>;
  stuckWorkflows: Array<{
    id: string;
    orgId: string;
    type: 'PR' | 'PO' | 'LEAVE' | 'RESET_TICKET';
    refNo: string;
    ageHours: number;
    stage: string;
    detail: string;
  }>;
  orphanedRecords: Array<{
    id: string;
    orgId: string;
    collection: string;
    ref: string;
    reason: string;
  }>;
  lockedUsers: Array<{
    id: string;
    orgId: string;
    name: string;
    department: string;
    failedAttempts: number;
    lockedUntil: string | null;
    remainingLabel: string;
  }>;
  calculationDrifts: Array<{
    id: string;
    orgId: string;
    collection: 'purchaseOrders' | 'taxEntries';
    ref: string;
    recorded: number;
    expected: number;
    diff: number;
  }>;
  importLogs: Array<{
    id: string;
    organisation_id: string;
    entityType: string;
    fileName: string;
    totalRows: number;
    importedCount: number;
    errorRows: number;
    excludedRows: number;
    status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
    errorSummary?: string;
    importedByName: string;
    createdAt: string;
  }>;
  summary: {
    stuckCount: number;
    orphanCount: number;
    lockedCount: number;
    driftCount: number;
    failedImportsCount: number;
  };
}

/**
 * Internal System Health & Glitch Rectification Console.
 * Strictly restricted to SUPER_SUPER_DEVELOPER.
 */
export const SystemDiagnosticsPanel: React.FC = () => {
  const { activeUser, authToken, notify } = useErp();
  const [selectedOrg, setSelectedOrg] = useState<string>('ALL');
  const [loading, setLoading] = useState(false);
  const [rectifying, setRectifying] = useState(false);
  const [data, setData] = useState<DiagnosticsPayload | null>(null);
  const [error, setError] = useState('');

  const isSuperDev = Boolean(
    activeUser?.isSuperDeveloper && activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );

  const loadDiagnostics = useCallback(async () => {
    if (!authToken || !isSuperDev) return;
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(`/api/admin/diagnostics?orgId=${encodeURIComponent(selectedOrg)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<DiagnosticsPayload>(resp);
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Could not fetch diagnostics.');
      }
      setData(json as DiagnosticsPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Diagnostics unavailable.');
    } finally {
      setLoading(false);
    }
  }, [authToken, isSuperDev, selectedOrg]);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  if (!isSuperDev) return null;

  const rectify = async (payload: Record<string, string>) => {
    if (!authToken) return;
    setRectifying(true);
    try {
      const resp = await fetch('/api/admin/diagnostics/rectify', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await parseApiResponse(resp);
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Rectification failed.');
      }
      notify(json.message || 'Rectification applied and audited.', 'success');
      await loadDiagnostics();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Rectification failed.', 'error');
    } finally {
      setRectifying(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0A6ED1]" />
            System Health &amp; Glitch Rectification Console
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect stuck approvals (&gt;48h), orphaned references, locked accounts, failed imports, and decimal calculation drift. All fixes are logged under <span className="font-mono font-semibold">SUPER_ADMIN_OVERRIDE</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedOrg}
            onChange={(e) => setSelectedOrg(e.target.value)}
            aria-label="Filter diagnostics by organisation"
            className="h-9 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950"
          >
            <option value="ALL">All Organisations</option>
            {(data?.organisations ?? []).map((o) => (
              <option key={o.organisation_id} value={o.organisation_id}>
                {o.organisation_id} — {o.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDiagnostics()}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Run Scan
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {data && (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                <Database className="w-3 h-3 text-[#0A6ED1]" /> Persistence
              </div>
              <div className="text-xs font-bold mt-1 text-slate-900 dark:text-white">
                {data.dbStatus.mode === 'SUPABASE_POSTGRES' ? 'PostgreSQL / Supabase' : 'Local Atomic Store'}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Stuck &gt;48h</div>
              <div className={`text-lg font-bold mt-0.5 tabular-data ${data.summary.stuckCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {data.summary.stuckCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Orphaned Rows</div>
              <div className={`text-lg font-bold mt-0.5 tabular-data ${data.summary.orphanCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {data.summary.orphanCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Locked Users</div>
              <div className={`text-lg font-bold mt-0.5 tabular-data ${data.summary.lockedCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {data.summary.lockedCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Calc Drifts</div>
              <div className={`text-lg font-bold mt-0.5 tabular-data ${data.summary.driftCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {data.summary.driftCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Import Issues</div>
              <div className={`text-lg font-bold mt-0.5 tabular-data ${data.summary.failedImportsCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {data.summary.failedImportsCount}
              </div>
            </div>
          </div>

          {/* 1. Calculation Drift Rectification */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-[#0A6ED1]" />
                Precision Calculation Drift Checks (decimal.js)
              </div>
              {data.calculationDrifts.length > 0 && (
                <button
                  type="button"
                  disabled={rectifying}
                  onClick={() => void rectify({ action: 'RECALC_ALL_DRIFT' })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] disabled:opacity-50"
                >
                  <Wrench className="w-3 h-3" /> Recompute All ({data.calculationDrifts.length})
                </button>
              )}
            </div>
            {data.calculationDrifts.length === 0 ? (
              <div className="p-4 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Zero calculation drift detected across PO totals and GST/Tax ledgers.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 uppercase">
                      <th className="py-2 px-3">Org</th>
                      <th className="py-2 px-3">Ref</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3 text-right">Recorded</th>
                      <th className="py-2 px-3 text-right">Expected</th>
                      <th className="py-2 px-3 text-right">Diff</th>
                      <th className="py-2 px-3 text-right">Fix</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.calculationDrifts.map((d) => (
                      <tr key={`${d.collection}-${d.id}`}>
                        <td className="py-2 px-3 font-mono">{d.orgId}</td>
                        <td className="py-2 px-3 font-mono font-semibold">{d.ref}</td>
                        <td className="py-2 px-3">{d.collection}</td>
                        <td className="py-2 px-3 text-right tabular-data">₹{d.recorded.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right tabular-data font-semibold text-emerald-700">₹{d.expected.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right tabular-data text-rose-600">{d.diff > 0 ? `+${d.diff}` : d.diff}</td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            disabled={rectifying}
                            onClick={() => void rectify({ action: 'RECALC_DRIFT', targetId: d.id, collection: d.collection })}
                            className="px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Recompute
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 2. Locked Accounts & Stuck Workflows */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                Locked User Accounts ({data.lockedUsers.length})
              </div>
              {data.lockedUsers.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No locked accounts found.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.lockedUsers.map((u) => (
                    <div key={u.id} className="p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {u.orgId} · {u.department} · {u.failedAttempts} failed · {u.remainingLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={rectifying}
                        onClick={() => void rectify({ action: 'UNLOCK_USER', targetId: u.id })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-amber-600 text-white rounded hover:bg-amber-700"
                      >
                        <Unlock className="w-3 h-3" /> Unlock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                Stuck Workflow States &gt;48h ({data.stuckWorkflows.length})
              </div>
              {data.stuckWorkflows.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No workflow approvals stuck over 48 hours.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.stuckWorkflows.map((w) => (
                    <div key={`${w.type}-${w.id}`} className="p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold font-mono text-slate-900 dark:text-white">
                          {w.refNo} ({w.type}) · {w.ageHours}h old
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {w.orgId} · {w.stage} · {w.detail}
                        </div>
                      </div>
                      {(w.type === 'PR' || w.type === 'PO') && (
                        <button
                          type="button"
                          disabled={rectifying}
                          onClick={() => void rectify({ action: 'REQUEUE_WORKFLOW', wfType: w.type, targetId: w.id })}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF]"
                        >
                          Escalate / Re-Queue
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 3. Orphaned Records & Import Logs */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
              <FileWarning className="w-3.5 h-3.5 text-[#0A6ED1]" />
              Bulk Import Audit Logs ({data.importLogs.length})
            </div>
            {data.importLogs.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">No bulk import attempts recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 uppercase">
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Org</th>
                      <th className="py-2 px-3">Entity</th>
                      <th className="py-2 px-3">File</th>
                      <th className="py-2 px-3 text-right">Imported</th>
                      <th className="py-2 px-3 text-right">Excluded/Err</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.importLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2 px-3 font-mono text-[11px]">{l.createdAt.slice(0, 16).replace('T', ' ')}</td>
                        <td className="py-2 px-3 font-mono">{l.organisation_id}</td>
                        <td className="py-2 px-3">{l.entityType.replace(/_/g, ' ')}</td>
                        <td className="py-2 px-3 truncate max-w-[180px]">{l.fileName}</td>
                        <td className="py-2 px-3 text-right tabular-data font-semibold">{l.importedCount}/{l.totalRows}</td>
                        <td className="py-2 px-3 text-right tabular-data">{l.excludedRows}/{l.errorRows}</td>
                        <td className="py-2 px-3 font-semibold">{l.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
