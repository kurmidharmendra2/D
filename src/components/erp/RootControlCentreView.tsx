import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CreditCard,
  Crown,
  Database,
  Eye,
  FileText,
  GitBranch,
  History,
  KeyRound,
  LayoutGrid,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  ADMIN_AUTHORITY_HIERARCHY,
  ROOT_CONTROL_SECTIONS,
  type PublicRootUiConfig,
  type RootConfigVersion,
  type RootControlConfig,
  type RootControlSectionId,
  type RootImpactResult,
} from '../../config/rootControl.config';
import type { ErpUser } from '../../types/erp';
import {
  RootFormBuilder,
  RootLayoutBuilder,
  RootMasterBuilder,
  RootModuleBuilder,
} from './RootBuildersPanel';
import { SuperIntegrationHubPanel } from './SuperIntegrationHubPanel';
import { SystemDiagnosticsPanel } from './SystemDiagnosticsPanel';
import { GuestDemoApprovalsPanel } from './GuestDemoApprovalsPanel';
import { PricingManagementPanel } from './PricingManagementPanel';
import { parseApiResponse } from '../../utils/safeFetchJson';

interface TableStat {
  table: string;
  group: string;
  records: number;
  retentionProtected: boolean;
}

interface SecuritySnapshot {
  totalUsers: number;
  rootAccounts: number;
  superAdmins: number;
  lockedAccounts: number;
  pendingApprovals: number;
  totalESigns: number;
  activeOrgId: string;
}

interface PendingReauth {
  title: string;
  description: string;
  onConfirm: (password: string) => Promise<void>;
}

const SECTION_ICONS: Record<RootControlSectionId, React.FC<{ className?: string }>> = {
  global_settings: Settings,
  module_builder: Sliders,
  master_builder: Database,
  layout_builder: LayoutGrid,
  form_builder: FileText,
  workflow_builder: GitBranch,
  role_builder: Users,
  database_admin: Database,
  integrations: Activity,
  dashboard_builder: BarChart3,
  report_builder: FileText,
  notifications: Bell,
  security_centre: Shield,
  backup_recovery: History,
  system_health: Activity,
  audit_history: History,
  guest_demo_approvals: Eye,
  pricing_management: CreditCard,
};

