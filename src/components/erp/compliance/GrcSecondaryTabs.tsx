import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TestTube2,
} from 'lucide-react';
import {
  DATA_CATEGORY_OPTIONS,
  formatStatusLabel,
  grcFetch,
  safeExternalHref,
  type ComplianceAuditFinding,
  type ComplianceAuditPlan,
  type ComplianceTestEvidence,
  type ComplianceValidationRecord,
  type DataCategoryKey,
  type OtScadaSecurityAsset,
  type PrivacyBreachRecord,
  type PrivacyDataAsset,
  type PrivacySubjectRequest,
  type RegulatoryChangeRecord,
  type ThirdPartyComplianceRecord,
} from './grcApi';

interface CommonTabProps {
  orgId: string;
  token: string | null;
  canManage: boolean;
  canApprove: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onReloadOverview: () => void;
}

const CARD_CLS = 'erp-card p-4 sm:p-5';
const INPUT_CLS = 'erp-input';
const BTN_PRIMARY = 'erp-btn-primary';
const BTN_SECONDARY = 'erp-btn-secondary';

/* -------------------- 1. CSV / CSA Validation -------------------- */
export const GrcValidationTab: React.FC<
  CommonTabProps & { records: ComplianceValidationRecord[]; requiresGxp: boolean; onReload: () => void }
