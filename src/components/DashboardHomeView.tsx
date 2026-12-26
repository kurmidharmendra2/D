import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  RefreshCw,
  Shield,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { computeGlobalShortages, getDaysUntilDate } from '../utils/mrpMath';

export type NavTab =
  | 'dashboard'
  | 'mfr'
  | 'inventory'
  | 'forecast'
  | 'warehouses'
  | 'reports'
  | 'integrations'
  | 'audit'
  | 'approvals'
  | 'workers'
  | 'governance';

export const DashboardHomeView: React.FC<{
  onNavigate: (tab: NavTab) => void;
  onEnterMobileMode: () => void;
}> = ({ onNavigate, onEnterMobileMode }) => {
  const {
    workspace,
    materials,
    warehouses,
    formulas,
    purchaseOrders,
    hasRegisterSheet,
    activeStaffUser,
    orgProfile,
    organizationId,
    permissions,
    pendingApprovalsCount,
    workerPools,
    workerAnalytics,
    seedSampleWorkspace,
    loadAttachedInventoryAndMfrs,
    syncShopify,
    syncQuickBooks,
  } = useInventory();

  const hasAttachedMfrs = useMemo(
    () =>
      formulas.some((f) => f.productCode === 'MFR-ZERODOL-P-00') &&
      formulas.some((f) => f.productCode === 'MFR-HCQS-200-00'),
    [formulas]
  );

  const metrics = useMemo(() => {
    let totalValue = 0;
    let approvedQty = 0;
    let quarantineQty = 0;
    let undertestQty = 0;
    let holdQty = 0;
    let lowStockLots = 0;
    let dueRetestLots = 0;

    for (const m of materials) {
      const combined = m.approvedQty + m.quarantineQty + m.undertestQty;
      totalValue += m.materialValue ?? combined * m.poRate;
      approvedQty += m.approvedQty;
      quarantineQty += m.quarantineQty;
      undertestQty += m.undertestQty;
      holdQty += m.holdQty;
      if (m.approvedQty < m.reorderLevel) lowStockLots++;
      if (m.retestDate && getDaysUntilDate(m.retestDate) <= 60) dueRetestLots++;
    }

    const shortages = computeGlobalShortages(formulas, materials, 1);
    const activeShortages = shortages.filter((s) => s.shortageOrExcess > 0);

    return {
      totalValue,
      approvedQty,
      quarantineQty,
      undertestQty,
      holdQty,
      lowStockLots,
      dueRetestLots,
      activeShortages,
    };
  }, [materials, formulas]);

  const qcBreakdownTotal =
    metrics.approvedQty + metrics.quarantineQty + metrics.undertestQty + metrics.holdQty || 1;

  const canSeedOrSync =
    permissions.canManageUsers || permissions.canEditMfr || permissions.canReceiveStock;

  return (
    <div className="space-y-6">
      {/* Active Staff Scope Strip */}
      {activeStaffUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
              {organizationId} · {orgProfile.shortLabel}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {activeStaffUser.employeeId}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {activeStaffUser.displayName} ({activeStaffUser.role})
            </span>
            <span className="text-slate-400">·</span>
            <span>User Org: {activeStaffUser.organizationId || 'ALL'}</span>
            <span className="text-slate-400">·</span>
            <span>Locations: {activeStaffUser.allowedLocations.join(', ')}</span>
            <span className="text-slate-400">·</span>
            <span>Groups: {activeStaffUser.allowedGroups.join(', ')}</span>
            <span className="text-slate-400">·</span>
            <span>Areas: {activeStaffUser.allowedAreas.join(', ')}</span>
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            {permissions.canRectifyData ? 'Rectify Enabled' : 'Read-Only Data'} ·{' '}
            {permissions.canModifyHeaders ? 'Header Edit Enabled' : 'Locked Headers'}
          </div>
        </div>
      )}

      {/* Empty Workspace Onboarding Banner */}
      {workspace && !workspace.seeded && materials.length === 0 && canSeedOrSync && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Initialize Operations Workspace
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
              Load the complete 41-lot RM Inventory Register (Entity 183 / Div F / Store 1) alongside Zerodol P &amp; HCQS 200 Master Formula Records, warehouses, and approved suppliers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void seedSampleWorkspace()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            Load 41-Lot Plant &amp; MFR Data
          </button>
        </div>
      )}

      {/* Existing Workspace Sync Prompt for Attached Sheet Data */}
      {workspace?.seeded && (!hasRegisterSheet || !hasAttachedMfrs) && canSeedOrSync && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sync Attached 41-Lot Inventory &amp; MFRs (Zerodol P + HCQS 200)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Import the exact 41 RM Register lots and both attached Master Formula Records into your workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAttachedInventoryAndMfrs()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            Sync Attached 41-Lot Inventory &amp; MFRs
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip (Strictly Area-Gated) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {orgProfile.terms.inventoryHeading} Valuation
          </div>
          <div className="mt-2 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            {permissions.canViewArea('RM Inventory') || permissions.canViewArea('Daily Operations')
              ? `₹${metrics.totalValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
              : 'Restricted'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {materials.length} lots across {warehouses.length} {orgProfile.terms.locationLabel.toLowerCase()}(s)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {orgProfile.navLabels.forecast} Shortages
          </div>
          <div className="mt-2 text-2xl font-bold tabular-data text-red-600 dark:text-red-400">
            {permissions.canViewArea('Forecast & Alerts') || permissions.canViewArea('MFR & BOM')
              ? metrics.activeShortages.length
              : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {metrics.lowStockLots} items below reorder level
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {orgProfile.terms.retestDateLabel} &amp; {orgProfile.terms.stages.quarantine}
          </div>
          <div className="mt-2 text-2xl font-bold tabular-data text-amber-600 dark:text-amber-400">
            {metrics.dueRetestLots} lots
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {(metrics.quarantineQty + metrics.undertestQty).toFixed(1)} units awaiting clearance
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open {orgProfile.terms.poLabel}
          </div>
          <div className="mt-2 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            {permissions.canViewArea('Warehouses & POs')
              ? purchaseOrders.filter((p) => p.status !== 'Completed').length
              : 'Restricted'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {permissions.canViewArea('MFR & BOM')
              ? `${formulas.length} active BOM spec(s)`
              : `Org ${organizationId}`}
          </div>
        </div>
      </div>

      {/* Main Operations Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Urgent Operational Queue */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Daily Action Queue (Shortages &amp; Low Stock)
              </h3>
            </div>
            {permissions.canViewArea('Forecast & Alerts') && (
              <button
                type="button"
                onClick={() => onNavigate('forecast')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
              >
                Open Forecast
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {metrics.activeShortages.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No urgent material shortages detected for current batch plans.
              </div>
            ) : (
              metrics.activeShortages.slice(0, 6).map((s) => (
                <div
                  key={s.itemCode}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      <span className="font-mono">{s.itemCode}</span> · {s.name}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">
                      {s.plannedProducts.join(', ')} · {s.daysOfCover}d cover
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold tabular-data text-red-600 dark:text-red-400">
                      +{s.shortageOrExcess.toFixed(2)} {s.uom} short
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 tabular-data">
                      Avl: {s.availableReleasedQty.toFixed(1)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Stage Distribution & Quick Workflows */}
        <div className="lg:col-span-5 space-y-6 flex flex-col justify-between">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {orgProfile.shortLabel} Stock Stage Distribution
            </h3>
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
              <div
                className="bg-emerald-500 h-full"
                style={{ width: `${(metrics.approvedQty / qcBreakdownTotal) * 100}%` }}
                title={orgProfile.terms.stages.approved}
              />
              <div
                className="bg-amber-500 h-full"
                style={{ width: `${(metrics.quarantineQty / qcBreakdownTotal) * 100}%` }}
                title={orgProfile.terms.stages.quarantine}
              />
              <div
                className="bg-sky-500 h-full"
                style={{ width: `${(metrics.undertestQty / qcBreakdownTotal) * 100}%` }}
                title={orgProfile.terms.stages.undertest}
              />
              <div
                className="bg-red-500 h-full"
                style={{ width: `${(metrics.holdQty / qcBreakdownTotal) * 100}%` }}
                title={orgProfile.terms.stages.hold}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {orgProfile.terms.stages.approved}
                </span>
                <span className="font-semibold tabular-data text-emerald-600 dark:text-emerald-400">
                  {metrics.approvedQty.toFixed(1)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {orgProfile.terms.stages.quarantine}
                </span>
                <span className="font-semibold tabular-data text-amber-600 dark:text-amber-400">
                  {metrics.quarantineQty.toFixed(1)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {orgProfile.terms.stages.undertest}
                </span>
                <span className="font-semibold tabular-data text-sky-600 dark:text-sky-400">
                  {metrics.undertestQty.toFixed(1)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {orgProfile.terms.stages.hold}
                </span>
                <span className="font-semibold tabular-data text-red-600 dark:text-red-400">
                  {metrics.holdQty.toFixed(1)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {orgProfile.navLabels.dashboard} Shortcuts
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {permissions.canViewArea('MFR & BOM') && (
                <button
                  type="button"
                  onClick={() => onNavigate('mfr')}
                  className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <FlaskConical className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>{orgProfile.navLabels.mfr}</span>
                </button>
              )}
              {permissions.canViewArea('Mobile Floor') && (
                <button
                  type="button"
                  onClick={onEnterMobileMode}
                  className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <Smartphone className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Mobile Scanner</span>
                </button>
              )}
              {permissions.canViewAuditTrail && (
                <button
                  type="button"
                  onClick={() => onNavigate('audit')}
                  className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <FileCheck2 className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Audit &amp; Rectify</span>
                </button>
              )}
              {(permissions.canViewArea('Access Control') || permissions.canModifyHeaders) && (
                <button
                  type="button"
                  onClick={() => onNavigate('governance')}
                  className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <Shield className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  <span>Access &amp; Headers</span>
                </button>
              )}
              {permissions.canViewArea('Admin Approvals') && (
                <button
                  type="button"
                  onClick={() => onNavigate('approvals')}
                  className="flex items-center justify-between gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span className="truncate">{orgProfile.navLabels.approvals}</span>
                  </span>
                  <span className="tabular-data text-[11px] font-mono text-amber-600 dark:text-amber-400 shrink-0">
                    {pendingApprovalsCount} pending
                  </span>
                </button>
              )}
              {permissions.canViewArea('Worker Pools') && (
                <button
                  type="button"
                  onClick={() => onNavigate('workers')}
                  className="flex items-center justify-between gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="truncate">{orgProfile.navLabels.workers}</span>
                  </span>
                  <span className="tabular-data text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {workerPools.length}p · {workerAnalytics.length}w
                  </span>
                </button>
              )}
              {permissions.canExport && (
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Excel &amp; PDF Reports</span>
                </button>
              )}
              {permissions.canSyncIntegrations && (
                <>
                  <button
                    type="button"
                    onClick={() => void syncShopify()}
                    className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Sync Shopify</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void syncQuickBooks()}
                    className="flex items-center gap-2 p-3 text-left text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Sync QuickBooks</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