export const RootControlCentreView: React.FC = () => {
  const { authToken, isSuperSuperAdmin, notify, applyPublishedRootUi } = useErp();
  const [section, setSection] = useState<RootControlSectionId>('global_settings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [config, setConfig] = useState<RootControlConfig | null>(null);
  const [history, setHistory] = useState<RootConfigVersion[]>([]);
  const [tableStats, setTableStats] = useState<TableStat[]>([]);
  const [backupMeta, setBackupMeta] = useState<Record<string, unknown> | null>(null);
  const [auditIntegrity, setAuditIntegrity] = useState<{ intact?: boolean; totalChecked?: number; brokenCount?: number } | null>(null);
  const [users, setUsers] = useState<ErpUser[]>([]);
  const [securitySnap, setSecuritySnap] = useState<SecuritySnapshot | null>(null);
  const [reauth, setReauth] = useState<PendingReauth | null>(null);
  const [reauthPwd, setReauthPwd] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [diffVersionId, setDiffVersionId] = useState<string | null>(null);
  const [pendingGuestDemoCount, setPendingGuestDemoCount] = useState<number>(0);

  // Local migration draft inputs
  const [migTitle, setMigTitle] = useState('');
  const [migEntity, setMigEntity] = useState('stockBatches');
  const [migField, setMigField] = useState('');
  const [migSummary, setMigSummary] = useState('');

  // Backup label
  const [backupLabel, setBackupLabel] = useState('');

  // Reset password draft
  const [resetTarget, setResetTarget] = useState<ErpUser | null>(null);
  const [tempPassword, setTempPassword] = useState('');

  const apiCall = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const resp = await fetch(url, {
        credentials: 'include',
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(init?.headers ?? {}),
        },
      });
      const json = await parseApiResponse<T>(resp);
      if (!resp.ok || json.ok === false) {
        throw new Error(json.error || `Request failed (${resp.status})`);
      }
      return json as T;
    },
    [authToken]
  );

  const loadState = useCallback(async () => {
    if (!authToken || !isSuperSuperAdmin) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await apiCall<{
        ok: true;
        config: RootControlConfig;
        history: RootConfigVersion[];
        tableStats: TableStat[];
        backupMeta: Record<string, unknown> | null;
        auditIntegrity: { intact?: boolean; totalChecked?: number; brokenCount?: number };
        users: ErpUser[];
        securitySnapshot: SecuritySnapshot;
      }>('/api/root-control/state');
      setConfig(data.config);
      setHistory(data.history ?? []);
      setTableStats(data.tableStats ?? []);
      setBackupMeta(data.backupMeta ?? null);
      setAuditIntegrity(data.auditIntegrity ?? null);
      setUsers(data.users ?? []);
      setSecuritySnap(data.securitySnapshot ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Module 12 state.');
    } finally {
      setLoading(false);
    }
  }, [apiCall, authToken, isSuperSuperAdmin]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const publishSection = useCallback(
    async (
      apiSection: string,
      value: unknown,
      summary: string,
      requiresReauth: boolean
    ) => {
      const execute = async (confirmPassword?: string) => {
        try {
          setSaving(true);
          const res = await apiCall<{
            ok: true;
            message: string;
            config: RootControlConfig;
            publicUi?: PublicRootUiConfig;
            historyEntry?: RootConfigVersion;
          }>(`/api/root-control/section/${encodeURIComponent(apiSection)}`, {
            method: 'PUT',
            body: JSON.stringify({ value, summary, confirmPassword }),
          });
          setConfig(res.config);
          if (res.publicUi) applyPublishedRootUi(res.publicUi);
          if (res.historyEntry) setHistory((prev) => [res.historyEntry!, ...prev]);
          notify(res.message, 'success');
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to publish configuration.';
          notify(msg, 'error');
          throw err;
        } finally {
          setSaving(false);
        }
      };

      if (requiresReauth && config?.security.requireReauthForCriticalConfig) {
        setReauthPwd('');
        setReauthError(null);
        setReauth({
          title: `Re-authenticate to Publish "${apiSection}"`,
          description: `Confirm your Super-Super Admin password to persist: ${summary}`,
          onConfirm: (pwd) => execute(pwd),
        });
      } else {
        await execute();
      }
    },
    [apiCall, applyPublishedRootUi, config?.security.requireReauthForCriticalConfig, notify]
  );

  const checkImpact = useCallback(
    async (targetKey: string): Promise<RootImpactResult | null> => {
      try {
        const res = await apiCall<{ ok: true; impact: RootImpactResult }>('/api/root-control/impact-check', {
          method: 'POST',
          body: JSON.stringify({ targetType: 'MODULE', targetKey }),
        });
        return res.impact;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Impact check failed.', 'error');
        return null;
      }
    },
    [apiCall, notify]
  );

  const submitReauth = async () => {
    if (!reauth) return;
    if (!reauthPwd.trim()) {
      setReauthError('Enter your password to authorize this change.');
      return;
    }
    try {
      setReauthError(null);
      await reauth.onConfirm(reauthPwd);
      setReauth(null);
      setReauthPwd('');
    } catch (err) {
      setReauthError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  if (!isSuperSuperAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">SUPER-SUPER ADMIN Authority Required</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Module 12 (Master System Owner & Root Control) is strictly restricted to the active SUPER-SUPER ADMIN account and enforced server-side.
        </p>
      </div>
    );
  }

  if (loading || !config) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
        {errorMsg ? <span className="text-rose-600 font-semibold">{errorMsg}</span> : 'Loading Module 12 Root Control Centre...'}
      </div>
    );
  }

  const activeSectionMeta = ROOT_CONTROL_SECTIONS.find((s) => s.id === section)!;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-slate-950 text-white rounded-xl p-4 lg:p-5 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-bold tracking-tight">MODULE 12 — Super-Super Admin Control Centre</h1>
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                ROOT v{config.version}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate">
              Last published by {config.publishedBy} · {new Date(config.publishedAt).toLocaleString()} · Historical GMP & financial records protected.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadState()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-700 hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await apiCall<{ ok: true; message: string; historyEntry: RootConfigVersion }>('/api/root-control/backup/create', {
                  method: 'POST',
                  body: JSON.stringify({ label: `Quick Root Snapshot (v${config.version})` }),
                });
                setHistory((prev) => [res.historyEntry, ...prev]);
                notify(res.message, 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Backup failed.', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Backup Config
          </button>
        </div>
      </div>

      {/* Main Split: 16 Sections Navigation + Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 space-y-0.5">
          {ROOT_CONTROL_SECTIONS.map((s) => {
            const Icon = SECTION_ICONS[s.id];
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="font-mono text-[10px] opacity-70 w-4">{s.index}.</span>
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{s.shortLabel}</span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  {s.id === 'guest_demo_approvals' && pendingGuestDemoCount > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono ${active ? 'bg-white/25 text-white' : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'}`}>
                      {pendingGuestDemoCount}
                    </span>
                  )}
                  {s.requiresReauth && <KeyRound className="w-3 h-3 opacity-60" />}
                </span>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 lg:p-5 space-y-4 min-w-0">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono text-blue-600 dark:text-sky-400 font-semibold">
                SECTION {activeSectionMeta.index} / {ROOT_CONTROL_SECTIONS.length}
              </div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{activeSectionMeta.label}</h2>
              <p className="text-xs text-slate-500">{activeSectionMeta.description}</p>
            </div>
            {activeSectionMeta.requiresReauth && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                <KeyRound className="w-3 h-3" /> Password Re-Auth Enforced
              </span>
            )}
          </div>

          {/* 1. Global System Configuration */}
          {section === 'global_settings' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {[
                  { key: 'companyName', label: 'Company Name' },
                  { key: 'legalEntity', label: 'Legal Entity' },
                  { key: 'financialYear', label: 'Financial Year' },
                  { key: 'timezone', label: 'Timezone' },
                  { key: 'loginHeadline', label: 'Login Screen Headline' },
                  { key: 'loginSubtitle', label: 'Login Screen Subtitle' },
                  { key: 'emailTemplateHeader', label: 'Email Template Header' },
                  { key: 'printTemplateFooter', label: 'Print / PDF Footer' },
                  { key: 'pdfWatermarkText', label: 'PDF Watermark Text' },
                  { key: 'primaryBrandTag', label: 'Brand Tag' },
                ].map((f) => (
                  <label key={f.key} className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">{f.label}</span>
                    <input
                      value={String(config.globalSettings[f.key as keyof typeof config.globalSettings] ?? '')}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          globalSettings: { ...config.globalSettings, [f.key]: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </label>
                ))}
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Currency</span>
                  <select
                    value={config.globalSettings.currency}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        globalSettings: { ...config.globalSettings, currency: e.target.value as RootControlConfig['globalSettings']['currency'] },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Date Format</span>
                  <select
                    value={config.globalSettings.dateFormat}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        globalSettings: { ...config.globalSettings, dateFormat: e.target.value as RootControlConfig['globalSettings']['dateFormat'] },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Plants (comma separated)</span>
                  <input
                    value={config.globalSettings.plants.join(', ')}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        globalSettings: {
                          ...config.globalSettings,
                          plants: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Global Business Rules (one per line)</span>
                  <textarea
                    rows={4}
                    value={config.globalSettings.globalBusinessRules.join('\n')}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        globalSettings: {
                          ...config.globalSettings,
                          globalBusinessRules: e.target.value.split('\n').filter((s) => s.trim().length > 0),
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void publishSection('globalSettings', config.globalSettings, 'Updated Global System Configuration', false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> Save & Publish Global Config
              </button>
            </div>
          )}

          {/* 2. Module Builder */}
          {section === 'module_builder' && (
            <RootModuleBuilder
              modules={config.modules}
              saving={saving}
              onSave={(next, summary) => void publishSection('modules', next, summary, true)}
              onCheckImpact={checkImpact}
            />
          )}

          {/* 3. Master Builder */}
          {section === 'master_builder' && (
            <RootMasterBuilder
              masters={config.masters}
              saving={saving}
              onSave={(next, summary) => void publishSection('masters', next, summary, true)}
            />
          )}

          {/* 4. Drag-and-Drop Layout Builder */}
          {section === 'layout_builder' && (
            <RootLayoutBuilder
              layout={config.layout}
              saving={saving}
              onSave={(next, summary) => void publishSection('layout', next, summary, false)}
            />
          )}

          {/* 5. Form Builder */}
          {section === 'form_builder' && (
            <RootFormBuilder
              forms={config.forms}
              saving={saving}
              onSave={(next, summary) => void publishSection('forms', next, summary, false)}
            />
          )}

          {/* 6. Workflow Builder */}
          {section === 'workflow_builder' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      workflows: [
                        ...config.workflows,
                        {
                          id: `wf-${Date.now().toString(36)}`,
                          name: 'New Approval Workflow',
                          domain: 'CUSTOM',
                          moduleKey: 'admin',
                          triggerCondition: 'Manual submission',
                          rejectionAction: 'RETURN_TO_MAKER',
                          escalationRole: 'SUPER_ADMIN',
                          allowDelegation: true,
                          notifyEmail: true,
                          notifyInApp: true,
                          enabled: true,
                          levels: [
                            { level: 1, label: 'Approver Level 1', approverRole: 'DEPARTMENT_ADMIN', approvalLimitInr: 100000, requireESign: true, requirePassword: true, slaHours: 24 },
                          ],
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Workflow
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void publishSection('workflows', config.workflows, `Published ${config.workflows.length} approval workflows`, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> Publish Workflows (Re-auth)
                </button>
              </div>
              {config.workflows.map((wf) => (
                <div key={wf.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={wf.name}
                      onChange={(e) => setConfig({ ...config, workflows: config.workflows.map((x) => (x.id === wf.id ? { ...x, name: e.target.value } : x)) })}
                      className="flex-1 min-w-[200px] font-bold px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={wf.allowDelegation} onChange={() => setConfig({ ...config, workflows: config.workflows.map((x) => (x.id === wf.id ? { ...x, allowDelegation: !x.allowDelegation } : x)) })} />
                      Delegation
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={wf.enabled} onChange={() => setConfig({ ...config, workflows: config.workflows.map((x) => (x.id === wf.id ? { ...x, enabled: !x.enabled } : x)) })} />
                      Enabled
                    </label>
                    <button type="button" onClick={() => setConfig({ ...config, workflows: config.workflows.filter((x) => x.id !== wf.id) })} className="text-rose-500 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="space-y-1.5 pl-2 border-l-2 border-blue-500/40">
                    {wf.levels.map((lv, idx) => (
                      <div key={lv.level} className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] font-bold w-8">L{lv.level}</span>
                        <input
                          value={lv.label}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              workflows: config.workflows.map((x) =>
                                x.id === wf.id
                                  ? { ...x, levels: x.levels.map((l, i) => (i === idx ? { ...l, label: e.target.value } : l)) }
                                  : x
                              ),
                            })
                          }
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <span className="font-mono text-[10px] text-slate-500">SLA {lv.slaHours}h</span>
                        <label className="inline-flex items-center gap-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={lv.requireESign}
                            onChange={() =>
                              setConfig({
                                ...config,
                                workflows: config.workflows.map((x) =>
                                  x.id === wf.id
                                    ? { ...x, levels: x.levels.map((l, i) => (i === idx ? { ...l, requireESign: !l.requireESign } : l)) }
                                    : x
                                ),
                              })
                            }
                          />
                          E-Sign
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 7. Role & Permission Builder (7-Tier Hierarchy + Protected Root IAM) */}
          {section === 'role_builder' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">7-Tier Administrative Authority Hierarchy</h3>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void publishSection('roles', config.roles, 'Updated 7-tier role definitions', true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> Publish Roles (Re-auth)
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Rank</th>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-3 py-2">Data Scope</th>
                      <th className="px-3 py-2">MFA</th>
                      <th className="px-3 py-2">Protection</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {config.roles.map((r, i) => {
                      const tier = ADMIN_AUTHORITY_HIERARCHY.find((t) => t.id === r.hierarchyTier);
                      return (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-mono font-bold">#{tier?.rank ?? i + 1}</td>
                          <td className="px-3 py-2">
                            <div className="font-bold text-slate-900 dark:text-white">{r.name}</div>
                            <div className="text-[11px] text-slate-500">{r.description}</div>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">{r.dataScope}</td>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              disabled={r.isSystemLocked}
                              checked={r.requiresMfa}
                              onChange={() =>
                                setConfig({
                                  ...config,
                                  roles: config.roles.map((x) => (x.id === r.id ? { ...x, requiresMfa: !x.requiresMfa } : x)),
                                })
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            {r.isSystemLocked ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                <Lock className="w-3 h-3" /> Immutable Root
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-500">Configurable</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Protected Account Controls ({users.length} Users)</h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 sticky top-0 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Org</th>
                        <th className="px-3 py-2">Role</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Root Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-3 py-2 font-semibold">{u.name} {u.isSuperDeveloper && <span className="ml-1 text-[10px] text-amber-600 font-bold">ROOT</span>}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">{u.organisation_id}</td>
                          <td className="px-3 py-2">{u.roleTitle}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">{u.status}</td>
                          <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setTempPassword('');
                              }}
                              className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
                            >
                              Reset Pwd
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const act = u.status === 'SUSPENDED' ? 'RESTORE' : 'SUSPEND';
                                setReauthPwd('');
                                setReauthError(null);
                                setReauth({
                                  title: `${act} ${u.name}`,
                                  description: `Confirm your Super-Super Admin password to ${act.toLowerCase()} this account.`,
                                  onConfirm: async (pwd) => {
                                    const res = await apiCall<{ ok: true; message: string; users: ErpUser[] }>('/api/root-control/users/action', {
                                      method: 'POST',
                                      body: JSON.stringify({ userId: u.id, action: act, confirmPassword: pwd }),
                                    });
                                    setUsers(res.users);
                                    notify(res.message, 'success');
                                  },
                                });
                              }}
                              className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900 text-[11px]"
                            >
                              {u.status === 'SUSPENDED' ? 'Restore' : 'Suspend'}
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

          {/* 8. Database Administration */}
          {section === 'database_admin' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs">
                <input value={migTitle} onChange={(e) => setMigTitle(e.target.value)} placeholder="Migration title..." className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <input value={migEntity} onChange={(e) => setMigEntity(e.target.value)} placeholder="Target table/entity" className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <input value={migField} onChange={(e) => setMigField(e.target.value)} placeholder="New field name" className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiCall<{ ok: true; message: string; config: RootControlConfig }>('/api/root-control/migrations', {
                        method: 'POST',
                        body: JSON.stringify({ title: migTitle, targetEntity: migEntity, fieldName: migField, changeSummary: migSummary }),
                      });
                      setConfig(res.config);
                      setMigTitle('');
                      setMigField('');
                      setMigSummary('');
                      notify(res.message, 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Migration failed.', 'error');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  Validate Migration
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Schema Migration Queue (Non-destructive & Rollback Ready)</div>
                {config.migrations.map((m) => (
                  <div key={m.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold">{m.title} <span className="font-mono text-[10px] ml-1 text-blue-600">{m.status}</span></div>
                      <div className="text-[11px] text-slate-500">{m.targetEntity} · {m.validationNotes.join(' · ')}</div>
                    </div>
                    <div className="flex gap-1.5">
                      {m.status === 'VALIDATED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReauthPwd('');
                            setReauthError(null);
                            setReauth({
                              title: `Apply Migration ${m.id}`,
                              description: `Confirm password to apply "${m.title}" safely.`,
                              onConfirm: async (pwd) => {
                                const res = await apiCall<{ ok: true; message: string; config: RootControlConfig }>(`/api/root-control/migrations/${m.id}/transition`, {
                                  method: 'POST',
                                  body: JSON.stringify({ mode: 'APPLY', confirmPassword: pwd }),
                                });
                                setConfig(res.config);
                                notify(res.message, 'success');
                              },
                            });
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                        >
                          Apply
                        </button>
                      )}
                      {m.status === 'APPLIED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReauthPwd('');
                            setReauthError(null);
                            setReauth({
                              title: `Rollback Migration ${m.id}`,
                              description: `Confirm password to roll back "${m.title}".`,
                              onConfirm: async (pwd) => {
                                const res = await apiCall<{ ok: true; message: string; config: RootControlConfig }>(`/api/root-control/migrations/${m.id}/transition`, {
                                  method: 'POST',
                                  body: JSON.stringify({ mode: 'ROLLBACK', confirmPassword: pwd }),
                                });
                                setConfig(res.config);
                                notify(res.message, 'success');
                              },
                            });
                          }}
                          className="px-2.5 py-1 rounded border border-amber-500 text-amber-700 dark:text-amber-300 font-semibold"
                        >
                          Rollback
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 sticky top-0 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-1.5 text-left">Table</th>
                      <th className="px-3 py-1.5 text-left">Domain</th>
                      <th className="px-3 py-1.5 text-right">Records</th>
                      <th className="px-3 py-1.5 text-right">Retention Guard</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tableStats.map((t) => (
                      <tr key={t.table}>
                        <td className="px-3 py-1.5 font-mono">{t.table}</td>
                        <td className="px-3 py-1.5">{t.group}</td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold">{t.records}</td>
                        <td className="px-3 py-1.5 text-right text-[11px]">{t.retentionProtected ? '🔒 Immutable' : 'Mutable'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 9. API & Integration Manager (reuses live SuperIntegrationHubPanel) */}
          {section === 'integrations' && <SuperIntegrationHubPanel />}

          {/* 10. Dashboard Builder */}
          {section === 'dashboard_builder' && (
            <div className="space-y-3 text-xs">
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      dashboards: [
                        ...config.dashboards,
                        { id: `dsh-${Date.now().toString(36)}`, name: 'New Custom Dashboard', targetRole: 'DEPARTMENT_ADMIN', description: 'Role-scoped KPI board', enabled: true, kpis: [], charts: [] },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Dashboard
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void publishSection('dashboards', config.dashboards, 'Published custom dashboards', false)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> Save Dashboards
                </button>
              </div>
              {config.dashboards.map((d) => (
                <div key={d.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-2">
                    <input value={d.name} onChange={(e) => setConfig({ ...config, dashboards: config.dashboards.map((x) => (x.id === d.id ? { ...x, name: e.target.value } : x)) })} className="flex-1 font-bold px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                    <span className="font-mono text-[10px] text-slate-500">{d.kpis.length} KPIs · {d.charts.length} charts</span>
                    <button type="button" onClick={() => setConfig({ ...config, dashboards: config.dashboards.filter((x) => x.id !== d.id) })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {d.kpis.map((k) => <span key={k.id} className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300 font-mono text-[10px]">{k.label}: {k.formula}</span>)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 11. Report Builder */}
          {section === 'report_builder' && (
            <div className="space-y-3 text-xs">
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      reports: [
                        ...config.reports,
                        { id: `rpt-${Date.now().toString(36)}`, name: 'New Scheduled Report', sourceModule: 'fi', filters: ['Date Range'], exportFormats: ['EXCEL', 'PDF'], schedule: 'WEEKLY', recipients: '', enabled: true },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Report
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void publishSection('reports', config.reports, 'Published report definitions', false)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> Save Reports
                </button>
              </div>
              {config.reports.map((r) => (
                <div key={r.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                  <input value={r.name} onChange={(e) => setConfig({ ...config, reports: config.reports.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)) })} className="sm:col-span-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold" />
                  <select value={r.schedule} onChange={(e) => setConfig({ ...config, reports: config.reports.map((x) => (x.id === r.id ? { ...x, schedule: e.target.value as RootControlConfig['reports'][number]['schedule'] } : x)) })} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="MANUAL">Manual</option>
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                  <div className="flex items-center justify-end gap-2">
                    <span className="font-mono text-[10px] text-slate-500">{r.exportFormats.join('/')}</span>
                    <button type="button" onClick={() => setConfig({ ...config, reports: config.reports.filter((x) => x.id !== r.id) })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 12. Notification Manager */}
          {section === 'notifications' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { k: 'inAppEnabled', label: 'In-App Notifications' },
                  { k: 'emailEnabled', label: 'Email Alerts (requires SMTP config)' },
                  { k: 'smsEnabled', label: 'SMS Alerts (requires provider key)' },
                  { k: 'whatsappEnabled', label: 'WhatsApp Alerts (requires provider key)' },
                  { k: 'escalationDigestDaily', label: 'Daily Escalation Digest' },
                  { k: 'criticalSecurityAlertsOnly', label: 'Critical Security Alerts Only' },
                ].map((item) => (
                  <label key={item.k} className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.notifications[item.k as keyof typeof config.notifications])}
                      onChange={() =>
                        setConfig({
                          ...config,
                          notifications: {
                            ...config.notifications,
                            [item.k]: !config.notifications[item.k as keyof typeof config.notifications],
                          },
                        })
                      }
                    />
                    <span className="font-medium">{item.label}</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void publishSection('notifications', config.notifications, 'Updated notification preferences', false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold"
              >
                <Save className="w-3.5 h-3.5" /> Save Notification Settings
              </button>
            </div>
          )}

          {/* 13. Security Centre */}
          {section === 'security_centre' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Audit Chain</div>
                  <div className={`text-sm font-bold mt-1 ${auditIntegrity?.intact ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {auditIntegrity?.intact ? 'INTACT' : 'CHECK REQUIRED'}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Root Accounts</div>
                  <div className="text-sm font-bold font-mono mt-1">{securitySnap?.rootAccounts ?? 1}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Locked Accounts</div>
                  <div className="text-sm font-bold font-mono mt-1">{securitySnap?.lockedAccounts ?? 0}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Verified E-Signs</div>
                  <div className="text-sm font-bold font-mono mt-1">{securitySnap?.totalESigns ?? 0}</div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">MFA Policy</span>
                  <select
                    value={config.security.mfaPolicy}
                    onChange={(e) => setConfig({ ...config, security: { ...config.security, mfaPolicy: e.target.value as RootControlConfig['security']['mfaPolicy'] } })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="OPTIONAL">Optional</option>
                    <option value="ADMIN_ONLY">Admins Only</option>
                    <option value="ALL_USERS">All Users</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Session Timeout (minutes)</span>
                  <input type="number" value={config.security.sessionTtlMinutes} onChange={(e) => setConfig({ ...config, security: { ...config.security, sessionTtlMinutes: Number(e.target.value) || 480 } })} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Max Failed Login Attempts</span>
                  <input type="number" value={config.security.maxFailedAttempts} onChange={(e) => setConfig({ ...config, security: { ...config.security, maxFailedAttempts: Number(e.target.value) || 5 } })} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Password Expiry (days)</span>
                  <input type="number" value={config.security.passwordExpiryDays} onChange={(e) => setConfig({ ...config, security: { ...config.security, passwordExpiryDays: Number(e.target.value) || 90 } })} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </label>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <UserCheck className="w-4 h-4 shrink-0" />
                Active Safeguards: Subordinate admins blocked from Root changes · Last active Root protected from deletion · Historical GMP/financial records immutable.
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void publishSection('security', config.security, 'Updated global security policy', true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold"
              >
                <Save className="w-3.5 h-3.5" /> Save Security Policy (Re-auth)
              </button>
            </div>
          )}

          {/* 14. Backup & Recovery */}
          {section === 'backup_recovery' && (
            <div className="space-y-4 text-xs">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap gap-2 items-center">
                <input
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder="Backup snapshot label..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiCall<{ ok: true; message: string; historyEntry: RootConfigVersion }>('/api/root-control/backup/create', {
                        method: 'POST',
                        body: JSON.stringify({ label: backupLabel || `Manual Snapshot (v${config.version})` }),
                      });
                      setHistory((prev) => [res.historyEntry, ...prev]);
                      setBackupLabel('');
                      notify(res.message, 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Backup failed.', 'error');
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  Create Verified Backup
                </button>
              </div>
              {backupMeta && (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  Atomic Store Backup: {JSON.stringify(backupMeta)}
                </div>
              )}
              <div className="space-y-1.5">
                {history.slice(0, 15).map((h) => (
                  <div key={h.versionId} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold mr-2">v{h.version}</span>
                      <span className="font-semibold">{h.summary}</span>
                      <div className="text-[10px] text-slate-500 font-mono">{h.versionId} · {new Date(h.changedAt).toLocaleString()} · SHA256:{h.sha256.slice(0, 12)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReauthPwd('');
                        setReauthError(null);
                        setReauth({
                          title: `Rollback to v${h.version}`,
                          description: `Confirm password to restore snapshot "${h.summary}". Creates a new audited forward version.`,
                          onConfirm: async (pwd) => {
                            const res = await apiCall<{ ok: true; message: string; config: RootControlConfig; publicUi?: PublicRootUiConfig; historyEntry: RootConfigVersion }>('/api/root-control/rollback', {
                              method: 'POST',
                              body: JSON.stringify({ versionId: h.versionId, confirmPassword: pwd }),
                            });
                            setConfig(res.config);
                            if (res.publicUi) applyPublishedRootUi(res.publicUi);
                            setHistory((prev) => [res.historyEntry, ...prev]);
                            notify(res.message, 'success');
                          },
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-400 text-amber-700 dark:text-amber-300 font-semibold"
                    >
                      <RotateCcw className="w-3 h-3" /> Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 15. System Health (reuses live SystemDiagnosticsPanel) */}
          {section === 'system_health' && <SystemDiagnosticsPanel />}

          {/* 16. Audit & Change History (with Before/After Diff Inspector + Rollback) */}
          {section === 'audit_history' && (
            <div className="space-y-3 text-xs">
              {history.length === 0 && <div className="text-slate-500 py-8 text-center">No configuration changes recorded yet.</div>}
              {history.map((h) => (
                <div key={h.versionId} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-blue-600 dark:text-sky-400 mr-2">v{h.version}</span>
                      <span className="font-bold">{h.summary}</span>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {h.section} · by {h.changedBy} · {new Date(h.changedAt).toLocaleString()} · {h.diffCount} change(s)
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDiffVersionId(diffVersionId === h.versionId ? null : h.versionId)}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                      >
                        {diffVersionId === h.versionId ? 'Hide Diff' : 'Before / After'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReauthPwd('');
                          setReauthError(null);
                          setReauth({
                            title: `Rollback to v${h.version}`,
                            description: `Confirm password to restore snapshot ${h.versionId}.`,
                            onConfirm: async (pwd) => {
                              const res = await apiCall<{ ok: true; message: string; config: RootControlConfig; publicUi?: PublicRootUiConfig; historyEntry: RootConfigVersion }>('/api/root-control/rollback', {
                                method: 'POST',
                                body: JSON.stringify({ versionId: h.versionId, confirmPassword: pwd }),
                              });
                              setConfig(res.config);
                              if (res.publicUi) applyPublishedRootUi(res.publicUi);
                              setHistory((prev) => [res.historyEntry, ...prev]);
                              notify(res.message, 'success');
                            },
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-400 text-amber-700 dark:text-amber-300 font-semibold"
                      >
                        <RotateCcw className="w-3 h-3" /> Rollback
                      </button>
                    </div>
                  </div>
                  {diffVersionId === h.versionId && (
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 font-mono text-[10px] space-y-1 max-h-48 overflow-y-auto">
                      {h.diffPreview.length === 0 ? (
                        <div className="text-slate-500">Full snapshot checkpoint (no field delta vs previous state).</div>
                      ) : (
                        h.diffPreview.map((d, i) => (
                          <div key={i} className="border-b border-slate-200 dark:border-slate-800 pb-1">
                            <div className="font-bold text-slate-700 dark:text-slate-300">{d.path}</div>
                            <div className="text-rose-600">− {d.before}</div>
                            <div className="text-emerald-600">+ {d.after}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 17. Guest Demo Approvals (Super-Super Admin ONLY) */}
          {section === 'guest_demo_approvals' && (
            <GuestDemoApprovalsPanel
              authToken={authToken}
              notify={notify}
              onPendingCountChange={setPendingGuestDemoCount}
            />
          )}

          {/* 18. Pricing & Subscription Management (Super-Super Admin ONLY) */}
          {section === 'pricing_management' && (
            <PricingManagementPanel authToken={authToken} notify={notify} />
          )}
        </section>
      </div>

      {/* Password Re-Authentication Modal */}
      {reauth && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                <KeyRound className="w-4 h-4 text-amber-500" /> {reauth.title}
              </div>
              <button type="button" onClick={() => setReauth(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">{reauth.description}</p>
            <input
              type="password"
              autoFocus
              value={reauthPwd}
              onChange={(e) => setReauthPwd(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitReauth();
              }}
              placeholder="Enter Super-Super Admin password..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            {reauthError && <div className="text-xs text-rose-600 font-semibold">{reauthError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReauth(null)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button type="button" onClick={() => void submitReauth()} className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700">
                Verify & Execute
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-sm w-full p-5 space-y-3 shadow-2xl">
            <div className="font-bold text-sm">Reset Password: {resetTarget.name}</div>
            <input
              type="password"
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="New temporary password (min 8 chars)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetTarget(null)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const target = resetTarget;
                  const pwd = tempPassword;
                  setResetTarget(null);
                  setReauthPwd('');
                  setReauthError(null);
                  setReauth({
                    title: `Authorize Reset for ${target.name}`,
                    description: 'Confirm your Super-Super Admin password to apply this password reset.',
                    onConfirm: async (adminPwd) => {
                      const res = await apiCall<{ ok: true; message: string; users: ErpUser[] }>('/api/root-control/users/action', {
                        method: 'POST',
                        body: JSON.stringify({ userId: target.id, action: 'RESET_PASSWORD', tempPassword: pwd, confirmPassword: adminPwd }),
                      });
                      setUsers(res.users);
                      notify(res.message, 'success');
                    },
                  });
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
