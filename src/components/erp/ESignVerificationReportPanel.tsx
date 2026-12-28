import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { INTERNAL_ESIGN_NOTICE, type ESignRecord } from '../../config/esign.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

export const ESignVerificationReportPanel: React.FC = () => {
  const { authToken, activeOrgId } = useErp();
  const [records, setRecords] = useState<ESignRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/erp/esign/records?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ records?: ESignRecord[] }>(res);
      if (res.ok && json.ok) {
        setRecords(Array.isArray(json.records) ? json.records : []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = () => {
    const headers = ['ESign ID', 'Timestamp', 'Module', 'Ref', 'Stage', 'Decision', 'Approver', 'Emp Code', 'Role', 'Method', 'Version', 'SHA-256 Hash', 'Remarks'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = records.map((r) => [
      r.id, r.signedAt, r.moduleLabel, r.recordRef, r.stage, r.decision,
      r.approverName, r.approverEmpCode, r.approverRole, r.verificationMethod,
      r.documentVersion, r.documentHashSha256, r.comments,
    ]);
    const csv = [headers.map(esc).join(','), ...rows.map((row) => row.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ESign-Verification-Report-${activeOrgId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            Electronic Signature (E-Sign) Verification Report
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">{INTERNAL_ESIGN_NOTICE.note}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" disabled={records.length === 0} onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white disabled:opacity-40">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-2.5 text-left">Signed At</th>
                <th className="p-2.5 text-left">Module / Ref</th>
                <th className="p-2.5 text-center">Decision</th>
                <th className="p-2.5 text-left">Approver (ID / Role)</th>
                <th className="p-2.5 text-left">SHA-256 Digest</th>
                <th className="p-2.5 text-left">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {records.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-500">No password-verified E-Sign approvals recorded yet.</td></tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2.5 tabular-nums whitespace-nowrap">{new Date(r.signedAt).toLocaleString()}</td>
                    <td className="p-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.moduleLabel}</div>
                      <div className="font-mono text-[10px] text-slate-500">{r.recordRef} · {r.stage}</div>
                    </td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${r.decision === 'APPROVE' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                        {r.decision}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <div className="font-medium">{r.approverName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{r.approverEmpCode} · {r.approverRole}</div>
                    </td>
                    <td className="p-2.5 font-mono text-[10px] text-slate-600 dark:text-slate-300" title={r.documentHashSha256}>
                      {r.documentHashSha256.slice(0, 14)}…
                    </td>
                    <td className="p-2.5 max-w-[200px] truncate">{r.comments || '—'}</td>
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
