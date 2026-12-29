import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  HardDriveDownload,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { ALL_MODULES } from '../../data/erpConstants';
import { useErp } from '../../context/ErpContext';
import { parseApiResponse } from '../../utils/safeFetchJson';

interface IntegrationRow {
  id: string;
  category?: string;
  name: string;
  status: string;
  detail: string;
}

interface AuditIntegrityResp {
  ok: boolean;
  chainValid?: boolean;
  chainedEntries?: number;
  tamperedIds?: string[];
  verifiedAt?: string;
}

interface BackupStatusResp {
  ok: boolean;
  primaryExists?: boolean;
  backupExists?: boolean;
  primaryBytes?: number;
  backupBytes?: number;
  checkedAt?: string;
}

interface FoundationItem {
  id: string;
  name: string;
  status: string;
  detail: string;
  metrics: Record<string, unknown>;
}

interface FoundationsStatusResp {
  ok: boolean;
  foundations?: FoundationItem[];
  complianceNote?: string;
  pendingExternalRequirements?: Array<{ key: string; label: string; status: string }>;
  timeSync?: { serverUtcIso: string; timeSource: string; externalNtpConfigured: boolean };
}

interface CentralControlCentrePanelProps {
  onOpenTab: (tab: string) => void;
  isSuperDev: boolean;
}

