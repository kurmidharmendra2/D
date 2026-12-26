import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Boxes,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { exportAuditTrailExcel, exportAuditTrailPdf } from '../utils/exportReports';
import type { NavTab } from './DashboardHomeView';

export const AuditRectificationView: React.FC<{
  onNavigate?: (tab: NavTab) => void;
}> = ({ onNavigate }) => {
  const {
    auditTrail,
    workspace,
    headerConfig,
    activeStaffUser,
    orgProfile,
    organizationId,
    permissions,
  } = useInventory();

  const [searchTerm, setSearchTerm] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('All');
  const [actionFilter, setActionFilter] = useState<string>('All');

  const counts = useMemo(() => {
    return {
      total: auditTrail.length,
      rectifications: auditTrail.filter((a) => a.actionType === 'Rectification').length,
      headers: auditTrail.filter((a) => a.actionType === 'HeaderUpdate').length,
      access: auditTrail.filter(
        (a) => a.actionType === 'AccessChange' || a.actionType === 'RoleLogin'
      ).length,
    };
  }, [auditTrail]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return auditTrail.filter((entry) => {
      if (moduleFilter !== 'All' && entry.module !== moduleFilter) return false;
      if (actionFilter !== 'All' && entry.actionType !== actionFilter) return false;
      if (!q) return true;
      return (
        entry.actorName.toLowerCase().includes(q) ||
        entry.actorEmployeeId.toLowerCase().includes(q) ||
        entry.actorRole.toLowerCase().includes(q) ||
        entry.entityLabel.toLowerCase().includes(q) ||
        entry.reason.toLowerCase().includes(q) ||
        entry.area.toLowerCase().includes(q) ||
        entry.location.toLowerCase().includes(q) ||
        entry.changes.some(
          (c) =>
            c.field.toLowerCase().includes(q) ||
            c.before.toLowerCase().includes(q) ||
            c.after.toLowerCase().includes(q)
        )
      );
    });
  }, [auditTrail, searchTerm, moduleFilter, actionFilter]);

  if (!permissions.canViewAuditTrail) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 mx-auto text-slate-400" />
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Audit Trail Restricted for Current Role
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Your active staff session does not include access to the Audit Trail area.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Immutable Audit Events</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            {counts.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Append-only ledger
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Data Rectifications</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-amber-600 dark:text-amber-400">
            {counts.rectifications}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            RM lots &amp; MFR/BOM edits
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Header Modifications</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-sky-600 dark:text-sky-400">
            {counts.headers}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Renamed / allowed columns
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Access &amp; Role Logins</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-emerald-600 dark:text-emerald-400">
            {counts.access}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            User scope &amp; session switches
          </div>
        </div>
      </div>

      {/* Quick Launch Data Rectification Actions */}
      {onNavigate && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Data Rectification Workflows
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {permissions.canRectifyData
                ? 'Select any lot in RM Inventory or any formula in MFR & BOM to perform an audited rectification with mandatory reason.'
                : 'Your current role is read-only for data rectification. Switch to Manager, QA Supervisor, or Admin to rectify records.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {permissions.canViewArea('RM Inventory') && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Boxes className="w-3.5 h-3.5" />
                Rectify {orgProfile.navLabels.inventory}
              </button>
            )}
            {permissions.canViewArea('MFR & BOM') && (
              <button
                type="button"
                onClick={() => onNavigate('mfr')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Rectify {orgProfile.navLabels.mfr}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filter & Export Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by Employee ID, user, control no, field, or reason..."
            className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="All">All Modules</option>
            <option value="RM Inventory">RM Inventory</option>
            <option value="MFR & BOM">MFR &amp; BOM</option>
            <option value="Headers">Headers</option>
            <option value="Warehouses & POs">Warehouses &amp; POs</option>
            <option value="Access Control">Access Control</option>
            <option value="System">System</option>
          </select>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="All">All Actions</option>
            <option value="Rectification">Data Rectification</option>
            <option value="HeaderUpdate">Header Modification</option>
            <option value="QcRelease">QC Release / Qty</option>
            <option value="AccessChange">Access Control Change</option>
            <option value="RoleLogin">Role Login</option>
            <option value="Create">Create</option>
            <option value="Delete">Delete</option>
          </select>

          <button
            type="button"
            onClick={() =>
              exportAuditTrailExcel(filtered, {
                workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                headerConfig,
                activeStaffUser,
                orgProfile,
                organizationId,
              })
            }
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>

          <button
            type="button"
            onClick={() =>
              exportAuditTrailPdf(
                filtered,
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
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Immutable Audit Trail Feed Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {orgProfile.navLabels.audit} Ledger — {organizationId} ({orgProfile.shortLabel})
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-data">
            {filtered.length} record(s)
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No audit trail records match your filters yet. Any data rectification, header edit, QC release, or role login will appear here permanently.
            </div>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} className="p-5 space-y-3 text-xs">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {entry.entityLabel}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-medium ${
                        entry.actionType === 'Rectification'
                          ? 'text-amber-600 dark:text-amber-400'
                          : entry.actionType === 'HeaderUpdate'
                            ? 'text-sky-600 dark:text-sky-400'
                            : entry.actionType === 'Delete'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {entry.actionType}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">{entry.module}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 text-slate-500 dark:text-slate-400 tabular-data">
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                      {entry.actorEmployeeId}
                    </span>
                    <span>·</span>
                    <span>
                      {entry.actorName} ({entry.actorRole})
                    </span>
                    <span>·</span>
                    <span>{entry.createdAtText}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
                  <span>
                    <strong className="font-medium text-slate-500 dark:text-slate-400">
                      Reason:
                    </strong>{' '}
                    {entry.reason}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>
                    <strong className="font-medium text-slate-500 dark:text-slate-400">
                      Area:
                    </strong>{' '}
                    {entry.area}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>
                    <strong className="font-medium text-slate-500 dark:text-slate-400">
                      Location:
                    </strong>{' '}
                    {entry.location}
                  </span>
                </div>

                {entry.changes.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-1.5 px-3 font-medium">Field / Parameter</th>
                          <th className="py-1.5 px-3 font-medium">Before Value</th>
                          <th className="py-1.5 px-3 font-medium">After Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {entry.changes.map((c, idx) => (
                          <tr key={`${entry.id}_${c.field}_${idx}`}>
                            <td className="py-1.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                              {c.field}
                            </td>
                            <td className="py-1.5 px-3 text-red-600 dark:text-red-400 line-through">
                              {c.before || '—'}
                            </td>
                            <td className="py-1.5 px-3 font-medium text-emerald-700 dark:text-emerald-400">
                              {c.after || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
