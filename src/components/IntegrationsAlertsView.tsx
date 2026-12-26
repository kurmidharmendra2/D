import React, { useState } from 'react';
import { RefreshCw, ShoppingBag, ReceiptText } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';

export const IntegrationsAlertsView: React.FC = () => {
  const {
    workspace,
    purchaseOrders,
    syncLogs,
    permissions,
    updateWorkspaceSettings,
    syncShopify,
    syncQuickBooks,
  } = useInventory();

  const [shopifyUrl, setShopifyUrl] = useState(
    workspace?.shopifyStoreUrl || 'medcore-formulations.myshopify.com'
  );
  const [qbCompany, setQbCompany] = useState(
    workspace?.quickbooksCompany || 'MedCore Formulations Pvt. Ltd.'
  );
  const [syncingTarget, setSyncingTarget] = useState<'shopify' | 'quickbooks' | null>(
    null
  );

  const handleShopifySync = async () => {
    if (!permissions.canSyncIntegrations) return;
    setSyncingTarget('shopify');
    if (workspace && shopifyUrl !== workspace.shopifyStoreUrl) {
      await updateWorkspaceSettings({ shopifyStoreUrl: shopifyUrl });
    }
    await syncShopify();
    setSyncingTarget(null);
  };

  const handleQbSync = async () => {
    if (!permissions.canSyncIntegrations) return;
    setSyncingTarget('quickbooks');
    if (workspace && qbCompany !== workspace.quickbooksCompany) {
      await updateWorkspaceSettings({ quickbooksCompany: qbCompany });
    }
    await syncQuickBooks();
    setSyncingTarget(null);
  };

  const pendingQbCount = purchaseOrders.filter((p) => !p.syncedToQuickBooks).length;

  return (
    <div className="space-y-6">
      {/* Connectors Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Shopify Integration */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Shopify Commerce Sync
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {workspace?.shopifyConnected ? 'Connected' : 'Paused'} · Finished goods &amp; order reservations
                  </div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!permissions.canSyncIntegrations}
                  checked={workspace?.shopifyConnected ?? true}
                  onChange={(e) =>
                    void updateWorkspaceSettings({ shopifyConnected: e.target.checked })
                  }
                />
                Active
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Shopify Store Domain
              </label>
              <input
                disabled={!permissions.canSyncIntegrations}
                value={shopifyUrl}
                onChange={(e) => setShopifyUrl(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Pushes released stock &amp; pulls channel orders
            </span>
            <button
              type="button"
              disabled={!permissions.canSyncIntegrations || !workspace?.shopifyConnected || syncingTarget === 'shopify'}
              onClick={() => void handleShopifySync()}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingTarget === 'shopify' ? 'animate-spin' : ''}`}
              />
              {syncingTarget === 'shopify' ? 'Syncing...' : 'Sync Shopify Now'}
            </button>
          </div>
        </div>

        {/* QuickBooks Online Integration */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-900 flex items-center justify-center text-sky-700 dark:text-sky-400">
                  <ReceiptText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    QuickBooks Online Ledger Sync
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {workspace?.quickbooksConnected ? 'Connected' : 'Paused'} · {pendingQbCount} pending PO(s)
                  </div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!permissions.canSyncIntegrations}
                  checked={workspace?.quickbooksConnected ?? true}
                  onChange={(e) =>
                    void updateWorkspaceSettings({ quickbooksConnected: e.target.checked })
                  }
                />
                Active
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                QuickBooks Legal Company
              </label>
              <input
                disabled={!permissions.canSyncIntegrations}
                value={qbCompany}
                onChange={(e) => setQbCompany(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Posts PO bills &amp; RM valuation journals
            </span>
            <button
              type="button"
              disabled={!permissions.canSyncIntegrations || !workspace?.quickbooksConnected || syncingTarget === 'quickbooks'}
              onClick={() => void handleQbSync()}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingTarget === 'quickbooks' ? 'animate-spin' : ''}`}
              />
              {syncingTarget === 'quickbooks' ? 'Syncing...' : 'Sync QuickBooks'}
            </button>
          </div>
        </div>
      </div>

      {/* Sync & Automation Activity Feed */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Integration, Email Alert &amp; Scanner Audit Trail
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {syncLogs.length} events
          </span>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {syncLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Run a Shopify sync, QuickBooks sync, email alert, or barcode scan to record activity here.
            </div>
          ) : (
            syncLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.source}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {log.action}
                    </span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">{log.summary}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={
                      log.status === 'Success'
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : log.status === 'Warning'
                          ? 'text-amber-600 dark:text-amber-400 font-medium'
                          : 'text-red-600 dark:text-red-400 font-medium'
                    }
                  >
                    {log.status}
                  </span>
                  <span className="text-slate-400 tabular-data">{log.createdAtText}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
