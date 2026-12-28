import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Plus,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { VIVA_MODEL_REFERENCE_SPEC } from '../../../config/vivaProeReference.config';
import type { VivaAnalyzerWorkflowStage } from '../../../types/vivaProe';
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
}

/* ==================== J. Reagent Inventory (SAP MM, FEFO) ==================== */
export const VivaReagentsPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canEdit, canApprove, onRefresh, notify }) => {
  const [form, setForm] = useState({
    reagentCode: '',
    manufacturer: '',
    productName: '',
    lotNumber: '',
    expiryDate: '',
    receivedQty: '',
    unit: 'mL',
    storageCondition: '2-8°C',
    inUseStabilityDays: '',
    reorderLevel: '',
    supplier: '',
    poReference: '',
    grnReference: '',
    coaReference: '',
  });
  const [consumeQty, setConsumeQty] = useState('1');
  const [reason, setReason] = useState('');

  const fefoLots = useMemo(
    () => [...data.reagentLots].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
    [data.reagentLots]
  );

  const receiveLot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/reagents', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Reagent lot received in QUARANTINED status pending QA release.', 'success');
      setForm({ ...form, reagentCode: '', productName: '', lotNumber: '', receivedQty: '', poReference: '', grnReference: '', coaReference: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Receipt failed', 'error');
    }
  };

  const act = async (id: string, action: string, qty?: number) => {
    try {
      await vivaRequest(`/api/viva/reagents/${id}/status`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, action, quantity: qty, reason }),
      });
      notify(`Reagent action ${action} completed.`, 'success');
      setReason('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action blocked', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={receiveLot} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Reagent Code *</label><input required className={INPUT_CLS} value={form.reagentCode} onChange={(e) => setForm({ ...form, reagentCode: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Manufacturer *</label><input required className={INPUT_CLS} value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Product Name *</label><input required className={INPUT_CLS} value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Lot Number *</label><input required className={INPUT_CLS} value={form.lotNumber} onChange={(e) => setForm({ ...form, lotNumber: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Expiry Date *</label><input required type="date" className={INPUT_CLS} value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Received Qty *</label><input required type="number" step="any" className={INPUT_CLS} value={form.receivedQty} onChange={(e) => setForm({ ...form, receivedQty: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>PO Reference (SAP MM)</label><input className={INPUT_CLS} list="viva-po-list" value={form.poReference} onChange={(e) => setForm({ ...form, poReference: e.target.value })} /><datalist id="viva-po-list">{data.erpLinks.purchaseOrders.map((p) => <option key={p.id} value={p.poNumber} />)}</datalist></div>
        <div><label className={LABEL_CLS}>GRN Reference (SAP MM)</label><input className={INPUT_CLS} list="viva-grn-list" value={form.grnReference} onChange={(e) => setForm({ ...form, grnReference: e.target.value })} /><datalist id="viva-grn-list">{data.erpLinks.grns.map((g) => <option key={g.id} value={g.grnNumber} />)}</datalist></div>
        <div><label className={LABEL_CLS}>CoA Reference</label><input className={INPUT_CLS} value={form.coaReference} onChange={(e) => setForm({ ...form, coaReference: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Storage / Temp</label><input className={INPUT_CLS} value={form.storageCondition} onChange={(e) => setForm({ ...form, storageCondition: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>In-use Stability (days)</label><input type="number" className={INPUT_CLS} value={form.inUseStabilityDays} onChange={(e) => setForm({ ...form, inUseStabilityDays: e.target.value })} /></div>
        <div className="flex items-end"><button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} w-full justify-center`}><Plus className="w-3.5 h-3.5" /> Receive (Quarantine)</button></div>
      </form>

      <div className={`${CARD_CLS} p-3 flex flex-wrap items-end gap-3 text-xs`}>
        <div><label className={LABEL_CLS}>Issue / Consume Qty</label><input type="number" step="any" className={`${INPUT_CLS} w-28`} value={consumeQty} onChange={(e) => setConsumeQty(e.target.value)} /></div>
        <div className="flex-1 min-w-48"><label className={LABEL_CLS}>Movement Reason / Note</label><input className={INPUT_CLS} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g., Loaded for batch run" /></div>
        <span className="text-[11px] text-slate-500">Sorted FEFO (First Expired, First Out). Expired/quarantined lots are blocked automatically.</span>
      </div>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Reagent / Lot</th><th className={TH_CLS}>Expiry (FEFO)</th><th className={TH_CLS}>Stock</th><th className={TH_CLS}>SAP MM Ref</th><th className={TH_CLS}>QA Status</th><th className={TH_CLS}>Actions</th></tr></thead>
          <tbody>
            {fefoLots.length === 0 ? <tr><td colSpan={6} className={`${TD_CLS} text-center text-slate-500 py-8`}>No reagent lots registered yet.</td></tr> : fefoLots.map((l) => (
              <tr key={l.id}>
                <td className={TD_CLS}><div className="font-mono font-semibold">{l.reagentCode} · {l.lotNumber}</div><div>{l.productName} ({l.manufacturer})</div></td>
                <td className={`${TD_CLS} font-mono`}>{l.expiryDate}</td>
                <td className={`${TD_CLS} font-mono`}>{l.availableQty} / {l.receivedQty} {l.unit}</td>
                <td className={`${TD_CLS} text-[11px]`}>PO: {l.poReference || '—'}<br />GRN: {l.grnReference || '—'}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(l.qaReleaseStatus)}`}>{l.qaReleaseStatus}</span><div className="text-[10px] text-slate-400 mt-0.5">{l.onboardStatus}</div></td>
                <td className={`${TD_CLS} space-x-1 space-y-1`}>
                  {l.qaReleaseStatus !== 'RELEASED' && <button type="button" disabled={!canApprove} onClick={() => act(l.id, 'RELEASE')} className={BTN_SECONDARY_CLS}>QA Release</button>}
                  <button type="button" disabled={!canEdit} onClick={() => act(l.id, 'LOAD_ONBOARD')} className={BTN_SECONDARY_CLS}>Load Onboard</button>
                  <button type="button" disabled={!canEdit} onClick={() => act(l.id, 'CONSUME', Number(consumeQty) || 1)} className={BTN_SECONDARY_CLS}>Consume</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== K. Calibration Management ==================== */
export const VivaCalibrationPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canApprove, onRefresh, notify }) => {
  const [form, setForm] = useState({ assayPk: '', analyzerPk: '', calibratorLot: '', calibratorExpiry: '', reagentLotPk: '', instrumentSourceRef: '', resultSummary: '', validUntil: '' });
  const [reauthPwd, setReauthPwd] = useState('');

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/calibrations', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Calibration record logged.', 'success');
      setForm({ ...form, calibratorLot: '', resultSummary: '', instrumentSourceRef: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to log calibration', 'error');
    }
  };

  const approve = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await vivaRequest(`/api/viva/calibrations/${id}/approve`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, decision, reauthPassword: reauthPwd, validUntil: form.validUntil || new Date(Date.now() + 24 * 3600_000).toISOString() }),
      });
      notify(`Calibration ${decision}D with electronic signature.`, 'success');
      setReauthPwd('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Calibration approval failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={create} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Assay *</label><select required className={INPUT_CLS} value={form.assayPk} onChange={(e) => setForm({ ...form, assayPk: e.target.value })}><option value="">Select assay...</option>{data.assays.map((a) => <option key={a.id} value={a.id}>{a.assayCode}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Analyzer *</label><select required className={INPUT_CLS} value={form.analyzerPk} onChange={(e) => setForm({ ...form, analyzerPk: e.target.value })}><option value="">Select analyzer...</option>{data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Calibrator Lot *</label><input required className={INPUT_CLS} value={form.calibratorLot} onChange={(e) => setForm({ ...form, calibratorLot: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Valid Until</label><input type="datetime-local" className={INPUT_CLS} value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Instrument Source Ref</label><input className={INPUT_CLS} value={form.instrumentSourceRef} onChange={(e) => setForm({ ...form, instrumentSourceRef: e.target.value })} placeholder="Printout / export ref" /></div>
        <div className="sm:col-span-2"><label className={LABEL_CLS}>Actual Calibration Summary</label><input className={INPUT_CLS} value={form.resultSummary} onChange={(e) => setForm({ ...form, resultSummary: e.target.value })} placeholder="Enter actual instrument output" /></div>
        <div className="flex items-end"><button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} w-full justify-center`}><Plus className="w-3.5 h-3.5" /> Record</button></div>
      </form>

      <div className={`${CARD_CLS} p-3 flex items-center gap-3`}>
        <label className="text-xs font-semibold">Supervisor Re-auth Password:</label>
        <input type="password" className={`${INPUT_CLS} max-w-xs`} value={reauthPwd} onChange={(e) => setReauthPwd(e.target.value)} placeholder="Required for Approve / Reject" />
      </div>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Cal #</th><th className={TH_CLS}>Assay / Analyzer</th><th className={TH_CLS}>Calibrator Lot</th><th className={TH_CLS}>Valid Until</th><th className={TH_CLS}>Status</th><th className={TH_CLS}>Review</th></tr></thead>
          <tbody>
            {data.calibrations.length === 0 ? <tr><td colSpan={6} className={`${TD_CLS} text-center text-slate-500 py-8`}>No calibration records logged yet.</td></tr> : [...data.calibrations].reverse().map((c) => (
              <tr key={c.id}>
                <td className={`${TD_CLS} font-mono`}>{c.calibrationNumber}</td>
                <td className={TD_CLS}>{c.assayCode} / {c.equipmentId}</td>
                <td className={`${TD_CLS} font-mono`}>{c.calibratorLot}</td>
                <td className={`${TD_CLS} font-mono`}>{c.validUntil ? c.validUntil.slice(0, 16).replace('T', ' ') : '—'}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(c.status)}`}>{c.status}</span></td>
                <td className={`${TD_CLS} space-x-1`}>
                  {c.status !== 'APPROVED' && (
                    <>
                      <button type="button" disabled={!canApprove} onClick={() => approve(c.id, 'APPROVE')} className={BTN_SECONDARY_CLS}><ShieldCheck className="w-3 h-3 text-emerald-600" /> Approve</button>
                      <button type="button" disabled={!canApprove} onClick={() => approve(c.id, 'REJECT')} className={BTN_SECONDARY_CLS}>Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== L. Quality Control & Levy-Jennings Chart ==================== */
export const VivaQcPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canApprove, onRefresh, notify }) => {
  const [form, setForm] = useState({ assayPk: '', analyzerPk: '', qcMaterialName: '', qcLotNumber: '', qcLevel: 'Level 1', measuredValue: '', configuredMean: '', configuredSd: '', reagentLotPk: '' });
  const [reauthPwd, setReauthPwd] = useState('');

  const zRuns = useMemo(
    () => data.qcRuns.filter((q) => q.zScore !== null).slice(-20),
    [data.qcRuns]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await vivaRequest<{ qcRun: { evaluationStatus: string; westgardFlags: string[]; linkedDeviationRef: string } }>('/api/viva/qc-runs', token, {
        method: 'POST',
        body: JSON.stringify({ ...form, orgId }),
      });
      notify(
        `QC recorded: ${res.qcRun.evaluationStatus}${res.qcRun.westgardFlags.length ? ` (${res.qcRun.westgardFlags.join(', ')})` : ''}${res.qcRun.linkedDeviationRef ? ` — Deviation ${res.qcRun.linkedDeviationRef} opened` : ''}`,
        res.qcRun.evaluationStatus === 'OUT_OF_CONTROL' ? 'error' : 'success'
      );
      setForm({ ...form, measuredValue: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'QC run failed', 'error');
    }
  };

  const approve = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await vivaRequest(`/api/viva/qc-runs/${id}/approve`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, decision, reauthPassword: reauthPwd }),
      });
      notify(`QC run ${decision}D.`, 'success');
      setReauthPwd('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'QC approval failed', 'error');
    }
  };

  // Real Levy-Jennings SVG chart from stored Z-scores only
  const w = 640;
  const h = 150;
  const yForZ = (z: number) => h / 2 - Math.max(-3.5, Math.min(3.5, z)) * (h / 8);

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Assay *</label><select required className={INPUT_CLS} value={form.assayPk} onChange={(e) => setForm({ ...form, assayPk: e.target.value })}><option value="">Select assay...</option>{data.assays.map((a) => <option key={a.id} value={a.id}>{a.assayCode}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Analyzer *</label><select required className={INPUT_CLS} value={form.analyzerPk} onChange={(e) => setForm({ ...form, analyzerPk: e.target.value })}><option value="">Select analyzer...</option>{data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}</select></div>
        <div><label className={LABEL_CLS}>QC Material *</label><input required className={INPUT_CLS} value={form.qcMaterialName} onChange={(e) => setForm({ ...form, qcMaterialName: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>QC Lot *</label><input required className={INPUT_CLS} value={form.qcLotNumber} onChange={(e) => setForm({ ...form, qcLotNumber: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Level *</label><select className={INPUT_CLS} value={form.qcLevel} onChange={(e) => setForm({ ...form, qcLevel: e.target.value })}><option>Level 1</option><option>Level 2</option><option>Level 3</option></select></div>
        <div><label className={LABEL_CLS}>Measured Value *</label><input required type="number" step="any" className={INPUT_CLS} value={form.measuredValue} onChange={(e) => setForm({ ...form, measuredValue: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Validated Mean (if override)</label><input type="number" step="any" className={INPUT_CLS} value={form.configuredMean} onChange={(e) => setForm({ ...form, configuredMean: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Validated SD (if override)</label><input type="number" step="any" className={INPUT_CLS} value={form.configuredSd} onChange={(e) => setForm({ ...form, configuredSd: e.target.value })} /></div>
        <div className="sm:col-span-3 flex items-center text-[11px] text-slate-500">Westgard rules run only when validated Mean &amp; SD &gt; 0 are configured. Out-of-control runs automatically create a SAP QM Deviation and block result release.</div>
        <button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} justify-center`}><Activity className="w-3.5 h-3.5" /> Evaluate &amp; Save</button>
      </form>

      <div className={`${CARD_CLS} p-4`}>
        <h4 className="text-xs font-bold mb-2">Levy-Jennings Control Chart (Z-Score of Actual QC Runs)</h4>
        {zRuns.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">No QC runs with validated Mean/SD recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-3xl h-40 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              {[-3, -2, -1, 0, 1, 2, 3].map((z) => (
                <g key={z}>
                  <line x1={28} x2={w - 10} y1={yForZ(z)} y2={yForZ(z)} stroke={z === 0 ? '#0f172a' : Math.abs(z) === 3 ? '#e11d48' : Math.abs(z) === 2 ? '#d97706' : '#cbd5e1'} strokeDasharray={z === 0 ? '' : '4 3'} strokeWidth={z === 0 ? 1.2 : 0.9} />
                  <text x={6} y={yForZ(z) + 3} fontSize="9" fill="#64748b">{z > 0 ? `+${z}s` : `${z}s`}</text>
                </g>
              ))}
              {zRuns.map((q, idx) => {
                const x = 40 + (zRuns.length === 1 ? 0 : (idx / (zRuns.length - 1)) * (w - 70));
                const y = yForZ(q.zScore || 0);
                const next = zRuns[idx + 1];
                const nx = next ? 40 + ((idx + 1) / (zRuns.length - 1)) * (w - 70) : x;
                const ny = next ? yForZ(next.zScore || 0) : y;
                return (
                  <g key={q.id}>
                    {next && <line x1={x} y1={y} x2={nx} y2={ny} stroke="#2563eb" strokeWidth={1.5} />}
                    <circle cx={x} cy={y} r={4} fill={q.evaluationStatus === 'OUT_OF_CONTROL' ? '#e11d48' : q.evaluationStatus === 'WARNING' ? '#d97706' : '#10b981'} />
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      <div className={`${CARD_CLS} p-3 flex items-center gap-3`}>
        <label className="text-xs font-semibold">Reviewer Re-auth Password:</label>
        <input type="password" className={`${INPUT_CLS} max-w-xs`} value={reauthPwd} onChange={(e) => setReauthPwd(e.target.value)} />
      </div>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Run #</th><th className={TH_CLS}>Assay / Lot / Level</th><th className={TH_CLS}>Value / Z</th><th className={TH_CLS}>Westgard</th><th className={TH_CLS}>Approval</th><th className={TH_CLS}>Action</th></tr></thead>
          <tbody>
            {data.qcRuns.length === 0 ? <tr><td colSpan={6} className={`${TD_CLS} text-center text-slate-500 py-8`}>No QC runs logged yet.</td></tr> : [...data.qcRuns].reverse().map((q) => (
              <tr key={q.id}>
                <td className={`${TD_CLS} font-mono`}>{q.qcRunNumber}</td>
                <td className={TD_CLS}>{q.assayCode} · {q.qcLotNumber} ({q.qcLevel})</td>
                <td className={`${TD_CLS} font-mono`}>{q.measuredValue} {q.units} {q.zScore !== null ? `(z=${q.zScore})` : ''}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(q.evaluationStatus)}`}>{q.evaluationStatus}</span>{q.westgardFlags.length > 0 && <div className="text-[10px] text-rose-600 font-mono mt-0.5">{q.westgardFlags.join(', ')}</div>}{q.linkedDeviationRef && <div className="text-[10px] font-mono text-amber-700">SAP QM: {q.linkedDeviationRef}</div>}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(q.approvalStatus)}`}>{q.approvalStatus}</span></td>
                <td className={`${TD_CLS} space-x-1`}>
                  {q.approvalStatus === 'PENDING_REVIEW' && (
                    <>
                      <button type="button" disabled={!canApprove || q.evaluationStatus === 'OUT_OF_CONTROL'} onClick={() => approve(q.id, 'APPROVE')} className={BTN_SECONDARY_CLS}>Approve</button>
                      <button type="button" disabled={!canApprove} onClick={() => approve(q.id, 'REJECT')} className={BTN_SECONDARY_CLS}>Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== M. Analyzer Management ==================== */
const WORKFLOW_STAGES: VivaAnalyzerWorkflowStage[] = [
  'START_OF_DAY', 'REAGENT_LOADING', 'CALIBRATION_LOADING', 'QC_LOADING',
  'PATIENT_LOADING', 'SAMPLE_UNLOADING', 'END_OF_DAY', 'EVENT', 'TROUBLESHOOTING',
];

export const VivaAnalyzersPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canEdit, onRefresh, notify }) => {
  const [form, setForm] = useState({ equipmentId: '', equipmentName: '', manufacturer: 'Siemens Healthineers', model: 'Viva-ProE', serialNumber: '', assetNumber: '', location: '', softwareVersion: '', samplePositions: String(VIVA_MODEL_REFERENCE_SPEC.samplePositions), auxiliaryPositions: String(VIVA_MODEL_REFERENCE_SPEC.auxiliaryPositions), openChannels: String(VIVA_MODEL_REFERENCE_SPEC.openChannels) });
  const [logTarget, setLogTarget] = useState('');
  const [logStage, setLogStage] = useState<VivaAnalyzerWorkflowStage>('START_OF_DAY');
  const [logNote, setLogNote] = useState('');

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/analyzers', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Analyzer registered in DISCONNECTED (manual mode) status.', 'success');
      setForm({ ...form, equipmentId: '', equipmentName: '', serialNumber: '', assetNumber: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to register analyzer', 'error');
    }
  };

  const addLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logTarget) return;
    try {
      await vivaRequest(`/api/viva/analyzers/${logTarget}/workflow-log`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, stage: logStage, note: logNote, status: 'OK' }),
      });
      notify('Operational checklist event logged.', 'success');
      setLogNote('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Log failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 bg-slate-100 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-700 dark:text-slate-200">
        <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
        <div>
          <strong>No Live Physical Instrument Connected.</strong> {VIVA_MODEL_REFERENCE_SPEC.disclaimer}
        </div>
      </div>

      <form onSubmit={create} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Equipment ID *</label><input required className={INPUT_CLS} value={form.equipmentId} onChange={(e) => setForm({ ...form, equipmentId: e.target.value })} placeholder="e.g., VIVA-01" /></div>
        <div><label className={LABEL_CLS}>Equipment Name *</label><input required className={INPUT_CLS} value={form.equipmentName} onChange={(e) => setForm({ ...form, equipmentName: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Manufacturer *</label><input required className={INPUT_CLS} value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Model *</label><input required className={INPUT_CLS} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Serial Number</label><input className={INPUT_CLS} value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Sample Pos (Ref 50)</label><input type="number" className={INPUT_CLS} value={form.samplePositions} onChange={(e) => setForm({ ...form, samplePositions: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Aux / Open Ch (Ref 12 / 10)</label><div className="flex gap-1"><input type="number" className={INPUT_CLS} value={form.auxiliaryPositions} onChange={(e) => setForm({ ...form, auxiliaryPositions: e.target.value })} /><input type="number" className={INPUT_CLS} value={form.openChannels} onChange={(e) => setForm({ ...form, openChannels: e.target.value })} /></div></div>
        <div className="flex items-end"><button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} w-full justify-center`}><Cpu className="w-3.5 h-3.5" /> Register Analyzer</button></div>
      </form>

      {data.analyzers.length > 0 && (
        <form onSubmit={addLog} className={`${CARD_CLS} p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end`}>
          <div><label className={LABEL_CLS}>Analyzer</label><select required className={INPUT_CLS} value={logTarget} onChange={(e) => setLogTarget(e.target.value)}><option value="">Select analyzer...</option>{data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}</select></div>
          <div><label className={LABEL_CLS}>Workflow Stage</label><select className={INPUT_CLS} value={logStage} onChange={(e) => setLogStage(e.target.value as VivaAnalyzerWorkflowStage)}>{WORKFLOW_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}</select></div>
          <div><label className={LABEL_CLS}>Operational Note</label><input required className={INPUT_CLS} value={logNote} onChange={(e) => setLogNote(e.target.value)} placeholder="Checklist / troubleshooting note" /></div>
          <button type="submit" disabled={!canEdit} className={`${BTN_SECONDARY_CLS} justify-center`}>Log Workflow Event</button>
        </form>
      )}

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Equipment</th><th className={TH_CLS}>Model / Capacity</th><th className={TH_CLS}>Connectivity</th><th className={TH_CLS}>Calibration</th><th className={TH_CLS}>Recent Logs</th></tr></thead>
          <tbody>
            {data.analyzers.length === 0 ? <tr><td colSpan={5} className={`${TD_CLS} text-center text-slate-500 py-8`}>No analyzers registered yet.</td></tr> : data.analyzers.map((a) => (
              <tr key={a.id}>
                <td className={TD_CLS}><div className="font-mono font-semibold">{a.equipmentId}</div><div>{a.equipmentName}</div></td>
                <td className={TD_CLS}>{a.manufacturer} {a.model}<div className="text-[11px] text-slate-500">Pos: {a.samplePositions ?? '—'} · Aux: {a.auxiliaryPositions ?? '—'} · Open: {a.openChannels ?? '—'}</div></td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(a.connectivityStatus)}`}>{a.connectivityStatus}</span></td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(a.calibrationStatus)}`}>{a.calibrationStatus}</span></td>
                <td className={`${TD_CLS} text-[11px]`}>{a.workflowLogs[0] ? `${a.workflowLogs[0].stage}: ${a.workflowLogs[0].note}` : 'No workflow logs'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== N. Sample Processing Queue ==================== */
export const VivaQueuePanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canEdit, onRefresh, notify }) => {
  const [form, setForm] = useState({ testRequestPk: '', analyzerPk: '', reagentLotPk: '', calibrationPk: '', qcRunPk: '', positionSlot: '', dilutionFactor: '' });

  const enqueue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await vivaRequest<{ queueItem: { status: string; holdReason: string } }>('/api/viva/queue/enqueue', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify(res.queueItem.status === 'HOLD' ? `Placed on HOLD: ${res.queueItem.holdReason}` : 'Enqueued for processing.', res.queueItem.status === 'HOLD' ? 'error' : 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Enqueue failed', 'error');
    }
  };

  const transition = async (id: string, status: string) => {
    try {
      await vivaRequest(`/api/viva/queue/${id}/transition`, token, { method: 'POST', body: JSON.stringify({ orgId, status }) });
      notify(`Queue item moved to ${status}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Transition failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={enqueue} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Test Request *</label><select required className={INPUT_CLS} value={form.testRequestPk} onChange={(e) => setForm({ ...form, testRequestPk: e.target.value })}><option value="">Select request...</option>{data.testRequests.map((r) => <option key={r.id} value={r.id}>{r.requestNumber} ({r.sampleId} · {r.assayCode})</option>)}</select></div>
        <div><label className={LABEL_CLS}>Analyzer</label><select className={INPUT_CLS} value={form.analyzerPk} onChange={(e) => setForm({ ...form, analyzerPk: e.target.value })}><option value="">Optional...</option>{data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Reagent Lot</label><select className={INPUT_CLS} value={form.reagentLotPk} onChange={(e) => setForm({ ...form, reagentLotPk: e.target.value })}><option value="">Optional...</option>{data.reagentLots.map((l) => <option key={l.id} value={l.id}>{l.reagentCode}/{l.lotNumber} ({l.qaReleaseStatus})</option>)}</select></div>
        <div><label className={LABEL_CLS}>Calibration</label><select className={INPUT_CLS} value={form.calibrationPk} onChange={(e) => setForm({ ...form, calibrationPk: e.target.value })}><option value="">Optional...</option>{data.calibrations.map((c) => <option key={c.id} value={c.id}>{c.calibrationNumber} ({c.status})</option>)}</select></div>
        <div><label className={LABEL_CLS}>QC Run</label><select className={INPUT_CLS} value={form.qcRunPk} onChange={(e) => setForm({ ...form, qcRunPk: e.target.value })}><option value="">Optional...</option>{data.qcRuns.map((q) => <option key={q.id} value={q.id}>{q.qcRunNumber} ({q.evaluationStatus})</option>)}</select></div>
        <div><label className={LABEL_CLS}>Rack / Position Slot</label><input className={INPUT_CLS} value={form.positionSlot} onChange={(e) => setForm({ ...form, positionSlot: e.target.value })} placeholder="e.g., R1-P05" /></div>
        <div><label className={LABEL_CLS}>Dilution Factor</label><input type="number" step="any" className={INPUT_CLS} value={form.dilutionFactor} onChange={(e) => setForm({ ...form, dilutionFactor: e.target.value })} /></div>
        <div className="flex items-end"><button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} w-full justify-center`}><CheckCircle2 className="w-3.5 h-3.5" /> Check Gates &amp; Enqueue</button></div>
      </form>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Queue #</th><th className={TH_CLS}>Sample / Assay</th><th className={TH_CLS}>Pre-flight Gates</th><th className={TH_CLS}>Status / Attempt</th><th className={TH_CLS}>Actions</th></tr></thead>
          <tbody>
            {data.processingQueue.length === 0 ? <tr><td colSpan={5} className={`${TD_CLS} text-center text-slate-500 py-8`}>Processing queue is empty.</td></tr> : [...data.processingQueue].reverse().map((q) => (
              <tr key={q.id}>
                <td className={`${TD_CLS} font-mono`}>{q.queueNumber}</td>
                <td className={TD_CLS}><span className="font-mono font-semibold">{q.sampleId}</span> · {q.assayCode} <span className="text-[10px] text-slate-500">({q.priority})</span></td>
                <td className={`${TD_CLS} text-[10px] space-x-1`}>
                  <span className={`px-1.5 py-0.5 rounded border ${statusTone(q.reagentCheckStatus)}`}>R:{q.reagentCheckStatus}</span>
                  <span className={`px-1.5 py-0.5 rounded border ${statusTone(q.calibrationCheckStatus)}`}>C:{q.calibrationCheckStatus}</span>
                  <span className={`px-1.5 py-0.5 rounded border ${statusTone(q.qcCheckStatus)}`}>Q:{q.qcCheckStatus}</span>
                  {q.holdReason && <div className="text-amber-700 mt-1 flex items-center gap-1"><AlertTriangle className="w-3 h-3 shrink-0" />{q.holdReason}</div>}
                </td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(q.status)}`}>{q.status}</span> <span className="text-[10px] font-mono text-slate-400">#{q.attemptNumber}</span></td>
                <td className={`${TD_CLS} space-x-1`}>
                  <button type="button" disabled={!canEdit || q.status === 'HOLD'} onClick={() => transition(q.id, 'PROCESSING')} className={BTN_SECONDARY_CLS}>Start</button>
                  <button type="button" disabled={!canEdit} onClick={() => transition(q.id, 'REPROCESSING')} className={BTN_SECONDARY_CLS}>Repeat</button>
                  <button type="button" disabled={!canEdit} onClick={() => transition(q.id, 'COMPLETED')} className={BTN_SECONDARY_CLS}>Complete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
