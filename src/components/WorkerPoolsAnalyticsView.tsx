import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { ALL_OPERATIONAL_AREAS } from '../data/governanceDefaults';
import type { StaffRole, WorkerAnalyticsRow, WorkerPoolDoc } from '../types/inventory';
import {
  exportWorkerAnalyticsExcel,
  exportWorkerAnalyticsPdf,
  exportWorkerPoolsExcel,
  exportWorkerPoolsPdf,
  type ExportActorContext,
} from '../utils/exportReports';

type PoolTab = 'analytics' | 'pools' | 'rollup';

export const WorkerPoolsAnalyticsView: React.FC = () => {
  const {
    workspace,
    allowedUsers,
    allWarehouses,
    workerPools,
    workerAnalytics,
    poolAnalytics,
    activeStaffUser,
    permissions,
    headerConfig,
    orgProfile,
    organizationId,
    orgMismatchReason,
    createWorkerPool,
    updateWorkerPool,
    deleteWorkerPool,
  } = useInventory();

  const [subTab, setSubTab] = useState<PoolTab>('analytics');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | StaffRole>('ALL');
  const [poolFilter, setPoolFilter] = useState<string>('ALL');
  const [selectedWorker, setSelectedWorker] = useState<WorkerAnalyticsRow | null>(null);

  // Pool Create/Edit Modal
  const [showPoolModal, setShowPoolModal] = useState(false);
  const [editingPool, setEditingPool] = useState<WorkerPoolDoc | null>(null);
  const [poolReason, setPoolReason] = useState('Configured operational worker pool');
  const [poolForm, setPoolForm] = useState({
    poolCode: 'POOL-OPS-02',
    name: '',
    department: 'Production & Stores',
    shift: 'Shift A (07:00–15:30)',
    organizationId: organizationId || 'ORG-PH-183',
    supervisorEmployeeId: activeStaffUser?.employeeId || 'EMP-001',
    assignedLocations: [allWarehouses[0]?.code || 'WH01'] as string[],
    assignedAreas: ['Daily Operations', 'RM Inventory'] as string[],
    memberEmployeeIds: [] as string[],
    dailyTaskTarget: 20,
    status: 'Active' as 'Active' | 'Paused',
    notes: '',
  });

  // Delete confirmation modal (no window.confirm)
  const [deleteTargetPool, setDeleteTargetPool] = useState<WorkerPoolDoc | null>(null);
  const [deleteReason, setDeleteReason] = useState('Decommissioned shift worker pool');

  const exportCtx: ExportActorContext = useMemo(
    () => ({
      workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
      headerConfig,
      activeStaffUser,
      orgProfile,
      organizationId,
    }),
    [headerConfig, workspace?.name, activeStaffUser, orgProfile, organizationId]
  );

  const locationOptions = useMemo(
    () => ['ALL', ...Array.from(new Set(allWarehouses.map((w) => w.code)))],
    [allWarehouses]
  );

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workerAnalytics.filter((w) => {
      if (roleFilter !== 'ALL' && w.role !== roleFilter) return false;
      if (poolFilter !== 'ALL') {
        if (poolFilter === 'UNASSIGNED') {
          if (w.poolCodes.length > 0) return false;
        } else if (!w.poolCodes.includes(poolFilter)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        w.employeeId.toLowerCase().includes(q) ||
        w.displayName.toLowerCase().includes(q) ||
        w.email.toLowerCase().includes(q) ||
        w.poolCodes.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [workerAnalytics, search, roleFilter, poolFilter]);

  const summaryKpis = useMemo(() => {
    const totalActions = workerAnalytics.reduce((s, w) => s + w.totalActions, 0);
    const totalRequests = workerAnalytics.reduce((s, w) => s + w.requestsSubmitted, 0);
    const pendingRequests = workerAnalytics.reduce((s, w) => s + w.requestsPending, 0);
    const avgAttainment =
      workerAnalytics.length > 0
        ? Math.round(
            workerAnalytics.reduce((s, w) => s + w.targetAttainmentPct, 0) /
              workerAnalytics.length
          )
        : 0;
    const topWorker = workerAnalytics[0] ?? null;
    return { totalActions, totalRequests, pendingRequests, avgAttainment, topWorker };
  }, [workerAnalytics]);

  const openCreatePool = () => {
    setEditingPool(null);
    setPoolForm({
      poolCode: `POOL-${Math.floor(100 + Math.random() * 899)}`,
      name: '',
      department: 'Operations & Stores',
      shift: 'Shift A (07:00–15:30)',
      organizationId: organizationId || 'ORG-PH-183',
      supervisorEmployeeId: activeStaffUser?.employeeId || allowedUsers[0]?.employeeId || 'EMP-001',
      assignedLocations: [allWarehouses[0]?.code || 'WH01'],
      assignedAreas: ['Daily Operations', 'RM Inventory'],
      memberEmployeeIds: allowedUsers.slice(0, 2).map((u) => u.employeeId),
      dailyTaskTarget: 20,
      status: 'Active',
      notes: '',
    });
    setPoolReason('Created new operational worker pool');
    setShowPoolModal(true);
  };

  const openEditPool = (pool: WorkerPoolDoc) => {
    setEditingPool(pool);
    setPoolForm({
      poolCode: pool.poolCode,
      name: pool.name,
      department: pool.department,
      shift: pool.shift,
      organizationId: pool.organizationId,
      supervisorEmployeeId: pool.supervisorEmployeeId,
      assignedLocations: [...pool.assignedLocations],
      assignedAreas: [...pool.assignedAreas],
      memberEmployeeIds: [...pool.memberEmployeeIds],
      dailyTaskTarget: pool.dailyTaskTarget,
      status: pool.status,
      notes: pool.notes,
    });
    setPoolReason(`Updated shift pool configuration for ${pool.poolCode}`);
    setShowPoolModal(true);
  };

  const togglePoolList = (list: string[], val: string, field: 'assignedLocations' | 'assignedAreas' | 'memberEmployeeIds') => {
    if (val === 'ALL') {
      setPoolForm((prev) => ({
        ...prev,
        [field]: list.includes('ALL') ? [] : ['ALL'],
      }));
      return;
    }
    const clean = list.filter((x) => x !== 'ALL');
    const next = clean.includes(val) ? clean.filter((x) => x !== val) : [...clean, val];
    setPoolForm((prev) => ({ ...prev, [field]: next }));
  };

  const handleSavePool = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      poolCode: poolForm.poolCode.trim(),
      name: poolForm.name.trim(),
      department: poolForm.department.trim() || 'Operations',
      shift: poolForm.shift.trim() || 'General Shift',
      organizationId: poolForm.organizationId.trim() || organizationId,
      supervisorEmployeeId: poolForm.supervisorEmployeeId.trim(),
      assignedLocations: poolForm.assignedLocations.length ? poolForm.assignedLocations : ['WH01'],
      assignedAreas: poolForm.assignedAreas.length ? poolForm.assignedAreas : ['Daily Operations'],
      memberEmployeeIds: poolForm.memberEmployeeIds,
      dailyTaskTarget: Math.max(1, Number(poolForm.dailyTaskTarget) || 15),
      status: poolForm.status,
      notes: poolForm.notes.trim(),
    };
    const ok = editingPool
      ? await updateWorkerPool(editingPool.id, payload, poolReason)
      : await createWorkerPool(payload, poolReason);
    if (ok) {
      setShowPoolModal(false);
    }
  };

  const handleConfirmDeletePool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTargetPool) return;
    const ok = await deleteWorkerPool(deleteTargetPool.id, deleteReason);
    if (ok) {
      setDeleteTargetPool(null);
    }
  };

  return (
    <div className="space-y-6">
      {orgMismatchReason && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4 text-xs text-amber-800 dark:text-amber-300">
          {orgMismatchReason}
        </div>
      )}

      {/* Header & Sub-Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('analytics')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'analytics'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Every Worker Analytics ({workerAnalytics.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('pools')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'pools'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Worker Pools ({workerPools.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rollup')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'rollup'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Pool Performance Rollup
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permissions.canExport && subTab !== 'pools' && (
            <>
              <button
                type="button"
                onClick={() =>
                  subTab === 'rollup'
                    ? exportWorkerPoolsExcel(poolAnalytics, exportCtx)
                    : exportWorkerAnalyticsExcel(filteredWorkers, exportCtx)
                }
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Export Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  subTab === 'rollup'
                    ? exportWorkerPoolsPdf(poolAnalytics, exportCtx)
                    : exportWorkerAnalyticsPdf(filteredWorkers, exportCtx)
                }
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                Export PDF
              </button>
            </>
          )}
          {permissions.canManageWorkerPools && (
            <button
              type="button"
              onClick={openCreatePool}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {activeStaffUser?.role === 'Admin' ? 'New Worker Pool' : 'Request Worker Pool'}
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Authorized Workers</div>
          <div className="mt-1.5 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            {workerAnalytics.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            {workerPools.filter((p) => p.status === 'Active').length} active worker pool(s)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Audited Actions</div>
          <div className="mt-1.5 text-2xl font-bold tabular-data text-sky-600 dark:text-sky-400">
            {summaryKpis.totalActions}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            Avg target attainment: {summaryKpis.avgAttainment}%
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Approval Requests Tracked</div>
          <div className="mt-1.5 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            {summaryKpis.totalRequests}
          </div>
          <div className="mt-1 text-xs text-amber-600 dark:text-amber-400 tabular-data">
            {summaryKpis.pendingRequests} awaiting Admin approval
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Most Active Worker</div>
          <div className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {summaryKpis.topWorker
              ? `${summaryKpis.topWorker.employeeId} · ${summaryKpis.topWorker.displayName}`
              : '—'}
          </div>
          <div className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 tabular-data">
            {summaryKpis.topWorker
              ? `${summaryKpis.topWorker.totalActions} actions · ${summaryKpis.topWorker.targetAttainmentPct}% target`
              : 'No activity logged yet'}
          </div>
        </div>
      </div>

      {/* TAB 1: EVERY WORKER ANALYTICAL DATA */}
      {subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'ALL' | StaffRole)}
                className="h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Roles</option>
                <option value="Admin">Admin</option>
                <option value="Manager">Manager</option>
                <option value="QA_Supervisor">QA_Supervisor</option>
                <option value="Operator">Operator</option>
                <option value="Viewer">Viewer</option>
              </select>

              <select
                value={poolFilter}
                onChange={(e) => setPoolFilter(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Worker Pools</option>
                {workerPools.map((p) => (
                  <option key={p.id} value={p.poolCode}>
                    {p.poolCode} — {p.name}
                  </option>
                ))}
                <option value="UNASSIGNED">Unassigned Workers</option>
              </select>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search worker ID, name, pool..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Individual Worker Analytical Performance &amp; Audit Report
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Computed from live Audit Trail, Approval Requests, and Worker Pool targets. Click any worker row to inspect module breakdown.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-data">
                {filteredWorkers.length} worker(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <th className="py-2.5 px-3 font-medium">Employee ID &amp; Worker</th>
                    <th className="py-2.5 px-3 font-medium">Role &amp; Status</th>
                    <th className="py-2.5 px-3 font-medium">Pool(s)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                    <th className="py-2.5 px-3 font-medium text-right">Creates</th>
                    <th className="py-2.5 px-3 font-medium text-right">Modify/Rectify</th>
                    <th className="py-2.5 px-3 font-medium text-right">QC</th>
                    <th className="py-2.5 px-3 font-medium text-right">Deletes</th>
                    <th className="py-2.5 px-3 font-medium text-right">Requests (A/R/P)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Approval %</th>
                    <th className="py-2.5 px-3 font-medium">Target Attainment</th>
                    <th className="py-2.5 px-3 font-medium">Last Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredWorkers.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        No workers match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredWorkers.map((w) => (
                      <tr
                        key={w.employeeId}
                        onClick={() => setSelectedWorker(w)}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {w.employeeId}
                          </div>
                          <div className="text-slate-700 dark:text-slate-300 font-medium">
                            {w.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {w.organizationId} · {w.allowedLocations.join(', ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{w.role}</div>
                          <div
                            className={
                              w.status === 'Active'
                                ? 'text-[11px] text-emerald-600 dark:text-emerald-400'
                                : 'text-[11px] text-red-600 dark:text-red-400'
                            }
                          >
                            {w.status}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {w.poolCodes.join(', ') || 'Unassigned'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-data text-slate-900 dark:text-slate-100">
                          {w.totalActions}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data text-slate-700 dark:text-slate-300">
                          {w.createsCount}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data text-slate-700 dark:text-slate-300">
                          {w.modificationsCount}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data text-slate-700 dark:text-slate-300">
                          {w.qcReleasesCount}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data text-slate-700 dark:text-slate-300">
                          {w.deletionsCount}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {w.requestsSubmitted} ({w.requestsApproved}/{w.requestsRejected}/{w.requestsPending})
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data font-medium text-slate-800 dark:text-slate-200">
                          {w.approvalRatePct}%
                        </td>
                        <td className="py-2.5 px-3 min-w-[130px]">
                          <div className="flex items-center justify-between text-[11px] tabular-data mb-1">
                            <span className="text-slate-700 dark:text-slate-300">
                              {w.totalActions}/{w.targetPerDay}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {w.targetAttainmentPct}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full ${
                                w.targetAttainmentPct >= 80
                                  ? 'bg-emerald-500'
                                  : w.targetAttainmentPct >= 40
                                    ? 'bg-sky-500'
                                    : 'bg-amber-500'
                              }`}
                              style={{ width: `${Math.min(100, w.targetAttainmentPct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 tabular-data whitespace-nowrap">
                          {w.lastActiveText}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WORKER POOLS MANAGEMENT */}
      {subTab === 'pools' && (
        <div className="space-y-4">
          {activeStaffUser?.role !== 'Admin' && permissions.canManageWorkerPools && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
              Mandatory Admin Approval: Any Worker Pool addition, modification, or deletion initiated by {activeStaffUser?.role} is queued for Admin sign-off before taking effect.
            </div>
          )}

          {workerPools.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No worker pools available in your current Organization / Location scope.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {workerPools.map((pool) => {
                const rollup = poolAnalytics.find((r) => r.poolId === pool.id);
                return (
                  <div
                    key={pool.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
                            {pool.poolCode}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={
                              pool.status === 'Active'
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : 'font-semibold text-amber-600 dark:text-amber-400'
                            }
                          >
                            {pool.status}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {pool.organizationId}
                          </span>
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                          {pool.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {pool.department} · {pool.shift} · Supervisor:{' '}
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {pool.supervisorEmployeeId || '—'}
                          </span>
                        </p>
                      </div>

                      {permissions.canManageWorkerPools && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditPool(pool)}
                            aria-label={`Edit ${pool.poolCode}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTargetPool(pool);
                              setDeleteReason(`Decommissioned pool ${pool.poolCode}`);
                            }}
                            aria-label={`Delete ${pool.poolCode}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {pool.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">{pool.notes}</p>
                    )}

                    <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Locations</div>
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                          {pool.assignedLocations.join(', ')}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Members</div>
                        <div className="font-semibold tabular-data text-slate-900 dark:text-slate-100 mt-0.5">
                          {pool.memberEmployeeIds.length} workers
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Actions / Target</div>
                        <div className="font-semibold tabular-data text-slate-900 dark:text-slate-100 mt-0.5">
                          {rollup?.totalActions ?? 0} / {pool.dailyTaskTarget} (
                          {rollup?.targetAttainmentPct ?? 0}%)
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Assigned Staff IDs: </span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {pool.memberEmployeeIds.length > 0
                          ? pool.memberEmployeeIds
                              .map((id) => {
                                const staff = allowedUsers.find((u) => u.employeeId === id);
                                return staff ? `${id} (${staff.displayName})` : id;
                              })
                              .join(' · ')
                          : 'No workers assigned'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: POOL PERFORMANCE ROLLUP */}
      {subTab === 'rollup' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Worker Pool Analytical Rollup
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aggregated actions, QC releases, approval throughput, and shift target attainment across each Worker Pool.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  <th className="py-2.5 px-3 font-medium">Pool Code &amp; Name</th>
                  <th className="py-2.5 px-3 font-medium">Department &amp; Shift</th>
                  <th className="py-2.5 px-3 font-medium">Supervisor</th>
                  <th className="py-2.5 px-3 font-medium">Locations</th>
                  <th className="py-2.5 px-3 font-medium text-right">Members</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total Actions</th>
                  <th className="py-2.5 px-3 font-medium text-right">Modifications</th>
                  <th className="py-2.5 px-3 font-medium text-right">QC Releases</th>
                  <th className="py-2.5 px-3 font-medium text-right">Requests (A/R/P)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Daily Target</th>
                  <th className="py-2.5 px-3 font-medium text-right">Attainment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {poolAnalytics.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      No worker pool analytics available in current scope.
                    </td>
                  </tr>
                ) : (
                  poolAnalytics.map((p) => (
                    <tr key={p.poolId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-sky-700 dark:text-sky-400">
                          {p.poolCode}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        <div>{p.department}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{p.shift}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800 dark:text-slate-200">
                        {p.supervisorEmployeeId || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                        {p.assignedLocations.join(', ')}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-data">
                        {p.activeMemberCount}/{p.memberCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-data text-slate-900 dark:text-slate-100">
                        {p.totalActions}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-data">{p.modificationsCount}</td>
                      <td className="py-2.5 px-3 text-right tabular-data">{p.qcReleasesCount}</td>
                      <td className="py-2.5 px-3 text-right tabular-data whitespace-nowrap">
                        {p.requestsSubmitted} ({p.requestsApproved}/{p.requestsRejected}/{p.requestsPending})
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-data">{p.dailyTaskTarget}</td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-data text-emerald-600 dark:text-emerald-400">
                        {p.targetAttainmentPct}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Worker Detail Breakdown Modal */}
      {selectedWorker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400">
                  {selectedWorker.employeeId} · {selectedWorker.role} · {selectedWorker.status}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedWorker.displayName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedWorker.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWorker(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">Total Actions</div>
                <div className="text-lg font-bold tabular-data text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedWorker.totalActions}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">Creates / Modify</div>
                <div className="text-lg font-bold tabular-data text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedWorker.createsCount} / {selectedWorker.modificationsCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">QC Releases / Deletes</div>
                <div className="text-lg font-bold tabular-data text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedWorker.qcReleasesCount} / {selectedWorker.deletionsCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">Approval Rate</div>
                <div className="text-lg font-bold tabular-data text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {selectedWorker.approvalRatePct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">Admin Reviews Done</div>
                <div className="text-lg font-bold tabular-data text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedWorker.adminReviewsCompleted}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950">
                <div className="text-slate-500 dark:text-slate-400">Target Attainment</div>
                <div className="text-lg font-bold tabular-data text-sky-600 dark:text-sky-400 mt-0.5">
                  {selectedWorker.targetAttainmentPct}%
                </div>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-medium">Assigned Pools: </span>
                {selectedWorker.poolNames.join(', ') || 'Unassigned'}
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-medium">Allowed Areas: </span>
                {selectedWorker.allowedAreas.join(', ')}
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-medium">Modules Touched: </span>
                {selectedWorker.modulesTouched.join(', ') || 'None yet'}
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-medium">Last Active: </span>
                <span className="tabular-data">{selectedWorker.lastActiveText}</span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedWorker(null)}
                className="h-9 px-4 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Worker Pool Modal */}
      {showPoolModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSavePool(e)}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-sky-500" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {editingPool
                    ? `Edit Worker Pool — ${editingPool.poolCode}`
                    : 'Create Operational Worker Pool'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPoolModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeStaffUser?.role !== 'Admin' && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
                Mandatory Admin Approval: Submitting this form will queue a Worker Pool request for Admin approval.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Pool Code</label>
                <input
                  required
                  value={poolForm.poolCode}
                  onChange={(e) => setPoolForm({ ...poolForm, poolCode: e.target.value })}
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Pool Name</label>
                <input
                  required
                  value={poolForm.name}
                  onChange={(e) => setPoolForm({ ...poolForm, name: e.target.value })}
                  placeholder="e.g., Granulation & Dispensing Shift A"
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Department</label>
                <input
                  required
                  value={poolForm.department}
                  onChange={(e) => setPoolForm({ ...poolForm, department: e.target.value })}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Shift Schedule</label>
                <input
                  required
                  value={poolForm.shift}
                  onChange={(e) => setPoolForm({ ...poolForm, shift: e.target.value })}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Organization ID</label>
                <input
                  required
                  value={poolForm.organizationId}
                  onChange={(e) => setPoolForm({ ...poolForm, organizationId: e.target.value })}
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Supervisor Employee ID</label>
                <select
                  value={poolForm.supervisorEmployeeId}
                  onChange={(e) =>
                    setPoolForm({ ...poolForm, supervisorEmployeeId: e.target.value })
                  }
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {allowedUsers.map((u) => (
                    <option key={u.id} value={u.employeeId}>
                      {u.employeeId} · {u.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Daily Action Target</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={poolForm.dailyTaskTarget}
                  onChange={(e) =>
                    setPoolForm({ ...poolForm, dailyTaskTarget: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-xs tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Pool Status</label>
                <select
                  value={poolForm.status}
                  onChange={(e) =>
                    setPoolForm({ ...poolForm, status: e.target.value as 'Active' | 'Paused' })
                  }
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1.5">
                Assign Workers to Pool ({poolForm.memberEmployeeIds.length} selected)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                {allowedUsers.map((u) => (
                  <label
                    key={u.id}
                    className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={poolForm.memberEmployeeIds.includes(u.employeeId)}
                      onChange={() =>
                        togglePoolList(poolForm.memberEmployeeIds, u.employeeId, 'memberEmployeeIds')
                      }
                    />
                    <span className="font-mono font-semibold">{u.employeeId}</span>
                    <span className="truncate">{u.displayName} ({u.role})</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1.5">Assigned Locations</label>
                <div className="flex flex-wrap gap-2">
                  {locationOptions.map((loc) => (
                    <label
                      key={loc}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={poolForm.assignedLocations.includes(loc)}
                        onChange={() =>
                          togglePoolList(poolForm.assignedLocations, loc, 'assignedLocations')
                        }
                      />
                      <span className="font-mono">{loc}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1.5">Assigned Areas</label>
                <div className="grid grid-cols-2 gap-1 max-h-28 overflow-y-auto">
                  {ALL_OPERATIONAL_AREAS.map((area) => (
                    <label
                      key={area}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={poolForm.assignedAreas.includes(area)}
                        onChange={() =>
                          togglePoolList(poolForm.assignedAreas, area, 'assignedAreas')
                        }
                      />
                      <span className="truncate">{area}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Pool Operational Notes</label>
              <input
                value={poolForm.notes}
                onChange={(e) => setPoolForm({ ...poolForm, notes: e.target.value })}
                placeholder="Shift responsibilities or safety notes..."
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Mandatory Audit / Approval Reason</label>
              <input
                required
                value={poolReason}
                onChange={(e) => setPoolReason(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPoolModal(false)}
                className="h-9 px-4 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90"
              >
                {activeStaffUser?.role === 'Admin'
                  ? editingPool
                    ? 'Save Worker Pool'
                    : 'Create Worker Pool'
                  : 'Submit for Admin Approval'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Pool Confirmation Modal (no window.confirm) */}
      {deleteTargetPool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleConfirmDeletePool(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {activeStaffUser?.role === 'Admin'
                ? `Delete Worker Pool ${deleteTargetPool.poolCode}`
                : `Request Deletion — ${deleteTargetPool.poolCode}`}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {activeStaffUser?.role === 'Admin'
                ? `Confirm removing worker pool "${deleteTargetPool.name}". This action is logged in the Audit Trail.`
                : `Non-Admin pool deletions require mandatory Admin approval. Enter a justification reason to queue this deletion.`}
            </p>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Mandatory Reason</label>
              <input
                required
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetPool(null)}
                className="h-9 px-4 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                {activeStaffUser?.role === 'Admin' ? 'Confirm Delete' : 'Queue for Admin Approval'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
