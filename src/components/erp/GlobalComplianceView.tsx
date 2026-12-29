import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  Filter,
  Globe,
  Info,
  Lock,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  TestTube2,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { ModuleKey } from '../../types/erp';
import {
  DATA_CATEGORY_OPTIONS,
  STATUS_BADGE_CLASSES,
  formatStatusLabel,
  grcFetch,
  safeExternalHref,
  type ApplicabilityMatrixRow,
  type ComplianceAssessmentStatus,
  type ComplianceAuditFinding,
  type ComplianceAuditPlan,
  type ComplianceControlAssessment,
  type ComplianceEvidenceItem,
  type ComplianceTestEvidence,
  type ComplianceValidationRecord,
  type DataCategoryKey,
  type GrcAuditsResponse,
  type GrcControlsResponse,
  type GrcLibraryResponse,
  type GrcOverviewResponse,
  type GrcPrivacyResponse,
  type GrcThirdPartyOtResponse,
  type IndustrySectorKey,
  type JurisdictionKey,
  type OtScadaSecurityAsset,
  type PrivacyBreachRecord,
  type PrivacyDataAsset,
  type PrivacySubjectRequest,
  type RegulatoryChangeRecord,
  type RegulatoryEntry,
  type ThirdPartyComplianceRecord,
} from './compliance/grcApi';
import {
  GrcAuditsTab,
  GrcChangesTab,
  GrcPrivacyTab,
  GrcTestsTab,
  GrcThirdPartyOtTab,
  GrcValidationTab,
} from './compliance/GrcSecondaryTabs';
import {
  ErpKpiCard,
  ErpLoadingSkeleton,
  ErpPageHeader,
} from '../ui/ErpDesignSystem';

interface GlobalComplianceViewProps {
  onNavigateModule?: (moduleKey: ModuleKey) => void;
}

type GrcTabKey =
  | 'overview'
  | 'matrix'
  | 'library'
  | 'controls'
  | 'validation'
  | 'privacy'
  | 'audits'
  | 'changes'
  | 'thirdparty'
  | 'tests';

const CARD_CLS = 'erp-card p-4 sm:p-5';
const INPUT_CLS = 'erp-input';
const BTN_PRIMARY = 'erp-btn-primary';
const BTN_SECONDARY = 'erp-btn-secondary';