export const CentralControlCentrePanel: React.FC<CentralControlCentrePanelProps> = ({
  onOpenTab,
  isSuperDev,
}) => {
  const {
    authToken,
    activeOrganisation,
    activeOrgId,
    orgUsers,
    auditLogs,
    vendors,
    customers,
    stockBatches,
    purchaseOrders,
    salesOrders,
    qcLots,
    sops,
    employees,
    suiteRecords = [],
  } = useErp();

  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [auditIntegrity, setAuditIntegrity] = useState<AuditIntegrityResp | null>(null);
  const [backupMeta, setBackupMeta] = useState<BackupStatusResp | null>(null);
  const [foundations, setFoundations] = useState<FoundationsStatusResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadStatus = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError('');
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const [intRes, audRes, bkpRes, fndRes] = await Promise.all([
        fetch('/api/admin/integration-status', { credentials: 'include', headers }),
        fetch(`/api/admin/audit-integrity?orgId=${encodeURIComponent(activeOrgId)}`, { credentials: 'include', headers }),
        fetch('/api/admin/backup-status', { credentials: 'include', headers }),
        fetch(`/api/foundations/status?orgId=${encodeURIComponent(activeOrgId)}`, { credentials: 'include', headers }),
      ]);
      const intData = await parseApiResponse<{ integrations?: IntegrationRow[]; checkedAt?: string }>(intRes);
      if (intRes.ok && intData.ok) {
        setIntegrations(Array.isArray(intData.integrations) ? intData.integrations : []);
        setCheckedAt(intData.checkedAt ?? '');
      } else {
        setError(intData.error || 'Unable to load integration status from server.');
      }
      if (audRes.ok) {
        const audData = await parseApiResponse<AuditIntegrityResp>(audRes);
        if (audData.ok) setAuditIntegrity(audData as AuditIntegrityResp);
      }
      if (bkpRes.ok) {
        const bkpData = await parseApiResponse<BackupStatusResp>(bkpRes);
        if (bkpData.ok) setBackupMeta(bkpData as BackupStatusResp);
      }
      if (fndRes.ok) {
        const fndData = await parseApiResponse<FoundationsStatusResp>(fndRes);
        if (fndData.ok) setFoundations(fndData as FoundationsStatusResp);
      }
    } catch {
      setError('Network error while checking live Control Centre status.');
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const activeIntegrations = integrations.filter((i) => i.status === 'ACTIVE').length;
  const pendingIntegrations = integrations.length - activeIntegrations;
  const enabledCount = activeOrganisation?.enabledModules?.length ?? ALL_MODULES.length;

  const groupedIntegrations = integrations.reduce<Record<string, IntegrationRow[]>>((acc, row) => {
    const key = row.category || 'Enterprise Connectors';
    if (!acc[key]) acc[key] = [];
    acc[key].push(row);
    return acc;
  }, {});

  const quickAdminLinks: Array<{ label: string; tab: string; detail: string; devOnly?: boolean }> = [
    { label: 'Privilege Matrix', tab: 'matrix', detail: '4-level L1–L4 & 6-flag RBAC controls' },
    { label: 'Role Matrix Templates', tab: 'role_templates', detail: 'Dept & designation defaults' },
    { label: 'Schema & Presets', tab: 'schema', detail: 'Module visibility & labels' },
    { label: 'Pending Approvals', tab: 'approvals', detail: 'User onboarding approvals' },
    { label: 'Audit Trail', tab: 'audit', detail: `${auditLogs.length} immutable SHA-256 entries` },
    { label: 'E-Sign Report', tab: 'esign_report', detail: 'Password-verified approval digests' },
    { label: 'Label Designer', tab: 'label_designer', detail: 'QR/Barcode print layouts' },
    { label: 'Master Override', tab: 'master_override', detail: 'Controlled record interventions' },
    { label: 'Register Organisation', tab: 'organisations', detail: 'Multi-tenant provisioning', devOnly: true },
    { label: 'Bulk Import', tab: 'bulk_import', detail: 'Spreadsheet master ingestion', devOnly: true },
    { label: 'Weighing Balances', tab: 'balance_setup', detail: 'Serial & HID scale setup', devOnly: true },
    { label: 'System Diagnostics', tab: 'diagnostics', detail: 'Integrity & auto-rectify', devOnly: true },
    { label: 'Integration Hub (A–G)', tab: 'integrations', detail: '20 connectors · AES-256 vault', devOnly: true },
  ].filter((l) => !l.devOnly || isSuperDev);

  return (
    <div className="space-y-6">
      {/* Architecture & System Health Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
              Central Enterprise Control Centre
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live system architecture, database health, audit integrity, and honest connector status for{' '}
              <span className="font-mono font-semibold text-blue-700 dark:text-sky-400">{activeOrgId}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Live Checks
          </button>
        </div>

        {error && (
          <div className="text-xs text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
            <div className="flex items-center justify-between text-slate-500 text-[11px]">
              <span>Modules Active</span>
              <Database className="w-3.5 h-3.5 text-blue-700 dark:text-sky-400" />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {enabledCount} / {ALL_MODULES.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{orgUsers.length} tenant users</div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
            <div className="flex items-center justify-between text-slate-500 text-[11px]">
              <span>Audit Chain Integrity</span>
              <ShieldCheck
                className={`w-3.5 h-3.5 ${
                  auditIntegrity?.chainValid ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
            </div>
            <div
              className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                auditIntegrity?.chainValid
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {auditIntegrity ? (auditIntegrity.chainValid ? 'Verified' : 'Check Needed') : 'Checking...'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {auditIntegrity?.chainedEntries ?? auditLogs.length} SHA-256 entries
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
            <div className="flex items-center justify-between text-slate-500 text-[11px]">
              <span>Backup Snapshot</span>
              <HardDriveDownload
                className={`w-3.5 h-3.5 ${
                  backupMeta?.backupExists ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {backupMeta ? (backupMeta.backupExists ? 'Ready' : backupMeta.primaryExists ? 'Primary Only' : 'Init') : 'Checking...'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Atomic temp-rename store</div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
            <div className="flex items-center justify-between text-slate-500 text-[11px]">
              <span>Integrations Active</span>
              <PlugZap className="w-3.5 h-3.5 text-blue-700 dark:text-sky-400" />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {activeIntegrations} / {integrations.length || '—'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{pendingIntegrations} awaiting setup</div>
          </div>
        </div>

        {/* Live Record Inventory */}
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
          {[
            ['Vendors', vendors.length],
            ['Customers', customers.length],
            ['Stock Lots', stockBatches.length],
            ['POs', purchaseOrders.length],
            ['Sales Ord.', salesOrders.length],
            ['QC Lots', qcLots.length],
            ['SOPs', sops.length],
            ['Employees', employees.length],
            ['Suite Rec.', suiteRecords.length],
          ].map(([lbl, count]) => (
            <div key={lbl as string} className="py-1.5">
              <div className="text-[10px] text-slate-500">{lbl}</div>
              <div className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white">{count}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Control Centre Quick Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
          Governance &amp; Configuration Console
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {quickAdminLinks.map((lnk) => (
            <button
              key={lnk.tab}
              type="button"
              onClick={() => onOpenTab(lnk.tab)}
              className="text-left border border-slate-200 dark:border-slate-800 hover:border-blue-600 rounded-lg p-3 transition-colors group"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-sky-400">
                <span>{lnk.label}</span>
                <ArrowRight className="w-3.5 h-3.5 opacity-60" />
              </div>
              <div className="text-[11px] text-slate-500 mt-1">{lnk.detail}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Five Core Technical Foundations Readiness */}
      {foundations?.foundations && foundations.foundations.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
                Five Core Enterprise Technical Foundations
              </h4>
              <p className="text-xs text-slate-500">
                Centralized tenant isolation, RBAC &amp; Maker-Checker, immutable audit, event-driven outbox, and Super-Super Admin configuration.
              </p>
            </div>
            {foundations.timeSync && (
              <span className="text-[11px] font-mono text-slate-500">
                Clock: {foundations.timeSync.externalNtpConfigured ? 'External NTP' : 'Host OS UTC'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {foundations.foundations.map((f) => {
              const healthy = f.status.startsWith('ACTIVE');
              return (
                <div
                  key={f.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">{f.name}</span>
                    {healthy ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <TriangleAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug">{f.detail}</div>
                  <div className={`text-[10px] font-mono font-semibold ${healthy ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {f.status.replace(/_/g, ' ')}
                  </div>
                </div>
              );
            })}
          </div>
          {foundations.complianceNote && (
            <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
              {foundations.complianceNote}
            </div>
          )}
        </div>
      )}

      {/* Honest Integration Management Dashboard */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
              Centralized Integration Management Dashboard
            </h4>
            <p className="text-xs text-slate-500">
              Verified server-side connectivity status only — unconfigured external services are never shown as connected.
            </p>
          </div>
          {checkedAt && (
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              Checked {new Date(checkedAt).toLocaleTimeString('en-IN')}
            </span>
          )}
        </div>

        {loading && integrations.length === 0 ? (
          <div className="text-xs text-slate-500 py-8 text-center">Checking live server integration status...</div>
        ) : (
          <div className="space-y-4">
            {Object.entries(groupedIntegrations).map(([cat, rows]) => (
              <div key={cat} className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {cat}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {rows.map((row) => {
                    const isActive = row.status === 'ACTIVE';
                    return (
                      <div key={row.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white">{row.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{row.detail}</div>
                        </div>
                        <div
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isActive ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <TriangleAlert className="w-3.5 h-3.5" />
                          )}
                          <span>{isActive ? 'Active' : 'Pending Setup'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
