import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FlaskConical,
  HardDriveDownload,
  Lock,
  PlugZap,
  QrCode,
  RefreshCw,
  Save,
  ScanLine,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Workflow,
  Wrench,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { exportTableToExcel } from '../../utils/erpPdfExcel';
import {
  CROSS_MODULE_AUTOMATIONS_10,
  DEFAULT_WORKFLOW_POLICIES,
  buildMobileBarcodeOpsItems,
  computeAiDecisionIntelligence,
  computeEnterprise11ModuleHealth,
  type IntelligenceCategory,
  type WorkflowPolicyRule,
} from '../../config/enterpriseIntelligence.config';
import type { CentralApprovalItem, CentralNotificationItem } from '../../config/enterpriseCenter.config';
import { INTERNAL_ESIGN_NOTICE, type ESignRecord } from '../../config/esign.config';
import { isSuiteModuleKey } from '../../config/enterpriseSuite.config';
import type { ErpDatabaseState, ModuleKey } from '../../types/erp';
import { UniversalScannerModal } from './UniversalScannerModal';
import { ESignApprovalModal } from './ESignApprovalModal';
import { parseApiResponse } from '../../utils/safeFetchJson';

export type CockpitCapabilityTab = 'command11' | 'barcode' | 'ai_intel' | 'workflow' | 'security';

interface EnterpriseCapabilitiesPanelProps {
  activeTab: CockpitCapabilityTab;
  dbSlice: Partial<ErpDatabaseState>;
  universalApprovals: CentralApprovalItem[];
  criticalAlerts: CentralNotificationItem[];
  onNavigateModule: (mod: ModuleKey) => void;
}

interface SecurityHealthResp {
  auditIntegrity: { chainValid?: boolean; chainedEntries?: number; tamperedIds?: string[] } | null;
  backup: { primaryExists?: boolean; backupExists?: boolean; primaryBytes?: number; backupBytes?: number } | null;
  integrations: Array<{ id: string; name: string; category?: string; status: string; detail: string }>;
  esignRecords: ESignRecord[];
  checkedAt: string;
}