const TABS: Array<{ key: GrcTabKey; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'Overview & 10D', icon: <Scale className="w-3.5 h-3.5" /> },
  { key: 'matrix', label: 'Applicability Matrix', icon: <Filter className="w-3.5 h-3.5" /> },
  { key: 'library', label: 'Regulatory Library', icon: <BookOpen className="w-3.5 h-3.5" /> },
  { key: 'controls', label: 'Controls & Evidence', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { key: 'validation', label: 'CSV / CSA', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
  { key: 'privacy', label: 'Privacy & DSR', icon: <Lock className="w-3.5 h-3.5" /> },
  { key: 'audits', label: 'Audits & CAPA', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
  { key: 'changes', label: 'Reg Changes', icon: <Globe className="w-3.5 h-3.5" /> },
  { key: 'thirdparty', label: '3P & OT/SCADA', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
  { key: 'tests', label: 'Test Evidence', icon: <TestTube2 className="w-3.5 h-3.5" /> },
];

export const GlobalComplianceView: React.FC<GlobalComplianceViewProps> = () => {
  const { activeOrgId, authToken, notify } = useErp();
  const [activeTab, setActiveTab] = useState<GrcTabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<GrcOverviewResponse | null>(null);
  const [library, setLibrary] = useState<RegulatoryEntry[]>([]);
  const [assessments, setAssessments] = useState<ComplianceControlAssessment[]>([]);
  const [evidence, setEvidence] = useState<ComplianceEvidenceItem[]>([]);
  const [validationRecords, setValidationRecords] = useState<ComplianceValidationRecord[]>([]);
  const [privacyAssets, setPrivacyAssets] = useState<PrivacyDataAsset[]>([]);
  const [privacyRequests, setPrivacyRequests] = useState<PrivacySubjectRequest[]>([]);
  const [privacyBreaches, setPrivacyBreaches] = useState<PrivacyBreachRecord[]>([]);
  const [auditPlans, setAuditPlans] = useState<ComplianceAuditPlan[]>([]);
  const [auditFindings, setAuditFindings] = useState<ComplianceAuditFinding[]>([]);
  const [regChanges, setRegChanges] = useState<RegulatoryChangeRecord[]>([]);
  const [thirdParties, setThirdParties] = useState<ThirdPartyComplianceRecord[]>([]);
  const [otAssets, setOtAssets] = useState<OtScadaSecurityAsset[]>([]);
  const [tests, setTests] = useState<ComplianceTestEvidence[]>([]);

  // Matrix & Library filters
  const [matrixLayer, setMatrixLayer] = useState<string>('ALL');
  const [matrixApplicableOnly, setMatrixApplicableOnly] = useState<'ALL' | 'APPLICABLE' | 'NA'>('ALL');
  const [selectedRationaleRow, setSelectedRationaleRow] = useState<ApplicabilityMatrixRow | null>(null);
  const [libQuery, setLibQuery] = useState('');
  const [libLayer, setLibLayer] = useState('');
  const [libSector, setLibSector] = useState('');
  const [libJur, setLibJur] = useState('');

  // Profile modal
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDraft, setProfileDraft] = useState<{
    primaryCountry: JurisdictionKey;
    operatingJurisdictions: JurisdictionKey[];
    operatingStatesText: string;
    industrySectors: IndustrySectorKey[];
    dataCategoriesProcessed: DataCategoryKey[];
    handlesPaymentCardData: boolean;
    handlesMedicalDevices: boolean;
    operatesOtScada: boolean;
    requiresGxpValidation: boolean;
    complianceOfficerName: string;
  } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Evidence / Control assessment form state
  const [evRegId, setEvRegId] = useState('ISO_IEC_27001');
  const [evCtrlId, setEvCtrlId] = useState('ISMS-01');
  const [evTitle, setEvTitle] = useState('');
  const [evRef, setEvRef] = useState('');
  const [evType, setEvType] = useState<ComplianceEvidenceItem['evidenceType']>('DOCUMENT');
  const [evValidUntil, setEvValidUntil] = useState('');
  const [assessStatus, setAssessStatus] = useState<ComplianceAssessmentStatus>('PARTIALLY_COMPLIANT');
  const [assessJustification, setAssessJustification] = useState('');
  const [assessEvidenceIds, setAssessEvidenceIds] = useState<string[]>([]);
  const [busyControl, setBusyControl] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await grcFetch<GrcOverviewResponse>(
        `/api/grc/overview?orgId=${encodeURIComponent(activeOrgId)}`,
        { token: authToken }
      );
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load compliance overview.');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, authToken]);

  const loadLibrary = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (libLayer) qs.set('layer', libLayer);
      if (libSector) qs.set('sector', libSector);
      if (libJur) qs.set('jurisdiction', libJur);
      if (libQuery.trim()) qs.set('q', libQuery.trim());
      const res = await grcFetch<GrcLibraryResponse>(`/api/grc/library?${qs.toString()}`, { token: authToken });
      setLibrary(res.entries);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load regulatory library.', 'error');
    }
  }, [authToken, libJur, libLayer, libQuery, libSector, notify]);

  const loadControls = useCallback(async () => {
    if (!activeOrgId) return;
    try {
      const res = await grcFetch<GrcControlsResponse>(
        `/api/grc/controls?orgId=${encodeURIComponent(activeOrgId)}`,
        { token: authToken }
      );
      setAssessments(res.assessments);
      setEvidence(res.evidence);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load controls.', 'error');
    }
  }, [activeOrgId, authToken, notify]);

  const loadValidation = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await grcFetch<{ ok: true; records: ComplianceValidationRecord[] }>(
      `/api/grc/validation?orgId=${encodeURIComponent(activeOrgId)}`,
      { token: authToken }
    );
    setValidationRecords(res.records);
  }, [activeOrgId, authToken]);

  const loadPrivacy = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await grcFetch<GrcPrivacyResponse>(
      `/api/grc/privacy?orgId=${encodeURIComponent(activeOrgId)}`,
      { token: authToken }
    );
    setPrivacyAssets(res.assets);
    setPrivacyRequests(res.requests);
    setPrivacyBreaches(res.breaches);
  }, [activeOrgId, authToken]);

  const loadAudits = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await grcFetch<GrcAuditsResponse>(
      `/api/grc/audits?orgId=${encodeURIComponent(activeOrgId)}`,
      { token: authToken }
    );
    setAuditPlans(res.plans);
    setAuditFindings(res.findings);
  }, [activeOrgId, authToken]);

  const loadChanges = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await grcFetch<{ ok: true; changes: RegulatoryChangeRecord[] }>(
      `/api/grc/changes?orgId=${encodeURIComponent(activeOrgId)}`,
      { token: authToken }
    );
    setRegChanges(res.changes);
  }, [activeOrgId, authToken]);

  const loadThirdPartyOt = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await grcFetch<GrcThirdPartyOtResponse>(
      `/api/grc/third-party-ot?orgId=${encodeURIComponent(activeOrgId)}`,
      { token: authToken }
    );
    setThirdParties(res.thirdParties);
    setOtAssets(res.otAssets);
  }, [activeOrgId, authToken]);

  const loadTests = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await grcFetch<{ ok: true; tests: ComplianceTestEvidence[] }>(
      `/api/grc/tests?orgId=${encodeURIComponent(activeOrgId)}`,
      { token: authToken }
    );
    setTests(res.tests);
  }, [activeOrgId, authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'library' || activeTab === 'controls') void loadLibrary();
    if (activeTab === 'controls') void loadControls();
    if (activeTab === 'validation') void loadValidation().catch((e) => notify(String(e?.message || e), 'error'));
    if (activeTab === 'privacy') void loadPrivacy().catch((e) => notify(String(e?.message || e), 'error'));
    if (activeTab === 'audits') void loadAudits().catch((e) => notify(String(e?.message || e), 'error'));
    if (activeTab === 'changes') void loadChanges().catch((e) => notify(String(e?.message || e), 'error'));
    if (activeTab === 'thirdparty') void loadThirdPartyOt().catch((e) => notify(String(e?.message || e), 'error'));
    if (activeTab === 'tests') void loadTests().catch((e) => notify(String(e?.message || e), 'error'));
  }, [
    activeTab,
    loadAudits,
    loadChanges,
    loadControls,
    loadLibrary,
    loadPrivacy,
    loadTests,
    loadThirdPartyOt,
    loadValidation,
    notify,
  ]);

  const filteredMatrix = useMemo(() => {
    if (!overview) return [];
    return overview.matrix.filter((row) => {
      if (matrixLayer !== 'ALL' && row.layer !== matrixLayer) return false;
      if (matrixApplicableOnly === 'APPLICABLE' && !row.applicable) return false;
      if (matrixApplicableOnly === 'NA' && row.applicable) return false;
      return true;
    });
  }, [matrixApplicableOnly, matrixLayer, overview]);

  const selectedRegEntry = useMemo(
    () => library.find((r) => r.id === evRegId) || library[0] || null,
    [evRegId, library]
  );

  const openProfileEditor = () => {
    if (!overview) return;
    const p = overview.profile;
    setProfileDraft({
      primaryCountry: p.primaryCountry,
      operatingJurisdictions: [...p.operatingJurisdictions],
      operatingStatesText: p.operatingStates.join(', '),
      industrySectors: [...p.industrySectors],
      dataCategoriesProcessed: [...p.dataCategoriesProcessed],
      handlesPaymentCardData: p.handlesPaymentCardData,
      handlesMedicalDevices: p.handlesMedicalDevices,
      operatesOtScada: p.operatesOtScada,
      requiresGxpValidation: p.requiresGxpValidation,
      complianceOfficerName: p.complianceOfficerName,
    });
    setProfileOpen(true);
  };

  const toggleDraftArray = <T extends string>(arr: T[], val: T): T[] =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  const handleSaveProfile = async () => {
    if (!profileDraft) return;
    setSavingProfile(true);
    try {
      await grcFetch('/api/grc/profile', {
        method: 'PUT',
        token: authToken,
        body: {
          orgId: activeOrgId,
          primaryCountry: profileDraft.primaryCountry,
          operatingJurisdictions: profileDraft.operatingJurisdictions,
          operatingStates: profileDraft.operatingStatesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          industrySectors: profileDraft.industrySectors.length ? profileDraft.industrySectors : ['ALL_ENTERPRISE'],
          dataCategoriesProcessed: profileDraft.dataCategoriesProcessed,
          handlesPaymentCardData: profileDraft.handlesPaymentCardData,
          handlesMedicalDevices: profileDraft.handlesMedicalDevices,
          operatesOtScada: profileDraft.operatesOtScada,
          requiresGxpValidation: profileDraft.requiresGxpValidation,
          complianceOfficerName: profileDraft.complianceOfficerName,
        },
      });
      setProfileOpen(false);
      notify('Organisation compliance profile updated — applicability matrix recomputed.', 'success');
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evRef.trim()) return;
    setBusyControl(true);
    try {
      await grcFetch('/api/grc/evidence', {
        method: 'POST',
        token: authToken,
        body: {
          orgId: activeOrgId,
          regulationId: evRegId,
          controlId: evCtrlId || undefined,
          title: evTitle,
          referenceCode: evRef,
          evidenceType: evType,
          validUntil: evValidUntil || undefined,
        },
      });
      setEvTitle('');
      setEvRef('');
      setEvValidUntil('');
      notify('Evidence item uploaded — awaiting independent Maker-Checker verification.', 'success');
      await loadControls();
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to upload evidence.', 'error');
    } finally {
      setBusyControl(false);
    }
  };

  const handleVerifyEvidence = async (item: ComplianceEvidenceItem) => {
    setBusyControl(true);
    try {
      await grcFetch(`/api/grc/evidence/${encodeURIComponent(item.id)}/verify`, {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId },
      });
      notify(`Evidence ${item.referenceCode} verified.`, 'success');
      await loadControls();
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification rejected.', 'error');
    } finally {
      setBusyControl(false);
    }
  };

  const handleAssessControl = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyControl(true);
    try {
      await grcFetch('/api/grc/controls/assess', {
        method: 'POST',
        token: authToken,
        body: {
          orgId: activeOrgId,
          regulationId: evRegId,
          controlId: evCtrlId,
          status: assessStatus,
          evidenceIds: assessEvidenceIds,
          justification: assessJustification,
        },
      });
      setAssessJustification('');
      notify(`Control ${evCtrlId} updated to ${assessStatus}.`, 'success');
      await loadControls();
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Control assessment rejected.', 'error');
    } finally {
      setBusyControl(false);
    }
  };

  if (loading && !overview) {
    return <ErpLoadingSkeleton label="Loading Global Regulatory Compliance framework" />;
  }

  if (error || !overview) {
    return (
      <div className={`${CARD_CLS} text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4`}>
        <span>{error || 'Unable to load Global Regulatory Compliance module.'}</span>
        <button type="button" onClick={loadOverview} className={BTN_SECONDARY}>Retry</button>
      </div>
    );
  }

  const { summary, profile, dimensions, liveTechnicalSignals } = overview;

  return (
    <div className="space-y-4">
      {/* Header */}
      <ErpPageHeader
        icon={ShieldCheck}
        kicker={`${overview.organisationId} · Officer: ${profile.complianceOfficerName}`}
        title="Global Regulatory Compliance, Governance & Validation"
        subtitle={`3-layer applicability engine: Global Core (${summary.byLayer.GLOBAL_CORE}) · Industry (${summary.byLayer.INDUSTRY}) · Country (${summary.byLayer.COUNTRY})`}
        actions={
          <>
            {overview.canManage && (
              <button type="button" onClick={openProfileEditor} className="erp-btn-primary">
                <Settings2 className="w-3.5 h-3.5" /> Configure Org Profile
              </button>
            )}
            <button type="button" onClick={loadOverview} className="erp-btn-secondary">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </>
        }
      />

      {/* Honest Disclaimer Banner */}
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{overview.disclaimer}</span>
      </div>

      {/* Critical OT Exposure Alert */}
      {summary.criticalOtExposures > 0 && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span><strong>CRITICAL_EXPOSURE:</strong> {summary.criticalOtExposures} OT/SCADA/PLC asset(s) flagged as internet-exposed.</span>
          </div>
          <button type="button" onClick={() => setActiveTab('thirdparty')} className="text-xs font-semibold underline shrink-0">
            Inspect
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        <ErpKpiCard label="Applicable" value={summary.applicableCount} tone="blue" onClick={() => setActiveTab('matrix')} />
        <ErpKpiCard label="Not Applicable" value={summary.notApplicableCount} tone="slate" onClick={() => setActiveTab('matrix')} />
        <ErpKpiCard label="Open Findings" value={summary.openFindingsCount} tone={summary.openFindingsCount > 0 ? 'rose' : 'slate'} onClick={() => setActiveTab('audits')} />
        <ErpKpiCard label="Expired Evidence" value={summary.expiredEvidenceCount} tone={summary.expiredEvidenceCount > 0 ? 'amber' : 'slate'} onClick={() => setActiveTab('controls')} />
        <ErpKpiCard label="Open DSRs" value={summary.openDsrCount} tone="blue" onClick={() => setActiveTab('privacy')} />
        <ErpKpiCard label="Pending Changes" value={summary.pendingRegulatoryChangesCount} tone={summary.pendingRegulatoryChangesCount > 0 ? 'amber' : 'slate'} onClick={() => setActiveTab('changes')} />
        <ErpKpiCard label="CSV Artifacts" value={summary.validationArtifactsCount} tone="slate" onClick={() => setActiveTab('validation')} />
        <ErpKpiCard label="OT Critical" value={summary.criticalOtExposures} tone={summary.criticalOtExposures > 0 ? 'rose' : 'emerald'} onClick={() => setActiveTab('thirdparty')} />
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              activeTab === t.key
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Overview & 10-Dimension Scoring */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
            {dimensions.map((d) => (
              <div key={d.dimension} className={`${CARD_CLS} flex flex-col justify-between gap-2`}>
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">{d.label}</div>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${STATUS_BADGE_CLASSES[d.status]}`}>
                      {d.scorePercent === null ? 'N/A' : `${d.scorePercent}%`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        d.scorePercent === null
                          ? 'bg-slate-300 dark:bg-slate-700 w-0'
                          : d.status === 'COMPLIANT'
                            ? 'bg-emerald-500'
                            : d.scorePercent >= 50
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                      }`}
                      style={{ width: d.scorePercent === null ? '0%' : `${d.scorePercent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{d.summary}</p>
                </div>
                {d.missingItems.length > 0 && (
                  <div className="text-[10px] text-amber-700 dark:text-amber-400 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                    {d.missingItems[0]}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className={CARD_CLS}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Live Platform Technical Verification Signals
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
              {Object.entries(liveTechnicalSignals).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <div className="text-[10px] font-mono text-slate-500 truncate">{k}</div>
                  <div className={`font-semibold mt-0.5 ${
                    v === true ? 'text-emerald-600 dark:text-emerald-400' : v === false ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'
                  }`}>
                    {typeof v === 'boolean' ? (v ? 'PASS' : 'MISSING') : String(v)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 3-Layer Applicability Matrix */}
      {activeTab === 'matrix' && (
        <div className="space-y-3">
          <div className={`${CARD_CLS} flex flex-wrap items-center justify-between gap-2`}>
            <div className="flex flex-wrap items-center gap-2">
              <select className={`${INPUT_CLS} w-40`} value={matrixLayer} onChange={(e) => setMatrixLayer(e.target.value)}>
                <option value="ALL">All 3 Layers</option>
                <option value="GLOBAL_CORE">Layer 1: Global Core</option>
                <option value="INDUSTRY">Layer 2: Industry</option>
                <option value="COUNTRY">Layer 3: Country</option>
              </select>
              <select className={`${INPUT_CLS} w-40`} value={matrixApplicableOnly} onChange={(e) => setMatrixApplicableOnly(e.target.value as 'ALL' | 'APPLICABLE' | 'NA')}>
                <option value="ALL">Show All ({overview.matrix.length})</option>
                <option value="APPLICABLE">Applicable Only ({summary.applicableCount})</option>
                <option value="NA">Not Applicable ({summary.notApplicableCount})</option>
              </select>
            </div>
            <div className="text-[11px] text-slate-500">
              Sectors: <strong className="text-slate-700 dark:text-slate-300">{profile.industrySectors.join(', ')}</strong> · Primary: <strong className="text-slate-700 dark:text-slate-300">{profile.primaryCountry}</strong>
            </div>
          </div>

          <div className={CARD_CLS}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Layer</th>
                    <th className="py-2 pr-3 font-medium">Regulation / Standard</th>
                    <th className="py-2 pr-3 font-medium">Classification</th>
                    <th className="py-2 pr-3 font-medium">Controls</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium text-right">Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredMatrix.map((row) => (
                    <tr key={row.regulationId} className={!row.applicable ? 'opacity-70' : ''}>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                          {row.layer}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{row.identifier}</div>
                        <div className="text-[11px] text-slate-500">{row.name} · {row.authority}</div>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-[11px]">
                        {formatStatusLabel(row.classification)}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-[11px]">
                        {row.controlsVerified}/{row.controlsTotal}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${STATUS_BADGE_CLASSES[row.assessmentStatus]}`}>
                          {formatStatusLabel(row.assessmentStatus)}
                        </span>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button type="button" onClick={() => setSelectedRationaleRow(row)} className="text-blue-600 hover:underline text-[11px] font-medium">
                          Why?
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Global Regulatory Library */}
      {activeTab === 'library' && (
        <div className="space-y-3">
          <div className={`${CARD_CLS} grid grid-cols-1 md:grid-cols-5 gap-2`}>
            <div className="md:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                className={`${INPUT_CLS} pl-8`}
                placeholder="Search regulation, authority, identifier..."
                value={libQuery}
                onChange={(e) => setLibQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadLibrary()}
              />
            </div>
            <select className={INPUT_CLS} value={libLayer} onChange={(e) => setLibLayer(e.target.value)}>
              <option value="">All Layers</option>
              <option value="GLOBAL_CORE">Global Core</option>
              <option value="INDUSTRY">Industry</option>
              <option value="COUNTRY">Country</option>
            </select>
            <select className={INPUT_CLS} value={libSector} onChange={(e) => setLibSector(e.target.value)}>
              <option value="">All Sectors</option>
              {overview.sectors.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <div className="flex gap-2">
              <select className={`${INPUT_CLS} flex-1`} value={libJur} onChange={(e) => setLibJur(e.target.value)}>
                <option value="">All Jurisdictions</option>
                {overview.jurisdictions.map((j) => <option key={j.key} value={j.key}>{j.label}</option>)}
              </select>
              <button type="button" onClick={loadLibrary} className={BTN_PRIMARY}>Filter</button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {library.map((entry) => (
              <div key={entry.id} className={`${CARD_CLS} space-y-2 text-xs`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        {entry.layer}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">{entry.identifier}</span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 font-medium mt-0.5">{entry.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {entry.authority} · Version {entry.currentVersion} · Effective {entry.effectiveDate} · Review: {entry.reviewFrequency}
                    </div>
                  </div>
                  <a
                    href={safeExternalHref(entry.officialSourceUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:underline inline-flex items-center gap-1 text-[11px] shrink-0"
                  >
                    Source <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">{entry.scope}</p>
                <div className="text-[10px] text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-2 flex flex-wrap gap-x-3 gap-y-1">
                  <span><strong>Modules:</strong> {entry.applicableModules.join(', ')}</span>
                  <span><strong>Controls:</strong> {entry.controls.length}</span>
                  <span><strong>Owner:</strong> {entry.defaultComplianceOwnerRole}</span>
                </div>
                <div className="text-[10px] italic text-slate-400">{entry.copyrightNote}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Controls & Evidence */}
      {activeTab === 'controls' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Upload Evidence */}
            {overview.canManage && (
              <form onSubmit={handleUploadEvidence} className={`${CARD_CLS} space-y-2.5`}>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  1. Upload Compliance Evidence
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select className={INPUT_CLS} value={evRegId} onChange={(e) => {
                    const nextId = e.target.value;
                    setEvRegId(nextId);
                    const found = library.find((r) => r.id === nextId);
                    setEvCtrlId(found?.controls[0]?.controlId || '');
                  }}>
                    {library.map((r) => <option key={r.id} value={r.id}>{r.identifier}</option>)}
                  </select>
                  <select className={INPUT_CLS} value={evCtrlId} onChange={(e) => setEvCtrlId(e.target.value)}>
                    {(selectedRegEntry?.controls || []).map((c) => (
                      <option key={c.controlId} value={c.controlId}>{c.controlId}: {c.title}</option>
                    ))}
                  </select>
                  <input className={INPUT_CLS} placeholder="Evidence reference code" value={evRef} onChange={(e) => setEvRef(e.target.value)} required />
                  <select className={INPUT_CLS} value={evType} onChange={(e) => setEvType(e.target.value as ComplianceEvidenceItem['evidenceType'])}>
                    {['DOCUMENT', 'TEST_REPORT', 'CONFIG_SNAPSHOT', 'AUDIT_REPORT', 'CERTIFICATE', 'TRAINING_RECORD', 'ESIGN_PROOF'].map((t) => (
                      <option key={t} value={t}>{formatStatusLabel(t)}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input className={`${INPUT_CLS} flex-1`} placeholder="Evidence title" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} required />
                  <input className={`${INPUT_CLS} sm:w-36`} type="date" value={evValidUntil} onChange={(e) => setEvValidUntil(e.target.value)} title="Valid until date" />
                  <button type="submit" disabled={busyControl} className={BTN_PRIMARY}>
                    <Plus className="w-3.5 h-3.5" /> Upload
                  </button>
                </div>
              </form>
            )}

            {/* Assess Control */}
            {overview.canManage && (
              <form onSubmit={handleAssessControl} className={`${CARD_CLS} space-y-2.5`}>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  2. Assess Control Status (Evidence-Gated)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Server blocks <strong>COMPLIANT</strong> unless at least one verified, unexpired evidence item is linked.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select className={INPUT_CLS} value={assessStatus} onChange={(e) => setAssessStatus(e.target.value as ComplianceAssessmentStatus)}>
                    <option value="COMPLIANT">COMPLIANT (verified evidence required)</option>
                    <option value="PARTIALLY_COMPLIANT">PARTIALLY COMPLIANT</option>
                    <option value="NON_COMPLIANT">NON COMPLIANT</option>
                    <option value="PENDING_VERIFICATION">PENDING VERIFICATION</option>
                    <option value="NOT_ASSESSED">NOT ASSESSED</option>
                  </select>
                  <input className={INPUT_CLS} placeholder="Justification / notes" value={assessJustification} onChange={(e) => setAssessJustification(e.target.value)} />
                </div>
                <div className="flex flex-wrap gap-2 max-h-20 overflow-y-auto text-[11px]">
                  {evidence.filter((ev) => ev.regulationId === evRegId).map((ev) => (
                    <label key={ev.id} className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1">
                      <input
                        type="checkbox"
                        checked={assessEvidenceIds.includes(ev.id)}
                        onChange={(e) =>
                          setAssessEvidenceIds((prev) =>
                            e.target.checked ? [...prev, ev.id] : prev.filter((id) => id !== ev.id)
                          )
                        }
                      />
                      <span>{ev.referenceCode} ({ev.verified ? 'Verified' : 'Unverified'})</span>
                    </label>
                  ))}
                </div>
                <button type="submit" disabled={busyControl} className={BTN_PRIMARY}>
                  Save Control Assessment
                </button>
              </form>
            )}
          </div>

          {/* Evidence Repository */}
          <div className={CARD_CLS}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Evidence Items ({evidence.length}) &amp; Assessments ({assessments.length})
            </h3>
            {evidence.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No evidence uploaded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3">Ref</th>
                      <th className="py-2 pr-3">Regulation / Control</th>
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Valid Until</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {evidence.map((ev) => {
                      const expired = ev.validUntil ? new Date(ev.validUntil).getTime() < Date.now() : false;
                      return (
                        <tr key={ev.id}>
                          <td className="py-2 pr-3 font-mono text-[11px]">{ev.referenceCode}</td>
                          <td className="py-2 pr-3">{ev.regulationId} / {ev.controlId || 'ALL'}</td>
                          <td className="py-2 pr-3 font-medium">{ev.title}</td>
                          <td className={`py-2 pr-3 ${expired ? 'text-rose-600 font-semibold' : ''}`}>{ev.validUntil || 'No expiry'}</td>
                          <td className="py-2 pr-3">
                            {expired ? (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">EXPIRED</span>
                            ) : ev.verified ? (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">VERIFIED</span>
                            ) : (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">UNVERIFIED</span>
                            )}
                          </td>
                          <td className="py-2 text-right">
                            {overview.canApprove && !ev.verified ? (
                              <button type="button" disabled={busyControl} onClick={() => handleVerifyEvidence(ev)} className={BTN_PRIMARY}>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">{ev.verifiedBy || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECONDARY TABS */}
      {activeTab === 'validation' && (
        <GrcValidationTab
          orgId={activeOrgId}
          token={authToken}
          canManage={overview.canManage}
          canApprove={overview.canApprove}
          records={validationRecords}
          requiresGxp={profile.requiresGxpValidation}
          onNotify={notify}
          onReload={loadValidation}
          onReloadOverview={loadOverview}
        />
      )}
      {activeTab === 'privacy' && (
        <GrcPrivacyTab
          orgId={activeOrgId}
          token={authToken}
          canManage={overview.canManage}
          canApprove={overview.canApprove}
          assets={privacyAssets}
          requests={privacyRequests}
          breaches={privacyBreaches}
          onNotify={notify}
          onReload={loadPrivacy}
          onReloadOverview={loadOverview}
        />
      )}
      {activeTab === 'audits' && (
        <GrcAuditsTab
          orgId={activeOrgId}
          token={authToken}
          canManage={overview.canManage}
          canApprove={overview.canApprove}
          plans={auditPlans}
          findings={auditFindings}
          onNotify={notify}
          onReload={loadAudits}
          onReloadOverview={loadOverview}
        />
      )}
      {activeTab === 'changes' && (
        <GrcChangesTab
          orgId={activeOrgId}
          token={authToken}
          canManage={overview.canManage}
          canApprove={overview.canApprove}
          changes={regChanges}
          onNotify={notify}
          onReload={loadChanges}
          onReloadOverview={loadOverview}
        />
      )}
      {activeTab === 'thirdparty' && (
        <GrcThirdPartyOtTab
          orgId={activeOrgId}
          token={authToken}
          canManage={overview.canManage}
          canApprove={overview.canApprove}
          thirdParties={thirdParties}
          otAssets={otAssets}
          onNotify={notify}
          onReload={loadThirdPartyOt}
          onReloadOverview={loadOverview}
        />
      )}
      {activeTab === 'tests' && (
        <GrcTestsTab
          orgId={activeOrgId}
          token={authToken}
          canManage={overview.canManage}
          canApprove={overview.canApprove}
          tests={tests}
          onNotify={notify}
          onReload={loadTests}
          onReloadOverview={loadOverview}
        />
      )}

      {/* Rationale Inspector Modal */}
      {selectedRationaleRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono text-slate-500">{selectedRationaleRow.layer}</div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{selectedRationaleRow.identifier} — {selectedRationaleRow.name}</h3>
              </div>
              <button type="button" onClick={() => setSelectedRationaleRow(null)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs space-y-2 text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <span className="font-semibold">Decision:</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${selectedRationaleRow.applicable ? STATUS_BADGE_CLASSES.PENDING_VERIFICATION : STATUS_BADGE_CLASSES.NOT_APPLICABLE}`}>
                  {selectedRationaleRow.applicable ? 'APPLICABLE' : 'NOT APPLICABLE'} ({formatStatusLabel(selectedRationaleRow.classification)})
                </span>
              </div>
              <p className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 leading-relaxed">
                {selectedRationaleRow.rationale}
              </p>
              <div className="text-[11px] text-slate-500">
                Mapped ERP modules: {selectedRationaleRow.mappedModules.join(', ') || 'General'} · Review: {selectedRationaleRow.reviewFrequency}
              </div>
              <a
                href={safeExternalHref(selectedRationaleRow.officialSourceUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
              >
                Open official regulator/standards reference <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Organisation Compliance Profile Modal */}
      {profileOpen && profileDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-blue-600" /> Configure Organisation Compliance Profile
              </h3>
              <button type="button" onClick={() => setProfileOpen(false)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Primary Country</label>
                <select className={INPUT_CLS} value={profileDraft.primaryCountry} onChange={(e) => setProfileDraft({ ...profileDraft, primaryCountry: e.target.value as JurisdictionKey })}>
                  {overview.jurisdictions.map((j) => <option key={j.key} value={j.key}>{j.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Compliance Officer Name</label>
                <input className={INPUT_CLS} value={profileDraft.complianceOfficerName} onChange={(e) => setProfileDraft({ ...profileDraft, complianceOfficerName: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Operating States / Provinces (comma-separated)</label>
                <input className={INPUT_CLS} placeholder="Maharashtra, Gujarat, Karnataka" value={profileDraft.operatingStatesText} onChange={(e) => setProfileDraft({ ...profileDraft, operatingStatesText: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Operating Jurisdictions</label>
                <div className="flex flex-wrap gap-2">
                  {overview.jurisdictions.map((j) => (
                    <label key={j.key} className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px]">
                      <input type="checkbox" checked={profileDraft.operatingJurisdictions.includes(j.key)} onChange={() => setProfileDraft({ ...profileDraft, operatingJurisdictions: toggleDraftArray(profileDraft.operatingJurisdictions, j.key) })} />
                      {j.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Industry Sectors</label>
                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
                  {overview.sectors.map((s) => (
                    <label key={s.key} className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px]">
                      <input type="checkbox" checked={profileDraft.industrySectors.includes(s.key)} onChange={() => setProfileDraft({ ...profileDraft, industrySectors: toggleDraftArray(profileDraft.industrySectors, s.key) })} />
                      {s.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Data Categories Processed</label>
                <div className="flex flex-wrap gap-2">
                  {DATA_CATEGORY_OPTIONS.map((d) => (
                    <label key={d.key} className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px]">
                      <input type="checkbox" checked={profileDraft.dataCategoriesProcessed.includes(d.key)} onChange={() => setProfileDraft({ ...profileDraft, dataCategoriesProcessed: toggleDraftArray(profileDraft.dataCategoriesProcessed, d.key) })} />
                      {d.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={profileDraft.handlesPaymentCardData} onChange={(e) => setProfileDraft({ ...profileDraft, handlesPaymentCardData: e.target.checked })} /> Stores/processes payment card data (PCI DSS)</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={profileDraft.handlesMedicalDevices} onChange={(e) => setProfileDraft({ ...profileDraft, handlesMedicalDevices: e.target.checked })} /> Manufactures/handles medical devices (ISO 13485)</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={profileDraft.operatesOtScada} onChange={(e) => setProfileDraft({ ...profileDraft, operatesOtScada: e.target.checked })} /> Operates OT/SCADA/PLC assets (IEC 62443)</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={profileDraft.requiresGxpValidation} onChange={(e) => setProfileDraft({ ...profileDraft, requiresGxpValidation: e.target.checked })} /> Requires formal GxP CSV validation</label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
              <button type="button" onClick={() => setProfileOpen(false)} className={BTN_SECONDARY}>Cancel</button>
              <button type="button" disabled={savingProfile} onClick={handleSaveProfile} className={BTN_PRIMARY}>
                {savingProfile ? 'Saving...' : 'Save & Recompute Matrix'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
