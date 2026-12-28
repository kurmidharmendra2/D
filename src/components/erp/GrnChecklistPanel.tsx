import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FilePlus2,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  buildDefaultGrnChecklistItems,
  evaluateGrnChecklist,
  type GrnCheckAnswer,
  type GrnChecklistItem,
  type GrnChecklistRecord,
} from '../../config/enterprisePlatform.config';
import { evaluateSequentialGrnStages } from '../../config/esign.config';
import { ESignApprovalModal } from './ESignApprovalModal';
import { parseApiResponse } from '../../utils/safeFetchJson';

const CATEGORIES: Array<{ value: GrnChecklistRecord['materialCategory']; label: string }> = [
  { value: 'RM', label: 'Raw Material (RM)' },
  { value: 'PM', label: 'Packing Material (PM)' },
  { value: 'AUTO_COMPONENT', label: 'Automobile Component' },
  { value: 'FG', label: 'Finished Goods (FG)' },
  { value: 'CONSUMABLE', label: 'Consumable / Spares' },
];

export interface GrnChecklistPanelProps {
  onProceedToGrnPost?: (poId: string) => void;
}

export const GrnChecklistPanel: React.FC<GrnChecklistPanelProps> = ({ onProceedToGrnPost }) => {
  const {
    authToken,
    activeOrgId,
    activeOrganisation,
    activeUser,
    isGuestMode,
    can,
    materialGatePasses = [],
    purchaseOrders = [],
    grns = [],
  } = useErp();

  const [records, setRecords] = useState<GrnChecklistRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [printRec, setPrintRec] = useState<GrnChecklistRecord | null>(null);
  const [exceptionTarget, setExceptionTarget] = useState<GrnChecklistRecord | null>(null);

  const canAdd = can('wm', 'add') || can('mm', 'add');
  const canApprove = can('wm', 'approve') || can('qm', 'approve');

  // STEP 1: Pending Security Inward entries
  const pendingInwards = useMemo(
    () =>
      materialGatePasses.filter(
        (gp) => gp.direction === 'INWARD_PO' && gp.status !== 'RECEIVED_IN_WM' && gp.status !== 'RETURNED_CLOSED'
      ),
    [materialGatePasses]
  );

  const [selectedInwardId, setSelectedInwardId] = useState('');
  const selectedInward = useMemo(
    () => pendingInwards.find((gp) => gp.id === selectedInwardId) || null,
    [pendingInwards, selectedInwardId]
  );

  // STEP 2: Auto-resolve Purchase Order from Security Inward
  const matchedPo = useMemo(() => {
    if (!selectedInward) return null;
    return (
      purchaseOrders.find(
        (po) =>
          po.poNumber.toLowerCase() === (selectedInward.linkedDocNo || '').toLowerCase() ||
          po.id === selectedInward.linkedDocNo
      ) || null
    );
  }, [selectedInward, purchaseOrders]);

  const poValidForGrn = Boolean(matchedPo && (matchedPo.status === 'APPROVED' || matchedPo.status === 'GATE_NOTIFIED'));
  const existingGrnForPo = useMemo(
    () => (matchedPo ? grns.find((g) => g.poNumber === matchedPo.poNumber) : null),
    [matchedPo, grns]
  );

  const [category, setCategory] = useState<GrnChecklistRecord['materialCategory']>('RM');
  const [meta, setMeta] = useState({
    poNumber: '',
    vendorName: '',
    materialCode: '',
    materialName: '',
    batchNumber: '',
    vehicleNumber: '',
    challanNo: '',
    invoiceNo: '',
    receivedQty: 0,
    uom: 'kg',
    grossWeight: '',
    netWeight: '',
    attachmentNote: '',
  });
  const [items, setItems] = useState<GrnChecklistItem[]>(() => buildDefaultGrnChecklistItems('RM'));

  // Auto-populate Step 2 → Step 3 when a Security Inward is selected
  useEffect(() => {
    if (!selectedInward) return;
    setMeta((prev) => ({
      ...prev,
      poNumber: matchedPo?.poNumber || selectedInward.linkedDocNo || '',
      vendorName: matchedPo?.vendorName || selectedInward.partyName || '',
      materialCode: matchedPo?.materialCode || '',
      materialName: matchedPo?.materialName || selectedInward.materialSummary || '',
      vehicleNumber: selectedInward.vehicleNumber || '',
      challanNo: selectedInward.lrDocketNo || selectedInward.gatePassNo || '',
      receivedQty: matchedPo?.qty || prev.receivedQty || 0,
      uom: matchedPo?.uom || prev.uom || 'kg',
    }));
  }, [selectedInward, matchedPo]);

  const evalSummary = useMemo(() => evaluateGrnChecklist(items), [items]);
  const stageStatuses = useMemo(() => evaluateSequentialGrnStages(items), [items]);

  const loadChecklists = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/erp/grn-checklists?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ checklists?: GrnChecklistRecord[] }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to load GRN checklists.');
      } else {
        setRecords(Array.isArray(json.checklists) ? json.checklists : []);
      }
    } catch {
      setError('Network error while loading GRN checklists.');
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    void loadChecklists();
  }, [loadChecklists]);

  const handleCategoryChange = (next: GrnChecklistRecord['materialCategory']) => {
    setCategory(next);
    setItems(buildDefaultGrnChecklistItems(next));
  };

  const updateItem = (id: string, patch: Partial<GrnChecklistItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (pendingInwards.length > 0 && !selectedInward) {
      setError('Step 1 Interlock: Select a valid pending Security Inward entry before creating a GRN checklist.');
      return;
    }
    if (matchedPo && !poValidForGrn) {
      setError(`Step 2 Interlock: PO ${matchedPo.poNumber} is ${matchedPo.status}. Only APPROVED or GATE_NOTIFIED POs are eligible.`);
      return;
    }
    try {
      const res = await fetch('/api/erp/grn-checklists', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orgId: activeOrgId,
          materialCategory: category,
          securityInwardRef: selectedInward?.gatePassNo || '',
          poId: matchedPo?.id || '',
          ...meta,
          grossWeight: meta.grossWeight ? Number(meta.grossWeight) : undefined,
          netWeight: meta.netWeight ? Number(meta.netWeight) : undefined,
          items,
        }),
      });
      const json = await parseApiResponse<{ checklist?: GrnChecklistRecord }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to save GRN checklist.');
        return;
      }
      setNotice(
        json.checklist?.status === 'BLOCKED'
          ? `Checklist ${json.checklist.checklistNo} saved — GRN BLOCKED (${json.checklist.mandatoryFailedCount} mandatory items open/NO).`
          : `Checklist ${json.checklist?.checklistNo} saved — All A–E stages passed. Ready for GRN processing.`
      );
      setShowCreate(false);
      await loadChecklists();
    } catch {
      setError('Network error while saving GRN checklist.');
    }
  };

  const logPrint = async (rec: GrnChecklistRecord) => {
    try {
      await fetch(`/api/erp/grn-checklists/${encodeURIComponent(rec.id)}/print-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ orgId: activeOrgId }),
      });
      await loadChecklists();
    } catch {
      // non-blocking
    }
  };

  const downloadPdf = async (rec: GrnChecklistRecord) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(13);
    doc.text(`${activeOrganisation?.name || 'Enterprise ERP'} — GRN Pre-Checklist (A–E)`, 14, 15);
    doc.setFontSize(9);
    doc.text(`Checklist: ${rec.checklistNo}  |  Inward Ref: ${rec.securityInwardRef || '—'}  |  Status: ${rec.status}`, 14, 21);
    doc.text(`PO: ${rec.poNumber}  |  Vendor: ${rec.vendorName}  |  Material: ${rec.materialCode} - ${rec.materialName}`, 14, 27);
    doc.text(`Batch: ${rec.batchNumber}  |  Qty: ${rec.receivedQty} ${rec.uom}  |  Vehicle: ${rec.vehicleNumber || '—'}`, 14, 33);
    doc.text(`Completion: ${rec.completionPct}%  |  Mandatory Open/Failed: ${rec.mandatoryFailedCount}`, 14, 39);

    autoTable(doc, {
      startY: 44,
      head: [['ID', 'Sec', 'Verification Item', 'Req', 'Answer', 'Remarks']],
      body: rec.items.map((it) => [it.id, it.section, it.label, it.mandatory ? 'MAND' : 'OPT', it.answer || '—', it.remarks || '']),
      theme: 'grid',
      styles: { fontSize: 7.5 },
    });
    const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
    doc.setFontSize(8.5);
    doc.text(`Prepared by: ${rec.preparedByName} (${new Date(rec.preparedAt).toLocaleString()})`, 14, y + 8);
    doc.text(`Approved by: ${rec.approvedByName || 'Pending'}   |   E-Sign: ${rec.eSignatureText || '—'}`, 14, y + 14);
    doc.save(`GRN-Checklist-${rec.checklistNo}.pdf`);
    await logPrint(rec);
  };

  const sections = ['A', 'B', 'C', 'D', 'E'] as const;

  return (
    <div className="space-y-4">
      {/* Header & Interlocked Flow Indicator */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              Procurement & Materials Management → Warehouse: GRN Pre-Checklist (A–E) Interlocked Gate
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Strict sequential workflow linked to Security Inward and Purchase Order validation. Exception overrides require individual password-verified E-Sign.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadChecklists()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canAdd && (
              <button
                type="button"
                onClick={() => {
                  setItems(buildDefaultGrnChecklistItems(category));
                  setSelectedInwardId(pendingInwards[0]?.id || '');
                  setShowCreate(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> Start Interlocked Checklist
              </button>
            )}
          </div>
        </div>

        {/* Visual Interlocking Pipeline */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold pt-1 border-t border-slate-100 dark:border-slate-800">
          {['1. Security Inward', '2. PO Validation', '3. Checklist A→B→C→D→E', '4. GRN Preparation', '5. E-Sign & Posting'].map((step, i) => (
            <React.Fragment key={step}>
              <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {step}
              </span>
              {i < 4 && <ArrowRight className="w-3 h-3 text-slate-400" />}
            </React.Fragment>
          ))}
        </div>
      </div>

      {pendingInwards.length > 0 && (
        <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-2.5 text-xs text-sky-900 dark:text-sky-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>{pendingInwards.length}</strong> pending Security Inward gate entry(s) awaiting GRN Pre-Checklist A–E.
          </span>
          <span className="font-mono text-[11px]">
            Latest: {pendingInwards[0].gatePassNo} · {pendingInwards[0].vehicleNumber} · PO {pendingInwards[0].linkedDocNo}
          </span>
        </div>
      )}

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

      {/* Checklist Register */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-2.5 text-left font-semibold">Checklist / Inward Ref</th>
                <th className="p-2.5 text-left font-semibold">PO / Vendor</th>
                <th className="p-2.5 text-left font-semibold">Material / Batch</th>
                <th className="p-2.5 text-center font-semibold">Completion</th>
                <th className="p-2.5 text-center font-semibold">Gate Status</th>
                <th className="p-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    No GRN preparation checklists yet. Start from a pending Security Inward entry above.
                  </td>
                </tr>
              ) : (
                records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">{rec.checklistNo}</div>
                      <div className="text-[10px] font-mono text-slate-500">Inward: {rec.securityInwardRef || 'Legacy Entry'}</div>
                    </td>
                    <td className="p-2.5 text-slate-700 dark:text-slate-300">
                      <div className="font-medium font-mono">{rec.poNumber}</div>
                      <div className="text-[11px] text-slate-500">{rec.vendorName}</div>
                    </td>
                    <td className="p-2.5 text-slate-700 dark:text-slate-300">
                      <div>{rec.materialCode} — {rec.materialName}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">Batch: {rec.batchNumber} · {rec.receivedQty} {rec.uom}</div>
                    </td>
                    <td className="p-2.5 text-center tabular-nums font-semibold">
                      {rec.completionPct}%
                      {rec.mandatoryFailedCount > 0 && (
                        <div className="text-[10px] text-rose-600">{rec.mandatoryFailedCount} mandatory open</div>
                      )}
                    </td>
                    <td className="p-2.5 text-center">
                      <span
                        className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded ${
                          rec.status === 'READY_FOR_GRN' || rec.status === 'GRN_COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : rec.status === 'EXCEPTION_APPROVED'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                        }`}
                      >
                        {rec.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                      {(rec.status === 'READY_FOR_GRN' || rec.status === 'EXCEPTION_APPROVED') && onProceedToGrnPost && rec.poId && (
                        <button
                          type="button"
                          onClick={() => onProceedToGrnPost(rec.poId!)}
                          className="px-2 py-1 text-[11px] font-semibold rounded bg-indigo-600 text-white hover:bg-indigo-700"
                        >
                          Post GRN →
                        </button>
                      )}
                      {rec.status === 'BLOCKED' && canApprove && rec.preparedByUserId !== activeUser?.id && (
                        <button
                          type="button"
                          onClick={() => setExceptionTarget(rec)}
                          className="px-2 py-1 text-[11px] font-medium rounded bg-amber-600 text-white hover:bg-amber-700"
                        >
                          E-Sign Exception
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintRec(rec)}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                      >
                        Print A4
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadPdf(rec)}
                        className="px-2 py-1 text-[11px] font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Interlocked Checklist Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-5xl w-full max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Interlocked GRN Pre-Checklist (A → B → C → D → E)</h3>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  Completion: <strong>{evalSummary.completionPct}%</strong> ·{' '}
                  {evalSummary.isBlocked ? (
                    <span className="text-rose-600 font-semibold">GRN BLOCKED ({evalSummary.mandatoryFailedCount} mandatory open/NO)</span>
                  ) : (
                    <span className="text-emerald-600 font-semibold">READY FOR GRN POSTING</span>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-4 text-xs">
              {/* STEP 1: Security Inward */}
              <div className="border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20 rounded-lg p-3.5 space-y-2">
                <div className="font-bold text-sky-900 dark:text-sky-200 flex items-center justify-between">
                  <span>STEP 1 — Select Pending Security Inward Reference</span>
                  <span className="font-mono text-[10px]">{pendingInwards.length} pending</span>
                </div>
                {pendingInwards.length === 0 ? (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    No pending <strong>INWARD_PO</strong> entries in Security &amp; Gate Pass. Record vehicle inward in Security Gate first to unlock automatic PO population. (Legacy direct entry allowed below for QA/testing when no gate pass is pending.)
                  </p>
                ) : (
                  <select
                    required
                    value={selectedInwardId}
                    onChange={(e) => setSelectedInwardId(e.target.value)}
                    className="w-full rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs"
                  >
                    <option value="">-- Select Pending Security Inward Gate Pass --</option>
                    {pendingInwards.map((gp) => (
                      <option key={gp.id} value={gp.id}>
                        {gp.gatePassNo} | Vehicle: {gp.vehicleNumber} | PO: {gp.linkedDocNo} | {gp.partyName} — {gp.materialSummary}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* STEP 2: PO Validation Banner */}
              {selectedInward && (
                <div
                  className={`rounded-lg p-3 text-[11px] border ${
                    poValidForGrn
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  <div className="font-bold">
                    STEP 2 — Purchase Order Validation: {matchedPo ? `${matchedPo.poNumber} (${matchedPo.status})` : `PO "${selectedInward.linkedDocNo}" not found`}
                  </div>
                  {matchedPo && (
                    <div className="mt-0.5 font-mono">
                      Vendor: {matchedPo.vendorName} · Material: {matchedPo.materialCode} ({matchedPo.qty} {matchedPo.uom})
                      {existingGrnForPo && <span className="ml-2 text-amber-700 dark:text-amber-300">· Notice: Prior GRN {existingGrnForPo.grnNumber} exists (check partial/duplicate rule)</span>}
                    </div>
                  )}
                </div>
              )}

              {/* Common Populated Details */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Material Category</span>
                  <select value={category} onChange={(e) => handleCategoryChange(e.target.value as GrnChecklistRecord['materialCategory'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                    {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium">PO Number *</span>
                  <input required readOnly={Boolean(matchedPo)} value={meta.poNumber} onChange={(e) => setMeta({ ...meta, poNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Vendor Name *</span>
                  <input required readOnly={Boolean(matchedPo)} value={meta.vendorName} onChange={(e) => setMeta({ ...meta, vendorName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Batch / Lot No. *</span>
                  <input required value={meta.batchNumber} onChange={(e) => setMeta({ ...meta, batchNumber: e.target.value })} placeholder="B-2026-..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Material Code *</span>
                  <input required value={meta.materialCode} onChange={(e) => setMeta({ ...meta, materialCode: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Material Name *</span>
                  <input required value={meta.materialName} onChange={(e) => setMeta({ ...meta, materialName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Received Qty *</span>
                  <input required type="number" min={0.01} step="0.01" value={meta.receivedQty} onChange={(e) => setMeta({ ...meta, receivedQty: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">UOM *</span>
                  <input required value={meta.uom} onChange={(e) => setMeta({ ...meta, uom: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                </label>
                <input placeholder="Vehicle No." value={meta.vehicleNumber} onChange={(e) => setMeta({ ...meta, vehicleNumber: e.target.value.toUpperCase() })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input placeholder="Challan / LR No." value={meta.challanNo} onChange={(e) => setMeta({ ...meta, challanNo: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input placeholder="Supplier Invoice No." value={meta.invoiceNo} onChange={(e) => setMeta({ ...meta, invoiceNo: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input placeholder="Attachment Ref (CoA / Photo)" value={meta.attachmentNote} onChange={(e) => setMeta({ ...meta, attachmentNote: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              </div>

              {/* STEP 3: Sequential A → B → C → D → E Interlocked Sections */}
              <div className="flex flex-wrap gap-1.5">
                {stageStatuses.map((st) => (
                  <span
                    key={st.section}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold border ${
                      st.complete
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        : st.unlocked
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                          : 'bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                    }`}
                  >
                    {!st.unlocked && <Lock className="w-3 h-3" />}
                    {st.complete && <CheckCircle2 className="w-3 h-3" />}
                    Stage {st.section}: {st.answeredCount}/{st.totalCount}
                  </span>
                ))}
              </div>

              {sections.map((sec, idx) => {
                const secItems = items.filter((i) => i.section === sec);
                if (secItems.length === 0) return null;
                const st = stageStatuses[idx];
                return (
                  <div
                    key={sec}
                    className={`border rounded-lg overflow-hidden ${
                      st.unlocked ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200/70 dark:border-slate-800 opacity-60'
                    }`}
                  >
                    <div className="bg-slate-50 dark:bg-slate-800/80 px-3 py-2 font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between">
                      <span>{secItems[0].sectionTitle}</span>
                      {!st.unlocked ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300">
                          <Lock className="w-3 h-3" /> Complete Stage {sections[idx - 1]} mandatory items to unlock
                        </span>
                      ) : st.complete ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600">
                          <CheckCircle2 className="w-3 h-3" /> Stage Passed
                        </span>
                      ) : (
                        <span className="text-[10px] text-rose-600">{st.mandatoryOpenCount} mandatory remaining</span>
                      )}
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {secItems.map((it) => (
                        <div key={it.id} className="grid grid-cols-12 gap-2 items-center px-3 py-2">
                          <div className="col-span-6">
                            <span className="font-mono text-slate-400 mr-1.5">{it.id}</span>
                            <span className="text-slate-800 dark:text-slate-200">{it.label}</span>
                            {it.mandatory && <span className="ml-1.5 text-[10px] font-bold text-rose-600">*MAND</span>}
                          </div>
                          <div className="col-span-3 flex gap-1">
                            {(['YES', 'NO', 'NA'] as GrnCheckAnswer[]).map((ans) => (
                              <button
                                key={ans}
                                type="button"
                                disabled={!st.unlocked}
                                onClick={() => updateItem(it.id, { answer: ans })}
                                className={`px-2 py-1 text-[10px] font-bold rounded border disabled:cursor-not-allowed ${
                                  it.answer === ans
                                    ? ans === 'YES'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : ans === 'NO'
                                        ? 'bg-rose-600 text-white border-rose-600'
                                        : 'bg-slate-600 text-white border-slate-600'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {ans}
                              </button>
                            ))}
                          </div>
                          <input
                            disabled={!st.unlocked}
                            placeholder="Remarks"
                            value={it.remarks}
                            onChange={(e) => updateItem(it.id, { remarks: e.target.value })}
                            className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] disabled:cursor-not-allowed"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-500">
                  Saving with incomplete/NO mandatory items sets status to <strong>BLOCKED</strong> until cleared or password-verified E-Sign exception approved.
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                  <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700">
                    Save Checklist
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password-Verified E-Sign Exception Approval Modal */}
      {exceptionTarget && (
        <ESignApprovalModal
          open={Boolean(exceptionTarget)}
          title="GRN Exception Approval (Password E-Sign)"
          moduleKey="grn_checklist"
          moduleLabel="GRN Pre-Checklist (A–E)"
          recordId={exceptionTarget.id}
          recordRef={exceptionTarget.checklistNo}
          stage="EXCEPTION_APPROVAL"
          documentVersion="v1.0"
          documentSnapshot={{
            checklistNo: exceptionTarget.checklistNo,
            poNumber: exceptionTarget.poNumber,
            mandatoryFailedCount: exceptionTarget.mandatoryFailedCount,
          }}
          allowedDecisions={['APPROVE']}
          defaultDecision="APPROVE"
          customSubmitUrl={`/api/erp/grn-checklists/${encodeURIComponent(exceptionTarget.id)}/approve-exception`}
          onClose={() => setExceptionTarget(null)}
          onSuccess={() => {
            setNotice(`Exception approved for ${exceptionTarget.checklistNo} with password-verified E-Sign.`);
            setExceptionTarget(null);
            void loadChecklists();
          }}
        />
      )}

      {/* A4 Print Modal */}
      {printRec && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex flex-col">
          <div className="no-print flex items-center justify-between px-5 py-3 bg-slate-900 text-white">
            <span className="text-sm font-semibold">GRN Checklist A4 Print — {printRec.checklistNo}</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => { window.print(); void logPrint(printRec); }} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-indigo-600">
                <Printer className="w-3.5 h-3.5" /> Print A4
              </button>
              <button type="button" onClick={() => void downloadPdf(printRec)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600">
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button type="button" onClick={() => setPrintRec(null)} className="p-1.5 rounded hover:bg-slate-800"><X className="w-4 h-4" /></button>
            </div>
          </div>
          <div id="printable-area" className="flex-1 overflow-y-auto p-6 bg-slate-200 dark:bg-slate-950">
            <div className="relative mx-auto bg-white text-slate-900 shadow-lg w-[210mm] min-h-[270mm] p-[12mm] text-[10px]">
              {isGuestMode && (
                <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-10">
                  <span className="text-7xl font-black tracking-widest -rotate-45">DEMO</span>
                </div>
              )}
              <div className="border-b-2 border-slate-900 pb-2 flex justify-between">
                <div>
                  <div className="text-base font-black">{activeOrganisation?.name || 'Enterprise ERP'}</div>
                  <div className="font-semibold">Procurement & Materials Management → WAREHOUSE: GRN PRE-CHECKLIST (A–E)</div>
                </div>
                <div className="text-right font-mono">
                  <div><strong>{printRec.checklistNo}</strong></div>
                  <div>Inward: {printRec.securityInwardRef || '—'}</div>
                  <div>{printRec.status.replace(/_/g, ' ')} ({printRec.completionPct}%)</div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 py-2 border-b border-slate-300">
                <div><strong>PO:</strong> {printRec.poNumber}</div>
                <div><strong>Vendor:</strong> {printRec.vendorName}</div>
                <div><strong>Category:</strong> {printRec.materialCategory}</div>
                <div><strong>Material:</strong> {printRec.materialCode} — {printRec.materialName}</div>
                <div><strong>Batch:</strong> {printRec.batchNumber}</div>
                <div><strong>Qty:</strong> {printRec.receivedQty} {printRec.uom}</div>
                <div><strong>Vehicle:</strong> {printRec.vehicleNumber || '—'}</div>
                <div><strong>Challan:</strong> {printRec.challanNo || '—'}</div>
                <div><strong>Invoice:</strong> {printRec.invoiceNo || '—'}</div>
              </div>
              <table className="w-full border-collapse border border-slate-400 mt-3 text-[9.5px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-400 p-1 w-10">ID</th>
                    <th className="border border-slate-400 p-1 text-left">Verification Item</th>
                    <th className="border border-slate-400 p-1 w-16">Req</th>
                    <th className="border border-slate-400 p-1 w-14">Ans</th>
                    <th className="border border-slate-400 p-1 text-left w-36">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {printRec.items.map((it) => (
                    <tr key={it.id}>
                      <td className="border border-slate-400 p-1 font-mono">{it.id}</td>
                      <td className="border border-slate-400 p-1">{it.label}</td>
                      <td className="border border-slate-400 p-1 text-center">{it.mandatory ? 'MAND' : 'OPT'}</td>
                      <td className="border border-slate-400 p-1 text-center font-bold">{it.answer || '—'}</td>
                      <td className="border border-slate-400 p-1">{it.remarks || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {printRec.exceptionReason && (
                <div className="mt-3 p-2 border border-amber-500 bg-amber-50 text-[10px]">
                  <strong>Exception Reason:</strong> {printRec.exceptionReason}
                </div>
              )}
              <div className="grid grid-cols-3 gap-6 mt-10 text-center text-[10px]">
                <div><div className="border-t border-slate-800 pt-1">Prepared By: {printRec.preparedByName}</div></div>
                <div><div className="border-t border-slate-800 pt-1">Approved By: {printRec.approvedByName || 'Pending'}</div></div>
                <div><div className="border-t border-slate-800 pt-1 flex items-center justify-center gap-1"><ShieldCheck className="w-3 h-3" /> {printRec.eSignatureText || '—'}</div></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