export const EnterpriseCapabilitiesPanel: React.FC<EnterpriseCapabilitiesPanelProps> = ({
  activeTab,
  dbSlice,
  universalApprovals,
  criticalAlerts,
  onNavigateModule,
}) => {
  const {
    activeUser,
    activeOrgId,
    authToken,
    isGuestMode,
    can,
    orgUsers,
    passwordResetTickets,
    auditLogs,
    suiteRecords = [],
    refreshActiveUserStatus,
    notify,
  } = useErp();

  const isAdmin = Boolean(
    activeUser?.status === 'ACTIVE' &&
      !activeUser.isGuest &&
      (activeUser.isSuperAdmin || activeUser.isSuperDeveloper || activeUser.roleTemplate === 'SUPER_ADMIN')
  );

  // ---------------- 1. 11-Module Enterprise Command Centre ----------------
  const moduleHealth = useMemo(
    () => computeEnterprise11ModuleHealth(dbSlice, activeOrgId, (m) => can(m, 'view')),
    [dbSlice, activeOrgId, can]
  );

  // ---------------- 2. Mobile & Barcode Operations ----------------
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerCode, setScannerCode] = useState<string | undefined>(undefined);
  const [scannerPrefType, setScannerPrefType] = useState<'MATERIAL' | 'PRODUCT' | 'MACHINE' | 'EQUIPMENT' | undefined>(undefined);
  const [barcodeDomain, setBarcodeDomain] = useState<'ALL' | 'WAREHOUSE' | 'QC_LAB' | 'MANUFACTURING' | 'MAINTENANCE' | 'SECURITY_GATE'>('ALL');
  const [quickScanInput, setQuickScanInput] = useState('');

  const barcodeItems = useMemo(
    () => buildMobileBarcodeOpsItems(dbSlice, activeOrgId, (m) => can(m, 'view')),
    [dbSlice, activeOrgId, can]
  );
  const filteredBarcodeItems = useMemo(
    () => (barcodeDomain === 'ALL' ? barcodeItems : barcodeItems.filter((i) => i.domain === barcodeDomain)),
    [barcodeItems, barcodeDomain]
  );

  const launchScanner = (code?: string, pref?: 'MATERIAL' | 'PRODUCT' | 'MACHINE' | 'EQUIPMENT') => {
    setScannerCode(code);
    setScannerPrefType(pref);
    setScannerOpen(true);
  };

  // ---------------- 3. AI Decision Intelligence ----------------
  const [aiFilter, setAiFilter] = useState<'ALL' | IntelligenceCategory>('ALL');
  const aiInsights = useMemo(
    () => computeAiDecisionIntelligence(dbSlice, activeOrgId, (m) => can(m, 'view')),
    [dbSlice, activeOrgId, can]
  );
  const filteredAiInsights = useMemo(
    () => (aiFilter === 'ALL' ? aiInsights : aiInsights.filter((i) => i.category === aiFilter)),
    [aiInsights, aiFilter]
  );
  const totalEstimatedImpact = aiInsights.reduce((s, i) => s + (i.estimatedImpactInr || 0), 0);

  // ---------------- 4. Universal Workflow Automation Engine ----------------
  const [policies, setPolicies] = useState<WorkflowPolicyRule[]>(DEFAULT_WORKFLOW_POLICIES);
  const [policiesLoading, setPoliciesLoading] = useState(false);
  const [policiesSaving, setPoliciesSaving] = useState(false);
  const [esignItem, setEsignItem] = useState<CentralApprovalItem | null>(null);

  const loadPolicies = useCallback(async () => {
    if (!authToken) return;
    setPoliciesLoading(true);
    try {
      const res = await fetch(`/api/erp/workflow-policies?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ policies?: WorkflowPolicyRule[] }>(res);
      if (res.ok && json.ok && Array.isArray(json.policies) && json.policies.length > 0) {
        setPolicies(json.policies);
      }
    } catch {
      // Keep default policies if offline
    } finally {
      setPoliciesLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    if (activeTab === 'workflow') {
      void loadPolicies();
    }
  }, [activeTab, loadPolicies]);

  const handleSavePolicies = async () => {
    if (!authToken || !isAdmin) return;
    setPoliciesSaving(true);
    try {
      const res = await fetch('/api/erp/workflow-policies', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ orgId: activeOrgId, policies }),
      });
      const json = await parseApiResponse<{ policies?: WorkflowPolicyRule[] }>(res);
      if (!res.ok || !json.ok) {
        notify(json.error || 'Failed to save workflow policies.', 'error');
        return;
      }
      if (json.policies) setPolicies(json.policies);
      notify(json.message || 'Universal workflow policies saved.', 'success');
    } catch {
      notify('Network error saving workflow policies.', 'error');
    } finally {
      setPoliciesSaving(false);
    }
  };

  // ---------------- 5. Enterprise Security Centre ----------------
  const [secHealth, setSecHealth] = useState<SecurityHealthResp>({
    auditIntegrity: null,
    backup: null,
    integrations: [],
    esignRecords: [],
    checkedAt: '',
  });
  const [secLoading, setSecLoading] = useState(false);

  const loadSecurityHealth = useCallback(async () => {
    if (!authToken) return;
    setSecLoading(true);
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const reqs: Array<Promise<Response>> = [
        fetch(`/api/erp/esign/records?orgId=${encodeURIComponent(activeOrgId)}`, { credentials: 'include', headers }),
      ];
      if (isAdmin) {
        reqs.push(
          fetch(`/api/admin/audit-integrity?orgId=${encodeURIComponent(activeOrgId)}`, { credentials: 'include', headers }),
          fetch('/api/admin/backup-status', { credentials: 'include', headers }),
          fetch('/api/admin/integration-status', { credentials: 'include', headers })
        );
      }
      const resps = await Promise.all(reqs);
      const next: SecurityHealthResp = {
        auditIntegrity: null,
        backup: null,
        integrations: [],
        esignRecords: [],
        checkedAt: new Date().toISOString(),
      };
      if (resps[0]?.ok) {
        const es = await parseApiResponse<{ records?: ESignRecord[] }>(resps[0]);
        next.esignRecords = es.ok && Array.isArray(es.records) ? es.records : [];
      }
      if (isAdmin) {
        if (resps[1]?.ok) {
          const ai = await parseApiResponse<NonNullable<SecurityHealthResp['auditIntegrity']>>(resps[1]);
          if (ai.ok) next.auditIntegrity = ai;
        }
        if (resps[2]?.ok) {
          const bk = await parseApiResponse<NonNullable<SecurityHealthResp['backup']>>(resps[2]);
          if (bk.ok) next.backup = bk;
        }
        if (resps[3]?.ok) {
          const ir = await parseApiResponse<{ integrations?: SecurityHealthResp['integrations'] }>(resps[3]);
          next.integrations = ir.ok && Array.isArray(ir.integrations) ? ir.integrations : [];
        }
      }
      setSecHealth(next);
    } catch {
      // Keep prior state honestly
    } finally {
      setSecLoading(false);
    }
  }, [authToken, activeOrgId, isAdmin]);

  useEffect(() => {
    if (activeTab === 'security') {
      void loadSecurityHealth();
    }
  }, [activeTab, loadSecurityHealth]);

  const lockedUsersCount = useMemo(
    () => orgUsers.filter((u) => Boolean(u.lockedUntil && Date.parse(u.lockedUntil) > Date.now())).length,
    [orgUsers]
  );
  const failedAttemptUsers = useMemo(
    () => orgUsers.filter((u) => (u.failedLoginAttempts ?? 0) > 0).length,
    [orgUsers]
  );
  const privilegedUsersCount = useMemo(
    () =>
      orgUsers.filter(
        (u) => u.isSuperAdmin || u.isSuperDeveloper || u.roleTemplate === 'SUPER_ADMIN'
      ).length,
    [orgUsers]
  );
  const openResetCount = useMemo(
    () =>
      passwordResetTickets.filter(
        (t) => t.status === 'PENDING_MANAGER_REVIEW' || t.status === 'PENDING_ADMIN_APPROVAL'
      ).length,
    [passwordResetTickets]
  );

  const toneBadge = (status: string) => {
    if (status === 'HEALTHY' || status === 'ACTIVE' || status === 'ACTUAL') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    }
    if (status === 'CRITICAL' || status === 'HIGH') {
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
    }
    if (status === 'ATTENTION' || status === 'MEDIUM' || status === 'CALCULATED') {
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    }
    if (status === 'PREDICTIVE') {
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800';
    }
    return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  return (
    <div className="space-y-5">
      {/* ==================== 1. ENTERPRISE COMMAND CENTRE (11 INTEGRATED MODULES) ==================== */}
      {activeTab === 'command11' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                  Unified 11-Module Enterprise Command Centre
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  One integrated ERP across 11 operational modules — shared master data, common reference IDs, centralized RBAC, and chained audit trail ({activeOrgId}).
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-mono">
                <span className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  Accessible: <strong>{moduleHealth.filter((m) => m.accessible).length}/11</strong>
                </span>
                <span className="px-2.5 py-1 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                  Pending: <strong>{universalApprovals.length}</strong>
                </span>
                <span className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">
                  Critical Alerts: <strong>{criticalAlerts.filter((a) => a.severity === 'CRITICAL').length}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {moduleHealth.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  disabled={!mod.accessible}
                  onClick={() => mod.accessible && onNavigateModule(mod.primaryRoute)}
                  className={`text-left border rounded-xl p-4 transition-colors space-y-2.5 ${
                    mod.accessible
                      ? 'border-slate-200 dark:border-slate-800 hover:border-blue-600 dark:hover:border-sky-500 bg-white dark:bg-slate-900'
                      : 'border-slate-100 dark:border-slate-800/60 bg-slate-50/70 dark:bg-slate-950/40 opacity-65 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-slate-700">
                          {mod.id}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{mod.refPrefix}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 truncate">
                        {mod.title}
                      </h3>
                    </div>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${toneBadge(mod.status)}`}>
                      {mod.status}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {mod.description}
                  </p>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500">Records</div>
                      <div className="font-mono font-bold text-xs tabular-nums text-slate-900 dark:text-white">
                        {mod.accessible ? mod.recordCount : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Pending</div>
                      <div className="font-mono font-bold text-xs tabular-nums text-amber-600 dark:text-amber-400">
                        {mod.accessible ? mod.pendingCount : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Alerts</div>
                      <div className={`font-mono font-bold text-xs tabular-nums ${mod.alertCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {mod.accessible ? mod.alertCount : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <span className="text-slate-500 truncate pr-2">{mod.statusNote}</span>
                    {mod.accessible && (
                      <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-sky-400 shrink-0">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {criticalAlerts.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-rose-600" />
                  Live Priority Alerts Across Modules ({criticalAlerts.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {criticalAlerts.slice(0, 8).map((alert) => (
                  <div key={alert.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${toneBadge(alert.severity)}`}>
                          {alert.severity}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white truncate">{alert.title}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">{alert.detail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateModule(alert.targetModule)}
                      className="text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Resolve →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. MOBILE & BARCODE OPERATIONS ==================== */}
      {activeTab === 'barcode' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-blue-700 dark:text-sky-400" />
                  Mobile &amp; Barcode Operations Hub
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Camera QR/barcode scanning &amp; USB/Bluetooth handheld wedge support for Warehouse, QC Lab, Manufacturing, Maintenance, and Security Gate.
                </p>
              </div>
              <button
                type="button"
                onClick={() => launchScanner(undefined, undefined)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shrink-0"
              >
                <ScanLine className="w-4 h-4" />
                Launch Camera / Scanner
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickScanInput.trim()) return;
                launchScanner(quickScanInput.trim());
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                data-scan-input="true"
                value={quickScanInput}
                onChange={(e) => setQuickScanInput(e.target.value)}
                placeholder="Scan or type Batch No., Equipment ID, Material Code, or Gate Pass No..."
                className="flex-1 h-10 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold"
              >
                <ScanLine className="w-3.5 h-3.5" />
                Resolve Code
              </button>
            </form>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
              {(
                [
                  { id: 'ALL', label: 'All Operations', icon: QrCode },
                  { id: 'WAREHOUSE', label: 'Warehouse', icon: Boxes },
                  { id: 'QC_LAB', label: 'QC / LIMS', icon: FlaskConical },
                  { id: 'MANUFACTURING', label: 'Manufacturing', icon: Activity },
                  { id: 'MAINTENANCE', label: 'Maintenance', icon: Wrench },
                  { id: 'SECURITY_GATE', label: 'Security Gate', icon: ShieldCheck },
                ] as const
              ).map((d) => {
                const Icon = d.icon;
                const active = barcodeDomain === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setBarcodeDomain(d.id)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border font-medium transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-sky-300 dark:border-sky-500'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{d.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredBarcodeItems.map((item) => (
                <div
                  key={item.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col justify-between gap-2.5 bg-slate-50/50 dark:bg-slate-950/40"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold text-slate-500">
                        {item.domain.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] font-mono font-semibold text-blue-700 dark:text-sky-400">
                        {item.status}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{item.subtitle}</div>
                    <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 mt-1.5">
                      Code: <strong>{item.code}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => launchScanner(item.code, item.preferredScanType)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold"
                    >
                      <ScanLine className="w-3 h-3" />
                      Scan / Label
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateModule(item.targetModule)}
                      className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                    >
                      Module →
                    </button>
                  </div>
                </div>
              ))}
              {filteredBarcodeItems.length === 0 && (
                <div className="col-span-full py-10 text-center text-xs text-slate-500">
                  No scannable records available in this domain for your current permissions.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3. AI DECISION INTELLIGENCE ==================== */}
      {activeTab === 'ai_intel' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  AI Decision Intelligence &amp; Operational Radar
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Strictly derived from live tenant records ({activeOrgId}). Every insight clearly separates <strong>ACTUAL</strong> facts, <strong>CALCULATED</strong> metrics, and <strong>PREDICTIVE</strong> estimates — AI never approves or modifies regulated records.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportTableToExcel(
                    'Decision Intelligence',
                    ['Category', 'Data Basis', 'Severity', 'Title', 'Detail', 'Metric', 'Est. Impact (INR)'],
                    aiInsights.map((i) => [
                      i.category,
                      i.dataBasis,
                      i.severity,
                      i.title,
                      i.detail,
                      i.metricLabel,
                      i.estimatedImpactInr ?? '',
                    ]),
                    `Decision_Intelligence_${activeOrgId}${isGuestMode ? '_DEMO' : ''}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                <div className="text-[11px] text-slate-500">Shortage Predictions</div>
                <div className="text-lg font-bold font-mono text-rose-600 mt-1">
                  {aiInsights.filter((i) => i.category === 'SHORTAGE').length}
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                <div className="text-[11px] text-slate-500">Cost-Saving Signals</div>
                <div className="text-lg font-bold font-mono text-amber-600 mt-1">
                  {aiInsights.filter((i) => i.category === 'COST_SAVING').length}
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                <div className="text-[11px] text-slate-500">Abnormalities Detected</div>
                <div className="text-lg font-bold font-mono text-blue-700 dark:text-sky-400 mt-1">
                  {aiInsights.filter((i) => i.category === 'ABNORMALITY').length}
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                <div className="text-[11px] text-slate-500">Est. Value Exposure / Savings</div>
                <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                  ₹{totalEstimatedImpact.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'SHORTAGE', 'COST_SAVING', 'ABNORMALITY', 'RECOMMENDATION'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAiFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    aiFilter === cat
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-600 dark:border-sky-600'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat.replace(/_/g, ' ')}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filteredAiInsights.map((insight) => (
                <div
                  key={insight.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 bg-slate-50/40 dark:bg-slate-950/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${toneBadge(insight.severity)}`}>
                        {insight.severity}
                      </span>
                      <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${toneBadge(insight.dataBasis)}`}>
                        {insight.dataBasis}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {insight.category.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                      {insight.metricLabel}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{insight.title}</div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{insight.detail}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                    <span className="font-mono text-slate-500">
                      {insight.refNo ? `Ref: ${insight.refNo}` : 'Tenant Analytics'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateModule(insight.targetModule)}
                      className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-sky-400 hover:underline"
                    >
                      Open {insight.targetModule.toUpperCase()} <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. UNIVERSAL WORKFLOW AUTOMATION ENGINE ==================== */}
      {activeTab === 'workflow' && (
        <div className="space-y-5">
          {/* Unified Approval Queue */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-blue-700 dark:text-sky-400" />
                  Universal Approval Queue ({universalApprovals.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Shared approval engine across Procurement, Finance, Quality, HR, Projects &amp; Enterprise Suite — enforcing Maker-Checker separation and password-verified E-Sign.
                </p>
              </div>
              <span className="text-xs font-mono text-amber-700 dark:text-amber-300">
                {universalApprovals.filter((a) => a.isOverdue).length} overdue &gt; SLA
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2.5 px-4">Reference</th>
                    <th className="py-2.5 px-3">Department / Domain</th>
                    <th className="py-2.5 px-3">Summary</th>
                    <th className="py-2.5 px-3">Maker</th>
                    <th className="py-2.5 px-3">Age</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {universalApprovals.slice(0, 15).map((item) => {
                    const suiteCanDirectEsign =
                      isSuiteModuleKey(item.sourceModule) && item.canApprove && !item.isSelfMaker && !isGuestMode;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">{item.refNo}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">{item.domain}</td>
                        <td className="py-2.5 px-3 max-w-xs truncate">{item.title}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">{item.makerName}</td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          <span className={item.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-500'}>
                            {item.ageHours}h
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {suiteCanDirectEsign && (
                              <button
                                type="button"
                                onClick={() => setEsignItem(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                E-Sign
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onNavigateModule(item.sourceModule)}
                              className="text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline"
                            >
                              Open →
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {universalApprovals.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No pending approvals require attention across your authorized modules.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Configurable Approval Policy Matrix */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Workflow className="w-4 h-4 text-blue-700 dark:text-sky-400" />
                  Configurable Workflow Policy Engine ({activeOrgId})
                </h3>
                <p className="text-xs text-slate-500">
                  Server-persisted SLA, E-Sign requirement, Maker-Checker, escalation tier &amp; delegation rules. {isAdmin ? 'Changes are logged to the immutable audit trail.' : 'Read-only view (Admin privileges required to modify).'}
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  disabled={policiesSaving || policiesLoading}
                  onClick={() => void handleSavePolicies()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {policiesSaving ? 'Saving...' : 'Save Workflow Policies'}
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2.5 px-4">Department / Process</th>
                    <th className="py-2.5 px-3">SLA (hrs)</th>
                    <th className="py-2.5 px-3 text-center">E-Sign</th>
                    <th className="py-2.5 px-3 text-center">Maker-Checker</th>
                    <th className="py-2.5 px-3">Escalation Role</th>
                    <th className="py-2.5 px-3 text-center">Auto-Reminder</th>
                    <th className="py-2.5 px-3 text-center">Delegation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {policies.map((p, idx) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4 font-semibold whitespace-nowrap">{p.label}</td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={1}
                          max={720}
                          disabled={!isAdmin}
                          value={p.slaHours}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(720, Number(e.target.value) || 24));
                            setPolicies((prev) => prev.map((row, i) => (i === idx ? { ...row, slaHours: val } : row)));
                          }}
                          className="w-20 h-8 px-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={p.requireESign}
                          onChange={(e) =>
                            setPolicies((prev) => prev.map((row, i) => (i === idx ? { ...row, requireESign: e.target.checked } : row)))
                          }
                          className="accent-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={p.makerChecker}
                          onChange={(e) =>
                            setPolicies((prev) => prev.map((row, i) => (i === idx ? { ...row, makerChecker: e.target.checked } : row)))
                          }
                          className="accent-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={p.escalationRole}
                          onChange={(e) =>
                            setPolicies((prev) => prev.map((row, i) => (i === idx ? { ...row, escalationRole: e.target.value } : row)))
                          }
                          className="w-44 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={p.autoReminder}
                          onChange={(e) =>
                            setPolicies((prev) => prev.map((row, i) => (i === idx ? { ...row, autoReminder: e.target.checked } : row)))
                          }
                          className="accent-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={p.delegationEnabled}
                          onChange={(e) =>
                            setPolicies((prev) => prev.map((row, i) => (i === idx ? { ...row, delegationEnabled: e.target.checked } : row)))
                          }
                          className="accent-blue-700"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* All 10 Cross-Module Automated Workflows */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                10 Cross-Module Automation Blueprints
              </h3>
              <p className="text-xs text-slate-500">
                Click any stage to navigate directly to the linked transaction screen.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {CROSS_MODULE_AUTOMATIONS_10.map((wf) => (
                <div key={wf.id} className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {wf.number}. {wf.title}
                    </span>
                    {wf.requireESign && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                        <Lock className="w-2.5 h-2.5" /> E-Sign
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">Trigger: {wf.trigger}</div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {wf.stages.map((st, idx) => {
                      const allowed = can(st.module, 'view');
                      return (
                        <React.Fragment key={`${wf.id}-${st.label}`}>
                          <button
                            type="button"
                            disabled={!allowed}
                            onClick={() => allowed && onNavigateModule(st.module)}
                            className={`text-[11px] px-2 py-0.5 rounded border ${
                              allowed
                                ? 'border-slate-200 dark:border-slate-700 hover:border-blue-600 text-slate-700 dark:text-slate-200'
                                : 'border-slate-100 dark:border-slate-800 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            {st.label}
                          </button>
                          {idx < wf.stages.length - 1 && (
                            <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 5. ENTERPRISE SECURITY CENTRE ==================== */}
      {activeTab === 'security' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  Enterprise Security Centre
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live identity, access, SHA-256 audit chain integrity, backup snapshot, E-Sign verification, and honest server-verified integration health ({activeOrgId}).
                </p>
              </div>
              <button
                type="button"
                disabled={secLoading}
                onClick={() => void loadSecurityHealth()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${secLoading ? 'animate-spin' : ''}`} />
                Re-Verify Live Posture
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>SHA-256 Audit Chain</span>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className={`text-lg font-bold font-mono mt-1 ${secHealth.auditIntegrity?.chainValid ? 'text-emerald-600' : 'text-slate-800 dark:text-white'}`}>
                  {isAdmin ? (secHealth.auditIntegrity ? (secHealth.auditIntegrity.chainValid ? 'Verified' : 'Check') : '...') : 'Admin Only'}
                </div>
                <div className="text-[11px] text-slate-500">{auditLogs.length} audit entries visible</div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>Backup Snapshot</span>
                  <HardDriveDownload className="w-3.5 h-3.5 text-blue-700 dark:text-sky-400" />
                </div>
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-1">
                  {isAdmin ? (secHealth.backup?.backupExists ? 'Ready' : secHealth.backup?.primaryExists ? 'Primary' : 'Init') : 'Admin Only'}
                </div>
                <div className="text-[11px] text-slate-500">Atomic temp-rename store</div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>Identity &amp; Lockouts</span>
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                </div>
                <div className={`text-lg font-bold font-mono mt-1 ${lockedUsersCount > 0 ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>
                  {lockedUsersCount} locked
                </div>
                <div className="text-[11px] text-slate-500">
                  {failedAttemptUsers} failed-try · {openResetCount} reset tickets
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="flex items-center justify-between text-slate-500 text-[11px]">
                  <span>Verified E-Signs</span>
                  <PlugZap className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                  {secHealth.esignRecords.length}
                </div>
                <div className="text-[11px] text-slate-500">
                  {privilegedUsersCount} privileged admin user(s)
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
              {INTERNAL_ESIGN_NOTICE.note}
            </div>

            {isAdmin ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Honest Integration Health */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center justify-between">
                    <span>Integration Health (Server-Verified)</span>
                    <button
                      type="button"
                      onClick={() => onNavigateModule('admin')}
                      className="text-[11px] font-semibold text-blue-700 dark:text-sky-400 hover:underline"
                    >
                      Manage Hub →
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
                    {secHealth.integrations.map((row) => (
                      <div key={row.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{row.name}</div>
                          <div className="text-[10px] text-slate-500 truncate">{row.detail}</div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 ${
                            row.status === 'ACTIVE' ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        >
                          {row.status === 'ACTIVE' ? <CheckCircle2 className="w-3 h-3" /> : <TriangleAlert className="w-3 h-3" />}
                          {row.status === 'ACTIVE' ? 'Active' : 'Pending'}
                        </span>
                      </div>
                    ))}
                    {secHealth.integrations.length === 0 && (
                      <div className="py-6 text-center text-slate-500">Loading integration checks...</div>
                    )}
                  </div>
                </div>

                {/* Recent Verified E-Signs */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center justify-between">
                    <span>Recent Password-Verified E-Signs</span>
                    <button
                      type="button"
                      onClick={() => onNavigateModule('admin')}
                      className="text-[11px] font-semibold text-blue-700 dark:text-sky-400 hover:underline"
                    >
                      Full Report →
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
                    {secHealth.esignRecords.slice(0, 8).map((rec) => (
                      <div key={rec.id} className="px-4 py-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold">{rec.recordRef}</span>
                          <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">{rec.decision}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {rec.approverName} · {rec.moduleLabel} · SHA256: <span className="font-mono">{rec.documentHashSha256.slice(0, 12)}</span>
                        </div>
                      </div>
                    ))}
                    {secHealth.esignRecords.length === 0 && (
                      <div className="py-6 text-center text-slate-500">No password-verified E-Signs recorded yet.</div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                Signed in as <strong>{activeUser?.name}</strong> ({activeUser?.roleTitle}). Tenant-level audit chain integrity, backup diagnostics, and integration probes are restricted to Organisation Super Admin / Super-Super Admin.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reusable Scanner Modal for Mobile & Barcode Operations */}
      <UniversalScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        initialCode={scannerCode}
        preferredType={scannerPrefType}
        onNavigateModule={onNavigateModule}
      />

      {/* Reusable E-Sign Modal for Direct Workflow Approvals */}
      {esignItem && isSuiteModuleKey(esignItem.sourceModule) && (
        <ESignApprovalModal
          open={Boolean(esignItem)}
          title={`E-Sign Approval — ${esignItem.refNo}`}
          moduleKey={esignItem.sourceModule}
          moduleLabel={esignItem.domain}
          recordId={
            suiteRecords.find((r) => r.recordCode === esignItem.refNo && r.organisation_id === activeOrgId)?.id ||
            esignItem.id.replace(/^suite-/, '')
          }
          recordRef={esignItem.refNo}
          stage="WORKFLOW_APPROVAL"
          documentSnapshot={{ refNo: esignItem.refNo, title: esignItem.title, status: esignItem.status }}
          onClose={() => setEsignItem(null)}
          onSuccess={({ decision }) => {
            notify(`E-Sign recorded (${decision.replace(/_/g, ' ')}) for ${esignItem.refNo}.`, 'success');
            setEsignItem(null);
            void refreshActiveUserStatus();
          }}
        />
      )}
    </div>
  );
};
