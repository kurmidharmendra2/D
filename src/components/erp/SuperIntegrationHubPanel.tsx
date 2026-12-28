import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  PlugZap,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  INTEGRATION_GROUPS,
  type IntegrationAuditLog,
  type IntegrationCatalogEntry,
  type IntegrationGroupId,
  type IntegrationServiceConfig,
  type IntegrationStatus,
} from '../../config/enterprisePlatform.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

interface MergedIntegrationRow {
  catalog: IntegrationCatalogEntry;
  config: IntegrationServiceConfig;
}

const STATUS_STYLES: Record<IntegrationStatus, string> = {
  CONNECTED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  PENDING_VERIFICATION: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  DISCONNECTED: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  ERROR: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  NOT_CONFIGURED: 'bg-slate-100 text-slate-600 dark:bg-slate-800/70 dark:text-slate-400',
};

export const SuperIntegrationHubPanel: React.FC = () => {
  const { authToken, activeUser } = useErp();
  const isSuperDev = Boolean(
    activeUser?.isSuperDeveloper && activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );

  const [rows, setRows] = useState<MergedIntegrationRow[]>([]);
  const [logs, setLogs] = useState<IntegrationAuditLog[]>([]);
  const [activeGroup, setActiveGroup] = useState<'ALL' | IntegrationGroupId>('ALL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<MergedIntegrationRow | null>(null);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [testingId, setTestingId] = useState('');

  const [draft, setDraft] = useState({
    enabled: false,
    endpointUrl: '',
    webhookUrl: '',
    timeoutMs: 5000,
    retryCount: 1,
    secretInput: '',
    nonSecretParams: {} as Record<string, string>,
  });

  const [customForm, setCustomForm] = useState({
    name: '',
    groupId: 'EXTERNAL_ERP' as IntegrationGroupId,
    category: 'Custom Connector',
    description: '',
    defaultEndpointHint: 'https://api.example.com/health',
  });

  const loadRegistry = useCallback(async () => {
    if (!authToken || !isSuperDev) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/registry', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ services?: MergedIntegrationRow[]; logs?: IntegrationAuditLog[] }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Unable to load Integration Management Hub.');
      } else {
        setRows(Array.isArray(json.services) ? json.services : []);
        setLogs(Array.isArray(json.logs) ? json.logs : []);
      }
    } catch {
      setError('Network error while loading integration registry.');
    } finally {
      setLoading(false);
    }
  }, [authToken, isSuperDev]);

  useEffect(() => {
    void loadRegistry();
  }, [loadRegistry]);

  const counts = useMemo(() => {
    const c = { total: rows.length, connected: 0, pending: 0, unconfigured: 0, error: 0 };
    for (const r of rows) {
      if (r.config.status === 'CONNECTED') c.connected++;
      else if (r.config.status === 'PENDING_VERIFICATION') c.pending++;
      else if (r.config.status === 'ERROR') c.error++;
      else c.unconfigured++;
    }
    return c;
  }, [rows]);

  const filteredRows = useMemo(
    () => (activeGroup === 'ALL' ? rows : rows.filter((r) => (r.catalog.groupId || 'EXTERNAL_ERP') === activeGroup)),
    [rows, activeGroup]
  );

  const openEditor = (row: MergedIntegrationRow) => {
    setEditing(row);
    setDraft({
      enabled: Boolean(row.config.enabled),
      endpointUrl: row.config.endpointUrl || '',
      webhookUrl: row.config.webhookUrl || '',
      timeoutMs: row.config.timeoutMs || 5000,
      retryCount: row.config.retryCount ?? 1,
      secretInput: '',
      nonSecretParams: { ...(row.config.nonSecretParams || {}) },
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/integrations/${encodeURIComponent(editing.catalog.id)}/config`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          enabled: draft.enabled,
          endpointUrl: draft.endpointUrl,
          webhookUrl: draft.webhookUrl,
          timeoutMs: draft.timeoutMs,
          retryCount: draft.retryCount,
          nonSecretParams: draft.nonSecretParams,
          ...(draft.secretInput.trim() ? { secretValue: draft.secretInput.trim() } : {}),
        }),
      });
      const json = await parseApiResponse<{ config?: IntegrationServiceConfig }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to save integration configuration.');
        return;
      }
      setNotice(
        `${editing.catalog.name} saved (AES-256-GCM encrypted). Status: ${String(json.config?.status || 'PENDING_VERIFICATION').replace(/_/g, ' ')} until Test Connection passes.`
      );
      setEditing(null);
      await loadRegistry();
    } catch {
      setError('Network error while saving configuration.');
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/integrations/custom', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(customForm),
      });
      const json = await parseApiResponse<{ integration?: { name?: string } }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to register integration.');
        return;
      }
      setNotice(`Registered "${json.integration?.name}" under ${customForm.groupId}. Configure endpoint & credentials, then run Test Connection.`);
      setShowAddCustom(false);
      setCustomForm({ name: '', groupId: 'EXTERNAL_ERP', category: 'Custom Connector', description: '', defaultEndpointHint: 'https://api.example.com/health' });
      await loadRegistry();
    } catch {
      setError('Network error registering custom integration.');
    }
  };

  const handleTestConnection = async (serviceId: string) => {
    setTestingId(serviceId);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/integrations/${encodeURIComponent(serviceId)}/test`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest', Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ status?: string; message?: string }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Connectivity probe failed.');
      } else {
        setNotice(`${serviceId}: ${json.status} — ${json.message}`);
      }
      await loadRegistry();
    } catch {
      setError('Network error while running connectivity test.');
    } finally {
      setTestingId('');
    }
  };

  if (!isSuperDev) {
    return (
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-6 text-xs text-amber-800 dark:text-amber-200">
        Access restricted exclusively to <strong>Super-Super Admin</strong>. Integration secrets and outbound connectors cannot be viewed or modified by ordinary users.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <PlugZap className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Centralized Integration Management Dashboard (Categories A–G)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Secrets encrypted server-side (AES-256-GCM) and never returned to frontend. Connectors show <strong>CONNECTED</strong> only after real SSRF-safe server verification succeeds.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowAddCustom(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add New Integration
          </button>
          <button
            type="button"
            onClick={() => void loadRegistry()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Health Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Total Connectors', val: counts.total, cls: 'text-slate-900 dark:text-white' },
          { label: 'Verified Connected', val: counts.connected, cls: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Pending Verification', val: counts.pending, cls: 'text-amber-600 dark:text-amber-400' },
          { label: 'Not Configured', val: counts.unconfigured, cls: 'text-slate-500 dark:text-slate-400' },
          { label: 'Errors / Failed', val: counts.error, cls: 'text-rose-600 dark:text-rose-400' },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{k.label}</div>
            <div className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${k.cls}`}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* 7 Category Filter Tabs (A–G) */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-900/60 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveGroup('ALL')}
          className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition ${
            activeGroup === 'ALL' ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          All Categories ({rows.length})
        </button>
        {INTEGRATION_GROUPS.map((g) => {
          const cnt = rows.filter((r) => (r.catalog.groupId || 'EXTERNAL_ERP') === g.id).length;
          return (
            <button
              key={g.id}
              type="button"
              title={g.description}
              onClick={() => setActiveGroup(g.id)}
              className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition whitespace-nowrap ${
                activeGroup === g.id ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {g.code}. {g.label} ({cnt})
            </button>
          );
        })}
      </div>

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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filteredRows.map((row) => {
          const grp = INTEGRATION_GROUPS.find((g) => g.id === row.catalog.groupId);
          return (
            <div
              key={row.catalog.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {grp ? `${grp.code}. ${grp.label}` : row.catalog.category} · {row.catalog.category}
                    </div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">{row.catalog.name}</h4>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${STATUS_STYLES[row.config.status] || STATUS_STYLES.NOT_CONFIGURED}`}>
                    {row.config.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{row.catalog.description}</p>
                <div className="text-[10px] text-slate-500 space-y-0.5 pt-1 font-mono">
                  <div className="truncate">Endpoint: {row.config.endpointUrl || row.catalog.defaultEndpointHint}</div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <KeyRound className="w-3 h-3" />
                      {row.config.hasSecret ? 'Secret stored (encrypted)' : 'No secret stored'}
                    </span>
                    {row.config.lastTestedAt && (
                      <span>· Tested {new Date(row.config.lastTestedAt).toLocaleTimeString()}</span>
                    )}
                  </div>
                  {row.config.lastMessage && (
                    <div className="text-[10px] text-slate-600 dark:text-slate-300 font-sans pt-0.5 truncate" title={row.config.lastMessage}>
                      {row.config.lastMessage}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openEditor(row)}
                  className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Configure
                </button>
                <button
                  type="button"
                  disabled={testingId === row.catalog.id}
                  onClick={() => void handleTestConnection(row.catalog.id)}
                  className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {testingId === row.catalog.id ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Audit Logs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
        <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600" /> Integration Change, API Response &amp; Connectivity Audit Log
        </div>
        <div className="overflow-x-auto max-h-56">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-800/70">
              <tr>
                <th className="p-2 text-left">Timestamp</th>
                <th className="p-2 text-left">Service</th>
                <th className="p-2 text-left">Action</th>
                <th className="p-2 text-left">Status</th>
                <th className="p-2 text-left">Message</th>
                <th className="p-2 text-left">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.length === 0 ? (
                <tr><td colSpan={6} className="p-4 text-center text-slate-500">No integration configuration or probe events yet.</td></tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="p-2 tabular-nums whitespace-nowrap">{new Date(l.timestamp).toLocaleString()}</td>
                    <td className="p-2 font-mono">{l.serviceId}</td>
                    <td className="p-2">{l.action}</td>
                    <td className="p-2 font-mono">{l.status}</td>
                    <td className="p-2 max-w-xs truncate">{l.message}</td>
                    <td className="p-2">{l.actorName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Custom Integration Modal */}
      {showAddCustom && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">Add New Integration Connector</h4>
              <button type="button" onClick={() => setShowAddCustom(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => void handleAddCustom(e)} className="space-y-3">
              <label className="block space-y-1">
                <span className="font-medium">Category Group (A–G)</span>
                <select
                  value={customForm.groupId}
                  onChange={(e) => setCustomForm({ ...customForm, groupId: e.target.value as IntegrationGroupId })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {INTEGRATION_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>{g.code}. {g.label}</option>
                  ))}
                </select>
              </label>
              <input required placeholder="Integration Name *" value={customForm.name} onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <input placeholder="Sub-Category Label" value={customForm.category} onChange={(e) => setCustomForm({ ...customForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <input placeholder="Endpoint URL Hint (HTTPS)" value={customForm.defaultEndpointHint} onChange={(e) => setCustomForm({ ...customForm, defaultEndpointHint: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              <textarea rows={2} placeholder="Purpose / Description" value={customForm.description} onChange={(e) => setCustomForm({ ...customForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddCustom(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700">Register Connector</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Config Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-lg w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-bold">{editing.catalog.category}</div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">{editing.catalog.name}</h4>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-3">
              <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
                Enable connector
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Endpoint URL (HTTPS recommended; private IPs blocked for SSRF safety)</span>
                <input
                  value={draft.endpointUrl}
                  onChange={(e) => setDraft({ ...draft, endpointUrl: e.target.value })}
                  placeholder={editing.catalog.defaultEndpointHint}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Webhook Callback URL (optional)</span>
                <input
                  value={draft.webhookUrl}
                  onChange={(e) => setDraft({ ...draft, webhookUrl: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium">Timeout (ms)</span>
                  <input type="number" min={1000} max={20000} value={draft.timeoutMs} onChange={(e) => setDraft({ ...draft, timeoutMs: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
                </label>
                <label className="space-y-1">
                  <span className="font-medium">Retry Count</span>
                  <input type="number" min={0} max={5} value={draft.retryCount} onChange={(e) => setDraft({ ...draft, retryCount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
                </label>
              </div>
              {editing.catalog.credentialFields.map((field) =>
                field.secret ? (
                  <label key={field.key} className="block space-y-1">
                    <span className="font-medium">{field.label} (Encrypted AES-256-GCM; leave blank to keep existing)</span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={draft.secretInput}
                      onChange={(e) => setDraft({ ...draft, secretInput: e.target.value })}
                      placeholder={editing.config.hasSecret ? '•••••••••••• (stored securely)' : 'Enter secret key / token'}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                    />
                  </label>
                ) : (
                  <label key={field.key} className="block space-y-1">
                    <span className="font-medium">{field.label}</span>
                    <input
                      value={draft.nonSecretParams[field.key] || ''}
                      placeholder={field.placeholder || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          nonSecretParams: { ...draft.nonSecretParams, [field.key]: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                    />
                  </label>
                )
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700">
                  Save &amp; Mark Pending Verification
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
