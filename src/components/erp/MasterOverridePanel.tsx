import React, { useMemo, useState } from 'react';
import { AlertTriangle, Edit3, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { useErp } from '../../context/ErpContext';

type OverrideCollectionKey =
  | 'purchaseOrders'
  | 'grns'
  | 'stockBatches'
  | 'storeTransfers'
  | 'boms'
  | 'productionOrders'
  | 'bmrs'
  | 'bprs'
  | 'salesOrders'
  | 'dispatches'
  | 'equipment'
  | 'pmSchedules'
  | 'calibrationRecords'
  | 'qcLots'
  | 'sops'
  | 'deviations'
  | 'capas'
  | 'changeControls'
  | 'marketComplaints'
  | 'materialGatePasses'
  | 'employees'
  | 'auditLogs';

const OVERRIDE_COLLECTIONS: Array<{ key: OverrideCollectionKey; label: string; group: string }> = [
  { key: 'purchaseOrders', label: 'Purchase Orders (MM)', group: 'Supply Chain' },
  { key: 'grns', label: 'Goods Receipt Notes (WM)', group: 'Supply Chain' },
  { key: 'stockBatches', label: 'Stock Batches (WM)', group: 'Supply Chain' },
  { key: 'storeTransfers', label: 'Store Transfers (WM)', group: 'Supply Chain' },
  { key: 'boms', label: 'MFR / BOM Formulas (PP)', group: 'Manufacturing' },
  { key: 'productionOrders', label: 'Production Orders (PP)', group: 'Manufacturing' },
  { key: 'bmrs', label: 'eBMR Records (PP)', group: 'Manufacturing' },
  { key: 'bprs', label: 'BPR Packing Records (PP)', group: 'Manufacturing' },
  { key: 'salesOrders', label: 'Sales Orders (SD)', group: 'Commercial' },
  { key: 'dispatches', label: 'Dispatch Challans (SD)', group: 'Commercial' },
  { key: 'equipment', label: 'Equipment Assets (PM)', group: 'Plant Maintenance' },
  { key: 'pmSchedules', label: 'PM Schedules (PM)', group: 'Plant Maintenance' },
  { key: 'calibrationRecords', label: 'Calibration Records (PM)', group: 'Plant Maintenance' },
  { key: 'qcLots', label: 'QC / LIMS Lots (QM)', group: 'Quality' },
  { key: 'sops', label: 'EDMS / SOP Documents (QM)', group: 'Quality' },
  { key: 'deviations', label: 'Deviations (TrackWise)', group: 'Quality' },
  { key: 'capas', label: 'CAPA Records (TrackWise)', group: 'Quality' },
  { key: 'changeControls', label: 'Change Controls (TrackWise)', group: 'Quality' },
  { key: 'marketComplaints', label: 'Market Complaints (TrackWise)', group: 'Quality' },
  { key: 'materialGatePasses', label: 'Material Gate Passes (PASSEX)', group: 'Security' },
  { key: 'employees', label: 'Employees (HR)', group: 'HR & Admin' },
  { key: 'auditLogs', label: 'Audit Logs (Immutable Ledger)', group: 'Governance' },
];

function summarizeRecord(rec: Record<string, unknown>): string {
  const candidates = [
    rec.poNumber,
    rec.grnNumber,
    rec.transferNo,
    rec.bomCode,
    rec.orderNumber,
    rec.bmrNumber,
    rec.bprNumber,
    rec.soNumber,
    rec.challanNumber,
    rec.equipmentCode,
    rec.scheduleCode,
    rec.calibrationNo,
    rec.lotNumber,
    rec.sopNumber,
    rec.devNumber,
    rec.capaNumber,
    rec.ccfNumber,
    rec.complaintNo,
    rec.gatePassNo,
    rec.empCode,
    rec.batchNumber,
    rec.recordRef,
  ].filter(Boolean);
  const title = rec.title || rec.name || rec.materialName || rec.productName || rec.customerName || rec.actionPlan || rec.description || rec.module || '';
  return `${candidates.length ? `${String(candidates[0])} · ` : ''}${String(title).slice(0, 80) || String(rec.id || '')}`;
}

export const MasterOverridePanel: React.FC = () => {
  const erp = useErp();
  const { activeOrganisation, activeUser, isBusy, superAdminOverrideUpdate, superAdminOverrideDelete } = erp;

  const [collection, setCollection] = useState<OverrideCollectionKey>('purchaseOrders');
  const [search, setSearch] = useState('');
  const [editTarget, setEditTarget] = useState<Record<string, unknown> | null>(null);
  const [jsonDraft, setJsonDraft] = useState('');
  const [editReason, setEditReason] = useState('');
  const [jsonErr, setJsonErr] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  const isOverrideAuthorized = Boolean(
    activeUser &&
      activeUser.status === 'ACTIVE' &&
      !activeUser.isGuest &&
      (activeUser.isSuperDeveloper || activeUser.isSuperAdmin || activeUser.roleTemplate === 'SUPER_ADMIN')
  );

  const records = useMemo<Array<Record<string, unknown>>>(() => {
    const raw = erp[collection];
    if (!Array.isArray(raw)) return [];
    const list = raw as unknown as Array<Record<string, unknown>>;
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [erp, collection, search]);

  if (!isOverrideAuthorized) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl p-8 text-center text-xs text-rose-700 dark:text-rose-300">
        Master Override Console is strictly restricted to Super Admin and Super-Super Admin roles.
      </div>
    );
  }

  const openEdit = (rec: Record<string, unknown>) => {
    setEditTarget(rec);
    const editableCopy = { ...rec };
    delete editableCopy.id;
    delete editableCopy.organisation_id;
    setJsonDraft(JSON.stringify(editableCopy, null, 2));
    setEditReason('');
    setJsonErr('');
  };

  const handleSaveOverride = async () => {
    if (!editTarget || !editTarget.id) return;
    if (!editReason.trim()) {
      setJsonErr('Override reason is mandatory for the audit ledger.');
      return;
    }
    let parsed: Record<string, unknown>;
    try {
      const candidate = JSON.parse(jsonDraft);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        setJsonErr('JSON payload must be a plain object.');
        return;
      }
      parsed = candidate as Record<string, unknown>;
    } catch {
      setJsonErr('Invalid JSON syntax. Please fix before submitting.');
      return;
    }
    const ok = await superAdminOverrideUpdate({
      collection,
      recordId: String(editTarget.id),
      patch: parsed,
      reason: editReason.trim(),
    });
    if (ok) {
      setEditTarget(null);
      setEditReason('');
      setJsonErr('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !deleteTarget.id || !deleteReason.trim()) return;
    const ok = await superAdminOverrideDelete({
      collection,
      recordId: String(deleteTarget.id),
      reason: deleteReason.trim(),
    });
    if (ok) {
      setDeleteTarget(null);
      setDeleteReason('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div>
          <strong>Unrestricted Super Admin / Super-Super Admin Master Override ({activeOrganisation?.organisation_id})</strong>
          <p className="mt-0.5 text-[11px] opacity-90">
            View, modify, or delete records across modules. Every override action silently records an immutable <span className="font-mono font-bold">OVERRIDE_ACTION: true</span> entry in the audit trail.
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div>
            <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Collection</label>
            <select
              value={collection}
              onChange={(e) => {
                setCollection(e.target.value as OverrideCollectionKey);
                setSearch('');
              }}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium"
            >
              {OVERRIDE_COLLECTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.group} — {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Search Records</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by ID, code, batch, status..."
                className="h-9 pl-8 pr-3 w-64 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-500 font-mono">
          {records.length} record{records.length === 1 ? '' : 's'}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
              <th className="py-2.5 px-3">Record ID</th>
              <th className="py-2.5 px-3">Summary</th>
              <th className="py-2.5 px-3">Status / Action</th>
              <th className="py-2.5 px-3 text-right">Override Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {records.map((rec) => (
              <tr key={String(rec.id)} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {String(rec.id)}
                </td>
                <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                  {summarizeRecord(rec)}
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                  {String(rec.status ?? rec.action ?? rec.overallResult ?? '—')}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/30"
                    >
                      <Edit3 className="w-3 h-3" />
                      Edit JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget(rec);
                        setDeleteReason('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {records.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-400">
                  No records found in {collection} for this organisation.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Edit JSON Override Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Master Override Edit — {collection} / <span className="font-mono">{String(editTarget.id)}</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Record <span className="font-mono">id</span> and <span className="font-mono">organisation_id</span> are preserved automatically. Logged as <span className="font-mono font-semibold">SUPER_ADMIN_OVERRIDE</span>.
                </p>
              </div>
              <button type="button" onClick={() => setEditTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">JSON Patch Payload</label>
              <textarea
                rows={14}
                value={jsonDraft}
                onChange={(e) => setJsonDraft(e.target.value)}
                className="w-full p-3 font-mono text-[11px] border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mandatory Override Justification *</label>
              <input
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g., Correcting batch release metadata per QA directive #2026-14"
                className="w-full h-9 px-3 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            {jsonErr && (
              <div className="text-rose-600 dark:text-rose-400 font-medium">{jsonErr}</div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="h-9 px-3 border border-slate-300 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSaveOverride()}
                className="h-9 px-4 font-semibold bg-[#0A6ED1] text-white rounded-lg hover:bg-[#085CAF] disabled:opacity-60"
              >
                Apply Override &amp; Audit Log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Override Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-xl w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Confirm Master Override Delete
                </h3>
                <p className="text-slate-500 mt-1">
                  Permanently remove <span className="font-mono font-semibold">{String(deleteTarget.id)}</span> from <span className="font-mono">{collection}</span>? This action writes a permanent <span className="font-mono font-bold">SUPER_ADMIN_OVERRIDE</span> audit log entry.
                </p>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Mandatory Deletion Reason *</label>
              <input
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="State reason for permanent deletion..."
                className="w-full h-9 px-3 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="h-9 px-3 border border-slate-300 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy || !deleteReason.trim()}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
