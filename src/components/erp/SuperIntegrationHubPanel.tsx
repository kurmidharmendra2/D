import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  INTEGRATION_GROUPS,
  type IntegrationAuditLog,
  type IntegrationCatalogEntry,
  type IntegrationDelegationRights,
  type IntegrationGroupId,
  type IntegrationServiceConfig,
  type IntegrationStatus,
} from '../../config/enterprisePlatform.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

interface MergedIntegrationRow {
  catalog: IntegrationCatalogEntry;
  config: IntegrationServiceConfig;
  access?: IntegrationDelegationRights;
}

interface EligibleAdminRecord {
  userId: string;
  name: string;
  email: string;
  organisation_id: string;
  roleTitle: string;
  department: string;
  servicePermissions: Record<string, IntegrationDelegationRights>;
  grantedByName: string;
  updatedAt: string;
}

interface CatalogSummaryItem {
  id: string;
  name: string;
  category: string;
  groupId: IntegrationGroupId;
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
  const isStandardAdmin = Boolean(
    activeUser &&
      !activeUser.isGuest &&
      !isSuperDev &&
      activeUser.status === 'ACTIVE' &&
      (activeUser.isSuperAdmin || activeUser.roleTemplate === 'SUPER_ADMIN')
  );
  const canEnterHub = isSuperDev || isStandardAdmin;

