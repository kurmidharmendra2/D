import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  ClipboardCheck,
  Download,
  FileText,
  GitBranch,
  Layers,
  MapPin,
  Printer,
  QrCode,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { exportWarehouseStock } from '../../utils/erpPdfExcel';
import { inferDefaultStoreType } from '../../utils/erpGovernance';
import { InventoryBulkImportTool } from './InventoryBulkImportTool';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { UniversalScanButton } from './UniversalScannerModal';
import {
  WeighingBalanceCaptureBox,
  type VerifiedBalanceCapturePayload,
} from './WeighingBalanceCaptureBox';
import { BomDispensingPanel } from './BomDispensingPanel';
import { GrnChecklistPanel } from './GrnChecklistPanel';
import {
  SapWmExceptionsGenealogyPanel,
  SapWmGmpRfPanel,
  SapWmHierarchyBinsPanel,
  SapWmTasksPanel,
} from './SapWmEwmPanels';
import {
  PrintableGrnModal,
  PrintableMaterialQrLabelsModal,
  UniversalPrintModal,
  type MaterialLabelInput,
} from './PrintDocuments';
import { STORE_TYPES, type GoodsReceiptNote, type StoreType, type WarehouseStockBatch } from '../../types/erp';

type WmTab =
  | 'stock'
  | 'grn'
  | 'checklist'
  | 'transfers'
  | 'dispensing'
  | 'bins'
  | 'valuation'
  | 'ewm_hierarchy'
  | 'ewm_tasks'
  | 'gmp_rf'
  | 'exceptions_genealogy';

