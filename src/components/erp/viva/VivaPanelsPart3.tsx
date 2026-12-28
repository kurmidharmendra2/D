import React, { useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wrench,
} from 'lucide-react';
import { QrCodeSvg } from '../QrCodeSvg';
import { VIVA_COMPLIANCE_REFERENCES, VIVA_ERP_INTEGRATIONS } from '../../../config/vivaProeReference.config';
import type { VivaLabReport, VivaMessageProtocol, VivaTestResult } from '../../../types/vivaProe';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  CARD_CLS,
  INPUT_CLS,
  LABEL_CLS,
  TD_CLS,
  TH_CLS,
  statusTone,
  vivaRequest,
  type VivaBootstrapPayload,
} from './vivaApi';

interface PanelProps {
  data: VivaBootstrapPayload;
  token: string | null;
  orgId: string;
  canAdd: boolean;
  canEdit: boolean;
  canApprove: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onNavigateModule?: (mod: string) => void;
}

/* ==================== O. Results Management ==================== */
export const VivaResultsPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canEdit, onRefresh, notify }) => {
  const [form, setForm] = useState({ samplePk: '', assayPk: '', resultValue: '', units: '', analyzerPk: '', reagentLotPk: '', calibrationPk: '', qcRunPk: '', interpretation: '' });
  const [correctTarget, setCorrectTarget] = useState<VivaTestResult | null>(null);
  const [corrValue, setCorrValue] = useState('');
  const [corrReason, setCorrReason] = useState('');

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/results', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Controlled result recorded.', 'success');
      setForm({ ...form, resultValue: '', interpretation: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save result', 'error');
    }
  };

  const correct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctTarget) return;
    try {
      await vivaRequest(`/api/viva/results/${correctTarget.id}/correct`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, resultValue: corrValue, reason: corrReason }),
      });
      notify('Result corrected; original version preserved in revision history.', 'success');
      setCorrectTarget(null);
      setCorrValue('');
      setCorrReason('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Correction failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={create} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Sample *</label><select required className={INPUT_CLS} value={form.samplePk} onChange={(e) => setForm({ ...form, samplePk: e.target.value })}><option value="">Select sample...</option>{data.samples.map((s) => <option key={s.id} value={s.id}>{s.sampleId}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Assay *</label><select required className={INPUT_CLS} value={form.assayPk} onChange={(e) => setForm({ ...form, assayPk: e.target.value })}><option value="">Select assay...</option>{data.assays.map((a) => <option key={a.id} value={a.id}>{a.assayCode}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Result Value *</label><input required className={INPUT_CLS} value={form.resultValue} onChange={(e) => setForm({ ...form, resultValue: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Units</label><input className={INPUT_CLS} value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} placeholder="Auto from assay" /></div>
        <div><label className={LABEL_CLS}>Analyzer</label><select className={INPUT_CLS} value={form.analyzerPk} onChange={(e) => setForm({ ...form, analyzerPk: e.target.value })}><option value="">Optional...</option>{data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Reagent Lot</label><select className={INPUT_CLS} value={form.reagentLotPk} onChange={(e) => setForm({ ...form, reagentLotPk: e.target.value })}><option value="">Optional...</option>{data.reagentLots.map((l) => <option key={l.id} value={l.id}>{l.reagentCode}/{l.lotNumber}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Calibration</label><select className={INPUT_CLS} value={form.calibrationPk} onChange={(e) => setForm({ ...form, calibrationPk: e.target.value })}><option value="">Optional...</option>{data.calibrations.map((c) => <option key={c.id} value={c.id}>{c.calibrationNumber}</option>)}</select></div>
        <div><label className={LABEL_CLS}>QC Run</label><select className={INPUT_CLS} value={form.qcRunPk} onChange={(e) => setForm({ ...form, qcRunPk: e.target.value })}><option value="">Optional...</option>{data.qcRuns.map((q) => <option key={q.id} value={q.id}>{q.qcRunNumber}</option>)}</select></div>
        <div className="sm:col-span-3"><label className={LABEL_CLS}>Interpretation (leave blank to evaluate approved cut-off only)</label><input className={INPUT_CLS} value={form.interpretation} onChange={(e) => setForm({ ...form, interpretation: e.target.value })} /></div>
        <button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} justify-center`}><Plus className="w-3.5 h-3.5" /> Record Result</button>
      </form>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Result #</th><th className={TH_CLS}>Sample / Assay</th><th className={TH_CLS}>Value / Purpose</th><th className={TH_CLS}>Traceability</th><th className={TH_CLS}>Status / Rev</th><th className={TH_CLS}>Action</th></tr></thead>
          <tbody>
            {data.testResults.length === 0 ? <tr><td colSpan={6} className={`${TD_CLS} text-center text-slate-500 py-8`}>No results recorded yet.</td></tr> : [...data.testResults].reverse().map((r) => (
              <tr key={r.id}>
                <td className={`${TD_CLS} font-mono`}>{r.resultNumber}</td>
                <td className={TD_CLS}><div className="font-mono font-semibold">{r.sampleId}</div><div>{r.assayCode} · {r.assayName}</div></td>
                <td className={TD_CLS}><div className="font-mono font-bold">{r.resultValue} {r.units}</div><div className="text-[10px] text-slate-500">{r.testingPurpose} {r.interpretation ? `· ${r.interpretation}` : ''}</div></td>
                <td className={`${TD_CLS} text-[10px] font-mono`}>Lot: {r.reagentLotNumber || '—'}<br />Eq: {r.equipmentId || '—'}<br />By: {r.operatorName}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(r.status)}`}>{r.status}</span> <span className="text-[10px] font-mono">v{r.revision}</span>{r.previousVersions.length > 0 && <div className="text-[10px] text-slate-400">Prev: {r.previousVersions[r.previousVersions.length - 1].resultValue}</div>}</td>
                <td className={TD_CLS}><button type="button" disabled={!canEdit} onClick={() => { setCorrectTarget(r); setCorrValue(r.resultValue); }} className={BTN_SECONDARY_CLS}>Correct</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {correctTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={correct} className={`${CARD_CLS} max-w-md w-full p-5 space-y-3`}>
            <h4 className="text-sm font-bold">Correct Result {correctTarget.resultNumber} (Preserves Original v{correctTarget.revision})</h4>
            <div><label className={LABEL_CLS}>New Result Value *</label><input required className={INPUT_CLS} value={corrValue} onChange={(e) => setCorrValue(e.target.value)} /></div>
            <div><label className={LABEL_CLS}>Mandatory Reason for Change *</label><input required className={INPUT_CLS} value={corrReason} onChange={(e) => setCorrReason(e.target.value)} placeholder="Audit trail explanation" /></div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCorrectTarget(null)} className={BTN_SECONDARY_CLS}>Cancel</button>
              <button type="submit" className={BTN_PRIMARY_CLS}>Save Correction</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ==================== P. Result Review & Independent Approval ==================== */
export const VivaReviewApprovalPanel: React.FC<PanelProps> = ({ data, token, orgId, canEdit, canApprove, onRefresh, notify }) => {
  const [target, setTarget] = useState<VivaTestResult | null>(null);
  const [decision, setDecision] = useState<'APPROVED' | 'RELEASED' | 'REJECTED'>('RELEASED');
  const [password, setPassword] = useState('');
  const [remarks, setRemarks] = useState('');

  const techReview = async (id: string) => {
    try {
      await vivaRequest(`/api/viva/results/${id}/technical-review`, token, { method: 'POST', body: JSON.stringify({ orgId, remarks: 'Technical validation completed.' }) });
      notify('Technical review completed.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Review failed', 'error');
    }
  };

  const finalApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    try {
      const res = await vivaRequest<{ signatureId: string }>(`/api/viva/results/${target.id}/approve`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, decision, reauthPassword: password, remarks }),
      });
      notify(`Signed ${decision} (${res.signatureId}).`, 'success');
      setTarget(null);
      setPassword('');
      setRemarks('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Approval blocked', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Result / Sample</th><th className={TH_CLS}>Assay &amp; Value</th><th className={TH_CLS}>Tech Review</th><th className={TH_CLS}>Status</th><th className={TH_CLS}>Actions</th></tr></thead>
          <tbody>
            {data.testResults.length === 0 ? <tr><td colSpan={5} className={`${TD_CLS} text-center text-slate-500 py-8`}>No results awaiting review.</td></tr> : [...data.testResults].reverse().map((r) => (
              <tr key={r.id}>
                <td className={`${TD_CLS} font-mono`}>{r.resultNumber}<div className="text-[11px] text-slate-500">{r.sampleId}</div></td>
                <td className={TD_CLS}><strong>{r.assayCode}</strong>: {r.resultValue} {r.units}</td>
                <td className={`${TD_CLS} text-[11px]`}>{r.technicalReviewerName || 'Pending'}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(r.status)}`}>{r.status}</span>{r.signatureRef && <div className="text-[10px] font-mono text-emerald-700 mt-0.5">Signed</div>}</td>
                <td className={`${TD_CLS} space-x-1`}>
                  <button type="button" disabled={!canEdit} onClick={() => techReview(r.id)} className={BTN_SECONDARY_CLS}>Tech Review</button>
                  <button type="button" disabled={!canApprove} onClick={() => setTarget(r)} className={BTN_PRIMARY_CLS}><Lock className="w-3 h-3" /> Final Sign-Off</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {target && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={finalApprove} className={`${CARD_CLS} max-w-md w-full p-5 space-y-3`}>
            <h4 className="text-sm font-bold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-blue-700" /> Electronic Signature — {target.resultNumber}</h4>
            <p className="text-[11px] text-slate-500">Independent supervisor verification enforces maker-checker separation, valid calibration, in-control QC, and password re-authentication.</p>
            <div><label className={LABEL_CLS}>Decision</label><select className={INPUT_CLS} value={decision} onChange={(e) => setDecision(e.target.value as 'APPROVED' | 'RELEASED' | 'REJECTED')}><option value="RELEASED">RELEASED</option><option value="APPROVED">APPROVED</option><option value="REJECTED">REJECTED</option></select></div>
            <div><label className={LABEL_CLS}>Re-enter Account Password *</label><input required type="password" className={INPUT_CLS} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <div><label className={LABEL_CLS}>Approval Remarks</label><input className={INPUT_CLS} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTarget(null)} className={BTN_SECONDARY_CLS}>Cancel</button>
              <button type="submit" className={BTN_PRIMARY_CLS}>Sign &amp; Execute</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ==================== Q. Laboratory Reports (PDF / Print + QR) ==================== */
export const VivaReportsPanel: React.FC<PanelProps> = ({ data, token, orgId, onRefresh, notify }) => {
  const [samplePk, setSamplePk] = useState('');
  const [edmsRef, setEdmsRef] = useState('');
  const [activeReport, setActiveReport] = useState<VivaLabReport | null>(null);

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await vivaRequest<{ report: VivaLabReport }>('/api/viva/reports', token, {
        method: 'POST',
        body: JSON.stringify({ orgId, samplePk, edmsDocRef: edmsRef }),
      });
      setActiveReport(res.report);
      notify(`Generated report ${res.report.reportNumber}`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Report generation blocked', 'error');
    }
  };

  const reportResults = activeReport ? data.testResults.filter((r) => activeReport.resultIds.includes(r.id)) : [];
  const reportSample = activeReport ? data.samples.find((s) => s.id === activeReport.samplePk) : null;

  return (
    <div className="space-y-4">
      <form onSubmit={generate} className={`${CARD_CLS} p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end`}>
        <div><label className={LABEL_CLS}>Sample with Approved/Released Results *</label><select required className={INPUT_CLS} value={samplePk} onChange={(e) => setSamplePk(e.target.value)}><option value="">Select sample...</option>{data.samples.map((s) => <option key={s.id} value={s.id}>{s.sampleId} ({s.subjectName})</option>)}</select></div>
        <div><label className={LABEL_CLS}>EDMS Document Reference</label><input className={INPUT_CLS} list="viva-sop-list" value={edmsRef} onChange={(e) => setEdmsRef(e.target.value)} /><datalist id="viva-sop-list">{data.erpLinks.sops.map((s) => <option key={s.id} value={s.sopNumber} />)}</datalist></div>
        <button type="submit" className={`${BTN_PRIMARY_CLS} justify-center`}><FileText className="w-3.5 h-3.5" /> Generate Controlled Report</button>
      </form>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Report #</th><th className={TH_CLS}>Sample</th><th className={TH_CLS}>Scope</th><th className={TH_CLS}>Reviewer</th><th className={TH_CLS}>Print</th></tr></thead>
          <tbody>
            {data.reports.length === 0 ? <tr><td colSpan={5} className={`${TD_CLS} text-center text-slate-500 py-8`}>No laboratory reports generated yet.</td></tr> : data.reports.map((rp) => (
              <tr key={rp.id}>
                <td className={`${TD_CLS} font-mono`}>{rp.reportNumber} (v{rp.revision})</td>
                <td className={`${TD_CLS} font-mono`}>{rp.sampleId}</td>
                <td className={`${TD_CLS} text-[11px]`}>{rp.containsScreening ? 'Screening (Presumptive)' : ''} {rp.containsConfirmatory ? 'Confirmatory' : ''}</td>
                <td className={TD_CLS}>{rp.authorizedReviewerName}</td>
                <td className={TD_CLS}><button type="button" onClick={() => setActiveReport(rp)} className={BTN_SECONDARY_CLS}><Printer className="w-3 h-3" /> View / Print</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {activeReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-start border-b border-slate-300 pb-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-blue-700">{data.config.defaultLaboratoryName}</div>
                <h3 className="text-lg font-bold">Laboratory Analysis Report · {activeReport.reportNumber}</h3>
                <div className="text-xs text-slate-500 font-mono">Rev v{activeReport.revision} · Generated {activeReport.generatedAt.slice(0, 16).replace('T', ' ')} UTC</div>
              </div>
              <QrCodeSvg value={`VIVA:${activeReport.reportNumber}:${activeReport.verificationHash.slice(0, 24)}`} size={72} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><strong>Sample ID:</strong> {activeReport.sampleId}</div>
              <div><strong>Subject:</strong> {reportSample?.subjectName} ({reportSample?.subjectId})</div>
              <div><strong>Specimen:</strong> {reportSample?.specimenType}</div>
              <div><strong>EDMS Ref:</strong> {activeReport.edmsDocRef || '—'}</div>
            </div>
            <table className="w-full text-xs border border-slate-300">
              <thead><tr className="bg-slate-100"><th className="p-2 text-left border-b">Assay</th><th className="p-2 text-left border-b">Purpose</th><th className="p-2 text-left border-b">Result</th><th className="p-2 text-left border-b">Approved Interpretation</th></tr></thead>
              <tbody>
                {reportResults.map((r) => (
                  <tr key={r.id}><td className="p-2 border-b">{r.assayName} ({r.assayCode})</td><td className="p-2 border-b">{r.testingPurpose}</td><td className="p-2 border-b font-mono">{r.resultValue} {r.units}</td><td className="p-2 border-b">{r.interpretation || '—'}</td></tr>
                ))}
              </tbody>
            </table>
            {activeReport.containsScreening && (
              <div className="p-2.5 rounded border border-amber-300 bg-amber-50 text-[11px] text-amber-900">
                <strong>Important Disclaimer:</strong> Screening results are presumptive only and do not constitute definitive confirmation. Confirmatory testing via an alternate validated method is required where applicable. This report does not provide medical diagnosis or treatment recommendations.
              </div>
            )}
            <div className="flex justify-between items-center text-[11px] text-slate-600 pt-2 border-t border-slate-200">
              <span><strong>Authorized Reviewer:</strong> {activeReport.authorizedReviewerName} · Sig: <span className="font-mono">{activeReport.signatureRef.slice(0, 18)}</span></span>
              <div className="flex gap-2">
                <button type="button" onClick={() => window.print()} className={BTN_PRIMARY_CLS}><Printer className="w-3.5 h-3.5" /> Print / PDF</button>
                <button type="button" onClick={() => setActiveReport(null)} className={BTN_SECONDARY_CLS}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== R. Instrument Maintenance (SAP PM) ==================== */
export const VivaMaintenancePanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, onRefresh, notify }) => {
  const [form, setForm] = useState({ analyzerPk: '', maintenanceType: 'PREVENTIVE', description: '', serviceProvider: '', downtimeMinutes: '0', nextDueDate: '', linkedSapPmOrder: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/maintenance', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Maintenance log recorded.', 'success');
      setForm({ ...form, description: '', downtimeMinutes: '0', linkedSapPmOrder: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save maintenance log', 'error');
    }
  };
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Analyzer *</label><select required className={INPUT_CLS} value={form.analyzerPk} onChange={(e) => setForm({ ...form, analyzerPk: e.target.value })}><option value="">Select analyzer...</option>{data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Type</label><select className={INPUT_CLS} value={form.maintenanceType} onChange={(e) => setForm({ ...form, maintenanceType: e.target.value })}><option>PREVENTIVE</option><option>BREAKDOWN</option><option>CALIBRATION_SERVICE</option><option>SOFTWARE_UPDATE</option><option>QUALIFICATION</option></select></div>
        <div><label className={LABEL_CLS}>Downtime (min)</label><input type="number" className={INPUT_CLS} value={form.downtimeMinutes} onChange={(e) => setForm({ ...form, downtimeMinutes: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Next Due Date</label><input type="date" className={INPUT_CLS} value={form.nextDueDate} onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className={LABEL_CLS}>Description *</label><input required className={INPUT_CLS} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>SAP PM Order Ref</label><input className={INPUT_CLS} value={form.linkedSapPmOrder} onChange={(e) => setForm({ ...form, linkedSapPmOrder: e.target.value })} /></div>
        <div className="flex items-end"><button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} w-full justify-center`}><Wrench className="w-3.5 h-3.5" /> Log Maintenance</button></div>
      </form>
      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Equipment</th><th className={TH_CLS}>Type</th><th className={TH_CLS}>Description</th><th className={TH_CLS}>Downtime</th><th className={TH_CLS}>SAP PM Ref</th></tr></thead>
          <tbody>
            {data.maintenanceLogs.length === 0 ? <tr><td colSpan={5} className={`${TD_CLS} text-center text-slate-500 py-8`}>No maintenance records logged.</td></tr> : data.maintenanceLogs.map((m) => (
              <tr key={m.id}><td className={`${TD_CLS} font-mono`}>{m.equipmentId}</td><td className={TD_CLS}>{m.maintenanceType}</td><td className={TD_CLS}>{m.description}</td><td className={`${TD_CLS} font-mono`}>{m.downtimeMinutes} min</td><td className={`${TD_CLS} font-mono`}>{m.linkedSapPmOrder || '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== S. Immutable Laboratory Audit Trail ==================== */
export const VivaAuditPanel: React.FC<PanelProps> = ({ data }) => (
  <div className="space-y-4">
    <div className={`${CARD_CLS} p-4 flex flex-wrap items-center justify-between gap-2`}>
      <div className="flex items-center gap-2 text-xs font-semibold">
        <CheckCircle2 className={`w-4 h-4 ${data.auditIntegrity.valid ? 'text-emerald-600' : 'text-rose-600'}`} />
        SHA-256 Chain Integrity: <strong>{data.auditIntegrity.valid ? 'VERIFIED INTACT' : 'BROKEN'}</strong> ({data.auditIntegrity.checkedCount} events)
      </div>
      <span className="text-[11px] text-slate-500">Append-only ALCOA+ audit trail — direct edits/deletes are blocked.</span>
    </div>
    <div className={`${CARD_CLS} overflow-x-auto`}>
      <table className="w-full">
        <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Timestamp</th><th className={TH_CLS}>Entity / Action</th><th className={TH_CLS}>Actor</th><th className={TH_CLS}>Reason / Sig</th><th className={TH_CLS}>Hash</th></tr></thead>
        <tbody>
          {data.auditEvents.length === 0 ? <tr><td colSpan={5} className={`${TD_CLS} text-center text-slate-500 py-8`}>No audit events recorded yet.</td></tr> : data.auditEvents.map((ev) => (
            <tr key={ev.id}>
              <td className={`${TD_CLS} font-mono text-[11px] whitespace-nowrap`}>{ev.createdAt.slice(0, 19).replace('T', ' ')}</td>
              <td className={TD_CLS}><span className="font-semibold">{ev.entityType}</span> · {ev.action}</td>
              <td className={TD_CLS}>{ev.actorName}<div className="text-[10px] text-slate-400">{ev.actorRole}</div></td>
              <td className={`${TD_CLS} text-[11px]`}>{ev.reason || '—'}{ev.signatureRef && <div className="font-mono text-emerald-700">{ev.signatureRef.slice(0, 16)}</div>}</td>
              <td className={`${TD_CLS} font-mono text-[10px] text-slate-400`}>{ev.entryHash.slice(0, 12)}…</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

/* ==================== T. Configuration & Instrument Connectivity Hub ==================== */
export const VivaConfigIntegrationPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canEdit, onRefresh, notify, onNavigateModule }) => {
  const [protocol, setProtocol] = useState<VivaMessageProtocol>('CSV_IMPORT');
  const [sourceId, setSourceId] = useState('MANUAL-FILE');
  const [payload, setPayload] = useState('');

  const ingest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/messages/ingest', token, {
        method: 'POST',
        body: JSON.stringify({ orgId, protocol, sourceInstrumentId: sourceId, rawPayload: payload }),
      });
      notify('Instrument message validated & queued.', 'success');
      setPayload('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Message rejected', 'error');
    }
  };

  const retry = async (id: string) => {
    try {
      await vivaRequest(`/api/viva/messages/${id}/retry`, token, { method: 'POST', body: JSON.stringify({ orgId }) });
      notify('Message retried and validated.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Retry still invalid', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {VIVA_ERP_INTEGRATIONS.map((intg) => (
          <div key={intg.erpModule} className={`${CARD_CLS} p-3 flex flex-col justify-between gap-2`}>
            <div>
              <div className="text-xs font-bold text-blue-700 dark:text-sky-400">{intg.erpModule}</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{intg.scope}</div>
            </div>
            {onNavigateModule && (
              <button type="button" onClick={() => onNavigateModule(intg.targetKey)} className="text-left text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer">
                Open {intg.erpModule} →
              </button>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={ingest} className={`${CARD_CLS} p-4 space-y-3`}>
        <h4 className="text-xs font-bold flex items-center gap-2"><Upload className="w-4 h-4 text-blue-700" /> Controlled Instrument Message Parser (HL7 v2 / ASTM E1394 / CSV / JSON)</h4>
        <p className="text-[11px] text-slate-500">{data.config.vendorConfirmationNote}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label className={LABEL_CLS}>Protocol</label><select className={INPUT_CLS} value={protocol} onChange={(e) => setProtocol(e.target.value as VivaMessageProtocol)}><option value="CSV_IMPORT">CSV_IMPORT</option><option value="JSON_IMPORT">JSON_IMPORT</option><option value="HL7_V2">HL7_V2</option><option value="ASTM_E1394">ASTM_E1394</option></select></div>
          <div><label className={LABEL_CLS}>Source Instrument ID</label><input className={INPUT_CLS} value={sourceId} onChange={(e) => setSourceId(e.target.value)} /></div>
        </div>
        <textarea required rows={4} className={`${INPUT_CLS} font-mono`} value={payload} onChange={(e) => setPayload(e.target.value)} placeholder="Paste raw HL7 (MSH/OBR/OBX), ASTM (H/O/R), CSV (sample_id,assay_code,result_value,units,flags), or JSON payload..." />
        <button type="submit" disabled={!canAdd} className={BTN_PRIMARY_CLS}>Validate &amp; Ingest Message</button>
      </form>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Message ID / Protocol</th><th className={TH_CLS}>Sample / Parsed</th><th className={TH_CLS}>Status / ACK</th><th className={TH_CLS}>Retry</th></tr></thead>
          <tbody>
            {data.instrumentMessages.length === 0 ? <tr><td colSpan={4} className={`${TD_CLS} text-center text-slate-500 py-8`}>No instrument messages ingested yet.</td></tr> : data.instrumentMessages.map((m) => (
              <tr key={m.id}>
                <td className={`${TD_CLS} font-mono`}>{m.messageId}<div className="text-[10px] text-slate-400">{m.protocol} · {m.sourceInstrumentId}</div></td>
                <td className={TD_CLS}>{m.instrumentSampleId || '—'} ({m.parsedRecords.length} record{m.parsedRecords.length === 1 ? '' : 's'}){m.validationErrors.length > 0 && <div className="text-[10px] text-rose-600">{m.validationErrors.join(' ')}</div>}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(m.status)}`}>{m.status}</span> <span className="text-[10px] font-mono">ACK:{m.ackCode}</span></td>
                <td className={TD_CLS}>{m.status === 'REJECTED' || m.status === 'FAILED_RETRY' ? <button type="button" disabled={!canEdit} onClick={() => retry(m.id)} className={BTN_SECONDARY_CLS}><RefreshCw className="w-3 h-3" /> Retry</button> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={`${CARD_CLS} p-4 text-[11px] text-slate-500 space-y-1`}>
        <div className="font-bold text-slate-700 dark:text-slate-300">Applicable Reference Compliance Frameworks (controls implemented; does not claim regulatory certification):</div>
        <div className="flex flex-wrap gap-2">{VIVA_COMPLIANCE_REFERENCES.map((c) => <span key={c} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">{c}</span>)}</div>
      </div>
    </div>
  );
};