  const [viewMode, setViewMode] = useState<'services' | 'permissions'>('services');
  const [rows, setRows] = useState<MergedIntegrationRow[]>([]);
  const [logs, setLogs] = useState<IntegrationAuditLog[]>([]);
  const [activeGroup, setActiveGroup] = useState<'ALL' | IntegrationGroupId>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<MergedIntegrationRow | null>(null);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [testingId, setTestingId] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Delegation state (Super-Super Admin ONLY)
  const [admins, setAdmins] = useState<EligibleAdminRecord[]>([]);
  const [delegationCatalog, setDelegationCatalog] = useState<CatalogSummaryItem[]>([]);
  const [selectedAdminId, setSelectedAdminId] = useState('');
  const [permDraft, setPermDraft] = useState<Record<string, IntegrationDelegationRights>>({});
  const [permGroupFilter, setPermGroupFilter] = useState<'ALL' | IntegrationGroupId>('ALL');
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);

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
    if (!authToken || !canEnterHub) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/registry', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{
        items?: MergedIntegrationRow[];
        services?: MergedIntegrationRow[];
        logs?: IntegrationAuditLog[];
      }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Unable to load Integration Management Hub.');
      } else {
        const list = Array.isArray(json.items)
          ? json.items
          : Array.isArray(json.services)
          ? json.services
          : [];
        setRows(list);
        setLogs(Array.isArray(json.logs) ? json.logs : []);
      }
    } catch {
      setError('Network error while loading integration registry.');
    } finally {
      setLoading(false);
    }
  }, [authToken, canEnterHub]);

  const loadDelegations = useCallback(async () => {
    if (!authToken || !isSuperDev) return;
    setLoadingPerms(true);
    setError('');
    try {
      const res = await fetch('/api/admin/integrations/delegations', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{
        admins?: EligibleAdminRecord[];
        catalog?: CatalogSummaryItem[];
      }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Unable to load Admin permission grants.');
      } else {
        const adminList = Array.isArray(json.admins) ? json.admins : [];
        const catList = Array.isArray(json.catalog) ? json.catalog : [];
        setAdmins(adminList);
        setDelegationCatalog(catList);
        setSelectedAdminId((prev) => {
          const stillExists = adminList.find((a) => a.userId === prev);
          const nextId = stillExists ? prev : adminList[0]?.userId || '';
          const target = adminList.find((a) => a.userId === nextId);
          setPermDraft(target ? { ...(target.servicePermissions || {}) } : {});
          return nextId;
        });
      }
    } catch {
      setError('Network error while loading Admin permission grants.');
    } finally {
      setLoadingPerms(false);
    }
  }, [authToken, isSuperDev]);

  useEffect(() => {
    void loadRegistry();
  }, [loadRegistry]);

  useEffect(() => {
    if (isSuperDev && viewMode === 'permissions') {
      void loadDelegations();
    }
  }, [isSuperDev, viewMode, loadDelegations]);

  const selectedAdmin = useMemo(
    () => admins.find((a) => a.userId === selectedAdminId) || null,
    [admins, selectedAdminId]
  );

  const selectAdmin = (adminId: string) => {
    setSelectedAdminId(adminId);
    const target = admins.find((a) => a.userId === adminId);
    setPermDraft(target ? { ...(target.servicePermissions || {}) } : {});
    setNotice('');
    setError('');
  };

  const toggleServiceRight = (
    serviceId: string,
    key: keyof IntegrationDelegationRights,
    checked: boolean
  ) => {
    setPermDraft((prev) => {
      const current: IntegrationDelegationRights = prev[serviceId] ?? {
        canView: false,
        canConfigure: false,
        canTest: false,
      };
      const next: IntegrationDelegationRights = { ...current, [key]: checked };
      if ((key === 'canConfigure' || key === 'canTest') && checked) {
        next.canView = true;
      }
      if (key === 'canView' && !checked) {
        next.canConfigure = false;
        next.canTest = false;
      }
      if (!next.canView && !next.canConfigure && !next.canTest) {
        const clone = { ...prev };
        delete clone[serviceId];
        return clone;
      }
      return { ...prev, [serviceId]: next };
    });
  };

  const applyBulkRights = (mode: 'GRANT_VISIBLE' | 'CLEAR_VISIBLE') => {
    const visibleIds = delegationCatalog
      .filter((c) => permGroupFilter === 'ALL' || c.groupId === permGroupFilter)
      .map((c) => c.id);
    setPermDraft((prev) => {
      const next = { ...prev };
      for (const id of visibleIds) {
        if (mode === 'GRANT_VISIBLE') {
          next[id] = { canView: true, canConfigure: true, canTest: true };
        } else {
          delete next[id];
        }
      }
      return next;
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedAdmin) return;
    setSavingPerms(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(
        `/api/admin/integrations/delegations/${encodeURIComponent(selectedAdmin.userId)}`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ servicePermissions: permDraft }),
        }
      );
      const json = await parseApiResponse(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to save Admin permission grants.');
      } else {
        setNotice(
          `Updated service configuration rights for Admin ${selectedAdmin.name} (${Object.keys(permDraft).length} service(s) granted).`
        );
        await loadDelegations();
        await loadRegistry();
      }
    } catch {
      setError('Network error while saving permission grants.');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleRevokeAllPermissions = async () => {
    if (!selectedAdmin) return;
    setSavingPerms(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(
        `/api/admin/integrations/delegations/${encodeURIComponent(selectedAdmin.userId)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
        }
      );
      const json = await parseApiResponse(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to revoke Admin permissions.');
      } else {
        setPermDraft({});
        setNotice(`Revoked all delegated integration rights from Admin ${selectedAdmin.name}.`);
        await loadDelegations();
        await loadRegistry();
      }
    } catch {
      setError('Network error while revoking permissions.');
    } finally {
      setSavingPerms(false);
    }
  };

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

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (activeGroup !== 'ALL' && (r.catalog.groupId || 'EXTERNAL_ERP') !== activeGroup) {
        return false;
      }
      if (!q) return true;
      return (
        r.catalog.name.toLowerCase().includes(q) ||
        r.catalog.category.toLowerCase().includes(q) ||
        r.catalog.description.toLowerCase().includes(q) ||
        r.catalog.id.toLowerCase().includes(q)
      );
    });
  }, [rows, activeGroup, searchQuery]);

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
    setSavingConfig(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(
        `/api/admin/integrations/${encodeURIComponent(editing.catalog.id)}/config`,
        {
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
        }
      );
      const json = await parseApiResponse<{ config?: IntegrationServiceConfig }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to save integration configuration.');
        return;
      }
      setNotice(
        `${editing.catalog.name} saved securely on the server. Status: ${String(
          json.config?.status || 'PENDING_VERIFICATION'
        ).replace(/_/g, ' ')}. Run Test Connection to verify.`
      );
      setEditing(null);
      await loadRegistry();
    } catch {
      setError('Network error while saving configuration.');
    } finally {
      setSavingConfig(false);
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
      setNotice(
        `Registered "${json.integration?.name}" under ${customForm.groupId}. Configure settings and run Test Connection.`
      );
      setShowAddCustom(false);
      setCustomForm({
        name: '',
        groupId: 'EXTERNAL_ERP',
        category: 'Custom Connector',
        description: '',
        defaultEndpointHint: 'https://api.example.com/health',
      });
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
      const json = await parseApiResponse<{
        probe?: { status?: string; message?: string };
        status?: string;
        message?: string;
      }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Connectivity check failed.');
      } else {
        const status = json.probe?.status || json.status || 'PENDING_VERIFICATION';
        const message = json.probe?.message || json.message || 'Check completed.';
        setNotice(`${serviceId}: ${status.replace(/_/g, ' ')} — ${message}`);
      }
      await loadRegistry();
    } catch {
      setError('Network error while running connectivity test.');
    } finally {
      setTestingId('');
    }
  };

  if (!canEnterHub) {
    return (
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-6 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
        <Lock className="w-4 h-4 shrink-0" />
        <span>
          Access restricted to <strong>Super-Super Admin</strong> and delegated{' '}
          <strong>standard Admins</strong>. Regular staff and guests cannot view or modify system
          integration settings.
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <PlugZap className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            System Integrations &amp; Service Configuration
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isSuperDev
              ? 'Manually configure all enterprise services and control which standard Admins may view, edit, or test specific services. Secrets remain encrypted server-side.'
              : 'Showing only the specific system integrations delegated to your Admin account by the Super-Super Admin.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperDev && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('services')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                  viewMode === 'services'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Services &amp; Config ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('permissions')}
                className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md transition ${
                  viewMode === 'permissions'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" /> Admin Permission Grants
              </button>
            </div>
          )}
          {isSuperDev && viewMode === 'services' && (
            <button
              type="button"
              onClick={() => setShowAddCustom(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add Integration
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'permissions' && isSuperDev) void loadDelegations();
              else void loadRegistry();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingPerms ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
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

      {/* VIEW 1: SERVICES & CONFIGURATION */}
      {viewMode === 'services' && (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: 'Accessible Services', val: counts.total, cls: 'text-slate-900 dark:text-white' },
              { label: 'Connected / Ready', val: counts.connected, cls: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Pending Check', val: counts.pending, cls: 'text-amber-600 dark:text-amber-400' },
              { label: 'Not Configured', val: counts.unconfigured, cls: 'text-slate-500 dark:text-slate-400' },
              { label: 'Errors', val: counts.error, cls: 'text-rose-600 dark:text-rose-400' },
            ].map((k) => (
              <div
                key={k.label}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3"
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {k.label}
                </div>
                <div className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${k.cls}`}>
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          {rows.length === 0 && !loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
              <Lock className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                No integrations assigned yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                The Super-Super Admin has not yet delegated any integration configuration rights to
                your Admin account.
              </p>
            </div>
          ) : (
            <>
              {/* Search + Category Filter Tabs */}
              <div className="flex flex-col gap-2 bg-slate-50 dark:bg-slate-900/60 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="relative max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search services (e.g. Shopify, WhatsApp, LIMS)..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveGroup('ALL')}
                    className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition ${
                      activeGroup === 'ALL'
                        ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    All ({rows.length})
                  </button>
                  {INTEGRATION_GROUPS.map((g) => {
                    const cnt = rows.filter(
                      (r) => (r.catalog.groupId || 'EXTERNAL_ERP') === g.id
                    ).length;
                    if (!isSuperDev && cnt === 0) return null;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        title={g.description}
                        onClick={() => setActiveGroup(g.id)}
                        className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition whitespace-nowrap ${
                          activeGroup === g.id
                            ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {g.code}. {g.label} ({cnt})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Service Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredRows.map((row) => {
                  const grp = INTEGRATION_GROUPS.find((g) => g.id === row.catalog.groupId);
                  const canConfigure = isSuperDev || Boolean(row.access?.canConfigure);
                  const canTest = isSuperDev || Boolean(row.access?.canTest);
                  return (
                    <div
                      key={row.catalog.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-blue-300 dark:hover:border-blue-800 transition"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              {grp ? `${grp.code}. ${grp.label}` : row.catalog.category} ·{' '}
                              {row.catalog.category}
                            </div>
                            <h4 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                              {row.catalog.name}
                            </h4>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${
                              STATUS_STYLES[row.config.status] || STATUS_STYLES.NOT_CONFIGURED
                            }`}
                          >
                            {row.config.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {row.catalog.description}
                        </p>
                        <div className="text-[10px] text-slate-500 space-y-0.5 pt-1 font-mono">
                          <div className="truncate">
                            Target: {row.config.endpointUrl || row.catalog.defaultEndpointHint}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <KeyRound className="w-3 h-3" />
                              {row.config.hasSecret ? 'Secret stored (encrypted)' : 'No secret stored'}
                            </span>
                            {row.config.lastTestedAt && (
                              <span>
                                · Checked {new Date(row.config.lastTestedAt).toLocaleTimeString()}
                              </span>
                            )}
                          </div>
                          {row.config.lastMessage && (
                            <div
                              className="text-[10px] text-slate-600 dark:text-slate-300 font-sans pt-0.5 truncate"
                              title={row.config.lastMessage}
                            >
                              {row.config.lastMessage}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!canConfigure}
                          onClick={() => openEditor(row)}
                          title={
                            canConfigure
                              ? 'Edit settings and credentials'
                              : 'Configuration right not granted by Super-Super Admin'
                          }
                          className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {canConfigure ? 'Configure' : 'View Only'}
                        </button>
                        <button
                          type="button"
                          disabled={!canTest || testingId === row.catalog.id}
                          onClick={() => void handleTestConnection(row.catalog.id)}
                          title={
                            canTest
                              ? 'Run server health check'
                              : 'Test right not granted by Super-Super Admin'
                          }
                          className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {testingId === row.catalog.id
                            ? 'Checking...'
                            : row.catalog.supportsHttpProbe
                            ? 'Test Connection'
                            : 'Check Health'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Audit Logs */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" /> Integration Change, Permission
                  &amp; Connectivity Log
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
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-slate-500">
                            No integration configuration or check events recorded yet.
                          </td>
                        </tr>
                      ) : (
                        logs.map((l) => (
                          <tr key={l.id}>
                            <td className="p-2 tabular-nums whitespace-nowrap">
                              {new Date(l.timestamp).toLocaleString()}
                            </td>
                            <td className="p-2 font-mono">{l.serviceId}</td>
                            <td className="p-2">{l.action.replace(/_/g, ' ')}</td>
                            <td className="p-2 font-mono">{l.status}</td>
                            <td className="p-2 max-w-xs truncate" title={l.message}>
                              {l.message}
                            </td>
                            <td className="p-2">{l.actorName}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* VIEW 2: ADMIN PERMISSION GRANTS (SUPER-SUPER ADMIN EXCLUSIVE) */}
      {isSuperDev && viewMode === 'permissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Eligible standard Admins list */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-blue-600" /> Eligible Standard Admins
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Only active standard Admin accounts appear here. Non-admin users and guests cannot
                receive integration configuration rights.
              </p>
            </div>
            {admins.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-lg text-center">
                No active standard Admin accounts found.
              </div>
            ) : (
              <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {admins.map((adm) => {
                  const grantedCnt = Object.keys(adm.servicePermissions || {}).length;
                  const active = adm.userId === selectedAdminId;
                  return (
                    <button
                      key={adm.userId}
                      type="button"
                      onClick={() => selectAdmin(adm.userId)}
                      className={`w-full text-left p-3 rounded-xl border transition ${
                        active
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {adm.name}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{adm.email}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {adm.organisation_id} · {adm.roleTitle}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${
                            grantedCnt > 0
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {grantedCnt} granted
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Per-service permission matrix for selected Admin */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            {!selectedAdmin ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Select a standard Admin account on the left to assign per-service configuration
                rights.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Permissions for {selectedAdmin.name}
                    </h4>
                    <div className="text-[11px] text-slate-500">
                      {selectedAdmin.email} · Org: {selectedAdmin.organisation_id}
                      {selectedAdmin.updatedAt && (
                        <span>
                          {' '}
                          · Last updated {new Date(selectedAdmin.updatedAt).toLocaleString()} by{' '}
                          {selectedAdmin.grantedByName}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyBulkRights('GRANT_VISIBLE')}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                    >
                      Grant Shown
                    </button>
                    <button
                      type="button"
                      onClick={() => applyBulkRights('CLEAR_VISIBLE')}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Clear Shown
                    </button>
                    <button
                      type="button"
                      disabled={savingPerms}
                      onClick={() => void handleRevokeAllPermissions()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" /> Revoke All
                    </button>
                    <button
                      type="button"
                      disabled={savingPerms}
                      onClick={() => void handleSavePermissions()}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {savingPerms ? 'Saving...' : 'Save Grants'}
                    </button>
                  </div>
                </div>

                {/* Category filter for matrix */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPermGroupFilter('ALL')}
                    className={`px-2.5 py-1 text-[10px] font-semibold rounded-md ${
                      permGroupFilter === 'ALL'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    All Categories
                  </button>
                  {INTEGRATION_GROUPS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setPermGroupFilter(g.id)}
                      className={`px-2.5 py-1 text-[10px] font-semibold rounded-md ${
                        permGroupFilter === g.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {g.code}. {g.label}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto max-h-[460px] border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0">
                      <tr>
                        <th className="p-2.5 text-left">Service / Integration</th>
                        <th className="p-2.5 text-center w-20">View</th>
                        <th className="p-2.5 text-center w-24">Configure</th>
                        <th className="p-2.5 text-center w-20">Test</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {delegationCatalog
                        .filter((c) => permGroupFilter === 'ALL' || c.groupId === permGroupFilter)
                        .map((item) => {
                          const rights = permDraft[item.id] ?? {
                            canView: false,
                            canConfigure: false,
                            canTest: false,
                          };
                          return (
                            <tr
                              key={item.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="p-2.5">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {item.category} · <span className="font-mono">{item.id}</span>
                                </div>
                              </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={rights.canView}
                                  onChange={(e) =>
                                    toggleServiceRight(item.id, 'canView', e.target.checked)
                                  }
                                  aria-label={`Allow view for ${item.name}`}
                                />
                              </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={rights.canConfigure}
                                  onChange={(e) =>
                                    toggleServiceRight(item.id, 'canConfigure', e.target.checked)
                                  }
                                  aria-label={`Allow configure for ${item.name}`}
                                />
                              </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={rights.canTest}
                                  onChange={(e) =>
                                    toggleServiceRight(item.id, 'canTest', e.target.checked)
                                  }
                                  aria-label={`Allow test for ${item.name}`}
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add Custom Integration Modal (Super-Super Admin ONLY) */}
      {showAddCustom && isSuperDev && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Add New Integration Connector
              </h4>
              <button type="button" onClick={() => setShowAddCustom(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddCustom(e)} className="space-y-3">
              <label className="block space-y-1">
                <span className="font-medium">Category Group (A–G)</span>
                <select
                  value={customForm.groupId}
                  onChange={(e) =>
                    setCustomForm({ ...customForm, groupId: e.target.value as IntegrationGroupId })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {INTEGRATION_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code}. {g.label}
                    </option>
                  ))}
                </select>
              </label>
              <input
                required
                placeholder="Integration Name *"
                value={customForm.name}
                onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              />
              <input
                placeholder="Sub-Category Label"
                value={customForm.category}
                onChange={(e) => setCustomForm({ ...customForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              />
              <input
                placeholder="Endpoint URL Hint (HTTPS)"
                value={customForm.defaultEndpointHint}
                onChange={(e) =>
                  setCustomForm({ ...customForm, defaultEndpointHint: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
              />
              <textarea
                rows={2}
                placeholder="Purpose / Description"
                value={customForm.description}
                onChange={(e) => setCustomForm({ ...customForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustom(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
                >
                  Register Connector
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Service Config Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-bold">
                  {editing.catalog.category}
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {editing.catalog.name}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-3">
              <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                />
                Enable service
              </label>

              {editing.catalog.supportsHttpProbe ? (
                <>
                  <label className="block space-y-1">
                    <span className="font-medium">
                      Endpoint URL (HTTPS recommended; internal/private addresses blocked)
                    </span>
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
                      <input
                        type="number"
                        min={1500}
                        max={15000}
                        value={draft.timeoutMs}
                        onChange={(e) =>
                          setDraft({ ...draft, timeoutMs: Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium">Retry Count</span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        value={draft.retryCount}
                        onChange={(e) =>
                          setDraft({ ...draft, retryCount: Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                      />
                    </label>
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-2 text-[11px] text-blue-800 dark:text-blue-200">
                  Built-in / local service ({editing.catalog.defaultEndpointHint}). Adjust operating
                  mode and policy settings below, then run <strong>Check Health</strong>.
                </div>
              )}

              {editing.catalog.credentialFields.map((field) =>
                field.secret ? (
                  <label key={field.key} className="block space-y-1">
                    <span className="font-medium">
                      {field.label} (Encrypted on server; leave blank to keep existing)
                    </span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={draft.secretInput}
                      onChange={(e) => setDraft({ ...draft, secretInput: e.target.value })}
                      placeholder={
                        editing.config.hasSecret
                          ? '•••••••••••• (stored securely)'
                          : 'Enter secret key / token'
                      }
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
                          nonSecretParams: {
                            ...draft.nonSecretParams,
                            [field.key]: e.target.value,
                          },
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                    />
                  </label>
                )
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingConfig ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