export const SapWmView: React.FC<{ initialTab?: WmTab }> = ({ initialTab = 'stock' }) => {
  const {
    activeOrganisation,
    industryProfile,
    isGuestMode,
    can,
    stockBatches,
    stockCounts,
    storeTransfers,
    grns,
    dispensings,
    stockLedger,
    purchaseOrders,
    productionOrders,
    postGrn,
    transferStockStore,
    dispenseMaterial,
    recordStockCount,
  } = useErp();

  const [showStockLedger, setShowStockLedger] = useState(false);

  const [tab, setTab] = useState<WmTab>(initialTab);
  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'RM' | 'PM' | 'FG'>('ALL');
  const [storeFilter, setStoreFilter] = useState<'ALL' | StoreType>('ALL');
  const [search, setSearch] = useState('');
  const [showGrnModal, setShowGrnModal] = useState(false);
  const [postGrnActions, setPostGrnActions] = useState<GoodsReceiptNote | null>(null);
  const [printGrn, setPrintGrn] = useState<GoodsReceiptNote | null>(null);
  const [labelItem, setLabelItem] = useState<MaterialLabelInput | null>(null);
  const [printSlip, setPrintSlip] = useState<{
    title: string;
    docNo: string;
    fields: Array<{ label: string; value: string }>;
  } | null>(null);
  const [transferTarget, setTransferTarget] = useState<WarehouseStockBatch | null>(null);
  const [transferForm, setTransferForm] = useState<{
    toStore: StoreType;
    toBin: string;
    qty: number;
    reason: string;
  }>({ toStore: 'APPROVED_STORE', toBin: 'APP-A1-01', qty: 100, reason: 'QC Release / Store Segregation' });
  const [dispenseTarget, setDispenseTarget] = useState<WarehouseStockBatch | null>(null);
  const [countBatchId, setCountBatchId] = useState(stockBatches[0]?.id ?? '');
  const [countedQtyInput, setCountedQtyInput] = useState<number>(stockBatches[0]?.qty ?? 0);

  const eligiblePos = purchaseOrders.filter((p) => p.status === 'GATE_NOTIFIED' || p.status === 'APPROVED');

  const [grnForm, setGrnForm] = useState({
    poId: eligiblePos[0]?.id ?? '',
    batchNumber: `B-RM-${Math.floor(400 + Math.random() * 590)}`,
    binLocation: 'BIN-Q1-04',
    rackZone: 'QUARANTINE-BAY',
    storeType: 'QUARANTINE' as StoreType,
    qtyReceived: eligiblePos[0]?.qty ?? 250,
    materialType: 'RM' as 'RM' | 'PM' | 'FG',
    mfgDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    arNumber: `AR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
    containerCount: 5,
    reorderLevel: 300,
  });

  const [dispenseQty, setDispenseQty] = useState(100);
  const [dispenseProdNo, setDispenseProdNo] = useState(productionOrders[0]?.orderNumber ?? 'PRO-2026-001');
  const [balanceCapture, setBalanceCapture] = useState<VerifiedBalanceCapturePayload | null>(null);
  const [balanceValid, setBalanceValid] = useState(false);

  const requireWeighingBalance = Boolean(
    activeOrganisation?.schemaConfig?.featureFlags?.requireWeighingBalance ??
      industryProfile.requireWeighingBalance
  );

  const canAdd = can('wm', 'add');
  const canEdit = can('wm', 'edit');

  const getBatchStore = (b: WarehouseStockBatch): StoreType =>
    b.storeType || inferDefaultStoreType(b.materialType, b.qcStatus, b.rackZone);

  const sortedFefoBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...stockBatches]
      .filter((b) => (typeFilter === 'ALL' ? true : b.materialType === typeFilter))
      .filter((b) => (storeFilter === 'ALL' ? true : getBatchStore(b) === storeFilter))
      .filter(
        (b) =>
          !q ||
          b.batchNumber.toLowerCase().includes(q) ||
          b.materialName.toLowerCase().includes(q) ||
          b.materialCode.toLowerCase().includes(q) ||
          b.binLocation.toLowerCase().includes(q)
      )
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [stockBatches, typeFilter, storeFilter, search]);

  const unrestrictedQty = stockBatches
    .filter((b) => b.qcStatus === 'UNRESTRICTED_USE')
    .reduce((s, b) => s + b.qty, 0);
  const qualityHoldCount = stockBatches.filter((b) => b.qcStatus === 'QUALITY_HOLD').length;
  const nearExpiryCount = stockBatches.filter((b) => {
    const days = Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / 86400000);
    return days <= 120;
  }).length;
  const lowStockCount = stockBatches.filter((b) => b.qcStatus === 'UNRESTRICTED_USE' && b.qty < b.reorderLevel).length;

  const qcTone = (status: WarehouseStockBatch['qcStatus']) => {
    if (status === 'UNRESTRICTED_USE') return 'text-emerald-600 dark:text-emerald-400';
    if (status === 'QUALITY_HOLD') return 'text-amber-600 dark:text-amber-400';
    return 'text-rose-600 dark:text-rose-400';
  };

  return (
    <div className="space-y-6">
      <div className="erp-card erp-header-wash px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Boxes className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
              Warehouse Management / Advanced Warehouse Management — Warehouse &amp; {industryProfile.showBatchExpiry ? 'FEFO ' : ''}Inventory
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {industryProfile.lotLabel} tracking{industryProfile.showBatchExpiry ? ' sorted by FEFO expiry' : ''} · {industryProfile.complianceNote} · Low stock auto-creates a Draft PR in MM
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <DocumentAttachmentsButton module="wm" recordRef="WM-INVENTORY" />
          {!isGuestMode && (
            <>
              <button
                type="button"
                onClick={() => exportWarehouseStock(sortedFefoBatches, activeOrganisation?.organisation_id || 'ORG', 'excel')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => exportWarehouseStock(sortedFefoBatches, activeOrganisation?.organisation_id || 'ORG', 'pdf')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF
              </button>
            </>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                const firstPo = eligiblePos[0];
                setGrnForm((f) => ({
                  ...f,
                  poId: firstPo?.id ?? '',
                  qtyReceived: firstPo?.qty ?? 250,
                  batchNumber: `B-RM-${Math.floor(400 + Math.random() * 590)}`,
                }));
                setShowGrnModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Post GRN (From PO)
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Unrestricted Stock Units</div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-data">
            {unrestrictedQty.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Released & ready for dispensing/dispatch</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Batches on QC Hold</div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-data">{qualityHoldCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">Locked until Quality Management CoA release</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Near {industryProfile.expiryLabel} (&le;120d)</div>
          <div className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1 tabular-data">{nearExpiryCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">{industryProfile.showBatchExpiry ? 'FEFO priority issue recommended' : 'Upcoming review / warranty items'}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Below Reorder Level</div>
          <div className="text-xl font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-data">{lowStockCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">Auto-triggers Draft PR in MM</div>
        </div>
      </div>

      {/* Super-Super Developer Exclusive: Direct Excel Inventory Bulk Upload */}
      <InventoryBulkImportTool compact />

      {/* Filter & Tabs */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'stock' as const, label: `Batch Stock FEFO (${stockBatches.length})`, icon: Boxes },
            { id: 'checklist' as const, label: 'GRN Pre-Checklist (A–E)', icon: ClipboardCheck },
            { id: 'grn' as const, label: `Goods Receipts (${grns.length})`, icon: ArrowDownToLine },
            { id: 'transfers' as const, label: `Store Transfers (${storeTransfers.length})`, icon: ArrowLeftRight },
            { id: 'dispensing' as const, label: `Material Dispensing (${dispensings.length})`, icon: ArrowUpRight },
            { id: 'bins' as const, label: 'Bin & Rack Map', icon: MapPin },
            { id: 'valuation' as const, label: `Valuation & Cycle Count (${stockCounts.length})`, icon: ClipboardCheck },
            { id: 'ewm_hierarchy' as const, label: 'Hierarchy & SUs (EWM)', icon: Layers },
            { id: 'ewm_tasks' as const, label: 'Tasks / TOs', icon: ArrowLeftRight },
            { id: 'gmp_rf' as const, label: 'GMP Booths & RF', icon: Smartphone },
            { id: 'exceptions_genealogy' as const, label: 'Exceptions & Genealogy', icon: GitBranch },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'stock' && (
            <>
              <select
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value as 'ALL' | StoreType)}
                className="px-2.5 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-semibold"
              >
                <option value="ALL">All 9 Stores</option>
                {STORE_TYPES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
              <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded overflow-hidden text-xs">
                {(['ALL', 'RM', 'PM', 'FG'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 font-semibold whitespace-nowrap shrink-0 ${
                      typeFilter === t
                        ? 'bg-[#0A6ED1] text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="relative w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search batch, bin, material..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
            />
          </div>
          <UniversalScanButton preferredType="MATERIAL" />
        </div>
      </div>

      {/* Stock Overview */}
      {tab === 'stock' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">{industryProfile.lotLabel}</th>
                <th className="py-2.5 px-3">{industryProfile.materialTerm} &amp; Type</th>
                <th className="py-2.5 px-3">Bin / Rack</th>
                <th className="py-2.5 px-3 text-right">On-Hand Qty</th>
                <th className="py-2.5 px-3 text-right">Reorder Lvl</th>
                <th className="py-2.5 px-3">{industryProfile.expiryLabel}</th>
                <th className="py-2.5 px-3">{industryProfile.qcLabel}</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {sortedFefoBatches.map((b) => {
                const daysToExp = Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / 86400000);
                const low = b.qty < b.reorderLevel;
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-data">
                      {b.batchNumber}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{b.materialName}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {b.materialCode} · {industryProfile.typeLabels[b.materialType] ?? b.materialType}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-medium text-slate-800 dark:text-slate-200">{b.binLocation}</div>
                      <div className="text-[11px] text-slate-500">
                        {STORE_TYPES.find((s) => s.key === getBatchStore(b))?.label ?? b.rackZone}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                      <span className={low ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}>
                        {b.qty.toLocaleString('en-IN')} {b.uom}
                      </span>
                      {low && (
                        <div className="inline-flex items-center gap-1 text-[10px] text-rose-600 dark:text-rose-400 ml-1">
                          <AlertTriangle className="w-3 h-3" /> Low
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data text-slate-500">
                      {b.reorderLevel} {b.uom}
                    </td>
                    <td className="py-2.5 px-3 tabular-data">
                      <div className={daysToExp <= 120 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}>
                        {b.expiryDate}
                      </div>
                      <div className="text-[10px] text-slate-500">{daysToExp} days left</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`font-semibold ${qcTone(b.qcStatus)}`}>{b.qcStatus.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setLabelItem({
                              materialCode: b.materialCode,
                              materialName: b.materialName,
                              batchNumber: b.batchNumber,
                              arNumber: b.arNumber,
                              mfgDate: b.mfgDate,
                              expDate: b.expiryDate,
                              qcStatus: b.qcStatus,
                              qty: b.qty,
                              uom: b.uom,
                              initialContainers: b.containerCount || 3,
                            })
                          }
                          title="Print QR Material Labels"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          <QrCode className="w-3 h-3" /> QR
                        </button>
                        {canEdit && b.qty > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const currentStore = getBatchStore(b);
                              setTransferTarget(b);
                              setTransferForm({
                                toStore: currentStore === 'QUARANTINE' ? 'APPROVED_STORE' : 'QUARANTINE',
                                toBin: currentStore === 'QUARANTINE' ? 'APP-A1-01' : 'BIN-Q1-02',
                                qty: b.qty,
                                reason: 'Store-to-store segregation transfer',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap shrink-0"
                          >
                            <ArrowLeftRight className="w-3 h-3" /> Move
                          </button>
                        )}
                        {canEdit && b.qcStatus === 'UNRESTRICTED_USE' && b.qty > 0 && b.materialType !== 'FG' && (
                          <button
                            type="button"
                            onClick={() => {
                              setDispenseTarget(b);
                              setDispenseQty(Math.min(100, b.qty));
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
                          >
                            Dispense
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* GRN Pre-Checklist (A-E) Interlocked Gate */}
      {tab === 'checklist' && (
        <GrnChecklistPanel
          onProceedToGrnPost={(poId) => {
            setGrnForm((prev) => ({ ...prev, poId }));
            setShowGrnModal(true);
          }}
        />
      )}

      {/* GRN Log */}
      {tab === 'grn' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">GRN No.</th>
                <th className="py-2.5 px-3">PO Ref & Vendor</th>
                <th className="py-2.5 px-3">Material & Batch</th>
                <th className="py-2.5 px-3 text-right">Qty Received</th>
                <th className="py-2.5 px-3">Auto QC Lot</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Print &amp; Labels</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {grns.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{g.grnNumber}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono text-slate-800 dark:text-slate-200">{g.poNumber}</div>
                    <div className="text-[11px] text-slate-500">{g.vendorName}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{g.materialName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      Batch: {g.batchNumber} · {g.binLocation}{g.arNumber ? ` · ${g.arNumber}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                    {g.qtyReceived.toLocaleString('en-IN')} {g.uom}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#0A6ED1] dark:text-sky-400">{g.qcLotNumber}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`font-semibold ${
                        g.status === 'QC_RELEASED'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : g.status === 'QC_REJECTED'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {g.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPrintGrn(g)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Printer className="w-3 h-3" /> Full GRN
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLabelItem({
                            materialCode: g.materialCode,
                            materialName: g.materialName,
                            batchNumber: g.batchNumber,
                            arNumber: g.arNumber,
                            mfgDate: g.mfgDate,
                            expDate: g.expiryDate,
                            qcStatus:
                              g.status === 'QC_RELEASED'
                                ? 'UNRESTRICTED_USE'
                                : g.status === 'QC_REJECTED'
                                  ? 'REJECTED'
                                  : 'QUALITY_HOLD',
                            qty: g.qtyReceived,
                            uom: g.uom,
                            initialContainers: g.containerCount || 5,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-amber-500 hover:bg-amber-600 text-white rounded whitespace-nowrap"
                      >
                        <QrCode className="w-3 h-3" /> QR Labels
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Store-to-Store Transfers */}
      {tab === 'transfers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Transfer No.</th>
                <th className="py-2.5 px-3">Material &amp; Batch</th>
                <th className="py-2.5 px-3">From Store / Bin</th>
                <th className="py-2.5 px-3">To Store / Bin</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3">Reason &amp; By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {storeTransfers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No store-to-store transfers recorded yet. Use the Move button on any stock batch.
                  </td>
                </tr>
              ) : (
                storeTransfers.map((tr) => (
                  <tr key={tr.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{tr.transferNo}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{tr.materialName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{tr.batchNumber}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-amber-700 dark:text-amber-400">
                      {tr.fromStore.replace(/_/g, ' ')} · {tr.fromBin}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-emerald-700 dark:text-emerald-400">
                      {tr.toStore.replace(/_/g, ' ')} · {tr.toBin}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                      {tr.qty.toLocaleString('en-IN')} {tr.uom}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      <div>{tr.reason}</div>
                      <div className="text-[10px] text-slate-500">{tr.transferredBy} · {new Date(tr.transferredAt).toLocaleString()}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Dispensing Log */}
      {tab === 'dispensing' && (
        <div className="space-y-4">
          <BomDispensingPanel />

          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Dispensing History ({dispensings.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowStockLedger((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <FileText className="w-3 h-3" />
              {showStockLedger ? 'Hide' : 'View'} Batch Stock Ledger ({stockLedger.length})
            </button>
          </div>

          {showStockLedger && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2 px-3">Action / Timestamp</th>
                    <th className="py-2 px-3">Production Batch</th>
                    <th className="py-2 px-3">Dispensing ID</th>
                    <th className="py-2 px-3">Material &amp; Batch</th>
                    <th className="py-2 px-3">From Location</th>
                    <th className="py-2 px-3 text-right">Deducted Qty</th>
                    <th className="py-2 px-3 text-right">Remaining Bal</th>
                    <th className="py-2 px-3">Capture / Override</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                  {stockLedger.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        No DISPENSING_ISSUE ledger entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    stockLedger.map((le) => (
                      <tr key={le.id}>
                        <td className="py-2 px-3 font-mono">
                          <div className="font-semibold text-[#0A6ED1] dark:text-sky-400">{le.action}</div>
                          <div className="text-[10px] text-slate-500">
                            {new Date(le.Server_Timestamp).toLocaleString()}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold">{le.Production_Batch_No}</td>
                        <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                          <div>{le.dispenseNumber}</div>
                          <div className="text-[10px] text-slate-400">{le.Dispensing_ID}</div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900 dark:text-white">{le.materialName}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {le.Material_Code} · {le.Material_Batch_No}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                          {le.From_Location_ID}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-data font-semibold text-rose-600 dark:text-rose-400">
                          -{le.Deducted_Qty} {le.uom}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-data font-semibold">
                          {le.Remaining_Batch_Balance} {le.uom}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`text-[10px] font-bold ${
                              le.Capture_Mode === 'MANUAL_SUPER_ADMIN_OVERRIDE'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {le.Capture_Mode || 'MANUAL_NON_BALANCE'}
                          </span>
                          {le.Overridden_By_User_ID && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              {le.Overridden_By_User_ID} ({le.Overridden_By_Role})
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Dispense No.</th>
                  <th className="py-2.5 px-3">Batch & Material</th>
                  <th className="py-2.5 px-3 text-right">Issued Qty</th>
                  <th className="py-2.5 px-3">Production Order</th>
                  <th className="py-2.5 px-3">Issued By</th>
                  <th className="py-2.5 px-3 text-right">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {dispensings.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{d.dispenseNumber}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{d.materialName}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {d.batchNumber}
                        {d.fromLocationId ? ` · ${d.fromLocationId}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                      {d.qtyIssued.toLocaleString('en-IN')} {d.uom}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#0A6ED1] dark:text-sky-400">{d.productionOrderNo}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      <div>{d.issuedBy}</div>
                      {d.Capture_Mode === 'MANUAL_SUPER_ADMIN_OVERRIDE' && (
                        <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                          MANUAL_SUPER_ADMIN_OVERRIDE
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setPrintSlip({
                            title: 'Material Dispensing Slip',
                            docNo: d.dispenseNumber,
                            fields: [
                              { label: 'Dispense No.', value: d.dispenseNumber },
                              { label: 'Production Order', value: d.productionOrderNo },
                              { label: 'Batch No.', value: d.batchNumber },
                              ...(d.fromLocationId ? [{ label: 'From Location', value: d.fromLocationId }] : []),
                              { label: 'Material', value: d.materialName },
                              { label: 'Issued Qty', value: `${d.qtyIssued} ${d.uom}` },
                              { label: 'Issued By', value: d.issuedBy },
                              ...(d.balanceId
                                ? [
                                    { label: 'Balance ID', value: d.balanceId },
                                    { label: 'Calibration Due', value: d.calibrationDueDate || '—' },
                                    {
                                      label: 'Gross / Tare / Net',
                                      value: `${d.grossWeight ?? '—'} / ${d.tareWeight ?? 0} / ${d.netWeight ?? d.qtyIssued} ${d.uom}`,
                                    },
                                    { label: 'Raw Balance Frame', value: d.rawBalanceReading || '—' },
                                    { label: 'Tolerance Status', value: d.toleranceStatus || '—' },
                                    { label: 'Capture Mode', value: d.Capture_Mode || d.captureMode || '—' },
                                    ...(d.Overridden_By_User_ID
                                      ? [
                                          {
                                            label: 'Overridden By',
                                            value: `${d.Overridden_By_User_ID} (${d.Overridden_By_Role || 'ADMIN'})`,
                                          },
                                        ]
                                      : []),
                                  ]
                                : []),
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Printer className="w-3 h-3" /> Print / PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bin Map */}
      {tab === 'bins' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {stockBatches.map((b) => (
            <div key={b.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#0A6ED1] dark:text-sky-400">{b.binLocation}</span>
                <span className={`text-[11px] font-semibold ${qcTone(b.qcStatus)}`}>{b.qcStatus.replace(/_/g, ' ')}</span>
              </div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white mt-2">{b.materialName}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Zone: {b.rackZone} · Batch: <span className="font-mono">{b.batchNumber}</span>
              </div>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="tabular-data font-bold text-slate-900 dark:text-white">
                  {b.qty.toLocaleString('en-IN')} {b.uom}
                </span>
                <span className="text-[11px] text-slate-500 tabular-data">Exp: {b.expiryDate}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Inventory Valuation (FIFO / Weighted Avg) & Physical Stock Cycle Count */}
      {tab === 'valuation' && (() => {
        const rmVal = stockBatches.filter((b) => b.materialType === 'RM').reduce((s, b) => s + b.qty * b.unitCost, 0);
        const pmVal = stockBatches.filter((b) => b.materialType === 'PM').reduce((s, b) => s + b.qty * b.unitCost, 0);
        const fgVal = stockBatches.filter((b) => b.materialType === 'FG').reduce((s, b) => s + b.qty * b.unitCost, 0);
        const totalInventoryVal = rmVal + pmVal + fgVal;
        const selectedBatch = stockBatches.find((b) => b.id === countBatchId) ?? stockBatches[0] ?? null;

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">Total Stock Value (FIFO / Avg)</div>
                <div className="text-lg font-bold text-slate-900 dark:text-white mt-1 tabular-data">
                  ₹{totalInventoryVal.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{stockBatches.length} active batches valued</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">Raw Material (RM) Value</div>
                <div className="text-lg font-bold text-[#0A6ED1] dark:text-sky-400 mt-1 tabular-data">
                  ₹{rmVal.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">Weighted avg cost basis</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">Packing Material (PM) Value</div>
                <div className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-data">
                  ₹{pmVal.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">Primary &amp; secondary packs</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
                <div className="text-[11px] font-semibold uppercase text-slate-500">Finished Goods (FG) Value</div>
                <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-data">
                  ₹{fgVal.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">Ready &amp; QC-hold stock</div>
              </div>
            </div>

            {canEdit && stockBatches.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-3 text-xs flex-1">
                  <div className="min-w-[240px] flex-1">
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Select Batch for Physical Cycle Count (MI01 / MI04)
                    </label>
                    <select
                      value={selectedBatch?.id ?? ''}
                      onChange={(e) => {
                        const next = stockBatches.find((b) => b.id === e.target.value);
                        setCountBatchId(e.target.value);
                        if (next) setCountedQtyInput(next.qty);
                      }}
                      className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    >
                      {stockBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batchNumber} — {b.materialName} ({b.binLocation} · Book: {b.qty} {b.uom})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Physical Counted Qty ({selectedBatch?.uom ?? 'Units'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={countedQtyInput}
                      onChange={(e) => setCountedQtyInput(Number(e.target.value))}
                      className="w-36 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedBatch) return;
                    recordStockCount(selectedBatch.id, countedQtyInput);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Verify &amp; Adjust Stock
                </button>
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Count No.</th>
                    <th className="py-2.5 px-3">Batch &amp; Material</th>
                    <th className="py-2.5 px-3">Bin</th>
                    <th className="py-2.5 px-3 text-right">Book Qty</th>
                    <th className="py-2.5 px-3 text-right">Counted Qty</th>
                    <th className="py-2.5 px-3 text-right">Variance</th>
                    <th className="py-2.5 px-3">Counted By / Date</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {stockCounts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No physical stock cycle counts recorded yet.
                      </td>
                    </tr>
                  ) : (
                    stockCounts.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{c.countNo}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 dark:text-white">{c.materialName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{c.batchNumber}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">{c.binLocation}</td>
                        <td className="py-2.5 px-3 text-right tabular-data">{c.bookQty.toLocaleString('en-IN')} {c.uom}</td>
                        <td className="py-2.5 px-3 text-right tabular-data font-semibold">{c.countedQty.toLocaleString('en-IN')} {c.uom}</td>
                        <td className={`py-2.5 px-3 text-right tabular-data font-bold ${c.varianceQty === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {c.varianceQty > 0 ? `+${c.varianceQty}` : c.varianceQty} {c.uom}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">{c.countedBy} · {c.countedAt}</td>
                        <td className="py-2.5 px-3">
                          <span className={`font-semibold ${c.status === 'MATCHED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            {c.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Warehouse Management / Advanced Warehouse Management & Pharmaceutical GMP Tabs (Additive) */}
      {tab === 'ewm_hierarchy' && <SapWmHierarchyBinsPanel search={search} />}
      {tab === 'ewm_tasks' && <SapWmTasksPanel search={search} />}
      {tab === 'gmp_rf' && <SapWmGmpRfPanel />}
      {tab === 'exceptions_genealogy' && <SapWmExceptionsGenealogyPanel />}

      {/* Modal: Post GRN */}
      {showGrnModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Post Goods Receipt Note (GRN)</h3>
              <button type="button" onClick={() => setShowGrnModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            {eligiblePos.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No Approved / Gate-Notified POs awaiting GRN. Approve a Purchase Order in Procurement & Materials Management first.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Select Purchase Order</label>
                  <select
                    value={grnForm.poId}
                    onChange={(e) => {
                      const po = eligiblePos.find((p) => p.id === e.target.value);
                      setGrnForm({
                        ...grnForm,
                        poId: e.target.value,
                        qtyReceived: po?.qty ?? grnForm.qtyReceived,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  >
                    {eligiblePos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.poNumber} — {p.materialName} ({p.qty} {p.uom})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Vendor Batch No.</label>
                  <input
                    value={grnForm.batchNumber}
                    onChange={(e) => setGrnForm({ ...grnForm, batchNumber: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Material Type</label>
                  <select
                    value={grnForm.materialType}
                    onChange={(e) => setGrnForm({ ...grnForm, materialType: e.target.value as 'RM' | 'PM' | 'FG' })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  >
                    <option value="RM">RM (Raw Material)</option>
                    <option value="PM">PM (Packing Material)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Qty Received</label>
                  <input
                    type="number"
                    value={grnForm.qtyReceived}
                    onChange={(e) => setGrnForm({ ...grnForm, qtyReceived: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Bin Location</label>
                  <input
                    value={grnForm.binLocation}
                    onChange={(e) => setGrnForm({ ...grnForm, binLocation: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Store Type (9 Segregated)</label>
                  <select
                    value={grnForm.storeType}
                    onChange={(e) => {
                      const st = e.target.value as StoreType;
                      setGrnForm({ ...grnForm, storeType: st, rackZone: st.replace(/_/g, '-') });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  >
                    {STORE_TYPES.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">AR Number (QC Ref)</label>
                  <input
                    value={grnForm.arNumber}
                    onChange={(e) => setGrnForm({ ...grnForm, arNumber: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Mfg Date</label>
                  <input
                    type="date"
                    value={grnForm.mfgDate}
                    onChange={(e) => setGrnForm({ ...grnForm, mfgDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={grnForm.expiryDate}
                    onChange={(e) => setGrnForm({ ...grnForm, expiryDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Containers (for QR Labels)</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={grnForm.containerCount}
                    onChange={(e) => setGrnForm({ ...grnForm, containerCount: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reorder Level</label>
                  <input
                    type="number"
                    value={grnForm.reorderLevel}
                    onChange={(e) => setGrnForm({ ...grnForm, reorderLevel: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowGrnModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              {eligiblePos.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const created = await postGrn(grnForm);
                    setShowGrnModal(false);
                    if (created) {
                      setPostGrnActions(created);
                      setTab('grn');
                    }
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
                >
                  Post GRN & Trigger QC Sampling
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Dispense Material */}
      {dispenseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full ${requireWeighingBalance ? 'max-w-lg max-h-[92vh] overflow-y-auto' : 'max-w-sm'} p-5 space-y-4`}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">
                Dispense Material (FEFO){requireWeighingBalance ? ' — Balance Enforced' : ''}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDispenseTarget(null);
                  setBalanceCapture(null);
                  setBalanceValid(false);
                }}
                className="text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded">
                <div className="font-semibold text-slate-900 dark:text-white">{dispenseTarget.materialName}</div>
                <div className="text-slate-500 font-mono mt-0.5">
                  Batch {dispenseTarget.batchNumber} · Avail: {dispenseTarget.qty} {dispenseTarget.uom} · Reorder: {dispenseTarget.reorderLevel}
                </div>
              </div>
              <div className={requireWeighingBalance ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3'}>
                <div>
                  <label className="block font-semibold mb-1">
                    {requireWeighingBalance ? `Target Required Qty (${dispenseTarget.uom})` : `Issue Quantity (${dispenseTarget.uom})`}
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    value={dispenseQty}
                    onChange={(e) => setDispenseQty(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Target Production Order</label>
                  <input
                    value={dispenseProdNo}
                    onChange={(e) => setDispenseProdNo(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              {requireWeighingBalance && (
                <WeighingBalanceCaptureBox
                  key={dispenseTarget.id}
                  materialUom={dispenseTarget.uom}
                  targetQty={dispenseQty}
                  maxAvailableQty={dispenseTarget.qty}
                  onCaptureChange={(payload, valid) => {
                    setBalanceCapture(payload);
                    setBalanceValid(valid);
                  }}
                />
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDispenseTarget(null);
                  setBalanceCapture(null);
                  setBalanceValid(false);
                }}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={requireWeighingBalance && (!balanceValid || !balanceCapture)}
                onClick={async () => {
                  if (requireWeighingBalance) {
                    if (!balanceCapture || !balanceValid) return;
                    const res = await dispenseMaterial(dispenseTarget.id, balanceCapture.netWeight, dispenseProdNo, {
                      balanceId: balanceCapture.balanceId,
                      rawBalanceReading: balanceCapture.rawBalanceReading,
                      rawBalanceUnit: balanceCapture.rawBalanceUnit,
                      grossWeight: balanceCapture.grossWeight,
                      tareWeight: balanceCapture.tareWeight,
                      netWeight: balanceCapture.netWeight,
                      targetWeight: balanceCapture.targetWeight,
                      toleranceValue: balanceCapture.toleranceValue,
                      captureMode: balanceCapture.captureMode,
                      overrideConfirmed: balanceCapture.overrideConfirmed,
                      Overridden_By_User_ID: balanceCapture.Overridden_By_User_ID,
                      Overridden_By_Role: balanceCapture.Overridden_By_Role,
                    });
                    if (res) {
                      setDispenseTarget(null);
                      setBalanceCapture(null);
                      setBalanceValid(false);
                    }
                    return;
                  }
                  const res = await dispenseMaterial(dispenseTarget.id, dispenseQty, dispenseProdNo);
                  if (res) setDispenseTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Confirm Dispense
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Store-to-Store Transfer */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Store-to-Store Segregation Transfer</h3>
              <button type="button" onClick={() => setTransferTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded">
                <div className="font-semibold text-slate-900 dark:text-white">{transferTarget.materialName}</div>
                <div className="text-slate-500 font-mono mt-0.5">
                  Batch {transferTarget.batchNumber} · From: {getBatchStore(transferTarget)} ({transferTarget.binLocation}) · Avail: {transferTarget.qty} {transferTarget.uom}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Destination Store</label>
                  <select
                    value={transferForm.toStore}
                    onChange={(e) => setTransferForm({ ...transferForm, toStore: e.target.value as StoreType })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  >
                    {STORE_TYPES.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Target Bin</label>
                  <input
                    value={transferForm.toBin}
                    onChange={(e) => setTransferForm({ ...transferForm, toBin: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Transfer Qty ({transferTarget.uom})</label>
                  <input
                    type="number"
                    min={1}
                    max={transferTarget.qty}
                    value={transferForm.qty}
                    onChange={(e) => setTransferForm({ ...transferForm, qty: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Transfer Reason</label>
                  <input
                    value={transferForm.reason}
                    onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await transferStockStore({
                    batchId: transferTarget.id,
                    ...transferForm,
                  });
                  setTransferTarget(null);
                  setTab('transfers');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Confirm Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-GRN Immediate Two-Button Print Prompt */}
      {postGrnActions && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                GRN Posted — {postGrnActions.grnNumber}
              </h3>
              <button type="button" onClick={() => setPostGrnActions(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Receipt recorded for <strong>{postGrnActions.materialName}</strong> (Batch{' '}
              <span className="font-mono">{postGrnActions.batchNumber}</span> · {postGrnActions.qtyReceived}{' '}
              {postGrnActions.uom}). Choose your post-transaction print output:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setPrintGrn(postGrnActions);
                  setPostGrnActions(null);
                }}
                className="flex flex-col items-center gap-1.5 rounded-lg border-2 border-[#0A6ED1] bg-blue-50 dark:bg-sky-950/40 px-4 py-3 text-xs font-bold text-[#0A6ED1] dark:text-sky-300 hover:bg-blue-100"
              >
                <Printer className="w-5 h-5" />
                1. Full GRN Print
              </button>
              <button
                type="button"
                onClick={() => {
                  setLabelItem({
                    materialCode: postGrnActions.materialCode,
                    materialName: postGrnActions.materialName,
                    batchNumber: postGrnActions.batchNumber,
                    arNumber: postGrnActions.arNumber,
                    mfgDate: postGrnActions.mfgDate,
                    expDate: postGrnActions.expiryDate,
                    qcStatus:
                      postGrnActions.status === 'QC_RELEASED'
                        ? 'UNRESTRICTED_USE'
                        : postGrnActions.status === 'QC_REJECTED'
                          ? 'REJECTED'
                          : 'QUALITY_HOLD',
                    qty: postGrnActions.qtyReceived,
                    uom: postGrnActions.uom,
                    initialContainers: postGrnActions.containerCount || 5,
                  });
                  setPostGrnActions(null);
                }}
                className="flex flex-col items-center gap-1.5 rounded-lg border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100"
              >
                <QrCode className="w-5 h-5" />
                2. QR Material Labels
              </button>
            </div>
          </div>
        </div>
      )}

      {printGrn && (
        <PrintableGrnModal
          grn={printGrn}
          org={activeOrganisation}
          onClose={() => setPrintGrn(null)}
          onOpenLabels={() => {
            const g = printGrn;
            setPrintGrn(null);
            setLabelItem({
              materialCode: g.materialCode,
              materialName: g.materialName,
              batchNumber: g.batchNumber,
              arNumber: g.arNumber,
              mfgDate: g.mfgDate,
              expDate: g.expiryDate,
              qcStatus:
                g.status === 'QC_RELEASED'
                  ? 'UNRESTRICTED_USE'
                  : g.status === 'QC_REJECTED'
                    ? 'REJECTED'
                    : 'QUALITY_HOLD',
              qty: g.qtyReceived,
              uom: g.uom,
              initialContainers: g.containerCount || 5,
            });
          }}
        />
      )}

      {labelItem && (
        <PrintableMaterialQrLabelsModal
          item={labelItem}
          org={activeOrganisation}
          onClose={() => setLabelItem(null)}
        />
      )}

      {printSlip && (
        <UniversalPrintModal
          title={printSlip.title}
          docNo={printSlip.docNo}
          fields={printSlip.fields}
          org={activeOrganisation}
          onClose={() => setPrintSlip(null)}
        />
      )}
    </div>
  );
};