> = ({ orgId, token, canManage, canApprove, records, requiresGxp, onNotify, onReload, onReloadOverview }) => {
  const [title, setTitle] = useState('');
  const [artifactRef, setArtifactRef] = useState('');
  const [stage, setStage] = useState<ComplianceValidationRecord['stage']>('URS');
  const [gampCategory, setGampCategory] = useState<ComplianceValidationRecord['gampCategory']>('CAT_4');
  const [moduleKey, setModuleKey] = useState('qm');
  const [softwareVersion, setSoftwareVersion] = useState('1.0');
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !artifactRef.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/validation', {
        method: 'POST',
        token,
        body: { orgId, title, artifactRef, stage, gampCategory, moduleKey, softwareVersion, summary },
      });
      setTitle('');
      setArtifactRef('');
      setSummary('');
      onNotify(`Validation artifact ${artifactRef} saved as DRAFT.`, 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create artifact.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (rec: ComplianceValidationRecord) => {
    setBusy(true);
    try {
      await grcFetch(`/api/grc/validation/${encodeURIComponent(rec.id)}/approve`, {
        method: 'POST',
        token,
        body: { orgId, reason: `Formal QA approval for ${rec.stage} (${rec.artifactRef})` },
      });
      onNotify(`${rec.artifactRef} approved with electronic signature proof.`, 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval blocked.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
        <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">
            {requiresGxp ? 'GxP Validation Required:' : 'Optional Software Assurance (CSA):'}
          </span>{' '}
          Track lifecycle records from URS, FS, DS, Risk Assessment, Config Spec, RTM, IQ/OQ/PQ, Deviations,
          and Validation Summary Report (VSR). Independent QA Maker-Checker e-signature approval is enforced.
        </div>
      </div>

      {canManage && (
        <form onSubmit={handleCreate} className={`${CARD_CLS} space-y-3`}>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Create Validation Artifact (URS → RTM → IQ/OQ/PQ → VSR)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <input className={INPUT_CLS} placeholder="Ref (e.g. VSR-2025-01)" value={artifactRef} onChange={(e) => setArtifactRef(e.target.value)} required />
            <input className={`${INPUT_CLS} md:col-span-2`} placeholder="Artifact title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <select className={INPUT_CLS} value={stage} onChange={(e) => setStage(e.target.value as ComplianceValidationRecord['stage'])}>
              {['URS', 'FS', 'DS', 'RISK_ASSESSMENT', 'CONFIG_SPEC', 'RTM', 'IQ', 'OQ', 'PQ', 'TEST_PROTOCOL', 'DEVIATION', 'VSR', 'PERIODIC_REVIEW', 'REVALIDATION'].map((s) => (
                <option key={s} value={s}>{formatStatusLabel(s)}</option>
              ))}
            </select>
            <select className={INPUT_CLS} value={gampCategory} onChange={(e) => setGampCategory(e.target.value as ComplianceValidationRecord['gampCategory'])}>
              <option value="CAT_1">GAMP Cat 1</option>
              <option value="CAT_3">GAMP Cat 3</option>
              <option value="CAT_4">GAMP Cat 4</option>
              <option value="CAT_5">GAMP Cat 5</option>
              <option value="NON_GXP_ASSURANCE">Non-GxP CSA</option>
            </select>
            <input className={INPUT_CLS} placeholder="Version (1.0)" value={softwareVersion} onChange={(e) => setSoftwareVersion(e.target.value)} />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input className={`${INPUT_CLS} w-36`} placeholder="Module (qm, mm)" value={moduleKey} onChange={(e) => setModuleKey(e.target.value)} />
            <input className={`${INPUT_CLS} flex-1`} placeholder="Scope / summary / acceptance criteria" value={summary} onChange={(e) => setSummary(e.target.value)} />
            <button type="submit" disabled={busy} className={BTN_PRIMARY}>
              <Plus className="w-3.5 h-3.5" /> Add Artifact
            </button>
          </div>
        </form>
      )}

      <div className={CARD_CLS}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Validation Lifecycle Register ({records.length})
          </h3>
          <button type="button" onClick={onReload} className={BTN_SECONDARY}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        {records.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No CSV/CSA validation artifacts recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Ref</th>
                  <th className="py-2 pr-3 font-medium">Stage / Category</th>
                  <th className="py-2 pr-3 font-medium">Title</th>
                  <th className="py-2 pr-3 font-medium">Author</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {records.map((rec) => (
                  <tr key={rec.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] font-medium">{rec.artifactRef}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className="font-medium">{rec.stage}</span>
                      <span className="text-slate-400 ml-1.5">({rec.gampCategory})</span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{rec.title}</div>
                      {rec.summary && <div className="text-[11px] text-slate-500 line-clamp-1">{rec.summary}</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{rec.createdByName}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          rec.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        {rec.status}
                      </span>
                      {rec.signatureId && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">eSign: {rec.signatureId.slice(0, 14)}</div>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {canApprove && rec.status !== 'APPROVED' ? (
                        <button type="button" disabled={busy} onClick={() => handleApprove(rec)} className={BTN_PRIMARY}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve (eSign)
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{rec.approvedByName || '—'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------- 2. Data Privacy & Governance -------------------- */
export const GrcPrivacyTab: React.FC<
  CommonTabProps & {
    assets: PrivacyDataAsset[];
    requests: PrivacySubjectRequest[];
    breaches: PrivacyBreachRecord[];
    onReload: () => void;
  }
> = ({ orgId, token, canManage, assets, requests, breaches, onNotify, onReload, onReloadOverview }) => {
  const [assetName, setAssetName] = useState('');
  const [dataCategory, setDataCategory] = useState<DataCategoryKey>('EMPLOYEE_PII');
  const [lawfulBasis, setLawfulBasis] = useState('Contract / Statutory Obligation');
  const [retentionDays, setRetentionDays] = useState('2920');
  const [crossBorder, setCrossBorder] = useState(false);

  const [dsrType, setDsrType] = useState<PrivacySubjectRequest['requestType']>('ACCESS');
  const [dsrFramework, setDsrFramework] = useState<PrivacySubjectRequest['framework']>('DPDP_2023');
  const [dsrSubject, setDsrSubject] = useState('');
  const [dsrSummary, setDsrSummary] = useState('');

  const [breachTitle, setBreachTitle] = useState('');
  const [breachSeverity, setBreachSeverity] = useState<PrivacyBreachRecord['severity']>('HIGH');
  const [affectedCount, setAffectedCount] = useState('0');
  const [busy, setBusy] = useState(false);

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/privacy/assets', {
        method: 'POST',
        token,
        body: {
          orgId,
          assetName,
          dataCategory,
          lawfulBasis,
          retentionDays: Number(retentionDays) || 2920,
          crossBorderTransfer: crossBorder,
        },
      });
      setAssetName('');
      onNotify('Personal data asset added to inventory.', 'success');
      onReload();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save data asset.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const addDsr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dsrSubject.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/privacy/requests', {
        method: 'POST',
        token,
        body: { orgId, requestType: dsrType, framework: dsrFramework, subjectRef: dsrSubject, summary: dsrSummary },
      });
      setDsrSubject('');
      setDsrSummary('');
      onNotify('Data Subject Request logged.', 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to log DSR.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const addBreach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!breachTitle.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/privacy/breaches', {
        method: 'POST',
        token,
        body: {
          orgId,
          title: breachTitle,
          severity: breachSeverity,
          estimatedIndividualsAffected: Number(affectedCount) || 0,
          regulatorNotificationRequired: breachSeverity === 'CRITICAL' || breachSeverity === 'HIGH',
        },
      });
      setBreachTitle('');
      onNotify('Privacy breach incident logged for investigation.', 'info');
      onReload();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to log breach.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Data Asset Inventory */}
        <div className={`${CARD_CLS} space-y-3`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-blue-600" /> Personal Data Inventory ({assets.length})
          </h3>
          {canManage && (
            <form onSubmit={addAsset} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input className={INPUT_CLS} placeholder="Asset / table name" value={assetName} onChange={(e) => setAssetName(e.target.value)} required />
                <select className={INPUT_CLS} value={dataCategory} onChange={(e) => setDataCategory(e.target.value as DataCategoryKey)}>
                  {DATA_CATEGORY_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
                <input className={INPUT_CLS} placeholder="Lawful basis" value={lawfulBasis} onChange={(e) => setLawfulBasis(e.target.value)} />
                <input className={INPUT_CLS} type="number" min={1} placeholder="Retention days" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={crossBorder} onChange={(e) => setCrossBorder(e.target.checked)} />
                  Cross-border transfer
                </label>
                <button type="submit" disabled={busy} className={BTN_PRIMARY}><Plus className="w-3.5 h-3.5" /> Add Asset</button>
              </div>
            </form>
          )}
          {assets.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">No privacy data assets catalogued yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-60 overflow-y-auto">
              {assets.map((a) => (
                <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{a.assetName}</div>
                    <div className="text-[11px] text-slate-500">{formatStatusLabel(a.dataCategory)} · {a.lawfulBasis} · {a.retentionDays}d</div>
                  </div>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    {a.crossBorderTransfer ? 'Cross-Border' : 'Domestic'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* DSR Tracker */}
        <div className={`${CARD_CLS} space-y-3`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Data Subject Requests — DPDP / GDPR / UK GDPR / CCPA ({requests.length})
          </h3>
          <form onSubmit={addDsr} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select className={INPUT_CLS} value={dsrFramework} onChange={(e) => setDsrFramework(e.target.value as PrivacySubjectRequest['framework'])}>
                <option value="DPDP_2023">DPDP Act 2023</option>
                <option value="GDPR">EU GDPR</option>
                <option value="UK_GDPR">UK GDPR</option>
                <option value="CCPA_CPRA">CCPA / CPRA</option>
                <option value="OTHER">Other</option>
              </select>
              <select className={INPUT_CLS} value={dsrType} onChange={(e) => setDsrType(e.target.value as PrivacySubjectRequest['requestType'])}>
                {['ACCESS', 'CORRECTION', 'ERASURE', 'PORTABILITY', 'CONSENT_WITHDRAWAL', 'GRIEVANCE'].map((t) => (
                  <option key={t} value={t}>{formatStatusLabel(t)}</option>
                ))}
              </select>
              <input className={INPUT_CLS} placeholder="Subject Ref / Ticket" value={dsrSubject} onChange={(e) => setDsrSubject(e.target.value)} required />
            </div>
            <div className="flex gap-2">
              <input className={`${INPUT_CLS} flex-1`} placeholder="Request summary" value={dsrSummary} onChange={(e) => setDsrSummary(e.target.value)} />
              <button type="submit" disabled={busy} className={BTN_PRIMARY}><Plus className="w-3.5 h-3.5" /> Log DSR</button>
            </div>
          </form>
          {requests.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">No open Data Subject Requests.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-60 overflow-y-auto">
              {requests.map((r) => (
                <li key={r.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{r.framework} · {formatStatusLabel(r.requestType)} ({r.subjectRef})</div>
                    <div className="text-[11px] text-slate-500">{r.summary || '—'} · Due {r.dueDate}</div>
                  </div>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300">{r.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Breach Log */}
      <div className={`${CARD_CLS} space-y-3`}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-rose-600" /> Personal Data Breach Incident Log ({breaches.length})
        </h3>
        <form onSubmit={addBreach} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input className={`${INPUT_CLS} sm:col-span-2`} placeholder="Incident title / description" value={breachTitle} onChange={(e) => setBreachTitle(e.target.value)} required />
          <div className="flex gap-2">
            <select className={INPUT_CLS} value={breachSeverity} onChange={(e) => setBreachSeverity(e.target.value as PrivacyBreachRecord['severity'])}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
            <input className={`${INPUT_CLS} w-24`} type="number" min={0} placeholder="Affected" value={affectedCount} onChange={(e) => setAffectedCount(e.target.value)} />
          </div>
          <button type="submit" disabled={busy} className={BTN_SECONDARY}>Report Incident</button>
        </form>
        {breaches.length === 0 ? (
          <p className="text-xs text-slate-500">No privacy breaches recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 pr-3">Ref</th>
                  <th className="py-1.5 pr-3">Incident</th>
                  <th className="py-1.5 pr-3">Severity</th>
                  <th className="py-1.5 pr-3">Affected</th>
                  <th className="py-1.5">Regulator Notice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {breaches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 pr-3 font-mono text-[11px]">{b.incidentRef}</td>
                    <td className="py-2 pr-3 font-medium">{b.title}</td>
                    <td className="py-2 pr-3">{b.severity}</td>
                    <td className="py-2 pr-3">{b.estimatedIndividualsAffected}</td>
                    <td className="py-2">{b.regulatorNotificationRequired ? 'Assessment Required' : 'Internal Log'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------- 3. Audits & CAPA -------------------- */
export const GrcAuditsTab: React.FC<
  CommonTabProps & { plans: ComplianceAuditPlan[]; findings: ComplianceAuditFinding[]; onReload: () => void }
> = ({ orgId, token, canManage, canApprove, plans, findings, onNotify, onReload, onReloadOverview }) => {
  const [planTitle, setPlanTitle] = useState('');
  const [auditType, setAuditType] = useState<ComplianceAuditPlan['auditType']>('INTERNAL');
  const [findingTitle, setFindingTitle] = useState('');
  const [findingReg, setFindingReg] = useState('ISO_IEC_27001');
  const [severity, setSeverity] = useState<ComplianceAuditFinding['severity']>('MAJOR');
  const [closingId, setClosingId] = useState<string | null>(null);
  const [effectiveness, setEffectiveness] = useState('');
  const [busy, setBusy] = useState(false);

  const createPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/audits', { method: 'POST', token, body: { orgId, title: planTitle, auditType } });
      setPlanTitle('');
      onNotify('Audit plan scheduled.', 'success');
      onReload();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create audit plan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const createFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!findingTitle.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/audits/findings', {
        method: 'POST',
        token,
        body: { orgId, title: findingTitle, regulationId: findingReg, severity, auditId: plans[0]?.id || 'GENERAL' },
      });
      setFindingTitle('');
      onNotify('Audit finding & CAPA item recorded.', 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create finding.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const closeFinding = async (f: ComplianceAuditFinding) => {
    if (!effectiveness.trim()) {
      onNotify('Document CAPA effectiveness verification before closing.', 'error');
      return;
    }
    setBusy(true);
    try {
      await grcFetch(`/api/grc/audits/findings/${encodeURIComponent(f.id)}/close`, {
        method: 'POST',
        token,
        body: { orgId, effectivenessCheck: effectiveness },
      });
      setClosingId(null);
      setEffectiveness('');
      onNotify(`Finding ${f.findingRef} closed with e-signature proof.`, 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Closure rejected.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${CARD_CLS} space-y-3`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-blue-600" /> Audit Schedule ({plans.length})
          </h3>
          {canManage && (
            <form onSubmit={createPlan} className="flex flex-col sm:flex-row gap-2">
              <input className={`${INPUT_CLS} flex-1`} placeholder="Audit title" value={planTitle} onChange={(e) => setPlanTitle(e.target.value)} required />
              <select className={`${INPUT_CLS} sm:w-32`} value={auditType} onChange={(e) => setAuditType(e.target.value as ComplianceAuditPlan['auditType'])}>
                {['INTERNAL', 'REGULATORY', 'SUPPLIER', 'ISMS', 'GXP'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <button type="submit" disabled={busy} className={BTN_PRIMARY}>Schedule</button>
            </form>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {plans.length === 0 ? <li className="py-3 text-slate-500">No audits planned yet.</li> : plans.map((p) => (
              <li key={p.id} className="py-2 flex justify-between gap-2">
                <div><span className="font-mono text-[11px] mr-1.5">{p.auditRef}</span><span className="font-medium">{p.title}</span></div>
                <span className="text-slate-500">{p.auditType} · {p.scheduledDate}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className={`${CARD_CLS} space-y-3`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Log Audit Finding / CAPA</h3>
          {canManage && (
            <form onSubmit={createFinding} className="space-y-2">
              <input className={INPUT_CLS} placeholder="Finding title / gap observed" value={findingTitle} onChange={(e) => setFindingTitle(e.target.value)} required />
              <div className="flex gap-2">
                <input className={`${INPUT_CLS} flex-1`} placeholder="Regulation ID (e.g. ISO_IEC_27001)" value={findingReg} onChange={(e) => setFindingReg(e.target.value)} />
                <select className={`${INPUT_CLS} w-32`} value={severity} onChange={(e) => setSeverity(e.target.value as ComplianceAuditFinding['severity'])}>
                  <option value="CRITICAL">Critical</option>
                  <option value="MAJOR">Major</option>
                  <option value="MINOR">Minor</option>
                  <option value="OBSERVATION">Observation</option>
                </select>
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>Log</button>
              </div>
            </form>
          )}
        </div>
      </div>

      <div className={CARD_CLS}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Findings & CAPA Closure Register ({findings.length})
        </h3>
        {findings.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No audit findings logged.</p>
        ) : (
          <div className="space-y-2.5">
            {findings.map((f) => (
              <div key={f.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold">{f.findingRef}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                      f.severity === 'CRITICAL'
                        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                        : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                    }`}>{f.severity}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{f.title}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{f.regulationId}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                      f.status === 'CLOSED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}>{f.status}</span>
                  </div>
                </div>
                {f.effectivenessCheck && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Effectiveness verified by {f.closedByName}: {f.effectivenessCheck}
                  </div>
                )}
                {canApprove && f.status !== 'CLOSED' && (
                  closingId === f.id ? (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input className={`${INPUT_CLS} flex-1`} placeholder="Document CAPA effectiveness verification evidence..." value={effectiveness} onChange={(e) => setEffectiveness(e.target.value)} />
                      <button type="button" disabled={busy} onClick={() => closeFinding(f)} className={BTN_PRIMARY}>Sign & Close</button>
                      <button type="button" onClick={() => setClosingId(null)} className={BTN_SECONDARY}>Cancel</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => { setClosingId(f.id); setEffectiveness(''); }} className={BTN_SECONDARY}>
                      Verify CAPA & Close (eSign)
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------- 4. Regulatory Change Management -------------------- */
export const GrcChangesTab: React.FC<
  CommonTabProps & { changes: RegulatoryChangeRecord[]; onReload: () => void }
> = ({ orgId, token, canManage, canApprove, changes, onNotify, onReload, onReloadOverview }) => {
  const [title, setTitle] = useState('');
  const [regulationId, setRegulationId] = useState('DPDP_2023');
  const [authority, setAuthority] = useState('');
  const [sourceUrl, setSourceUrl] = useState('https://www.meity.gov.in/');
  const [impactSummary, setImpactSummary] = useState('');
  const [busy, setBusy] = useState(false);

  const createChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/changes', {
        method: 'POST',
        token,
        body: { orgId, title, regulationId, authority, sourceUrl, impactSummary },
      });
      setTitle('');
      setImpactSummary('');
      onNotify('Regulatory change logged — pending human impact review.', 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to log change.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const approveChange = async (chg: RegulatoryChangeRecord) => {
    setBusy(true);
    try {
      await grcFetch(`/api/grc/changes/${encodeURIComponent(chg.id)}/approve`, {
        method: 'POST',
        token,
        body: { orgId },
      });
      onNotify(`${chg.changeRef} reviewed and approved by authorised officer.`, 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Human-Review Gate:</span> Detected regulatory amendments never
          automatically alter production ERP logic, tax calculations, or validation workflows. Authorised human
          impact review and approval are mandatory.
        </div>
      </div>

      {canManage && (
        <form onSubmit={createChange} className={`${CARD_CLS} space-y-2.5`}>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Log Regulatory Amendment / Circular</div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input className={`${INPUT_CLS} md:col-span-2`} placeholder="Amendment title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <input className={INPUT_CLS} placeholder="Regulation ID" value={regulationId} onChange={(e) => setRegulationId(e.target.value)} />
            <input className={INPUT_CLS} placeholder="Authority (e.g. CDSCO, RBI)" value={authority} onChange={(e) => setAuthority(e.target.value)} />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input className={`${INPUT_CLS} sm:w-64`} placeholder="Official source URL" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
            <input className={`${INPUT_CLS} flex-1`} placeholder="Impact summary & SOP/validation actions" value={impactSummary} onChange={(e) => setImpactSummary(e.target.value)} />
            <button type="submit" disabled={busy} className={BTN_PRIMARY}>Log Change</button>
          </div>
        </form>
      )}

      <div className={CARD_CLS}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Regulatory Change Register ({changes.length})</h3>
        {changes.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No regulatory changes logged.</p>
        ) : (
          <div className="space-y-2.5">
            {changes.map((c) => (
              <div key={c.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold">{c.changeRef}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{c.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold">
                      Human Review Required
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                    <span>{c.regulationId} · {c.authority || 'Authority'} · Effective {c.effectiveDate}</span>
                    <a href={safeExternalHref(c.sourceUrl)} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5">
                      Official source <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {c.impactSummary && <div className="text-[11px] text-slate-600 dark:text-slate-300">{c.impactSummary}</div>}
                </div>
                <div className="shrink-0">
                  {c.status === 'APPROVED_CLOSED' ? (
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      Approved by {c.approvedByName}
                    </span>
                  ) : canApprove ? (
                    <button type="button" disabled={busy} onClick={() => approveChange(c)} className={BTN_PRIMARY}>
                      <ShieldCheck className="w-3.5 h-3.5" /> Approve Review
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">{formatStatusLabel(c.status)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------- 5. Third-Party & OT/SCADA -------------------- */
export const GrcThirdPartyOtTab: React.FC<
  CommonTabProps & {
    thirdParties: ThirdPartyComplianceRecord[];
    otAssets: OtScadaSecurityAsset[];
    onReload: () => void;
  }
> = ({ orgId, token, canManage, thirdParties, otAssets, onNotify, onReload, onReloadOverview }) => {
  const [vendorName, setVendorName] = useState('');
  const [serviceCategory, setServiceCategory] = useState<ThirdPartyComplianceRecord['serviceCategory']>('CLOUD');
  const [dataShared, setDataShared] = useState('');
  const [dpaSigned, setDpaSigned] = useState(false);

  const [assetName, setAssetName] = useState('');
  const [assetType, setAssetType] = useState<OtScadaSecurityAsset['assetType']>('PLC');
  const [plantZone, setPlantZone] = useState('Zone-A');
  const [publicExposed, setPublicExposed] = useState(false);
  const [isolated, setIsolated] = useState(true);
  const [busy, setBusy] = useState(false);

  const criticalCount = otAssets.filter((a) => a.publicInternetExposed || a.riskStatus === 'CRITICAL_EXPOSURE').length;

  const addVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/third-party', {
        method: 'POST',
        token,
        body: { orgId, vendorName, serviceCategory, dataShared, dpaSigned },
      });
      setVendorName('');
      setDataShared('');
      onNotify('Vendor logged as PENDING_VERIFICATION (independent audit required).', 'info');
      onReload();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to log vendor.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const addOtAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim()) return;
    setBusy(true);
    try {
      await grcFetch('/api/grc/ot-assets', {
        method: 'POST',
        token,
        body: { orgId, assetName, assetType, plantZone, publicInternetExposed: publicExposed, isolatedFromCorporateErp: isolated },
      });
      setAssetName('');
      onNotify(
        publicExposed
          ? 'WARNING: Asset flagged as CRITICAL_EXPOSURE — public internet exposure detected.'
          : 'OT/SCADA asset registered.',
        publicExposed ? 'error' : 'success'
      );
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to register OT asset.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {criticalCount > 0 && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div>
            <span className="font-bold">CRITICAL_EXPOSURE:</span> {criticalCount} OT/SCADA/PLC asset(s) are marked as
            directly exposed to the public internet. Remove public exposure and place behind an IEC 62443 DMZ immediately.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${CARD_CLS} space-y-3`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Third-Party Integration Register ({thirdParties.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Connected providers default to <strong>PENDING VERIFICATION</strong> — integration alone never implies compliance.
          </p>
          {canManage && (
            <form onSubmit={addVendor} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input className={INPUT_CLS} placeholder="Vendor name" value={vendorName} onChange={(e) => setVendorName(e.target.value)} required />
                <select className={INPUT_CLS} value={serviceCategory} onChange={(e) => setServiceCategory(e.target.value as ThirdPartyComplianceRecord['serviceCategory'])}>
                  {['CLOUD', 'EMAIL', 'PAYMENT', 'SMS', 'IDENTITY', 'LAB_INSTRUMENT', 'SCADA', 'GOVT_API', 'STORAGE', 'ERP_INTEGRATION'].map((c) => <option key={c} value={c}>{formatStatusLabel(c)}</option>)}
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <input className={`${INPUT_CLS} flex-1`} placeholder="Data shared" value={dataShared} onChange={(e) => setDataShared(e.target.value)} />
                <label className="inline-flex items-center gap-1 text-[11px] whitespace-nowrap">
                  <input type="checkbox" checked={dpaSigned} onChange={(e) => setDpaSigned(e.target.checked)} /> DPA
                </label>
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>Add</button>
              </div>
            </form>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {thirdParties.length === 0 ? <li className="py-3 text-slate-500">No third-party assessments logged.</li> : thirdParties.map((t) => (
              <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{t.vendorName} <span className="text-slate-400">({t.serviceCategory})</span></div>
                  <div className="text-[11px] text-slate-500">DPA: {t.dpaSigned ? 'Signed' : 'Pending'} · {t.dataShared || '—'}</div>
                </div>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300">
                  {formatStatusLabel(t.independentVerificationStatus)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className={`${CARD_CLS} space-y-3`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            OT / SCADA / PLC Asset Register — IEC 62443 ({otAssets.length})
          </h3>
          {canManage && (
            <form onSubmit={addOtAsset} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input className={INPUT_CLS} placeholder="Asset name" value={assetName} onChange={(e) => setAssetName(e.target.value)} required />
                <select className={INPUT_CLS} value={assetType} onChange={(e) => setAssetType(e.target.value as OtScadaSecurityAsset['assetType'])}>
                  {['PLC', 'SCADA_SERVER', 'HMI', 'RTU', 'LAB_INSTRUMENT', 'HISTORIAN', 'GATEWAY'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input className={INPUT_CLS} placeholder="Plant zone" value={plantZone} onChange={(e) => setPlantZone(e.target.value)} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <label className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                  <input type="checkbox" checked={publicExposed} onChange={(e) => setPublicExposed(e.target.checked)} />
                  Public internet exposed
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={isolated} onChange={(e) => setIsolated(e.target.checked)} />
                  Isolated from corporate ERP
                </label>
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>Register Asset</button>
              </div>
            </form>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {otAssets.length === 0 ? <li className="py-3 text-slate-500">No OT/SCADA assets registered.</li> : otAssets.map((a) => (
              <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{a.assetName} <span className="text-slate-400">({a.assetType} · {a.plantZone})</span></div>
                  <div className="text-[11px] text-slate-500">Isolated: {a.isolatedFromCorporateErp ? 'Yes' : 'No'} · Public: {a.publicInternetExposed ? 'YES' : 'No'}</div>
                </div>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  a.riskStatus === 'CRITICAL_EXPOSURE'
                    ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-700'
                    : a.riskStatus === 'REVIEW_REQUIRED'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>{a.riskStatus}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

/* -------------------- 6. Test Evidence Repository -------------------- */
export const GrcTestsTab: React.FC<
  CommonTabProps & { tests: ComplianceTestEvidence[]; onReload: () => void }
> = ({ orgId, token, canManage, tests, onNotify, onReload, onReloadOverview }) => {
  const [requirementId, setRequirementId] = useState('');
  const [regulationId, setRegulationId] = useState('ISO_IEC_27001');
  const [description, setDescription] = useState('');
  const [expectedResult, setExpectedResult] = useState('');
  const [actualResult, setActualResult] = useState('');
  const [status, setStatus] = useState<ComplianceTestEvidence['status']>('NOT_EXECUTED');
  const [busy, setBusy] = useState(false);

  const addTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await grcFetch('/api/grc/tests', {
        method: 'POST',
        token,
        body: { orgId, requirementId, regulationId, description, expectedResult, actualResult, status },
      });
      setRequirementId('');
      setDescription('');
      setExpectedResult('');
      setActualResult('');
      onNotify('Test evidence recorded.', 'success');
      onReload();
      onReloadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save test evidence.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canManage && (
        <form onSubmit={addTest} className={`${CARD_CLS} space-y-2.5`}>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <TestTube2 className="w-4 h-4 text-blue-600" /> Record Executed Test Evidence
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input className={INPUT_CLS} placeholder="Requirement ID (e.g. ISMS-02)" value={requirementId} onChange={(e) => setRequirementId(e.target.value)} required />
            <input className={INPUT_CLS} placeholder="Regulation ID" value={regulationId} onChange={(e) => setRegulationId(e.target.value)} />
            <select className={INPUT_CLS} value={status} onChange={(e) => setStatus(e.target.value as ComplianceTestEvidence['status'])}>
              <option value="NOT_EXECUTED">Not Executed</option>
              <option value="PASS">PASS (requires observed result)</option>
              <option value="FAIL">FAIL</option>
              <option value="BLOCKED">BLOCKED</option>
            </select>
            <input className={INPUT_CLS} placeholder="Expected result" value={expectedResult} onChange={(e) => setExpectedResult(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input className={INPUT_CLS} placeholder="Test description" value={description} onChange={(e) => setDescription(e.target.value)} required />
            <div className="flex gap-2">
              <input className={`${INPUT_CLS} flex-1`} placeholder="Actual observed result" value={actualResult} onChange={(e) => setActualResult(e.target.value)} />
              <button type="submit" disabled={busy} className={BTN_PRIMARY}>Record</button>
            </div>
          </div>
        </form>
      )}

      <div className={CARD_CLS}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Test Evidence Repository ({tests.length})
        </h3>
        {tests.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No test execution records captured yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Test ID</th>
                  <th className="py-2 pr-3">Req / Reg</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3">Observed Result</th>
                  <th className="py-2 pr-3">Tester</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tests.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-3 font-mono text-[11px]">{t.testId}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{t.requirementId} <span className="text-slate-400">({t.regulationId})</span></td>
                    <td className="py-2 pr-3">{t.description}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{t.actualResult || '—'}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{t.testerName}</td>
                    <td className="py-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        t.status === 'PASS'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : t.status === 'FAIL'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}>{t.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
