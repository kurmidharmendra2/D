import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  BULK_MASTER_CATALOG,
  type BulkMasterDefinition,
  type BulkMasterImportLog,
} from '../../config/enterprisePlatform.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

export const BulkMasterHubView: React.FC = () => {
  const { authToken, activeOrgId, can } = useErp();
  const [selectedKey, setSelectedKey] = useState<string>(BULK_MASTER_CATALOG[0].key);
  const [history, setHistory] = useState<BulkMasterImportLog[]>([]);
  const [previewRows, setPreviewRows] = useState<Array<Record<string, unknown>>>([]);
  const [fileName, setFileName] = useState('');
  const [allowUpdate, setAllowUpdate] = useState(true);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastResult, setLastResult] = useState<{
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
    failedCount: number;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);

  const master: BulkMasterDefinition = useMemo(
    () => BULK_MASTER_CATALOG.find((m) => m.key === selectedKey) || BULK_MASTER_CATALOG[0],
    [selectedKey]
  );

  const canImportMaster =
    master.key !== 'users' &&
    (can('admin', 'add') || can('mm', 'add') || can('wm', 'add') || can('hcm', 'add') || can('qm', 'add'));

  const loadHistory = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/erp/bulk-masters/history?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ history?: BulkMasterImportLog[] }>(res);
      if (res.ok && json.ok) {
        setHistory(Array.isArray(json.history) ? json.history : []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([master.sampleRow], { header: master.columns });
    ws['!cols'] = master.columns.map((c) => ({ wch: Math.max(16, c.length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, master.key.slice(0, 31));
    XLSX.writeFile(wb, `Template-${master.key}.xlsx`);
  };

  const handleExportMaster = async () => {
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/erp/bulk-masters/${encodeURIComponent(master.key)}/export?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ rows?: Array<Record<string, unknown>> }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Export failed.');
        return;
      }
      const rows = Array.isArray(json.rows) ? json.rows : [];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{}], { header: master.columns });
      XLSX.utils.book_append_sheet(wb, ws, master.key.slice(0, 31));
      XLSX.writeFile(wb, `Export-${master.key}-${new Date().toISOString().slice(0, 10)}.xlsx`);
      setNotice(`Exported ${rows.length} ${master.label} record(s) to Excel.`);
      await loadHistory();
    } catch {
      setError('Network error during export.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setNotice('');
    setLastResult(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      setPreviewRows(rows.slice(0, 500));
      setNotice(`Loaded ${rows.length} row(s) from ${file.name} for validation preview.`);
    } catch {
      setError('Could not read Excel/CSV file. Please use a valid .xlsx or .csv file.');
    }
  };

  const previewValidation = useMemo(() => {
    const seen = new Set<string>();
    let missingReq = 0;
    let duplicates = 0;
    for (const row of previewRows) {
      const hasMissing = master.requiredColumns.some((col) => String(row[col] ?? '').trim() === '');
      if (hasMissing) missingReq++;
      const uniqVal = String(row[master.uniqueField] ?? '').trim().toUpperCase();
      if (uniqVal) {
        if (seen.has(uniqVal)) duplicates++;
        seen.add(uniqVal);
      }
    }
    return { missingReq, duplicates };
  }, [previewRows, master]);

  const handleImportSubmit = async () => {
    if (previewRows.length === 0) return;
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/erp/bulk-masters/${encodeURIComponent(master.key)}/import`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orgId: activeOrgId,
          fileName: fileName || `${master.key}.xlsx`,
          allowUpdate,
          rows: previewRows,
        }),
      });
      const json = await parseApiResponse<{
        importedCount?: number;
        updatedCount?: number;
        skippedCount?: number;
        failedCount?: number;
        errors?: Array<{ row: number; message: string }>;
      }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Import failed.');
        return;
      }
      setLastResult({
        importedCount: json.importedCount || 0,
        updatedCount: json.updatedCount || 0,
        skippedCount: json.skippedCount || 0,
        failedCount: json.failedCount || 0,
        errors: Array.isArray(json.errors) ? json.errors : [],
      });
      setNotice(
        `Import complete: ${json.importedCount || 0} inserted, ${json.updatedCount || 0} updated, ${json.skippedCount || 0} skipped, ${json.failedCount || 0} failed.`
      );
      await loadHistory();
    } catch {
      setError('Network error during bulk import.');
    } finally {
      setImporting(false);
    }
  };

  const downloadErrorReport = () => {
    if (!lastResult || lastResult.errors.length === 0) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(lastResult.errors);
    XLSX.utils.book_append_sheet(wb, ws, 'Errors');
    XLSX.writeFile(wb, `Import-Errors-${master.key}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Database className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Centralized Bulk Master Data Import / Export Hub (20 Masters)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Excel (.xlsx) & CSV bulk upload, template download, pre-import validation, duplicate detection, error report download, and full audit history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Log
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: 20 Master Catalog */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 max-h-[600px] overflow-y-auto space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-2 pb-1">
            All 20 Master Datasets
          </div>
          {BULK_MASTER_CATALOG.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                setSelectedKey(m.key);
                setPreviewRows([]);
                setLastResult(null);
                setFileName('');
              }}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs transition ${
                m.key === selectedKey
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div>{m.label}</div>
              <div className={`text-[10px] font-mono ${m.key === selectedKey ? 'text-indigo-100' : 'text-slate-400'}`}>
                Key: {m.uniqueField} · {m.columns.length} columns
              </div>
            </button>
          ))}
        </div>

        {/* Right: Actions & Validation Preview */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{master.label}</h3>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Required: <span className="font-mono">{master.requiredColumns.join(', ')}</span> · Unique ID: <span className="font-mono">{master.uniqueField}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Template (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportMaster()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Download className="w-3.5 h-3.5" /> Export All (.xlsx)
                </button>
              </div>
            </div>

            {master.key === 'users' ? (
              <div className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                Security safeguard: <strong>User Master</strong> is export/view-only via Bulk Hub. User creation and password provisioning must go through the governed RBAC User Approval workflow.
              </div>
            ) : (
              <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">
                    <Upload className="w-3.5 h-3.5" />
                    Choose .xlsx / .csv File
                    <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void handleFileChange(e)} className="hidden" />
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input type="checkbox" checked={allowUpdate} onChange={(e) => setAllowUpdate(e.target.checked)} />
                    Update existing records matching <span className="font-mono">{master.uniqueField}</span>
                  </label>
                </div>
                {previewRows.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-300">
                        File: <strong>{fileName}</strong> · <strong>{previewRows.length}</strong> rows ·{' '}
                        <span className={previewValidation.missingReq > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600'}>
                          {previewValidation.missingReq} missing required
                        </span>{' '}
                        ·{' '}
                        <span className={previewValidation.duplicates > 0 ? 'text-amber-600 font-semibold' : 'text-emerald-600'}>
                          {previewValidation.duplicates} duplicate keys
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={!canImportMaster || importing}
                        onClick={() => void handleImportSubmit()}
                        className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {importing ? 'Importing...' : `Confirm Import (${previewRows.length})`}
                      </button>
                    </div>
                    <div className="overflow-x-auto max-h-48 border border-slate-200 dark:border-slate-800 rounded-lg">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-50 dark:bg-slate-800">
                          <tr>
                            {master.columns.slice(0, 6).map((col) => (
                              <th key={col} className="p-1.5 text-left font-mono">{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {previewRows.slice(0, 8).map((row, idx) => (
                            <tr key={idx}>
                              {master.columns.slice(0, 6).map((col) => (
                                <td key={col} className="p-1.5 truncate max-w-[140px]">{String(row[col] ?? '')}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {lastResult && lastResult.errors.length > 0 && (
                  <div className="flex items-center justify-between bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg p-2.5 text-xs text-rose-700 dark:text-rose-200">
                    <span>{lastResult.errors.length} row error(s) detected during import.</span>
                    <button type="button" onClick={downloadErrorReport} className="underline font-semibold">
                      Download Error Report (.xlsx)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Audit History */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-500" />
              Import / Export Audit History
            </div>
            <div className="overflow-x-auto max-h-60">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-2 text-left">Time</th>
                    <th className="p-2 text-left">Master</th>
                    <th className="p-2 text-center">Mode</th>
                    <th className="p-2 text-right">New / Upd / Err</th>
                    <th className="p-2 text-left">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.length === 0 ? (
                    <tr><td colSpan={5} className="p-4 text-center text-slate-500">No bulk import/export logs yet.</td></tr>
                  ) : (
                    history.map((h) => (
                      <tr key={h.id}>
                        <td className="p-2 tabular-nums whitespace-nowrap">{new Date(h.timestamp).toLocaleString()}</td>
                        <td className="p-2 font-medium">{h.masterLabel}</td>
                        <td className="p-2 text-center font-mono">{h.mode}</td>
                        <td className="p-2 text-right tabular-nums">{h.importedCount} / {h.updatedCount} / {h.failedCount}</td>
                        <td className="p-2">{h.actorName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
