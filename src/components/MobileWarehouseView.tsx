import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Monitor,
  Package,
  PackagePlus,
  ScanBarcode,
  ShieldAlert,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { BarcodeScanner } from './BarcodeScanner';

type MobileTab = 'scan' | 'stock' | 'receive' | 'transfer';

export const MobileWarehouseView: React.FC<{
  onExitMobileMode: () => void;
}> = ({ onExitMobileMode }) => {
  const {
    materials,
    warehouses,
    purchaseOrders,
    activeStaffUser,
    permissions,
    headerConfig,
    orgProfile,
    organizationId,
    orgMismatchReason,
    updateMaterialQc,
    advancePurchaseOrderStatus,
    logActivity,
    showToast,
  } = useInventory();

  const [activeTab, setActiveTab] = useState<MobileTab>('scan');
  const [scannedCode, setScannedCode] = useState<string>('');
  const [adjustDelta, setAdjustDelta] = useState<string>('5');
  const [transferWhId, setTransferWhId] = useState<string>(warehouses[0]?.id ?? '');

  const warehouseMap = useMemo(() => {
    const m = new Map<string, string>();
    warehouses.forEach((w) => m.set(w.id, `${w.code} · ${w.name}`));
    return m;
  }, [warehouses]);

  const matchedLot = useMemo(() => {
    if (!scannedCode) return null;
    const q = scannedCode.trim().toLowerCase();
    return (
      materials.find(
        (m) =>
          m.barcode.toLowerCase() === q ||
          m.controlNo.toLowerCase() === q ||
          m.itemCode.toLowerCase() === q
      ) ?? null
    );
  }, [materials, scannedCode]);

  const handleScan = (code: string) => {
    setScannedCode(code);
    const q = code.trim().toLowerCase();
    const found = materials.find(
      (m) =>
        m.barcode.toLowerCase() === q ||
        m.controlNo.toLowerCase() === q ||
        m.itemCode.toLowerCase() === q
    );
    if (found) {
      void logActivity(
        'Scanner',
        `Scanned ${found.controlNo}`,
        `Mobile scan matched ${found.itemCode} (${found.name}).`
      );
    } else {
      showToast(`No lot matched barcode "${code}".`, 'error');
    }
  };

  const handlePickOrCycleCount = async (delta: number) => {
    if (!matchedLot) return;
    const nextApproved = Math.max(0, Number((matchedLot.approvedQty + delta).toFixed(3)));
    await updateMaterialQc(matchedLot.id, { approvedQty: nextApproved });
    await logActivity(
      'Scanner',
      delta >= 0 ? 'Mobile Stock Count +' : 'Mobile Batch Pick -',
      `Adjusted ${matchedLot.itemCode} (${matchedLot.controlNo}) by ${delta} ${matchedLot.uom}.`
    );
  };

  const handleMobileTransfer = async () => {
    if (!matchedLot || !transferWhId) return;
    await updateMaterialQc(matchedLot.id, { warehouseId: transferWhId });
    await logActivity(
      'Scanner',
      `Transferred ${matchedLot.controlNo}`,
      `Moved lot to ${warehouseMap.get(transferWhId) ?? transferWhId}.`
    );
  };

  const pendingPOs = purchaseOrders.filter(
    (p) => p.status === 'Draft' || p.status === 'Sent'
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24">
      {/* Compact Sticky Mobile Top Bar (52px) */}
      <header className="sticky top-0 z-30 h-13 px-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">
            {headerConfig?.appTitle || 'Dharmendra'} · {organizationId} ({orgProfile.shortLabel})
          </div>
          {activeStaffUser && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeStaffUser.employeeId} · {activeStaffUser.role} · Org:{' '}
              {activeStaffUser.organizationId || 'ALL'} · Loc:{' '}
              {activeStaffUser.allowedLocations.join(',')}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onExitMobileMode}
          className="min-h-[40px] px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Monitor className="w-3.5 h-3.5" />
          Desktop View
        </button>
      </header>

      <main className="max-w-4xl mx-auto p-4 space-y-5">
        {orgMismatchReason && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 p-6 space-y-3">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold">Organization Boundary Enforced</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {orgMismatchReason}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExitMobileMode}
              className="min-h-[44px] px-4 text-xs font-semibold rounded-xl bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
            >
              Return to Desktop View
            </button>
          </div>
        )}
        {!orgMismatchReason && activeTab === 'scan' && (
          <>
            <BarcodeScanner
              onScan={handleScan}
              quickTestCodes={materials.slice(0, 5).map((m) => ({
                label: `${m.itemCode} · ${m.controlNo}`,
                code: m.controlNo,
              }))}
            />

            {matchedLot && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {matchedLot.itemCode}
                    </span>{' '}
                    · Control {matchedLot.controlNo}
                  </div>
                  <h3 className="text-base font-semibold mt-0.5">{matchedLot.name}</h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {warehouseMap.get(matchedLot.warehouseId) ?? matchedLot.warehouseId} · Retest {matchedLot.retestDate}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                  <div>
                    <div className="text-[11px] text-slate-500">{orgProfile.terms.stages.approved}</div>
                    <div className="text-base font-bold tabular-data text-emerald-600 dark:text-emerald-400">
                      {matchedLot.approvedQty}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">{orgProfile.terms.stages.quarantine}</div>
                    <div className="text-base font-bold tabular-data text-amber-600 dark:text-amber-400">
                      {matchedLot.quarantineQty}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Reorder Lvl</div>
                    <div className="text-base font-bold tabular-data">
                      {matchedLot.reorderLevel}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-500">
                    Quantity ({matchedLot.uom})
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      step="0.5"
                      disabled={!permissions.canReceiveStock && !permissions.canApproveQc}
                      value={adjustDelta}
                      onChange={(e) => setAdjustDelta(e.target.value)}
                      className="min-h-[44px] px-3 text-sm tabular-data rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                    />
                    <button
                      type="button"
                      disabled={!permissions.canReceiveStock && !permissions.canApproveQc}
                      onClick={() =>
                        void handlePickOrCycleCount(-Math.abs(Number(adjustDelta) || 0))
                      }
                      className="min-h-[44px] rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                    >
                      Pick Qty
                    </button>
                    <button
                      type="button"
                      disabled={!permissions.canReceiveStock && !permissions.canApproveQc}
                      onClick={() =>
                        void handlePickOrCycleCount(Math.abs(Number(adjustDelta) || 0))
                      }
                      className="min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40"
                    >
                      Add Count
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {!orgMismatchReason && activeTab === 'stock' && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {materials.map((lot) => (
              <button
                key={lot.id}
                type="button"
                onClick={() => {
                  setScannedCode(lot.controlNo);
                  setActiveTab('scan');
                }}
                className="w-full min-h-[60px] p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono text-slate-500">
                    {lot.itemCode} · {lot.controlNo}
                  </div>
                  <div className="text-sm font-medium truncate">{lot.name}</div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-sm font-bold tabular-data ${
                      lot.approvedQty < lot.reorderLevel
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {lot.approvedQty} {lot.uom}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Q: {lot.quarantineQty}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {!orgMismatchReason && activeTab === 'receive' && (
          <div className="space-y-3">
            {pendingPOs.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                No incoming Purchase Orders awaiting challan receipt.
              </div>
            ) : (
              pendingPOs.map((po) => (
                <div
                  key={po.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-mono font-semibold">{po.poNumber}</div>
                      <div className="text-sm font-medium">{po.supplierName}</div>
                    </div>
                    <span className="text-xs text-slate-500">{po.items.length} items</span>
                  </div>
                  <button
                    type="button"
                    disabled={!permissions.canReceiveStock}
                    onClick={() =>
                      void advancePurchaseOrderStatus(po, 'Quarantine Received')
                    }
                    className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {permissions.canReceiveStock
                      ? 'Receive Challan to QC Quarantine'
                      : 'Receive Restricted (Role View-Only)'}
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {!orgMismatchReason && activeTab === 'transfer' && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-semibold">Move Scanned Lot</h3>
            {!matchedLot ? (
              <p className="text-sm text-slate-500">
                Scan or tap a lot from the Scan or Stock tab first.
              </p>
            ) : (
              <>
                <div className="text-sm">
                  <span className="font-mono font-semibold">{matchedLot.controlNo}</span> ·{' '}
                  {matchedLot.name}
                </div>
                <select
                  value={transferWhId}
                  onChange={(e) => setTransferWhId(e.target.value)}
                  className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!permissions.canReceiveStock && !permissions.canRectifyData}
                  onClick={() => void handleMobileTransfer()}
                  className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 text-sm font-semibold disabled:opacity-40"
                >
                  Confirm {orgProfile.terms.locationLabel} Transfer
                </button>
              </>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Tab Bar (64px) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center">
        {[
          { id: 'scan', label: 'Scan', icon: ScanBarcode },
          { id: 'stock', label: 'Stock', icon: Package },
          { id: 'receive', label: 'Receive', icon: PackagePlus },
          { id: 'transfer', label: 'Transfer', icon: ArrowLeftRight },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as MobileTab)}
              className={`min-h-[48px] flex flex-col items-center justify-center ${
                active
                  ? 'text-slate-900 dark:text-sky-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] mt-1 tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
