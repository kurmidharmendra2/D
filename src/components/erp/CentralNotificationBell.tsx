import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  buildCentralNotifications,
  type CentralNotificationItem,
} from '../../config/enterpriseCenter.config';
import type { ModuleKey } from '../../types/erp';

interface CentralNotificationBellProps {
  onNavigateModule: (mod: ModuleKey) => void;
}

export const CentralNotificationBell: React.FC<CentralNotificationBellProps> = ({
  onNavigateModule,
}) => {
  const {
    activeUser,
    activeOrgId,
    can,
    stockBatches,
    purchaseRequisitions,
    purchaseOrders,
    qcLots,
    deviations,
    capas,
    changeControls,
    sops,
    calibrationRecords,
    breakdownTickets,
    trainingRecords,
    leaveRequests,
    orgUsers,
    passwordResetTickets,
    suiteRecords = [],
  } = useErp();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'INFO'>('ALL');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const notifications = useMemo(() => {
    if (!activeUser || !activeOrgId) return [];
    const list = buildCentralNotifications(
      {
        stockBatches,
        purchaseRequisitions,
        purchaseOrders,
        qcLots,
        deviations,
        capas,
        changeControls,
        sops,
        calibrationRecords,
        breakdownTickets,
        trainingRecords,
        leaveRequests,
        users: orgUsers,
        passwordResetTickets: passwordResetTickets as never[],
        suiteRecords,
      },
      activeOrgId,
      activeUser,
      (m) => can(m, 'view'),
      (m) => can(m, 'approve')
    );
    return list.filter((n) => !dismissedIds.includes(n.id));
  }, [
    activeUser,
    activeOrgId,
    can,
    stockBatches,
    purchaseRequisitions,
    purchaseOrders,
    qcLots,
    deviations,
    capas,
    changeControls,
    sops,
    calibrationRecords,
    breakdownTickets,
    trainingRecords,
    leaveRequests,
    orgUsers,
    passwordResetTickets,
    suiteRecords,
    dismissedIds,
  ]);

  const criticalCount = notifications.filter((n) => n.severity === 'CRITICAL').length;
  const visible = useMemo(
    () => (filter === 'ALL' ? notifications : notifications.filter((n) => n.severity === filter)),
    [notifications, filter]
  );

  const renderIcon = (sev: CentralNotificationItem['severity']) => {
    if (sev === 'CRITICAL') return <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />;
    if (sev === 'WARNING') return <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    return <Info className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />;
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open Notification Centre"
        title="Centralized Notification Centre"
        className={`relative p-2 border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'bg-blue-700 text-white border-blue-700 dark:bg-blue-600 dark:border-blue-600 shadow-xs'
            : 'text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 dark:hover:bg-slate-800'
        }`}
      >
        <Bell className="w-4 h-4" />
        {notifications.length > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold tabular-nums flex items-center justify-center ${
              criticalCount > 0 ? 'bg-rose-600 text-white' : 'bg-blue-700 text-white'
            }`}
          >
            {notifications.length > 99 ? '99+' : notifications.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-full sm:mt-2 w-[calc(100vw-24px)] sm:w-96 max-h-[75vh] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 rounded-xl shadow-[0_18px_42px_rgba(15,23,42,0.16)] z-50 flex flex-col overflow-hidden">
            <div className="erp-header-wash px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Notification Centre
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {notifications.length} active alert{notifications.length === 1 ? '' : 's'} · {criticalCount} critical
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/80 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 bg-slate-50/80 dark:bg-slate-950/60">
              {(['ALL', 'CRITICAL', 'WARNING', 'INFO'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setFilter(level)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filter === level
                      ? 'bg-blue-700 text-white shadow-xs dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  {level === 'ALL'
                    ? `All (${notifications.length})`
                    : level.charAt(0) + level.slice(1).toLowerCase()}
                </button>
              ))}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDismissedIds(notifications.map((n) => n.id))}
                  className="ml-auto text-[11px] font-medium text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {visible.length === 0 ? (
                <div className="px-4 py-10 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    All clear in your workspace
                  </div>
                  <div className="text-[11px] text-slate-500">
                    No active alerts match this filter for your authorized modules.
                  </div>
                </div>
              ) : (
                visible.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      onNavigateModule(alert.targetModule);
                      setOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex items-start gap-3"
                  >
                    {renderIcon(alert.severity)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {alert.title}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {alert.detail}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 font-mono">
                        {alert.category} · {alert.targetModule.toUpperCase()}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
