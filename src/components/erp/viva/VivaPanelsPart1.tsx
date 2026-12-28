import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPlus,
  FlaskConical,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { QrCodeSvg } from '../QrCodeSvg';
import { VIVA_CATEGORY_LABELS } from '../../../config/vivaProeReference.config';
import type { VivaAssayCategory, VivaDashboardSummary, VivaSampleRegistration } from '../../../types/vivaProe';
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

/* ==================== A. Laboratory Executive Dashboard ==================== */
export const VivaDashboardPanel: React.FC<PanelProps> = ({ data, token, orgId, notify }) => {
  const [filters, setFilters] = useState({
    laboratory: '',
    department: '',
    dateFrom: '',
    dateTo: '',
    analyzerPk: '',
    category: '',
    status: '',
  });
  const [dash, setDash] = useState<VivaDashboardSummary>(data.dashboard);
  const [busy, setBusy] = useState(false);

  const activeDash = dash;
  const applyFilters = async () => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ orgId });
      Object.entries(filters).forEach(([k, v]) => {
        if (v) qs.set(k, v);
      });
      const res = await vivaRequest<{ dashboard: VivaDashboardSummary }>(
        `/api/viva/dashboard?${qs.toString()}`,
        token
      );
      setDash(res.dashboard);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load filtered KPIs', 'error');
    } finally {
      setBusy(false);
    }
  };

  const kpis: Array<{ label: string; value: string | number; alert?: boolean }> = [
    { label: 'Total Registered Samples', value: activeDash.totalRegisteredSamples },
    { label: 'Samples Received Today', value: activeDash.samplesReceivedToday },
    { label: 'Pending Test Requests', value: activeDash.pendingTestRequests },
    { label: 'Awaiting Processing', value: activeDash.samplesAwaitingProcessing },
    { label: 'Currently Processing', value: activeDash.samplesCurrentlyProcessing },
    { label: 'Completed Tests', value: activeDash.completedTests },
    { label: 'Pending QC Approval', value: activeDash.pendingQcApproval, alert: activeDash.pendingQcApproval > 0 },
    { label: 'Results Awaiting Review', value: activeDash.resultsAwaitingReview, alert: activeDash.resultsAwaitingReview > 0 },
    { label: 'Rejected Samples', value: activeDash.rejectedSamples, alert: activeDash.rejectedSamples > 0 },
    { label: 'Invalid Specimens (SVT)', value: activeDash.invalidSpecimens, alert: activeDash.invalidSpecimens > 0 },
    { label: 'Low Stock Reagents', value: activeDash.reagentLowStockCount, alert: activeDash.reagentLowStockCount > 0 },
    { label: 'Expiring Reagents (30d)', value: activeDash.expiringReagentsCount, alert: activeDash.expiringReagentsCount > 0 },
    { label: 'Calibration Due / Expired', value: activeDash.calibrationDueCount, alert: activeDash.calibrationDueCount > 0 },
    { label: 'Analyzers Ready (Manual)', value: `${activeDash.analyzersConfiguredReady} / ${activeDash.analyzersTotal}` },
    { label: 'Instrument Downtime', value: `${activeDash.totalDowntimeMinutes} min` },
    {
      label: 'Avg Turnaround Time',
      value: activeDash.avgTurnaroundMinutes !== null ? `${activeDash.avgTurnaroundMinutes} min` : 'No completed TAT yet',
    },
  ];

  const maxDaily = Math.max(1, ...activeDash.volumeDaily.map((d) => d.count));
  const maxMonthly = Math.max(1, ...activeDash.volumeMonthly.map((d) => d.count));

  return (
    <div className="space-y-4">
      <div className={`${CARD_CLS} p-4`}>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 items-end">
          <div>
            <label className={LABEL_CLS}>Laboratory</label>
            <input className={INPUT_CLS} value={filters.laboratory} onChange={(e) => setFilters({ ...filters, laboratory: e.target.value })} placeholder="All labs" />
          </div>
          <div>
            <label className={LABEL_CLS}>Department</label>
            <input className={INPUT_CLS} value={filters.department} onChange={(e) => setFilters({ ...filters, department: e.target.value })} placeholder="All depts" />
          </div>
          <div>
            <label className={LABEL_CLS}>From Date</label>
            <input type="date" className={INPUT_CLS} value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} />
          </div>
          <div>
            <label className={LABEL_CLS}>To Date</label>
            <input type="date" className={INPUT_CLS} value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} />
          </div>
          <div>
            <label className={LABEL_CLS}>Analyzer</label>
            <select className={INPUT_CLS} value={filters.analyzerPk} onChange={(e) => setFilters({ ...filters, analyzerPk: e.target.value })}>
              <option value="">All analyzers</option>
              {data.analyzers.map((a) => <option key={a.id} value={a.id}>{a.equipmentId}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Assay Category</label>
            <select className={INPUT_CLS} value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
              <option value="">All categories</option>
              {Object.entries(VIVA_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Result Status</label>
            <select className={INPUT_CLS} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
              <option value="">All statuses</option>
              {['PENDING', 'COMPLETED', 'FLAGGED', 'UNDER_REVIEW', 'APPROVED', 'RELEASED', 'REJECTED'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <button type="button" onClick={applyFilters} disabled={busy} className={`${BTN_PRIMARY_CLS} justify-center`}>
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Apply
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className={`${CARD_CLS} p-3.5`}>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className={`mt-1 text-lg font-bold tabular-nums ${kpi.alert ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`${CARD_CLS} p-4`}>
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">Daily Test Volume (Last 7 Days)</h3>
          <div className="flex items-end gap-2 h-28">
            {activeDash.volumeDaily.map((d) => (
              <div key={d.label} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                <span className="text-[10px] font-mono text-slate-500">{d.count}</span>
                <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-t h-20 flex items-end">
                  <div className="w-full bg-blue-600 rounded-t" style={{ height: `${(d.count / maxDaily) * 100}%` }} />
                </div>
                <span className="text-[9px] text-slate-400 truncate w-full text-center">{d.label.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className={`${CARD_CLS} p-4`}>
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">Weekly Test Volume (4 Weeks)</h3>
          <div className="flex items-end gap-3 h-28">
            {activeDash.volumeWeekly.map((w) => {
              const maxW = Math.max(1, ...activeDash.volumeWeekly.map((x) => x.count));
              return (
                <div key={w.label} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-[10px] font-mono text-slate-500">{w.count}</span>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-t h-20 flex items-end">
                    <div className="w-full bg-indigo-600 rounded-t" style={{ height: `${(w.count / maxW) * 100}%` }} />
                  </div>
                  <span className="text-[10px] text-slate-400">{w.label}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className={`${CARD_CLS} p-4`}>
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">Monthly Test Volume (6 Months)</h3>
          <div className="flex items-end gap-2 h-28">
            {activeDash.volumeMonthly.map((m) => (
              <div key={m.label} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                <span className="text-[10px] font-mono text-slate-500">{m.count}</span>
                <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-t h-20 flex items-end">
                  <div className="w-full bg-emerald-600 rounded-t" style={{ height: `${(m.count / maxMonthly) * 100}%` }} />
                </div>
                <span className="text-[9px] text-slate-400">{m.label.slice(2)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        All dashboard KPIs are computed directly from persisted tenant records in PostgreSQL. No demo or simulated laboratory counts are displayed.
      </p>
    </div>
  );
};

/* ==================== B. Patient / Sample Registration ==================== */
export const VivaSampleRegistrationPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, onRefresh, notify }) => {
  const [form, setForm] = useState({
    sampleId: '',
    barcode: '',
    subjectId: '',
    subjectName: '',
    isPseudonymous: false,
    dateOfBirth: '',
    gender: '',
    requestingDepartment: '',
    requestingPhysician: '',
    laboratory: data.config.defaultLaboratoryName,
    specimenType: 'Urine',
    collectionLocation: '',
    containerType: 'Tamper-Evident Cup',
    priority: 'ROUTINE',
    sampleCondition: 'Intact / Sealed',
    consentReference: '',
    specialInstructions: '',
    storageLocation: '',
    retentionUntil: '',
    assayIds: [] as string[],
  });
  const [labelSample, setLabelSample] = useState<VivaSampleRegistration | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleAssay = (id: string) => {
    setForm((prev) => ({
      ...prev,
      assayIds: prev.assayIds.includes(id) ? prev.assayIds.filter((x) => x !== id) : [...prev.assayIds, id],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await vivaRequest<{ sample: VivaSampleRegistration }>('/api/viva/samples', token, {
        method: 'POST',
        body: JSON.stringify({ ...form, orgId }),
      });
      notify(`Registered sample ${res.sample.sampleId} (${res.sample.barcode})`, 'success');
      setForm({ ...form, sampleId: '', barcode: '', subjectId: '', subjectName: '', consentReference: '', specialInstructions: '', assayIds: [] });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to register sample', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className={`${CARD_CLS} p-4 space-y-3`}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardPlus className="w-4 h-4 text-blue-700" /> Register Specimen / Patient Sample
          </h3>
          <span className="text-[11px] text-slate-500">Leave Sample ID / Barcode blank to auto-generate</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div><label className={LABEL_CLS}>Sample ID (optional)</label><input className={INPUT_CLS} value={form.sampleId} onChange={(e) => setForm({ ...form, sampleId: e.target.value })} placeholder="Auto-generated" /></div>
          <div><label className={LABEL_CLS}>Barcode (optional)</label><input className={INPUT_CLS} value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Auto-generated" /></div>
          <div><label className={LABEL_CLS}>Patient / Subject ID *</label><input required className={INPUT_CLS} value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Name / Pseudonym *</label><input required className={INPUT_CLS} value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Date of Birth</label><input type="date" className={INPUT_CLS} value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Gender</label><select className={INPUT_CLS} value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}><option value="">Unspecified</option><option>Male</option><option>Female</option><option>Other</option></select></div>
          <div><label className={LABEL_CLS}>Specimen Type *</label><select className={INPUT_CLS} value={form.specimenType} onChange={(e) => setForm({ ...form, specimenType: e.target.value })}><option>Urine</option><option>Serum</option><option>Plasma</option><option>Whole Blood</option><option>Oral Fluid</option><option>Other</option></select></div>
          <div><label className={LABEL_CLS}>Priority</label><select className={INPUT_CLS} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="ROUTINE">ROUTINE</option><option value="STAT">STAT</option></select></div>
          <div><label className={LABEL_CLS}>Requesting Department</label><input className={INPUT_CLS} value={form.requestingDepartment} onChange={(e) => setForm({ ...form, requestingDepartment: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Requesting Physician / Requester</label><input className={INPUT_CLS} value={form.requestingPhysician} onChange={(e) => setForm({ ...form, requestingPhysician: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Collection Location</label><input className={INPUT_CLS} value={form.collectionLocation} onChange={(e) => setForm({ ...form, collectionLocation: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Container Type</label><input className={INPUT_CLS} value={form.containerType} onChange={(e) => setForm({ ...form, containerType: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Consent / Auth Reference</label><input className={INPUT_CLS} value={form.consentReference} onChange={(e) => setForm({ ...form, consentReference: e.target.value })} /></div>
          <div><label className={LABEL_CLS}>Storage Location</label><input className={INPUT_CLS} value={form.storageLocation} onChange={(e) => setForm({ ...form, storageLocation: e.target.value })} placeholder="e.g., Freezer -20C Rack A" /></div>
          <div><label className={LABEL_CLS}>Retention Until</label><input type="date" className={INPUT_CLS} value={form.retentionUntil} onChange={(e) => setForm({ ...form, retentionUntil: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 mt-5">
            <input type="checkbox" checked={form.isPseudonymous} onChange={(e) => setForm({ ...form, isPseudonymous: e.target.checked })} /> Pseudonymous Subject ID
          </label>
        </div>

        {data.assays.length > 0 && (
          <div>
            <label className={LABEL_CLS}>Attach Initial Test Requests (optional)</label>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 border border-slate-200 dark:border-slate-800 rounded-lg">
              {data.assays.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleAssay(a.id)}
                  className={`px-2 py-1 text-[11px] rounded border ${form.assayIds.includes(a.id) ? 'bg-blue-700 text-white border-blue-700' : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'}`}
                >
                  {a.assayCode} · {a.assayName}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={!canAdd || busy} className={BTN_PRIMARY_CLS}>
            <Plus className="w-3.5 h-3.5" /> {busy ? 'Registering...' : 'Register Sample & Generate Barcode'}
          </button>
        </div>
      </form>

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950">
                <th className={TH_CLS}>Sample ID</th>
                <th className={TH_CLS}>Barcode</th>
                <th className={TH_CLS}>Subject</th>
                <th className={TH_CLS}>Specimen</th>
                <th className={TH_CLS}>Priority</th>
                <th className={TH_CLS}>Status</th>
                <th className={TH_CLS}>Label</th>
              </tr>
            </thead>
            <tbody>
              {data.samples.length === 0 ? (
                <tr><td colSpan={7} className={`${TD_CLS} text-center text-slate-500 py-8`}>No registered samples yet.</td></tr>
              ) : (
                [...data.samples].reverse().map((s) => (
                  <tr key={s.id}>
                    <td className={`${TD_CLS} font-mono font-semibold`}>{s.sampleId}</td>
                    <td className={`${TD_CLS} font-mono`}>{s.barcode}</td>
                    <td className={TD_CLS}>{s.subjectName} <span className="text-[11px] text-slate-400">({s.subjectId})</span></td>
                    <td className={TD_CLS}>{s.specimenType}</td>
                    <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${s.priority === 'STAT' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>{s.priority}</span></td>
                    <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(s.accessionStatus)}`}>{s.accessionStatus}</span></td>
                    <td className={TD_CLS}>
                      <button type="button" onClick={() => setLabelSample(s)} className={BTN_SECONDARY_CLS}>
                        <Printer className="w-3 h-3" /> Label
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {labelSample && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className={`${CARD_CLS} max-w-sm w-full p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">Specimen Barcode Label</h4>
              <button type="button" onClick={() => setLabelSample(null)} className="text-slate-500 hover:text-slate-900">✕</button>
            </div>
            <div className="border border-dashed border-slate-400 rounded-lg p-4 flex items-center gap-4 bg-white text-slate-900">
              <QrCodeSvg value={`${labelSample.barcode}|${labelSample.sampleId}|${labelSample.subjectId}`} size={84} />
              <div className="text-xs space-y-0.5 min-w-0">
                <div className="font-mono font-bold text-sm">{labelSample.sampleId}</div>
                <div className="font-mono text-[11px]">{labelSample.barcode}</div>
                <div className="truncate">{labelSample.subjectName}</div>
                <div>{labelSample.specimenType} · {labelSample.priority}</div>
                <div className="text-[10px] text-slate-500">{labelSample.collectionAt.slice(0, 16).replace('T', ' ')}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => window.print()} className={BTN_PRIMARY_CLS}><Printer className="w-3.5 h-3.5" /> Print</button>
              <button type="button" onClick={() => setLabelSample(null)} className={BTN_SECONDARY_CLS}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== C. Specimen Accessioning ==================== */
export const VivaAccessioningPanel: React.FC<PanelProps> = ({ data, token, orgId, canEdit, canApprove, onRefresh, notify }) => {
  const [scanQuery, setScanQuery] = useState('');
  const [note, setNote] = useState('');
  const [location, setLocation] = useState('');
  const [reauthPwd, setReauthPwd] = useState('');

  const filtered = useMemo(() => {
    const q = scanQuery.trim().toLowerCase();
    if (!q) return data.samples;
    return data.samples.filter(
      (s) => s.sampleId.toLowerCase().includes(q) || s.barcode.toLowerCase().includes(q) || s.subjectId.toLowerCase().includes(q)
    );
  }, [data.samples, scanQuery]);

  const act = async (sampleIdPk: string, action: string) => {
    try {
      await vivaRequest(`/api/viva/samples/${sampleIdPk}/accession`, token, {
        method: 'POST',
        body: JSON.stringify({ orgId, action, note, toLocation: location, reauthPassword: reauthPwd }),
      });
      notify(`Accessioning action ${action} recorded`, 'success');
      setNote('');
      setReauthPwd('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Accessioning failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${CARD_CLS} p-4 grid grid-cols-1 sm:grid-cols-4 gap-3`}>
        <div>
          <label className={LABEL_CLS}>Scan / Search Barcode or Sample ID</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input className={`${INPUT_CLS} pl-8`} value={scanQuery} onChange={(e) => setScanQuery(e.target.value)} placeholder="Scan barcode..." />
          </div>
        </div>
        <div><label className={LABEL_CLS}>Action Note / Rejection Reason</label><input className={INPUT_CLS} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Required for reject" /></div>
        <div><label className={LABEL_CLS}>Target Storage / Transfer Location</label><input className={INPUT_CLS} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g., Cold Room 2-8C" /></div>
        <div><label className={LABEL_CLS}>Re-auth Password (for Disposal Approval)</label><input type="password" className={INPUT_CLS} value={reauthPwd} onChange={(e) => setReauthPwd(e.target.value)} placeholder="Confirm password" /></div>
      </div>

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950">
                <th className={TH_CLS}>Sample / Barcode</th>
                <th className={TH_CLS}>Status & Custody</th>
                <th className={TH_CLS}>Storage / Disposal</th>
                <th className={TH_CLS}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={4} className={`${TD_CLS} text-center text-slate-500 py-8`}>No matching specimens.</td></tr>
              ) : filtered.map((s) => (
                <tr key={s.id}>
                  <td className={TD_CLS}><div className="font-mono font-semibold">{s.sampleId}</div><div className="text-[11px] font-mono text-slate-500">{s.barcode}</div></td>
                  <td className={TD_CLS}>
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(s.accessionStatus)}`}>{s.accessionStatus}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">{s.chainOfCustodyStatus}</div>
                  </td>
                  <td className={TD_CLS}>
                    <div>{s.storageLocation || 'Unassigned'}</div>
                    <span className={`px-1.5 py-0.5 text-[10px] rounded border ${statusTone(s.disposalStatus)}`}>{s.disposalStatus}</span>
                  </td>
                  <td className={`${TD_CLS} space-x-1 space-y-1`}>
                    <button type="button" disabled={!canEdit} onClick={() => act(s.id, 'ACCEPT')} className={BTN_SECONDARY_CLS}><CheckCircle2 className="w-3 h-3 text-emerald-600" /> Accept</button>
                    <button type="button" disabled={!canEdit} onClick={() => act(s.id, 'REJECT')} className={BTN_SECONDARY_CLS}><XCircle className="w-3 h-3 text-rose-600" /> Reject</button>
                    <button type="button" disabled={!canEdit} onClick={() => act(s.id, 'RECOLLECT')} className={BTN_SECONDARY_CLS}>Recollect</button>
                    <button type="button" disabled={!canEdit} onClick={() => act(s.id, 'ALIQUOT')} className={BTN_SECONDARY_CLS}>Aliquot</button>
                    <button type="button" disabled={!canEdit} onClick={() => act(s.id, 'TRANSFER')} className={BTN_SECONDARY_CLS}>Transfer</button>
                    <button type="button" disabled={!canApprove} onClick={() => act(s.id, 'DISPOSAL_APPROVED')} className={BTN_SECONDARY_CLS}>Approve Disposal</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={`${CARD_CLS} p-4`}>
        <h4 className="text-xs font-bold mb-2">Recent Chain-of-Custody Events</h4>
        <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
          {data.trackingEvents.length === 0 ? <p className="text-slate-500">No tracking events logged.</p> : [...data.trackingEvents].reverse().slice(0, 25).map((ev) => (
            <div key={ev.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-1">
              <span><strong className="font-mono">{ev.sampleId}</strong> · {ev.eventType} {ev.aliquotCode ? `(${ev.aliquotCode})` : ''} — {ev.conditionNote || ev.toLocation}</span>
              <span className="text-[11px] text-slate-400">{ev.custodyActorName} · {ev.eventAt.slice(0, 16).replace('T', ' ')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ==================== D. Test Request Management ==================== */
export const VivaTestRequestsPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, onRefresh, notify }) => {
  const [form, setForm] = useState({ samplePk: '', assayPk: '', priority: 'ROUTINE', notes: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/test-requests', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Test request added', 'success');
      setForm({ samplePk: '', assayPk: '', priority: 'ROUTINE', notes: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add request', 'error');
    }
  };
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className={`${CARD_CLS} p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end`}>
        <div><label className={LABEL_CLS}>Sample *</label><select required className={INPUT_CLS} value={form.samplePk} onChange={(e) => setForm({ ...form, samplePk: e.target.value })}><option value="">Select sample...</option>{data.samples.map((s) => <option key={s.id} value={s.id}>{s.sampleId} ({s.specimenType})</option>)}</select></div>
        <div><label className={LABEL_CLS}>Assay *</label><select required className={INPUT_CLS} value={form.assayPk} onChange={(e) => setForm({ ...form, assayPk: e.target.value })}><option value="">Select assay...</option>{data.assays.map((a) => <option key={a.id} value={a.id}>{a.assayCode} — {a.assayName}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Priority</label><select className={INPUT_CLS} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="ROUTINE">ROUTINE</option><option value="STAT">STAT</option></select></div>
        <div><label className={LABEL_CLS}>Notes</label><input className={INPUT_CLS} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        <button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} justify-center`}><Plus className="w-3.5 h-3.5" /> Add Request</button>
      </form>
      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Request #</th><th className={TH_CLS}>Sample</th><th className={TH_CLS}>Assay</th><th className={TH_CLS}>Category</th><th className={TH_CLS}>Priority</th><th className={TH_CLS}>Status</th></tr></thead>
          <tbody>
            {data.testRequests.length === 0 ? <tr><td colSpan={6} className={`${TD_CLS} text-center text-slate-500 py-8`}>No test requests created yet.</td></tr> : [...data.testRequests].reverse().map((r) => (
              <tr key={r.id}><td className={`${TD_CLS} font-mono`}>{r.requestNumber}</td><td className={`${TD_CLS} font-mono`}>{r.sampleId}</td><td className={TD_CLS}>{r.assayCode} — {r.assayName}</td><td className={TD_CLS}>{VIVA_CATEGORY_LABELS[r.category]}</td><td className={TD_CLS}>{r.priority}</td><td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(r.status)}`}>{r.status}</span></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== E. Assay Master Management ==================== */
export const VivaAssayMasterPanel: React.FC<PanelProps> = ({ data, token, orgId, canAdd, canEdit, onRefresh, notify }) => {
  const [form, setForm] = useState({
    assayCode: '',
    assayName: '',
    category: 'DOA_TOXICOLOGY' as VivaAssayCategory,
    testingPurpose: 'SCREENING',
    manufacturer: '',
    approvedReagentCode: '',
    specimenType: 'Urine',
    methodology: '',
    units: '',
    cutoffValue: '',
    cutoffOperator: '>=',
    qcMean: '',
    qcSd: '',
    edmsSopRef: '',
  });
  const [catFilter, setCatFilter] = useState('');

  const loadTemplates = async () => {
    try {
      const res = await vivaRequest<{ createdCount: number }>('/api/viva/assays/seed-reference-templates', token, {
        method: 'POST',
        body: JSON.stringify({ orgId }),
      });
      notify(`Loaded ${res.createdCount} unvalidated reference assay name templates (no cut-offs invented).`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load reference templates', 'error');
    }
  };

  const createAssay = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await vivaRequest('/api/viva/assays', token, { method: 'POST', body: JSON.stringify({ ...form, orgId }) });
      notify('Assay master record created (validation required before activation).', 'success');
      setForm({ ...form, assayCode: '', assayName: '', cutoffValue: '', qcMean: '', qcSd: '' });
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create assay', 'error');
    }
  };

  const validateAssay = async (id: string) => {
    try {
      await vivaRequest(`/api/viva/assays/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ orgId, validationStatus: 'VALIDATED', availabilityStatus: 'ACTIVE', reason: 'Marked validated & active by authorized administrator.' }),
      });
      notify('Assay validated and activated.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Activation failed', 'error');
    }
  };

  const shown = catFilter ? data.assays.filter((a) => a.category === catFilter) : data.assays;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-3 text-xs text-amber-900 dark:text-amber-200">
        <span className="flex items-center gap-2"><ShieldAlert className="w-4 h-4 shrink-0" /> Reference assay templates carry <strong>no invented cut-offs, clinical ranges, or manufacturer specs</strong>. Configure and validate before running tests.</span>
        <button type="button" disabled={!canAdd} onClick={loadTemplates} className={BTN_SECONDARY_CLS}>
          <Layers className="w-3.5 h-3.5" /> Load Reference Name Templates
        </button>
      </div>

      <form onSubmit={createAssay} className={`${CARD_CLS} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3`}>
        <div><label className={LABEL_CLS}>Assay Code *</label><input required className={INPUT_CLS} value={form.assayCode} onChange={(e) => setForm({ ...form, assayCode: e.target.value })} placeholder="e.g., TDM-VAN" /></div>
        <div><label className={LABEL_CLS}>Assay Name *</label><input required className={INPUT_CLS} value={form.assayName} onChange={(e) => setForm({ ...form, assayName: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Category</label><select className={INPUT_CLS} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as VivaAssayCategory })}>{Object.entries(VIVA_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className={LABEL_CLS}>Testing Purpose</label><select className={INPUT_CLS} value={form.testingPurpose} onChange={(e) => setForm({ ...form, testingPurpose: e.target.value })}><option>SCREENING</option><option>CONFIRMATORY</option><option>QUANTITATIVE</option><option>VALIDITY</option></select></div>
        <div><label className={LABEL_CLS}>Manufacturer</label><input className={INPUT_CLS} value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Approved Reagent Code</label><input className={INPUT_CLS} value={form.approvedReagentCode} onChange={(e) => setForm({ ...form, approvedReagentCode: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Units</label><input className={INPUT_CLS} value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} placeholder="e.g., ng/mL" /></div>
        <div><label className={LABEL_CLS}>Cut-off (optional, approved)</label><input type="number" step="any" className={INPUT_CLS} value={form.cutoffValue} onChange={(e) => setForm({ ...form, cutoffValue: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Validated QC Mean</label><input type="number" step="any" className={INPUT_CLS} value={form.qcMean} onChange={(e) => setForm({ ...form, qcMean: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>Validated QC SD</label><input type="number" step="any" className={INPUT_CLS} value={form.qcSd} onChange={(e) => setForm({ ...form, qcSd: e.target.value })} /></div>
        <div><label className={LABEL_CLS}>EDMS SOP Reference</label><input className={INPUT_CLS} value={form.edmsSopRef} onChange={(e) => setForm({ ...form, edmsSopRef: e.target.value })} /></div>
        <div className="flex items-end"><button type="submit" disabled={!canAdd} className={`${BTN_PRIMARY_CLS} w-full justify-center`}><Plus className="w-3.5 h-3.5" /> Add Assay</button></div>
      </form>

      <div className="flex gap-2 items-center">
        <select className={`${INPUT_CLS} max-w-xs`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="">All Categories ({data.assays.length})</option>
          {Object.entries(VIVA_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className={`${CARD_CLS} overflow-x-auto`}>
        <table className="w-full">
          <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Code / Name</th><th className={TH_CLS}>Category</th><th className={TH_CLS}>Purpose</th><th className={TH_CLS}>Cut-off / Units</th><th className={TH_CLS}>Validation</th><th className={TH_CLS}>Rev</th><th className={TH_CLS}>Action</th></tr></thead>
          <tbody>
            {shown.length === 0 ? <tr><td colSpan={7} className={`${TD_CLS} text-center text-slate-500 py-8`}>No assays configured yet.</td></tr> : shown.map((a) => (
              <tr key={a.id}>
                <td className={TD_CLS}><div className="font-mono font-semibold">{a.assayCode}</div><div>{a.assayName}</div></td>
                <td className={TD_CLS}>{VIVA_CATEGORY_LABELS[a.category]}</td>
                <td className={TD_CLS}>{a.testingPurpose}</td>
                <td className={`${TD_CLS} font-mono`}>{a.cutoffValue !== null ? `${a.cutoffOperator} ${a.cutoffValue} ${a.units}` : 'Not configured'}</td>
                <td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(a.validationStatus)}`}>{a.validationStatus}</span></td>
                <td className={`${TD_CLS} font-mono`}>v{a.revision}</td>
                <td className={TD_CLS}>
                  {a.validationStatus !== 'VALIDATED' && (
                    <button type="button" disabled={!canEdit} onClick={() => validateAssay(a.id)} className={BTN_SECONDARY_CLS}>Mark Validated</button>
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

/* ==================== F–I. Domain Category Operational Views ==================== */
export const VivaCategoryWorkspacePanel: React.FC<PanelProps & { categories: VivaAssayCategory[]; title: string; subtitle: string }> = ({
  data,
  categories,
  title,
  subtitle,
}) => {
  const catSet = new Set(categories);
  const assays = data.assays.filter((a) => catSet.has(a.category));
  const requests = data.testRequests.filter((r) => catSet.has(r.category));
  const results = data.testResults.filter((r) => catSet.has(r.category));

  return (
    <div className="space-y-4">
      <div className={`${CARD_CLS} p-4 flex flex-wrap items-center justify-between gap-2`}>
        <div>
          <h3 className="text-sm font-bold flex items-center gap-2"><FlaskConical className="w-4 h-4 text-blue-700" /> {title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <div className="flex gap-3 text-xs font-mono">
          <span>Assays: <strong>{assays.length}</strong></span>
          <span>Requests: <strong>{requests.length}</strong></span>
          <span>Results: <strong>{results.length}</strong></span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${CARD_CLS} overflow-x-auto`}>
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Configured Assays</div>
          <table className="w-full">
            <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Code</th><th className={TH_CLS}>Name</th><th className={TH_CLS}>Specimen</th><th className={TH_CLS}>Status</th></tr></thead>
            <tbody>
              {assays.length === 0 ? <tr><td colSpan={4} className={`${TD_CLS} text-slate-500 text-center py-6`}>No assays in this category yet. Configure them in Assay Master (E).</td></tr> : assays.map((a) => (
                <tr key={a.id}><td className={`${TD_CLS} font-mono`}>{a.assayCode}</td><td className={TD_CLS}>{a.assayName}</td><td className={TD_CLS}>{a.specimenType}</td><td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(a.validationStatus)}`}>{a.validationStatus}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={`${CARD_CLS} overflow-x-auto`}>
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Active Results</div>
          <table className="w-full">
            <thead><tr className="bg-slate-50 dark:bg-slate-950"><th className={TH_CLS}>Sample</th><th className={TH_CLS}>Assay</th><th className={TH_CLS}>Result</th><th className={TH_CLS}>Status</th></tr></thead>
            <tbody>
              {results.length === 0 ? <tr><td colSpan={4} className={`${TD_CLS} text-slate-500 text-center py-6`}>No results recorded in this category.</td></tr> : results.map((r) => (
                <tr key={r.id}><td className={`${TD_CLS} font-mono`}>{r.sampleId}</td><td className={TD_CLS}>{r.assayCode}</td><td className={`${TD_CLS} font-mono`}>{r.resultValue} {r.units}</td><td className={TD_CLS}><span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusTone(r.status)}`}>{r.status}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
