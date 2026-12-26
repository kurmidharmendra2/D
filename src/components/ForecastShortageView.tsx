import React, { useMemo, useState } from 'react';
import {
  BellRing,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Mail,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { computeGlobalShortages, getDaysUntilDate } from '../utils/mrpMath';
import { exportShortageExcel, exportShortageReportPdf } from '../utils/exportReports';

export const ForecastShortageView: React.FC = () => {
  const {
    formulas,
    materials,
    workspace,
    headerConfig,
    activeStaffUser,
    orgProfile,
    organizationId,
    permissions,
    sendUrgentReorderEmail,
    updateWorkspaceSettings,
  } = useInventory();

  const canManageAlerts =
    permissions.canCreatePo || permissions.canSyncIntegrations || permissions.canManageUsers;

  const [horizonBatches, setHorizonBatches] = useState<number>(2);
  const [recipientEmail, setRecipientEmail] = useState<string>(
    workspace?.alertEmail || ''
  );
  const [emailPreview, setEmailPreview] = useState<{
    mailtoUrl: string;
    previewText: string;
  } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const shortages = useMemo(
    () => computeGlobalShortages(formulas, materials, horizonBatches),
    [formulas, materials, horizonBatches]
  );

  const criticalShortages = useMemo(
    () => shortages.filter((s) => s.shortageOrExcess > 0),
    [shortages]
  );

  const expiringLots = useMemo(
    () =>
      materials
        .filter((m) => getDaysUntilDate(m.retestDate) <= 60)
        .map((m) => ({
          itemCode: m.itemCode,
          controlNo: m.controlNo,
          retestDate: m.retestDate,
        })),
    [materials]
  );

  const handleDispatchAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = recipientEmail.trim() || workspace?.alertEmail || '';
    if (!targetEmail) return;
    setSendingEmail(true);
    if (workspace && targetEmail !== workspace.alertEmail) {
      await updateWorkspaceSettings({ alertEmail: targetEmail });
    }
    const res = await sendUrgentReorderEmail(
      targetEmail,
      criticalShortages.map((c) => ({
        itemCode: c.itemCode,
        name: c.name,
        netPurchaseQty: c.shortageOrExcess,
        uom: c.uom,
      })),
      expiringLots
    );
    if (res) setEmailPreview(res);
    setSendingEmail(false);
  };

  // Top 8 items for runway chart
  const chartItems = shortages.slice(0, 8);
  const maxBar = Math.max(
    1,
    ...chartItems.map((c) => Math.max(c.requiredQty, c.availableReleasedQty))
  );

  return (
    <div className="space-y-6">
      {/* Forecasting Horizon & Urgent Email Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {orgProfile.navLabels.forecast} vs. {orgProfile.terms.stages.approved} Runway — {organizationId}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Projected consumption across {horizonBatches} planned cycle(s) ({orgProfile.shortLabel})
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
              {[1, 2, 3, 5].map((mult) => (
                <button
                  key={mult}
                  type="button"
                  onClick={() => setHorizonBatches(mult)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md tabular-data ${
                    horizonBatches === mult
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {mult}x Batch
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-2">
            {chartItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No active BOM requirements to forecast yet.
              </div>
            ) : (
              chartItems.map((item) => {
                const reqPct = Math.min(100, (item.requiredQty / maxBar) * 100);
                const availPct = Math.min(
                  100,
                  (item.availableReleasedQty / maxBar) * 100
                );
                const isShort = item.shortageOrExcess > 0;
                return (
                  <div key={item.itemCode} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[240px]">
                        <span className="font-mono">{item.itemCode}</span> · {item.name}
                      </span>
                      <span
                        className={`tabular-data font-medium ${
                          isShort
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.availableReleasedQty.toFixed(1)} / {item.requiredQty.toFixed(1)} {item.uom}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden relative">
                      <div
                        className="h-full bg-slate-300 dark:bg-slate-600 absolute left-0 top-0"
                        style={{ width: `${reqPct}%` }}
                      />
                      <div
                        className={`h-full absolute left-0 top-0 ${
                          isShort ? 'bg-red-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${availPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>Emerald = Covered Stock</span>
            <span>·</span>
            <span>Red = Shortage Gap</span>
            <span>·</span>
            <span>Gray Track = Total Forecast Requirement</span>
          </div>
        </div>

        {/* Urgent Reorder Email Dispatch */}
        <form
          onSubmit={(e) => void handleDispatchAlert(e)}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Urgent Reorder &amp; {orgProfile.terms.retestDateLabel} Alerts
              </h3>
              <BellRing className="w-4 h-4 text-amber-500" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Automatically notify procurement when {orgProfile.terms.stages.approved.toLowerCase()} stock falls below requirements or lots enter the 60-day {orgProfile.terms.retestDateLabel.toLowerCase()} window.
            </p>

            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500">Critical Shortages</div>
                <div className="text-lg font-bold tabular-data text-red-600 dark:text-red-400">
                  {criticalShortages.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Due {orgProfile.terms.retestDateLabel}</div>
                <div className="text-lg font-bold tabular-data text-amber-600 dark:text-amber-400">
                  {expiringLots.length}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Procurement Alert Recipient
              </label>
              <input
                type="email"
                required
                disabled={!canManageAlerts}
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="procurement@company.com"
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageAlerts}
                checked={workspace?.autoReorderEnabled ?? true}
                onChange={(e) =>
                  void updateWorkspaceSettings({ autoReorderEnabled: e.target.checked })
                }
                className="rounded border-slate-300"
              />
              Enable automated low-stock reorder trigger
            </label>
          </div>

          <div className="space-y-2">
            <button
              type="submit"
              disabled={!canManageAlerts || sendingEmail}
              className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <Mail className="w-4 h-4" />
              {sendingEmail ? 'Dispatching Alert...' : 'Send Urgent Reorder Email'}
            </button>

            {emailPreview && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs space-y-2">
                <div className="font-medium text-emerald-800 dark:text-emerald-300">
                  Alert payload generated &amp; logged
                </div>
                <a
                  href={emailPreview.mailtoUrl}
                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 underline"
                >
                  Open in default mail client
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Shortage / Excess Report Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Multi-Item Shortage / Excess Report — {organizationId} ({orgProfile.shortLabel})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aggregated requirements across active {orgProfile.terms.bomHeading} schedules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportShortageExcel(shortages, {
                  workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                  headerConfig,
                  activeStaffUser,
                  orgProfile,
                  organizationId,
                })
              }
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportShortageReportPdf(
                  shortages,
                  headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                  {
                    workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                    headerConfig,
                    activeStaffUser,
                    orgProfile,
                    organizationId,
                  }
                )
              }
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3 font-medium">Code</th>
                <th className="py-2.5 px-3 font-medium">Material Name</th>
                <th className="py-2.5 px-3 font-medium">Planned Products</th>
                <th className="py-2.5 px-3 font-medium text-right">Required</th>
                <th className="py-2.5 px-3 font-medium text-right">Avl {orgProfile.terms.stages.approved}</th>
                <th className="py-2.5 px-3 font-medium text-right">{orgProfile.terms.stages.quarantine}</th>
                <th className="py-2.5 px-3 font-medium text-right">Shortage / (Excess)</th>
                <th className="py-2.5 px-3 font-medium text-right">Days Cover</th>
                <th className="py-2.5 px-3 font-medium">Alternate Code</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {shortages.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No shortage records computed yet.
                  </td>
                </tr>
              ) : (
                shortages.map((s) => (
                  <tr key={s.itemCode} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {s.itemCode}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200 max-w-[240px] truncate">
                      {s.name}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 max-w-[220px] truncate">
                      {s.plannedProducts.join(', ')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data">
                      {s.requiredQty.toFixed(3)} {s.uom}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data text-emerald-700 dark:text-emerald-400">
                      {s.availableReleasedQty.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data text-amber-600 dark:text-amber-400">
                      {s.quarantineOnOrderQty.toFixed(3)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right tabular-data font-semibold ${
                        s.shortageOrExcess > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {s.shortageOrExcess > 0
                        ? `+${s.shortageOrExcess.toFixed(3)}`
                        : `(${Math.abs(s.shortageOrExcess).toFixed(3)})`}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data text-slate-600 dark:text-slate-300">
                      {s.daysOfCover}d
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400">
                      {s.alternateCode || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
