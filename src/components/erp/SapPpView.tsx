import React, { useState } from 'react';
import {
  AlertOctagon,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Edit3,
  Factory,
  Layers,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  QrCode,
  Trash2,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { buildDefaultBmrSteps, calculateAdjustedDispensingQty } from '../../utils/erpGovernance';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { QrCodeSvg } from './QrCodeSvg';
import { UniversalPrintModal } from './PrintDocuments';
import { UniversalScanButton } from './UniversalScannerModal';
import { UniversalLabelPrintModal, type PrintableLabelData } from './UniversalLabelPrintModal';
import {
  PpIpqcCostingPanel,
  PpMasterDataPanel,
  PpMrnShopFloorPanel,
  PpMrpLifecyclePanel,
} from './SapPpPiPanels';
import type { BmrRecord, BomComponent, BomFormula, BprRecord, ProductionIngredientLine, ProductionOrder } from '../../types/erp';

type PpTab = 'orders' | 'mrp' | 'boms' | 'bmr' | 'bpr' | 'master_pi' | 'mrp_pi' | 'mrn_pi' | 'ipqc_cost_pi';

export const SapPpView: React.FC = () => {
  const {
    activeOrganisation,
    activeUser,
    industryProfile,
    can,
    isFieldHidden,
    getFieldLabel,
    boms,
    productionOrders,
    bmrs,
    bprs,
    equipment,
    stockBatches,
    updateBom,
    executeBmrStep,
    runMrpCheck,
    createProductionOrder,
    completeProductionOrder,
  } = useErp();

  const isSuperDev = Boolean(activeUser?.isSuperDeveloper && activeUser?.roleTemplate === 'SUPER_SUPER_DEVELOPER');

  const [tab, setTab] = useState<PpTab>('orders');
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<ProductionOrder | null>(null);
  const [qrPreview, setQrPreview] = useState<BprRecord | null>(null);
  const [productLabelData, setProductLabelData] = useState<PrintableLabelData | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [printSlip, setPrintSlip] = useState<{
    title: string;
    subtitle?: string;
    docNo: string;
    fields: Array<{ label: string; value: string }>;
    table?: { headers: string[]; rows: Array<Array<string | number>> };
  } | null>(null);

  // Editable MFR / BOM modal state
  const [editBomTarget, setEditBomTarget] = useState<BomFormula | null>(null);
  const [editBomDraft, setEditBomDraft] = useState<{
    version: string;
    mfrCode: string;
    batchSize: number;
    uom: string;
    reason: string;
    components: BomComponent[];
  }>({ version: '1.1', mfrCode: '', batchSize: 10000, uom: 'Tabs', reason: '', components: [] });

  // Sequential eBMR execution modal state
  const [activeBmrId, setActiveBmrId] = useState<string | null>(null);
  const [bmrStepInput, setBmrStepInput] = useState<{ stepNo: number; enteredValue: string; remarks: string }>({
    stepNo: 1,
    enteredValue: '',
    remarks: '',
  });
  const activeBmr = bmrs.find((r) => r.id === activeBmrId) ?? null;

  const [mrpBomId, setMrpBomId] = useState(boms[0]?.id ?? '');
  const [mrpBatches, setMrpBatches] = useState(2);

  const [orderForm, setOrderForm] = useState({
    bomId: boms[0]?.id ?? '',
    mfrCode: boms[0]?.mfrCode ?? `MFR-${boms[0]?.bomCode ?? 'STD'}`,
    plannedQty: boms[0]?.batchSize ?? 10000,
    batchNumber: `FG-B-${Math.floor(410 + Math.random() * 580)}`,
    equipmentId: equipment[0]?.id ?? '',
    scheduledDate: new Date().toISOString().slice(0, 10),
  });
  const [potencyLodOverrides, setPotencyLodOverrides] = useState<
    Record<string, { potencyPct: number; lodPct: number }>
  >({});

  const [actualYield, setActualYield] = useState(9850);
  const [packSize, setPackSize] = useState('10 x 10 Blister');

  const canAdd = can('pp', 'add');
  const canEdit = can('pp', 'edit');
  const showPotencyLod =
    (activeOrganisation?.schemaConfig?.featureFlags?.showPotencyLodAr ?? industryProfile.showPotencyLodAr) &&
    !isFieldHidden('potencyPct') &&
    !isFieldHidden('lodPct');
  const showMfr =
    (activeOrganisation?.schemaConfig?.featureFlags?.showMfrBmr ?? industryProfile.showMfrBmr) &&
    !isFieldHidden('mfrCode');

  const isEqpBlocked = (eqId: string) => {
    const eq = equipment.find((e) => e.id === eqId);
    if (!eq) return false;
    return eq.operationalStatus === 'BREAKDOWN' || eq.calibrationStatus === 'OVERDUE';
  };

  const selectedBomForMrp = boms.find((b) => b.id === mrpBomId) ?? boms[0];

  const statusTone = (status: string) => {
    if (status === 'QC_RELEASED' || status === 'COMPLETED' || status === 'COMPLETED_FG_HOLD') {
      return 'text-emerald-600 dark:text-emerald-400';
    }
    if (status === 'IN_PRODUCTION' || status === 'PACKING' || status === 'IN_PROGRESS') {
      return 'text-sky-600 dark:text-sky-400';
    }
    return 'text-amber-600 dark:text-amber-400';
  };

  return (
    <div className="space-y-6">
      <div className="erp-card erp-header-wash px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Factory className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
              Production Planning — {industryProfile.productionLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {industryProfile.formulaLabel}, MRP checks, {industryProfile.recordLabel} &amp; {industryProfile.packRecordLabel} · Completed output moves to Warehouse on QUALITY_HOLD
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <UniversalScanButton preferredType="PRODUCT" />
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                const firstAvail = equipment.find((e) => !isEqpBlocked(e.id)) ?? equipment[0];
                const firstBom = boms[0];
                const defaults: Record<string, { potencyPct: number; lodPct: number }> = {};
                firstBom?.components.forEach((c) => {
                  if (c.isApi) {
                    defaults[c.materialCode] = {
                      potencyPct: c.defaultPotencyPct ?? 99,
                      lodPct: c.defaultLodPct ?? 0.5,
                    };
                  }
                });
                setPotencyLodOverrides(defaults);
                setOrderForm({
                  bomId: firstBom?.id ?? '',
                  mfrCode: firstBom?.mfrCode ?? `MFR-${firstBom?.bomCode ?? 'STD'}`,
                  plannedQty: firstBom?.batchSize ?? 10000,
                  batchNumber: `FG-B-${Math.floor(410 + Math.random() * 580)}`,
                  equipmentId: firstAvail?.id ?? '',
                  scheduledDate: new Date().toISOString().slice(0, 10),
                });
                setShowOrderModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Release Production Order
            </button>
          )}
        </div>
      </div>

      {/* Equipment Lockout Banner if any breakdown/overdue exists */}
      {equipment.some((e) => isEqpBlocked(e.id)) && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-md px-4 py-3 flex items-start gap-3 text-xs">
          <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-rose-800 dark:text-rose-300">Plant Maintenance Equipment Lockout Active:</span>{' '}
            <span className="text-rose-700 dark:text-rose-300">
              {equipment
                .filter((e) => isEqpBlocked(e.id))
                .map((e) => `${e.equipmentCode} (${e.operationalStatus === 'BREAKDOWN' ? 'Breakdown' : 'Overdue Calibration'})`)
                .join(', ')}{' '}
              cannot be assigned to new Production Orders until resolved in Plant Maintenance.
            </span>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'orders' as const, label: `Production Orders (${productionOrders.length})`, icon: Factory },
          { id: 'mrp' as const, label: 'MRP Shortage Analyzer', icon: Calculator },
          { id: 'boms' as const, label: `${industryProfile.formulaLabel} (${boms.length})`, icon: Layers },
          { id: 'bmr' as const, label: `${industryProfile.recordLabel} (${bmrs.length})`, icon: ClipboardCheck },
          { id: 'bpr' as const, label: `${industryProfile.packRecordLabel} (${bprs.length})`, icon: PackageCheck },
          { id: 'master_pi' as const, label: 'Recipes & Work Centers', icon: Layers },
          { id: 'mrp_pi' as const, label: 'MRP & Lifecycle', icon: Factory },
          { id: 'mrn_pi' as const, label: 'MRN & Shop-Floor', icon: Calculator },
          { id: 'ipqc_cost_pi' as const, label: 'IPQC, Handover & Costing', icon: ClipboardCheck },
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

      {/* Production Orders */}
      {tab === 'orders' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Order No.</th>
                <th className="py-2.5 px-3">Product & Batch</th>
                <th className="py-2.5 px-3 text-right">Planned Qty</th>
                <th className="py-2.5 px-3">Assigned Machine</th>
                <th className="py-2.5 px-3">Trigger</th>
                <th className="py-2.5 px-3 text-right">Yield %</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {productionOrders.map((po) => {
                const isExpanded = expandedOrderId === po.id;
                const hasDispensing = Boolean(po.ingredientDispensing && po.ingredientDispensing.length > 0);
                return (
                  <React.Fragment key={po.id}>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">{po.orderNumber}</div>
                        {po.issueSlipNo && (
                          <div className="text-[10px] font-mono text-[#0A6ED1] dark:text-sky-400">Slip: {po.issueSlipNo}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 dark:text-white">{po.productName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {getFieldLabel('batchNumber', 'Batch')}: {po.batchNumber} · {po.bomCode}
                          {showMfr && po.mfrCode ? ` · ${po.mfrCode}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-data font-medium">
                        {po.plannedQty.toLocaleString('en-IN')} {po.uom}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{po.equipmentName}</td>
                      <td className="py-2.5 px-3">
                        <span className="text-slate-600 dark:text-slate-400">{po.sourceTrigger}</span>
                        {po.linkedSalesOrderNo && (
                          <div className="text-[11px] font-mono text-[#0A6ED1] dark:text-sky-400">SO: {po.linkedSalesOrderNo}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                        {po.yieldPct ? `${po.yieldPct}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`font-semibold ${statusTone(po.status)}`}>{po.status.replace(/_/g, ' ')}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintSlip({
                                title: 'Production Order & Dispensing Slip',
                                docNo: po.orderNumber,
                                fields: [
                                  { label: 'Order No.', value: po.orderNumber },
                                  { label: 'Product', value: po.productName },
                                  { label: 'Batch No.', value: po.batchNumber },
                                  { label: 'BOM / MFR', value: `${po.bomCode}${po.mfrCode ? ` / ${po.mfrCode}` : ''}` },
                                  { label: 'Planned Qty', value: `${po.plannedQty} ${po.uom}` },
                                  { label: 'Equipment', value: po.equipmentName },
                                  { label: 'Status', value: po.status.replace(/_/g, ' ') },
                                ],
                                table: hasDispensing
                                  ? {
                                      headers: ['Code', 'Material', 'Std Qty', 'Potency %', 'LOD %', 'Actual Qty'],
                                      rows: po.ingredientDispensing!.map((l) => [
                                        l.materialCode,
                                        l.materialName,
                                        `${l.standardQty} ${l.uom}`,
                                        l.potencyPct ?? '—',
                                        l.lodPct ?? '—',
                                        `${l.actualDispensedQty} ${l.uom}`,
                                      ]),
                                    }
                                  : undefined,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Printer className="w-3 h-3" /> Print
                          </button>
                          {hasDispensing && (
                            <button
                              type="button"
                              onClick={() => setExpandedOrderId(isExpanded ? null : po.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              Dispensing
                            </button>
                          )}
                          <DocumentAttachmentsButton module="pp" recordRef={po.orderNumber} compact />
                          {canEdit && (po.status === 'PLANNED' || po.status === 'IN_PRODUCTION' || po.status === 'PACKING') ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCompleteTarget(po);
                                setActualYield(Math.round(po.plannedQty * 0.985));
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap shrink-0"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Complete BMR/BPR
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Moved to WM</span>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isExpanded && hasDispensing && (
                      <tr className="bg-slate-50/80 dark:bg-slate-950/70">
                        <td colSpan={8} className="px-4 py-3">
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-2">
                            Material Issue Slip {po.issueSlipNo ? `(${po.issueSlipNo})` : ''} — Calculated Dispensing Quantities
                          </div>
                          <table className="w-full text-left text-[11px] border-collapse">
                            <thead>
                              <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                                <th className="py-1 pr-2">Material</th>
                                <th className="py-1 px-2">Type</th>
                                <th className="py-1 px-2 text-right">Standard Qty</th>
                                {showPotencyLod && <th className="py-1 px-2 text-right">Potency %</th>}
                                {showPotencyLod && <th className="py-1 px-2 text-right">LOD %</th>}
                                <th className="py-1 pl-2 text-right">Actual Dispensing Qty</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                              {po.ingredientDispensing!.map((line) => (
                                <tr key={line.materialCode}>
                                  <td className="py-1.5 pr-2 font-medium">{line.materialName} <span className="font-mono text-slate-500">({line.materialCode})</span></td>
                                  <td className="py-1.5 px-2">{line.isApi ? 'API (Adjusted)' : 'Excipient / PM'}</td>
                                  <td className="py-1.5 px-2 text-right tabular-data">{line.standardQty} {line.uom}</td>
                                  {showPotencyLod && <td className="py-1.5 px-2 text-right tabular-data">{line.isApi ? `${line.potencyPct ?? 100}%` : '—'}</td>}
                                  {showPotencyLod && <td className="py-1.5 px-2 text-right tabular-data">{line.isApi ? `${line.lodPct ?? 0}%` : '—'}</td>}
                                  <td className="py-1.5 pl-2 text-right tabular-data font-bold text-[#0A6ED1] dark:text-sky-400">
                                    {line.actualDispensedQty} {line.uom}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* MRP Shortage Analyzer */}
      {tab === 'mrp' && selectedBomForMrp && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Select Product BOM</label>
                <select
                  value={selectedBomForMrp.id}
                  onChange={(e) => setMrpBomId(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  {boms.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bomCode} — {b.productName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Target Batches</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={mrpBatches}
                  onChange={(e) => setMrpBatches(Math.max(1, Number(e.target.value)))}
                  className="w-24 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            {canAdd && (
              <button
                type="button"
                onClick={() => runMrpCheck(selectedBomForMrp.id, mrpBatches)}
                className="px-4 py-2 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
              >
                Execute MRP & Generate Shortage PRs
              </button>
            )}
          </div>

          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2 px-3">Component</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3 text-right">Required ({mrpBatches} Batches)</th>
                <th className="py-2 px-3 text-right">Unrestricted Stock</th>
                <th className="py-2 px-3 text-right">Net Shortfall</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {selectedBomForMrp.components.map((c) => {
                const req = c.qtyPerBatch * mrpBatches;
                const avail = stockBatches
                  .filter((s) => s.materialCode === c.materialCode && s.qcStatus === 'UNRESTRICTED_USE')
                  .reduce((sum, s) => sum + s.qty, 0);
                const short = Math.max(0, req - avail);
                return (
                  <tr key={c.materialCode}>
                    <td className="py-2.5 px-3 font-medium">
                      {c.materialName} <span className="font-mono text-slate-500">({c.materialCode})</span>
                    </td>
                    <td className="py-2.5 px-3">{c.materialType}</td>
                    <td className="py-2.5 px-3 text-right tabular-data">{req.toLocaleString('en-IN')} {c.uom}</td>
                    <td className="py-2.5 px-3 text-right tabular-data">{avail.toLocaleString('en-IN')} {c.uom}</td>
                    <td className={`py-2.5 px-3 text-right tabular-data font-bold ${short > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {short > 0 ? `-${short.toLocaleString('en-IN')} ${c.uom}` : 'Sufficient'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* BOMs / Editable MFRs */}
      {tab === 'boms' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {boms.map((b) => (
            <div key={b.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5 gap-2">
                <div>
                  <div className="text-xs font-mono font-bold text-[#0A6ED1] dark:text-sky-400">
                    {b.bomCode} · v{b.version}{b.mfrCode ? ` · ${b.mfrCode}` : ''}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{b.productName}</div>
                </div>
                <div className="text-right text-xs flex flex-col items-end gap-1">
                  <div className="font-semibold tabular-data">{b.batchSize.toLocaleString('en-IN')} {b.uom}</div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        const bumped = (Number.parseFloat(b.version) + 0.1).toFixed(1);
                        setEditBomTarget(b);
                        setEditBomDraft({
                          version: bumped,
                          mfrCode: b.mfrCode || `MFR-${b.bomCode}`,
                          batchSize: b.batchSize,
                          uom: b.uom,
                          reason: '',
                          components: b.components.map((c) => ({ ...c })),
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40"
                    >
                      <Edit3 className="w-3 h-3" /> Edit MFR / BOM
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                {b.components.map((c) => (
                  <div key={c.materialCode} className="flex items-center justify-between text-slate-700 dark:text-slate-300 gap-2">
                    <span className="truncate">
                      {c.materialName} ({c.materialCode})
                      {c.stageName && <span className="ml-1.5 text-[10px] text-slate-500">[{c.stageName}]</span>}
                      {c.overagePct ? <span className="ml-1 text-[10px] text-amber-600">+{c.overagePct}%</span> : null}
                    </span>
                    <span className="font-mono font-semibold tabular-data shrink-0">{c.qtyPerBatch} {c.uom}</span>
                  </div>
                ))}
              </div>
              {b.revisionHistory && b.revisionHistory.length > 0 && (
                <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-500 space-y-0.5">
                  <div className="font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Revision History</div>
                  {b.revisionHistory.slice(0, 3).map((rev, i) => (
                    <div key={i}>
                      v{rev.version} · {rev.changedBy} ({new Date(rev.changedAt).toLocaleDateString()}): {rev.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* BMR (Sequential eBMR Execution) */}
      {tab === 'bmr' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">BMR No.</th>
                <th className="py-2.5 px-3">Order & Product</th>
                <th className="py-2.5 px-3">Batch No.</th>
                <th className="py-2.5 px-3">Steps Progress</th>
                <th className="py-2.5 px-3 text-right">Yield (Actual / Theo)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {bmrs.map((r) => {
                const steps = r.steps && r.steps.length > 0 ? r.steps : buildDefaultBmrSteps(r.theoreticalYield, r.lineCleared, r.lineClearanceBy);
                const doneCount = steps.filter((s) => s.status === 'COMPLETED').length;
                return (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{r.bmrNumber}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{r.productName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{r.productionOrderNo}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">{r.batchNumber}</td>
                    <td className="py-2.5 px-3 text-sky-700 dark:text-sky-400 font-semibold">
                      {doneCount}/{steps.length} Steps
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                      {r.actualYield > 0 ? `${r.actualYield} / ${r.theoreticalYield} (${r.yieldPct}%)` : `Target ${r.theoreticalYield}`}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`font-semibold ${statusTone(r.status)}`}>{r.status.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const nextPending = steps.find((s) => s.status !== 'COMPLETED') ?? steps[0];
                            setBmrStepInput({ stepNo: nextPending.stepNo, enteredValue: nextPending.enteredValue || '', remarks: '' });
                            setActiveBmrId(r.id);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap"
                        >
                          Execute eBMR
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPrintSlip({
                              title: 'Electronic Batch Manufacturing Record (eBMR)',
                              docNo: r.bmrNumber,
                              fields: [
                                { label: 'BMR No.', value: r.bmrNumber },
                                { label: 'Production Order', value: r.productionOrderNo },
                                { label: 'Product', value: r.productName },
                                { label: 'Batch No.', value: r.batchNumber },
                                { label: 'Yield', value: `${r.actualYield} / ${r.theoreticalYield} (${r.yieldPct}%)` },
                                { label: 'Status', value: r.status },
                              ],
                              table: {
                                headers: ['#', 'Stage', 'Parameter / Value', 'Operator', 'QA Verified', 'Status'],
                                rows: steps.map((s) => [
                                  s.stepNo,
                                  s.title,
                                  s.enteredValue || '—',
                                  s.operatorBy || '—',
                                  s.qaVerifiedBy || '—',
                                  s.status,
                                ]),
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Printer className="w-3 h-3" /> Print
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* BPR & QR Label Preview */}
      {tab === 'bpr' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">BPR No.</th>
                <th className="py-2.5 px-3">Product & Batch</th>
                <th className="py-2.5 px-3">Pack Size</th>
                <th className="py-2.5 px-3 text-right">Packed Units</th>
                <th className="py-2.5 px-3">Mfg / Exp</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Batch Label</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {bprs.map((b) => (
                <tr key={b.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{b.bprNumber}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{b.productName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{b.batchNumber}</div>
                  </td>
                  <td className="py-2.5 px-3">{b.packSize}</td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">{b.packedUnits.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-3 tabular-data text-slate-600 dark:text-slate-400">
                    {b.mfgDate} → {b.expDate}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(b.status)}`}>{b.status.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setQrPreview(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <QrCode className="w-3 h-3" />
                      QR Label
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Additive Production Planning (Process) Enterprise Panels */}
      {tab === 'master_pi' && <PpMasterDataPanel />}
      {tab === 'mrp_pi' && <PpMrpLifecyclePanel />}
      {tab === 'mrn_pi' && <PpMrnShopFloorPanel />}
      {tab === 'ipqc_cost_pi' && <PpIpqcCostingPanel />}

      {/* Modal: New Production Order */}
      {showOrderModal && (() => {
        const selectedBom = boms.find((b) => b.id === orderForm.bomId) ?? boms[0];
        const scale = selectedBom && selectedBom.batchSize > 0 ? orderForm.plannedQty / selectedBom.batchSize : 1;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold">Release Production Order &amp; Material Issue Slip</h3>
                <button type="button" onClick={() => setShowOrderModal(false)} className="text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">{getFieldLabel('formulaLabel', 'Master Formula (MFR / BOM)')}</label>
                    <select
                      value={orderForm.bomId}
                      onChange={(e) => {
                        const bom = boms.find((b) => b.id === e.target.value);
                        const defaults: Record<string, { potencyPct: number; lodPct: number }> = {};
                        bom?.components.forEach((c) => {
                          if (c.isApi) {
                            defaults[c.materialCode] = {
                              potencyPct: c.defaultPotencyPct ?? 99,
                              lodPct: c.defaultLodPct ?? 0.5,
                            };
                          }
                        });
                        setPotencyLodOverrides(defaults);
                        setOrderForm({
                          ...orderForm,
                          bomId: e.target.value,
                          mfrCode: bom?.mfrCode ?? `MFR-${bom?.bomCode ?? 'STD'}`,
                          plannedQty: bom?.batchSize ?? orderForm.plannedQty,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    >
                      {boms.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bomCode} — {b.productName}
                        </option>
                      ))}
                    </select>
                  </div>
                  {showMfr && (
                    <div>
                      <label className="block font-semibold mb-1">MFR Reference Code</label>
                      <input
                        value={orderForm.mfrCode}
                        onChange={(e) => setOrderForm({ ...orderForm, mfrCode: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">{getFieldLabel('batchNumber', 'Batch No.')}</label>
                    <input
                      value={orderForm.batchNumber}
                      onChange={(e) => setOrderForm({ ...orderForm, batchNumber: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Planned Qty</label>
                    <input
                      type="number"
                      value={orderForm.plannedQty}
                      onChange={(e) => setOrderForm({ ...orderForm, plannedQty: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block font-semibold mb-1">Scheduled Date</label>
                    <input
                      type="date"
                      value={orderForm.scheduledDate}
                      onChange={(e) => setOrderForm({ ...orderForm, scheduledDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Assign Equipment (PM Interlock Checked)</label>
                  <select
                    value={orderForm.equipmentId}
                    onChange={(e) => setOrderForm({ ...orderForm, equipmentId: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  >
                    {equipment.map((eq) => {
                      const blocked = isEqpBlocked(eq.id);
                      return (
                        <option key={eq.id} value={eq.id}>
                          {eq.equipmentCode} — {eq.name} {blocked ? '[BLOCKED: PM ALERT]' : '[AVAILABLE]'}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedBom && selectedBom.components.length > 0 && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded p-3 space-y-2 bg-slate-50/60 dark:bg-slate-950/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Dispensing Calculation {showPotencyLod ? '(Potency & LOD Auto-Adjusted for APIs)' : ''}
                      </span>
                      {showPotencyLod && (
                        <span className="text-[10px] font-mono text-slate-500">
                          Actual = Std × (100 / Potency%) × (100 / (100 − LOD%))
                        </span>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead>
                          <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <th className="py-1 pr-2">Ingredient</th>
                            <th className="py-1 px-2 text-right">Std Qty</th>
                            {showPotencyLod && <th className="py-1 px-2 text-right">Potency %</th>}
                            {showPotencyLod && <th className="py-1 px-2 text-right">LOD %</th>}
                            <th className="py-1 pl-2 text-right">Actual Issue Qty</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {selectedBom.components.map((c) => {
                            const stdQty = Number((c.qtyPerBatch * scale).toFixed(4));
                            const isApi = Boolean(c.isApi);
                            const ov = potencyLodOverrides[c.materialCode] ?? {
                              potencyPct: c.defaultPotencyPct ?? 99,
                              lodPct: c.defaultLodPct ?? 0.5,
                            };
                            const actualQty =
                              isApi && showPotencyLod
                                ? calculateAdjustedDispensingQty(stdQty, ov.potencyPct, ov.lodPct)
                                : stdQty;
                            return (
                              <tr key={c.materialCode}>
                                <td className="py-1.5 pr-2">
                                  <div className="font-medium text-slate-900 dark:text-slate-100">{c.materialName}</div>
                                  <div className="font-mono text-[10px] text-slate-500">
                                    {c.materialCode} {isApi ? '· API' : `· ${c.materialType}`}
                                  </div>
                                </td>
                                <td className="py-1.5 px-2 text-right tabular-data">{stdQty} {c.uom}</td>
                                {showPotencyLod && (
                                  <td className="py-1.5 px-2 text-right">
                                    {isApi ? (
                                      <input
                                        type="number"
                                        step="0.1"
                                        min={1}
                                        max={120}
                                        value={ov.potencyPct}
                                        onChange={(e) =>
                                          setPotencyLodOverrides((prev) => ({
                                            ...prev,
                                            [c.materialCode]: { ...ov, potencyPct: Number(e.target.value) },
                                          }))
                                        }
                                        className="w-16 px-1.5 py-0.5 text-right border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                                      />
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                )}
                                {showPotencyLod && (
                                  <td className="py-1.5 px-2 text-right">
                                    {isApi ? (
                                      <input
                                        type="number"
                                        step="0.1"
                                        min={0}
                                        max={95}
                                        value={ov.lodPct}
                                        onChange={(e) =>
                                          setPotencyLodOverrides((prev) => ({
                                            ...prev,
                                            [c.materialCode]: { ...ov, lodPct: Number(e.target.value) },
                                          }))
                                        }
                                        className="w-16 px-1.5 py-0.5 text-right border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                                      />
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                )}
                                <td className="py-1.5 pl-2 text-right tabular-data font-bold text-[#0A6ED1] dark:text-sky-400">
                                  {actualQty} {c.uom}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowOrderModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ingredientOverrides: Array<Partial<ProductionIngredientLine>> = (
                      selectedBom?.components ?? []
                    ).map((c) => {
                      const stdQty = Number((c.qtyPerBatch * scale).toFixed(4));
                      const ov = potencyLodOverrides[c.materialCode] ?? {
                        potencyPct: c.defaultPotencyPct ?? 100,
                        lodPct: c.defaultLodPct ?? 0,
                      };
                      const actualDispensedQty =
                        c.isApi && showPotencyLod
                          ? calculateAdjustedDispensingQty(stdQty, ov.potencyPct, ov.lodPct)
                          : stdQty;
                      return {
                        materialCode: c.materialCode,
                        materialName: c.materialName,
                        isApi: Boolean(c.isApi),
                        uom: c.uom,
                        standardQty: stdQty,
                        potencyPct: c.isApi ? ov.potencyPct : undefined,
                        lodPct: c.isApi ? ov.lodPct : undefined,
                        actualDispensedQty,
                      };
                    });
                    const ok = await createProductionOrder({
                      ...orderForm,
                      ingredientOverrides,
                    });
                    if (ok) {
                      setShowOrderModal(false);
                    }
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
                >
                  Create Order, Issue Slip &amp; BMR
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Complete Production Order */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Complete Production & Packing</h3>
              <button type="button" onClick={() => setCompleteTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <p className="text-slate-600 dark:text-slate-300">
                Completing <strong>{completeTarget.orderNumber}</strong> ({completeTarget.batchNumber}) closes BMR/BPR, moves FG stock to Warehouse as <span className="font-semibold text-amber-600">QUALITY_HOLD</span>, and generates a Final FG QC Inspection Lot.
              </p>
              <div>
                <label className="block font-semibold mb-1">Actual Yield ({completeTarget.uom})</label>
                <input
                  type="number"
                  value={actualYield}
                  onChange={(e) => setActualYield(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Pack Configuration</label>
                <input
                  value={packSize}
                  onChange={(e) => setPackSize(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCompleteTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  completeProductionOrder(completeTarget.id, actualYield, packSize);
                  setCompleteTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded"
              >
                Complete & Send FG to QC Hold
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: QR Batch Label Preview */}
      {qrPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">BPR Batch Serialization Label</h3>
              <button type="button" onClick={() => setQrPreview(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="border-2 border-slate-900 dark:border-slate-600 p-4 rounded bg-white text-slate-900 flex items-center gap-4">
              <QrCodeSvg value={qrPreview.qrPayload} size={96} />
              <div className="text-xs space-y-1">
                <div className="font-bold text-sm">{qrPreview.productName}</div>
                <div className="font-mono">BATCH: <strong>{qrPreview.batchNumber}</strong></div>
                <div className="font-mono">BPR: {qrPreview.bprNumber}</div>
                <div>PACK: {qrPreview.packSize} · {qrPreview.packedUnits.toLocaleString('en-IN')} Units</div>
                <div className="font-mono text-[11px]">MFG {qrPreview.mfgDate} · EXP {qrPreview.expDate}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = qrPreview;
                  setQrPreview(null);
                  setProductLabelData({
                    entityType: 'PRODUCT',
                    code: target.bprNumber,
                    title: target.productName,
                    batchOrAssetId: target.batchNumber,
                    status: target.status,
                    secondaryRef: target.productionOrderNo,
                    dates: [
                      { label: 'MFG', value: target.mfgDate },
                      { label: 'EXP', value: target.expDate },
                    ],
                    metrics: [{ label: 'Pack', value: `${target.packSize} · ${target.packedUnits.toLocaleString('en-IN')} units` }],
                    qrPayload: target.qrPayload,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40"
              >
                <Printer className="w-3.5 h-3.5" /> Print QR/Barcode Label
              </button>
              <button type="button" onClick={() => setQrPreview(null)} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {productLabelData && (
        <UniversalLabelPrintModal
          data={productLabelData}
          onClose={() => setProductLabelData(null)}
        />
      )}

      {/* Modal: Edit MFR / BOM with Version Control */}
      {editBomTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Edit MFR / BOM — {editBomTarget.bomCode} ({editBomTarget.productName})</h3>
              <button type="button" onClick={() => setEditBomTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">New Version</label>
                <input value={editBomDraft.version} onChange={(e) => setEditBomDraft({ ...editBomDraft, version: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">MFR Code</label>
                <input value={editBomDraft.mfrCode} onChange={(e) => setEditBomDraft({ ...editBomDraft, mfrCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Batch Size</label>
                <input type="number" value={editBomDraft.batchSize} onChange={(e) => setEditBomDraft({ ...editBomDraft, batchSize: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">UOM</label>
                <input value={editBomDraft.uom} onChange={(e) => setEditBomDraft({ ...editBomDraft, uom: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2 sm:col-span-4">
                <label className="block font-semibold mb-1">Revision Reason (Audit Trail)</label>
                <input value={editBomDraft.reason} onChange={(e) => setEditBomDraft({ ...editBomDraft, reason: e.target.value })} placeholder="e.g., Adjusted API overage and stage assignment per CCF" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold">Ingredients &amp; Stage-Wise Assignment</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditBomDraft((d) => ({
                      ...d,
                      components: [
                        ...d.components,
                        { materialCode: 'RM-NEW', materialName: 'New Ingredient', materialType: 'RM', qtyPerBatch: 1, uom: 'KG', stageName: 'Dispensing', overagePct: 0, isApi: false },
                      ],
                    }))
                  }
                  className="text-[11px] font-semibold text-[#0A6ED1] hover:underline"
                >
                  + Add Ingredient
                </button>
              </div>
              <div className="space-y-2">
                {editBomDraft.components.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center rounded border border-slate-200 dark:border-slate-800 p-2">
                    <input value={c.materialCode} onChange={(e) => setEditBomDraft((d) => ({ ...d, components: d.components.map((x, i) => (i === idx ? { ...x, materialCode: e.target.value } : x)) }))} className="col-span-2 px-1.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]" placeholder="Code" />
                    <input value={c.materialName} onChange={(e) => setEditBomDraft((d) => ({ ...d, components: d.components.map((x, i) => (i === idx ? { ...x, materialName: e.target.value } : x)) }))} className="col-span-3 px-1.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]" placeholder="Ingredient" />
                    <input type="number" step="0.01" value={c.qtyPerBatch} onChange={(e) => setEditBomDraft((d) => ({ ...d, components: d.components.map((x, i) => (i === idx ? { ...x, qtyPerBatch: Number(e.target.value) } : x)) }))} className="col-span-2 px-1.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]" placeholder="Qty" />
                    <input value={c.stageName || ''} onChange={(e) => setEditBomDraft((d) => ({ ...d, components: d.components.map((x, i) => (i === idx ? { ...x, stageName: e.target.value } : x)) }))} className="col-span-2 px-1.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]" placeholder="Stage" />
                    <input type="number" step="0.1" value={c.overagePct ?? 0} onChange={(e) => setEditBomDraft((d) => ({ ...d, components: d.components.map((x, i) => (i === idx ? { ...x, overagePct: Number(e.target.value) } : x)) }))} className="col-span-1 px-1 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]" title="Overage %" />
                    <label className="col-span-1 flex items-center justify-center gap-0.5 text-[10px]" title="API / Potency & LOD">
                      <input type="checkbox" checked={Boolean(c.isApi || c.potencyLodRequired)} onChange={(e) => setEditBomDraft((d) => ({ ...d, components: d.components.map((x, i) => (i === idx ? { ...x, isApi: e.target.checked, potencyLodRequired: e.target.checked } : x)) }))} />
                      API
                    </label>
                    <button type="button" onClick={() => setEditBomDraft((d) => ({ ...d, components: d.components.filter((_, i) => i !== idx) }))} className="col-span-1 flex justify-center text-rose-500 hover:text-rose-700" title="Remove">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditBomTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await updateBom({
                    bomId: editBomTarget.id,
                    mfrCode: editBomDraft.mfrCode,
                    batchSize: editBomDraft.batchSize,
                    uom: editBomDraft.uom,
                    version: editBomDraft.version,
                    reason: editBomDraft.reason || 'MFR/BOM revision update',
                    components: editBomDraft.components,
                  });
                  setEditBomTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save New Version
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Sequential eBMR Step-by-Step Execution */}
      {activeBmr && (() => {
        const steps = activeBmr.steps && activeBmr.steps.length > 0 ? activeBmr.steps : buildDefaultBmrSteps(activeBmr.theoreticalYield, activeBmr.lineCleared, activeBmr.lineClearanceBy);
        const curIdx = steps.findIndex((s) => s.stepNo === bmrStepInput.stepNo);
        const activeStep = steps[curIdx] ?? steps[0];
        const prevLocked = curIdx > 0 && steps[curIdx - 1].status !== 'COMPLETED' && !isSuperDev;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold">Sequential eBMR — {activeBmr.bmrNumber} ({activeBmr.batchNumber})</h3>
                  <p className="text-[11px] text-slate-500">Steps must be executed &amp; signed off strictly in order (cannot skip).</p>
                </div>
                <button type="button" onClick={() => setActiveBmrId(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-2 text-xs">
                {steps.map((s, idx) => {
                  const locked = idx > 0 && steps[idx - 1].status !== 'COMPLETED' && !isSuperDev;
                  const selected = s.stepNo === activeStep.stepNo;
                  return (
                    <button
                      key={s.stepNo}
                      type="button"
                      onClick={() => setBmrStepInput({ stepNo: s.stepNo, enteredValue: s.enteredValue || '', remarks: s.remarks || '' })}
                      className={`w-full flex items-center justify-between rounded border px-3 py-2 text-left transition ${
                        selected ? 'ring-2 ring-[#0A6ED1] border-[#0A6ED1]' : 'border-slate-200 dark:border-slate-800'
                      } ${s.status === 'COMPLETED' ? 'bg-emerald-50/70 dark:bg-emerald-950/20' : locked ? 'opacity-60' : ''}`}
                    >
                      <div className="flex items-center gap-2">
                        {locked ? <Lock className="w-3.5 h-3.5 text-slate-400" /> : s.status === 'COMPLETED' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-500 inline-block" />}
                        <div>
                          <div className="font-bold">Step {s.stepNo}: {s.title}</div>
                          <div className="text-[10px] text-slate-500">
                            {s.requiredParameterLabel} · {s.enteredValue ? `Recorded: ${s.enteredValue}` : 'Pending entry'}
                            {s.operatorBy ? ` · Signed: ${s.operatorBy}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className={`font-bold text-[10px] ${s.status === 'COMPLETED' ? 'text-emerald-700' : 'text-amber-600'}`}>
                        {s.status}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3 text-xs">
                <div className="font-bold text-slate-900 dark:text-white">
                  Complete Step {activeStep.stepNo}: {activeStep.title}
                </div>
                <div>
                  <label className="block font-semibold mb-1">{activeStep.requiredParameterLabel} *</label>
                  <input
                    value={bmrStepInput.enteredValue}
                    onChange={(e) => setBmrStepInput({ ...bmrStepInput, enteredValue: e.target.value })}
                    placeholder="Enter verified measurement / check value"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Remarks</label>
                  <input
                    value={bmrStepInput.remarks}
                    onChange={(e) => setBmrStepInput({ ...bmrStepInput, remarks: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                {prevLocked && (
                  <p className="text-[11px] font-semibold text-rose-600">
                    Locked: complete Step {steps[curIdx - 1].stepNo} ({steps[curIdx - 1].title}) first.
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={prevLocked || !canEdit || !bmrStepInput.enteredValue.trim()}
                    onClick={async () => {
                      const updated = await executeBmrStep({
                        bmrId: activeBmr.id,
                        stepNo: activeStep.stepNo,
                        enteredValue: bmrStepInput.enteredValue,
                        remarks: bmrStepInput.remarks,
                        signRole: activeStep.stage === 'QA_RELEASE' ? 'QA' : 'OPERATOR',
                      });
                      if (updated && updated.steps) {
                        const next = updated.steps.find((s) => s.status !== 'COMPLETED');
                        if (next) setBmrStepInput({ stepNo: next.stepNo, enteredValue: '', remarks: '' });
                      }
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 disabled:opacity-40 text-white rounded"
                  >
                    Sign Off &amp; Complete Step {activeStep.stepNo}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {printSlip && (
        <UniversalPrintModal
          title={printSlip.title}
          subtitle={printSlip.subtitle}
          docNo={printSlip.docNo}
          fields={printSlip.fields}
          table={printSlip.table}
          org={activeOrganisation}
          onClose={() => setPrintSlip(null)}
        />
      )}
    </div>
  );
};
