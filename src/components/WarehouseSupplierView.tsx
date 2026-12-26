import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  FileSpreadsheet,
  FileText,
  Plus,
  Truck,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import {
  exportLocationWiseExcel,
  exportLocationWisePdf,
  exportPurchaseOrdersExcel,
  exportPurchaseOrdersPdf,
  exportVendorDetailsExcel,
  exportVendorDetailsPdf,
} from '../utils/exportReports';
import type { FacilityType, PurchaseOrderStatus, SupplierCategory } from '../types/inventory';

export const WarehouseSupplierView: React.FC = () => {
  const {
    warehouses,
    suppliers,
    materials,
    purchaseOrders,
    workspace,
    headerConfig,
    activeStaffUser,
    orgProfile,
    organizationId,
    permissions,
    addWarehouse,
    addSupplier,
    updateMaterialQc,
    advancePurchaseOrderStatus,
    logActivity,
  } = useInventory();

  const warehouseNames = useMemo(
    () => new Map(warehouses.map((w) => [w.id, `${w.code} — ${w.name}`])),
    [warehouses]
  );

  const exportCtx = useMemo(
    () => ({
      workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
      headerConfig,
      activeStaffUser,
      orgProfile,
      organizationId,
    }),
    [headerConfig, workspace?.name, activeStaffUser, orgProfile, organizationId]
  );

  const [showWhModal, setShowWhModal] = useState(false);
  const [showSupModal, setShowSupModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  const [whForm, setWhForm] = useState({
    code: 'WH-EAST3',
    name: 'Finished Goods & Shopify Fulfillment Hub',
    location: 'Mumbai West Logistics Park',
    facilityType: 'Fulfillment Hub' as FacilityType,
    capacityUnits: 30000,
  });

  const [supForm, setSupForm] = useState({
    vendorCode: 'R600',
    name: 'Roha Dye Chem Pvt. Ltd.',
    category: 'Colour' as SupplierCategory,
    email: 'orders@rohadyechem-demo.example',
    leadTimeDays: 10,
    onTimeRate: 94,
  });

  const [transferLotId, setTransferLotId] = useState('');
  const [transferTargetWhId, setTransferTargetWhId] = useState('');

  const warehouseStats = useMemo(() => {
    return warehouses.map((wh) => {
      const lots = materials.filter((m) => m.warehouseId === wh.id);
      const totalQty = lots.reduce(
        (s, m) => s + m.approvedQty + m.quarantineQty + m.undertestQty,
        0
      );
      const totalValue = lots.reduce(
        (s, m) => s + (m.approvedQty + m.quarantineQty + m.undertestQty) * m.poRate,
        0
      );
      return { ...wh, lotCount: lots.length, totalQty, totalValue };
    });
  }, [warehouses, materials]);

  const handleAddWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    await addWarehouse(whForm);
    setShowWhModal(false);
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    await addSupplier(supForm);
    setShowSupModal(false);
  };

  const handleTransferStock = async (e: React.FormEvent) => {
    e.preventDefault();
    const lot = materials.find((m) => m.id === transferLotId);
    if (!lot || !transferTargetWhId || lot.warehouseId === transferTargetWhId) return;
    const targetWh = warehouses.find((w) => w.id === transferTargetWhId);
    await updateMaterialQc(lot.id, { warehouseId: transferTargetWhId });
    await logActivity(
      'Automation',
      `Stock Transfer: ${lot.controlNo}`,
      `Moved ${lot.itemCode} (${lot.approvedQty} ${lot.uom}) to ${targetWh?.code ?? transferTargetWhId}.`
    );
    setShowTransferModal(false);
  };

  const nextStatusFor = (status: PurchaseOrderStatus): PurchaseOrderStatus | null => {
    if (status === 'Draft') return 'Sent';
    if (status === 'Sent') return 'Quarantine Received';
    if (status === 'Quarantine Received') return 'Completed';
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Multi-Warehouse Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {orgProfile.terms.locationLabel} Facilities &amp; Stock Allocation — {organizationId} ({orgProfile.shortLabel})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scoped inventory distribution across authorized {orgProfile.terms.locationLabel.toLowerCase()} locations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportLocationWiseExcel(warehouses, materials, exportCtx)}
              className="inline-flex items-center gap-1 h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Location Excel
            </button>
            <button
              type="button"
              onClick={() => exportLocationWisePdf(warehouses, materials, exportCtx)}
              className="inline-flex items-center gap-1 h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileText className="w-3.5 h-3.5" />
              Location PDF
            </button>
            {(permissions.canReceiveStock || permissions.canRectifyData) && (
              <button
                type="button"
                disabled={warehouses.length < 2 || materials.length === 0}
                onClick={() => {
                  setTransferLotId(materials[0]?.id ?? '');
                  setTransferTargetWhId(warehouses[1]?.id ?? warehouses[0]?.id ?? '');
                  setShowTransferModal(true);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Transfer Lot
              </button>
            )}
            {(permissions.canEditMfr || permissions.canManageUsers) && (
              <button
                type="button"
                onClick={() => setShowWhModal(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Warehouse
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {warehouseStats.length === 0 ? (
            <div className="col-span-3 py-8 text-center text-xs text-slate-500">
              No warehouses configured yet.
            </div>
          ) : (
            warehouseStats.map((wh) => (
              <div
                key={wh.id}
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {wh.code}
                  </span>
                  <span>{wh.facilityType}</span>
                </div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">{wh.name}</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {wh.location}
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs tabular-data">
                  <span className="text-slate-500">{wh.lotCount} lots · {wh.totalQty.toFixed(1)} units</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    ₹{wh.totalValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Suppliers & Purchase Orders Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Approved Suppliers */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Approved {orgProfile.terms.vendorLabel} Directory
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => exportVendorDetailsExcel(suppliers, materials, purchaseOrders, exportCtx)}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => exportVendorDetailsPdf(suppliers, materials, purchaseOrders, exportCtx)}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF
              </button>
              {(permissions.canCreatePo || permissions.canManageUsers) && (
                <button
                  type="button"
                  onClick={() => setShowSupModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Vendor
                </button>
              )}
            </div>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {suppliers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No suppliers registered.
              </div>
            ) : (
              suppliers.map((sup) => (
                <div key={sup.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {sup.vendorCode}
                      </span>{' '}
                      · {sup.category} · {sup.leadTimeDays}d lead
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {sup.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {sup.email}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold tabular-data text-emerald-600 dark:text-emerald-400">
                      {sup.onTimeRate}%
                    </div>
                    <div className="text-[11px] text-slate-500">On-time</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Purchase Orders */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {orgProfile.terms.poLabel} &amp; {orgProfile.terms.challanNoLabel} Receipts
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportPurchaseOrdersExcel(purchaseOrders, warehouseNames, exportCtx)}
                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportPurchaseOrdersPdf(
                    purchaseOrders,
                    exportCtx.workspaceName,
                    warehouseNames,
                    exportCtx
                  )
                }
                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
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
                  <th className="py-2.5 px-3 font-medium">PO Number</th>
                  <th className="py-2.5 px-3 font-medium">Supplier</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Amount (₹)</th>
                  <th className="py-2.5 px-3 font-medium">QuickBooks</th>
                  <th className="py-2.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {purchaseOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No purchase orders yet. Generate POs from MFR &amp; BOM MRP shortages.
                    </td>
                  </tr>
                ) : (
                  purchaseOrders.map((po) => {
                    const nextStatus = nextStatusFor(po.status);
                    return (
                      <tr key={po.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {po.poNumber}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          <div>{po.supplierName}</div>
                          <div className="text-[11px] text-slate-500">
                            {po.items.length} line(s)
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                          {po.status}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-data font-medium">
                          {po.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                          {po.syncedToQuickBooks ? 'Synced' : 'Pending'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {nextStatus ? (
                            permissions.canCreatePo || permissions.canReceiveStock ? (
                              <button
                                type="button"
                                onClick={() => void advancePurchaseOrderStatus(po, nextStatus)}
                                className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {nextStatus === 'Quarantine Received'
                                  ? 'Receive to Quarantine'
                                  : `Mark ${nextStatus}`}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Read-Only</span>
                            )
                          ) : (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                              Closed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add Warehouse Modal */}
      {showWhModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleAddWarehouse(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Add Warehouse Facility
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Code</label>
                <input
                  required
                  value={whForm.code}
                  onChange={(e) => setWhForm({ ...whForm, code: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Facility Type</label>
                <select
                  value={whForm.facilityType}
                  onChange={(e) =>
                    setWhForm({ ...whForm, facilityType: e.target.value as FacilityType })
                  }
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="Main Plant">Main Plant</option>
                  <option value="Cold & Solvent Vault">Cold &amp; Solvent Vault</option>
                  <option value="Fulfillment Hub">Fulfillment Hub</option>
                  <option value="Quarantine Annex">Quarantine Annex</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Warehouse Name</label>
              <input
                required
                value={whForm.name}
                onChange={(e) => setWhForm({ ...whForm, name: e.target.value })}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Location</label>
              <input
                required
                value={whForm.location}
                onChange={(e) => setWhForm({ ...whForm, location: e.target.value })}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowWhModal(false)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                Save Warehouse
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Supplier Modal */}
      {showSupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleAddSupplier(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Register Approved Vendor
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Vendor Code</label>
                <input
                  required
                  value={supForm.vendorCode}
                  onChange={(e) => setSupForm({ ...supForm, vendorCode: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Category</label>
                <select
                  value={supForm.category}
                  onChange={(e) =>
                    setSupForm({ ...supForm, category: e.target.value as SupplierCategory })
                  }
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="API">API</option>
                  <option value="Excipient">Excipient</option>
                  <option value="Colour">Colour</option>
                  <option value="Solvent">Solvent</option>
                  <option value="Coating">Coating</option>
                  <option value="Packaging">Packaging</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Vendor Name</label>
              <input
                required
                value={supForm.name}
                onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={supForm.email}
                  onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Lead Time (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={supForm.leadTimeDays}
                  onChange={(e) =>
                    setSupForm({ ...supForm, leadTimeDays: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSupModal(false)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                Save Vendor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inter-Warehouse Stock Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleTransferStock(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Inter-Warehouse Lot Transfer
            </h3>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Select Material Lot</label>
              <select
                value={transferLotId}
                onChange={(e) => setTransferLotId(e.target.value)}
                className="w-full h-10 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.itemCode} · {m.controlNo} ({m.approvedQty} {m.uom})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Destination Warehouse</label>
              <select
                value={transferTargetWhId}
                onChange={(e) => setTransferTargetWhId(e.target.value)}
                className="w-full h-10 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                Confirm Transfer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
