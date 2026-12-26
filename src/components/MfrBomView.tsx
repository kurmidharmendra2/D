import React, { useEffect, useMemo, useState } from 'react';
import {
  Database,
  Edit3,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Plus,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { MFR_COLUMN_DEFAULTS } from '../data/governanceDefaults';
import {
  ZERODOL_P_API_SLOTS,
  ZERODOL_P_BOM_ITEMS,
} from '../data/referenceCatalog';
import { computeMfrMrp } from '../utils/mrpMath';
import { exportMfrExcel, exportMfrReportPdf } from '../utils/exportReports';
import type {
  ApiPotencySlot,
  AuditChangeDiff,
  BomLineItem,
  ComputedBomRow,
} from '../types/inventory';

export const MfrBomView: React.FC<{
  onOpenModifyHeaders?: () => void;
}> = ({ onOpenModifyHeaders }) => {
  const {
    formulas,
    materials,
    suppliers,
    warehouses,
    workspace,
    hasRegisterSheet,
    headerConfig,
    permissions,
    activeStaffUser,
    orgProfile,
    organizationId,
    loadAttachedInventoryAndMfrs,
    rectifyFormula,
    createFormula,
    createPurchaseOrder,
    showToast,
  } = useInventory();

  const [selectedFormulaId, setSelectedFormulaId] = useState<string>('');
  const [showNewFormula, setShowNewFormula] = useState(false);
  const [newProductCode, setNewProductCode] = useState('MFR-NEW-00');
  const [newProductName, setNewProductName] = useState('New Tablet Formulation');
  const [newBatchSize, setNewBatchSize] = useState(1000000);

  // Local draft states so inline changes commit cleanly onBlur instead of every keystroke
  const [draftBatchSize, setDraftBatchSize] = useState<string>('1000000');
  const [draftMarginPct, setDraftMarginPct] = useState<string>('3');
  const [draftSlots, setDraftSlots] = useState<ApiPotencySlot[]>([]);

  // Audited MFR/BOM Rectification Modal
  const [showRectifyModal, setShowRectifyModal] = useState(false);
  const [rectifyReason, setRectifyReason] = useState('');
  const [rectifyProductName, setRectifyProductName] = useState('');
  const [rectifyTargetBatch, setRectifyTargetBatch] = useState(1000000);
  const [rectifyExcessPct, setRectifyExcessPct] = useState(3);
  const [rectifyBomLines, setRectifyBomLines] = useState<BomLineItem[]>([]);

  const hasAttachedMfrs = useMemo(
    () =>
      formulas.some((f) => f.productCode === 'MFR-ZERODOL-P-00') &&
      formulas.some((f) => f.productCode === 'MFR-HCQS-200-00'),
    [formulas]
  );

  const activeFormula = useMemo(() => {
    if (!formulas.length) return null;
    return formulas.find((f) => f.id === selectedFormulaId) ?? formulas[0];
  }, [formulas, selectedFormulaId]);

  useEffect(() => {
    if (!activeFormula) return;
    setDraftBatchSize(String(activeFormula.targetBatchSize));
    setDraftMarginPct(String(activeFormula.excessMarginPct));
    setDraftSlots(activeFormula.apiSlots);
  }, [activeFormula]);

  const formulaWithDraft = useMemo(() => {
    if (!activeFormula) return null;
    return {
      ...activeFormula,
      targetBatchSize: Math.max(1000, Number(draftBatchSize) || activeFormula.targetBatchSize),
      excessMarginPct: Math.max(0, Number(draftMarginPct) || 0),
      apiSlots: draftSlots.length ? draftSlots : activeFormula.apiSlots,
    };
  }, [activeFormula, draftBatchSize, draftMarginPct, draftSlots]);

  const mrp = useMemo(() => {
    if (!formulaWithDraft) return null;
    return computeMfrMrp(formulaWithDraft, materials);
  }, [formulaWithDraft, materials]);

  const activeMfrCols = useMemo(() => {
    const base = headerConfig?.mfrColumns?.length
      ? headerConfig.mfrColumns
      : MFR_COLUMN_DEFAULTS;
    return base.filter((c) => c.visible);
  }, [headerConfig]);

  const canModifyFormula = permissions.canEditMfr || permissions.canRectifyData;

  const commitBatchOrMarginOnBlur = async (field: 'targetBatchSize' | 'excessMarginPct') => {
    if (!activeFormula || !canModifyFormula) return;
    const rawNum = field === 'targetBatchSize' ? Number(draftBatchSize) : Number(draftMarginPct);
    const nextVal = Math.max(field === 'targetBatchSize' ? 1000 : 0, rawNum || 0);
    if (nextVal === activeFormula[field]) return;
    await rectifyFormula(
      activeFormula.id,
      { [field]: nextVal },
      `Updated ${field} from ${activeFormula[field]} to ${nextVal}`
    );
  };

  const commitSlotOnBlur = async (slotIndex: number, field: 'coaAssayPct' | 'coaLodPct') => {
    if (!activeFormula || !canModifyFormula) return;
    const nextVal = Math.max(0, Math.min(120, Number(draftSlots[slotIndex]?.[field]) || 0));
    const prevVal = activeFormula.apiSlots[slotIndex]?.[field];
    if (nextVal === prevVal) return;

    const nextSlots = activeFormula.apiSlots.map((s, idx) =>
      idx === slotIndex ? { ...s, [field]: nextVal } : s
    );
    await rectifyFormula(
      activeFormula.id,
      { apiSlots: nextSlots },
      `Updated ${activeFormula.apiSlots[slotIndex]?.apiRmCode} ${field} (${prevVal}% -> ${nextVal}%)`,
      [
        {
          field: `${activeFormula.apiSlots[slotIndex]?.apiRmCode}.${field}`,
          before: String(prevVal ?? ''),
          after: String(nextVal),
        },
      ]
    );
  };

  const openRectifyMfrModal = () => {
    if (!activeFormula) return;
    setRectifyProductName(activeFormula.productName);
    setRectifyTargetBatch(activeFormula.targetBatchSize);
    setRectifyExcessPct(activeFormula.excessMarginPct);
    setRectifyBomLines(activeFormula.bomItems.map((b) => ({ ...b })));
    setRectifyReason('');
    setShowRectifyModal(true);
  };

  const rectifyBomDiffs = useMemo<AuditChangeDiff[]>(() => {
    if (!activeFormula || !showRectifyModal) return [];
    const diffs: AuditChangeDiff[] = [];
    if (rectifyProductName !== activeFormula.productName) {
      diffs.push({
        field: 'productName',
        before: activeFormula.productName,
        after: rectifyProductName,
      });
    }
    if (rectifyTargetBatch !== activeFormula.targetBatchSize) {
      diffs.push({
        field: 'targetBatchSize',
        before: String(activeFormula.targetBatchSize),
        after: String(rectifyTargetBatch),
      });
    }
    if (rectifyExcessPct !== activeFormula.excessMarginPct) {
      diffs.push({
        field: 'excessMarginPct',
        before: String(activeFormula.excessMarginPct),
        after: String(rectifyExcessPct),
      });
    }
    rectifyBomLines.forEach((line, idx) => {
      const orig = activeFormula.bomItems[idx];
      if (!orig) return;
      if (Number(line.qtyPerStandardBatch) !== Number(orig.qtyPerStandardBatch)) {
        diffs.push({
          field: `${line.rmCode}.qtyPerStandardBatch`,
          before: String(orig.qtyPerStandardBatch),
          after: String(line.qtyPerStandardBatch),
        });
      }
      if (line.approvedSource !== orig.approvedSource) {
        diffs.push({
          field: `${line.rmCode}.approvedSource`,
          before: orig.approvedSource,
          after: line.approvedSource,
        });
      }
    });
    return diffs;
  }, [
    activeFormula,
    showRectifyModal,
    rectifyProductName,
    rectifyTargetBatch,
    rectifyExcessPct,
    rectifyBomLines,
  ]);

  const handleSaveRectifyMfr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFormula) return;
    const ok = await rectifyFormula(
      activeFormula.id,
      {
        productName: rectifyProductName.trim() || activeFormula.productName,
        targetBatchSize: Math.max(1000, Number(rectifyTargetBatch) || activeFormula.targetBatchSize),
        excessMarginPct: Math.max(0, Number(rectifyExcessPct) || 0),
        bomItems: rectifyBomLines,
      },
      rectifyReason,
      rectifyBomDiffs
    );
    if (ok) {
      setShowRectifyModal(false);
      setRectifyReason('');
    }
  };

  const handleGenerateShortagePos = async () => {
    if (!mrp || !activeFormula || !permissions.canCreatePo) return;
    const shortageRows = mrp.computedRows.filter((r) => r.netPurchaseOrderQty > 0);
    if (shortageRows.length === 0) {
      showToast('All BOM materials have sufficient released or quarantine stock.', 'info');
      return;
    }
    const defaultSup = suppliers[0];
    const defaultWh = warehouses[0];
    if (!defaultSup || !defaultWh) {
      showToast('Add at least one supplier and warehouse before generating POs.', 'error');
      return;
    }

    const lines = shortageRows.slice(0, 25).map((r) => {
      const mat = materials.find((m) => m.itemCode === r.rmCode);
      const rate = mat?.poRate ?? 450;
      return {
        itemCode: r.rmCode,
        description: r.description,
        qty: Number(r.netPurchaseOrderQty.toFixed(3)),
        uom: r.uom,
        unitRate: rate,
        lineTotal: Number((r.netPurchaseOrderQty * rate).toFixed(2)),
      };
    });

    await createPurchaseOrder({
      supplierId: defaultSup.id,
      supplierName: defaultSup.name,
      warehouseId: defaultWh.id,
      items: lines,
    });
  };

  const bomCellValue = (row: ComputedBomRow, key: string): string | number => {
    switch (key) {
      case 'srNo':
        return row.srNo;
      case 'rmCode':
        return row.rmCode;
      case 'description':
        return row.description;
      case 'functionalCategory':
        return row.functionalCategory;
      case 'qtyPerStandardBatch':
        return row.qtyPerStandardBatch.toFixed(3);
      case 'qtyPerTabMg':
        return row.qtyPerTabMg.toFixed(3);
      case 'qtyPer1000TabsG':
        return row.qtyPer1000TabsG.toFixed(3);
      case 'actualBatchQty':
        return row.actualBatchQty.toFixed(3);
      case 'uom':
        return row.uom;
      case 'grossOrderQty':
        return row.grossOrderQty.toFixed(3);
      case 'releasedStockInHand':
        return row.releasedStockInHand.toFixed(3);
      case 'quarantineOnOrderStock':
        return row.quarantineOnOrderStock.toFixed(3);
      case 'shortOrExcess':
        return row.shortOrExcess > 0
          ? `+${row.shortOrExcess.toFixed(3)}`
          : `(${Math.abs(row.shortOrExcess).toFixed(3)})`;
      case 'netPurchaseOrderQty':
        return row.netPurchaseOrderQty.toFixed(3);
      default:
        return '—';
    }
  };

  const isMfrNumericCol = (key: string) =>
    [
      'qtyPerStandardBatch',
      'qtyPerTabMg',
      'qtyPer1000TabsG',
      'actualBatchQty',
      'grossOrderQty',
      'releasedStockInHand',
      'quarantineOnOrderStock',
      'shortOrExcess',
      'netPurchaseOrderQty',
    ].includes(key);

  const handleExportExcel = () => {
    if (!formulaWithDraft || !mrp) return;
    exportMfrExcel(formulaWithDraft, mrp.computedSlots, mrp.computedRows, {
      workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
      headerConfig,
      activeStaffUser,
      orgProfile,
      organizationId,
    });
  };

  const handleCreateFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    await createFormula({
      productCode: newProductCode.trim() || 'PROD-NEW',
      productName: newProductName.trim() || 'New Formulation',
      standardBatchSize: 1000000,
      targetBatchSize: newBatchSize || 1000000,
      excessMarginPct: 5,
      apiSlots: ZERODOL_P_API_SLOTS,
      bomItems: ZERODOL_P_BOM_ITEMS.slice(0, 14),
    });
    setShowNewFormula(false);
  };

  if (!formulaWithDraft || !mrp) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <FlaskConical className="w-10 h-10 mx-auto text-slate-400" />
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No Master Formula Records Found
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Load the attached Zerodol P &amp; HCQS 200 MFR/BOM sheets or create a new formula.
          </p>
        </div>
        {permissions.canEditMfr && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadAttachedInventoryAndMfrs()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              Load Attached MFRs (Zerodol P + HCQS 200)
            </button>
            <button
              type="button"
              onClick={() => setShowNewFormula(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Create MFR Formula
            </button>
          </div>
        )}
      </div>
    );
  }

  const partARows = mrp.computedRows.filter((r) => r.part === 'A');
  const partBRows = mrp.computedRows.filter((r) => r.part === 'B');
  const partAStdTabTotal = partARows.filter((r) => r.isSolid).reduce((s, r) => s + r.qtyPerTabMg, 0);
  const partBStdTabTotal = partBRows.filter((r) => r.isSolid).reduce((s, r) => s + r.qtyPerTabMg, 0);
  const grandStdTabTotal = partAStdTabTotal + partBStdTabTotal;

  const subtotalColValue = (
    part: 'A' | 'B' | 'GRAND',
    key: string
  ): string | null => {
    const totals =
      part === 'A'
        ? mrp.partASolidsTotal
        : part === 'B'
          ? mrp.partBSolidsTotal
          : mrp.grandSolidsTotal;
    const tabTot =
      part === 'A'
        ? partAStdTabTotal
        : part === 'B'
          ? partBStdTabTotal
          : grandStdTabTotal;

    switch (key) {
      case 'qtyPerStandardBatch':
        return totals.stdQty.toFixed(3);
      case 'qtyPerTabMg':
      case 'qtyPer1000TabsG':
        return tabTot.toFixed(3);
      case 'actualBatchQty':
        return totals.actualBatch.toFixed(3);
      case 'uom':
        return 'KG';
      case 'grossOrderQty':
        return totals.grossOrder.toFixed(3);
      case 'releasedStockInHand':
        return totals.released.toFixed(3);
      case 'quarantineOnOrderStock':
        return totals.quarantineOnOrder.toFixed(3);
      case 'shortOrExcess':
        return totals.shortExcess > 0
          ? `+${totals.shortExcess.toFixed(3)}`
          : `(${Math.abs(totals.shortExcess).toFixed(3)})`;
      case 'netPurchaseOrderQty':
        return totals.netPo.toFixed(3);
      default:
        return null;
    }
  };

  const leadingTextColsCount = activeMfrCols.filter((c) =>
    ['srNo', 'rmCode', 'description', 'functionalCategory'].includes(c.key)
  ).length;
  const trailingCols = activeMfrCols.filter(
    (c) => !['srNo', 'rmCode', 'description', 'functionalCategory'].includes(c.key)
  );

  return (
    <div className="space-y-6">
      {(!hasAttachedMfrs || !hasRegisterSheet) && permissions.canEditMfr && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sync Attached MFR/BOM Records &amp; 41-Lot RM Stock
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Load MFR-ZERODOL-P-00 (105 Lac tabs, 22 BOM lines) and MFR-HCQS-200-00 (90 Lac tabs, 14 BOM lines) linked to the 41-lot RM inventory register.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAttachedInventoryAndMfrs()}
            className="inline-flex items-center gap-2 h-10 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            Sync Attached MFRs (Zerodol P + HCQS 200)
          </button>
        </div>
      )}

      {/* Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {orgProfile.terms.bomHeading}
              </label>
              <select
                value={formulaWithDraft.id}
                onChange={(e) => setSelectedFormulaId(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {formulas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.productCode} — {f.productName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Target Size ({orgProfile.terms.batchUnitLabel})
              </label>
              <input
                type="number"
                min={1000}
                step={50000}
                disabled={!canModifyFormula}
                value={draftBatchSize}
                onChange={(e) => setDraftBatchSize(e.target.value)}
                onBlur={() => void commitBatchOrMarginOnBlur('targetBatchSize')}
                className="w-full h-10 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Order Excess Margin (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                disabled={!canModifyFormula}
                value={draftMarginPct}
                onChange={(e) => setDraftMarginPct(e.target.value)}
                onBlur={() => void commitBatchOrMarginOnBlur('excessMarginPct')}
                className="w-full h-10 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {permissions.canModifyHeaders && onOpenModifyHeaders && (
              <button
                type="button"
                onClick={onOpenModifyHeaders}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Modify Headers
              </button>
            )}
            {canModifyFormula && (
              <button
                type="button"
                onClick={openRectifyMfrModal}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Rectify MFR / BOM
              </button>
            )}
            {permissions.canEditMfr && (
              <button
                type="button"
                onClick={() => setShowNewFormula(true)}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Formula
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportMfrReportPdf(
                  formulaWithDraft,
                  mrp.computedRows,
                  headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                  mrp.computedSlots,
                  {
                    workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                    headerConfig,
                    activeStaffUser,
                    orgProfile,
                    organizationId,
                  }
                )
              }
              className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </button>
            {permissions.canCreatePo && (
              <button
                type="button"
                onClick={() => void handleGenerateShortagePos()}
                className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Generate POs for Shortages
              </button>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
            {formulaWithDraft.productCode}
          </span>
          <span>·</span>
          <span>
            {organizationId} ({orgProfile.shortLabel})
          </span>
          <span>·</span>
          <span>Effective Date: 17-Dec-2026</span>
          <span>·</span>
          <span>{orgProfile.terms.locationLabel}: {orgProfile.defaultStoreLabel}</span>
          <span>·</span>
          <span className="tabular-data">
            Std Base: {formulaWithDraft.standardBatchSize.toLocaleString()} {orgProfile.terms.batchUnitLabel}
          </span>
          <span>·</span>
          <span className="tabular-data">
            Target Batch: {formulaWithDraft.targetBatchSize.toLocaleString()} {orgProfile.terms.batchUnitLabel}
          </span>
        </div>
      </div>

      {/* API Potency & LOD + Compensating Diluent Calculator */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              API Potency &amp; LOD + Compensating Diluent Calculator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Edit COA Assay % (Dried Basis) and COA LOD % (Moisture) — changes commit on blur with Audit Trail logging.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Scale Factor:{' '}
            {(formulaWithDraft.targetBatchSize / formulaWithDraft.standardBatchSize).toFixed(2)}x
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3 font-medium">Slot</th>
                <th className="py-2.5 px-3 font-medium">API Code</th>
                <th className="py-2.5 px-3 font-medium">API Material Name</th>
                <th className="py-2.5 px-3 font-medium text-right">COA Assay %</th>
                <th className="py-2.5 px-3 font-medium text-right">COA LOD %</th>
                <th className="py-2.5 px-3 font-medium text-right">As-Is Potency %</th>
                <th className="py-2.5 px-3 font-medium text-right">Actual API (KG)</th>
                <th className="py-2.5 px-3 font-medium">Diluent Code</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Diluent Adj.</th>
                <th className="py-2.5 px-3 font-medium text-right">Adjusted Diluent (KG)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {mrp.computedSlots.map((slot, idx) => (
                <tr key={slot.slot} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {slot.slot}
                  </td>
                  <td className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {slot.apiRmCode}
                  </td>
                  <td className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-[220px] truncate">
                    {slot.apiName}
                  </td>
                  <td className="py-1.5 px-3 text-right">
                    <input
                      type="number"
                      step="0.1"
                      min="50"
                      max="110"
                      disabled={!canModifyFormula}
                      value={draftSlots[idx]?.coaAssayPct ?? slot.coaAssayPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraftSlots((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, coaAssayPct: val } : s))
                        );
                      }}
                      onBlur={() => void commitSlotOnBlur(idx, 'coaAssayPct')}
                      className="w-20 h-7 px-2 text-right tabular-data rounded border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30 text-slate-900 dark:text-amber-100 disabled:opacity-60"
                    />
                  </td>
                  <td className="py-1.5 px-3 text-right">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="25"
                      disabled={!canModifyFormula}
                      value={draftSlots[idx]?.coaLodPct ?? slot.coaLodPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraftSlots((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, coaLodPct: val } : s))
                        );
                      }}
                      onBlur={() => void commitSlotOnBlur(idx, 'coaLodPct')}
                      className="w-20 h-7 px-2 text-right tabular-data rounded border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30 text-slate-900 dark:text-amber-100 disabled:opacity-60"
                    />
                  </td>
                  <td className="py-2 px-3 text-right tabular-data text-slate-900 dark:text-slate-100">
                    {slot.effectivePotencyPct.toFixed(2)}%
                  </td>
                  <td className="py-2 px-3 text-right tabular-data font-semibold text-slate-900 dark:text-slate-100">
                    {slot.actualApiQtyToDispense.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {slot.linkedDiluentCode}
                  </td>
                  <td
                    className={`py-2 px-3 text-right tabular-data ${
                      slot.netDiluentAdj < 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {slot.netDiluentAdj >= 0
                      ? `+${slot.netDiluentAdj.toFixed(3)}`
                      : slot.netDiluentAdj.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-data font-semibold text-emerald-700 dark:text-emerald-400">
                    {slot.adjustedDiluentQtyToDispense.toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Main BOM & MRP Breakdown Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {orgProfile.terms.bomHeading} — Requirement Breakdown
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {mrp.computedRows.length} Formula Lines · {activeMfrCols.length} Allowed Columns
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {activeMfrCols.map((col) => (
                  <th
                    key={col.key}
                    className={`py-2.5 px-3 font-medium ${
                      isMfrNumericCol(col.key) ? 'text-right' : ''
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr className="bg-slate-100/80 dark:bg-slate-800/60">
                <td
                  colSpan={activeMfrCols.length}
                  className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200"
                >
                  Part A: Core Tablet (Dry Mixing, Granulation &amp; Lubrication)
                </td>
              </tr>
              {partARows.map((row) => (
                <tr
                  key={row.srNo}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 whitespace-nowrap"
                >
                  {activeMfrCols.map((col) => {
                    const val = bomCellValue(row, col.key);
                    if (col.key === 'rmCode') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'description') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-[250px] truncate"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'releasedStockInHand') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 text-right tabular-data text-emerald-700 dark:text-emerald-400"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'quarantineOnOrderStock') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 text-right tabular-data text-amber-600 dark:text-amber-400"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'shortOrExcess') {
                      return (
                        <td
                          key={col.key}
                          className={`py-2 px-3 text-right tabular-data font-medium ${
                            row.shortOrExcess > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'netPurchaseOrderQty') {
                      return (
                        <td
                          key={col.key}
                          className={`py-2 px-3 text-right tabular-data font-semibold ${
                            row.netPurchaseOrderQty > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-400 dark:text-slate-600'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    }
                    return (
                      <td
                        key={col.key}
                        className={`py-2 px-3 ${
                          isMfrNumericCol(col.key)
                            ? 'text-right tabular-data text-slate-700 dark:text-slate-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {val}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="bg-slate-50 dark:bg-slate-950/60 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {leadingTextColsCount > 0 && (
                  <td colSpan={leadingTextColsCount} className="py-2.5 px-3 text-right">
                    Subtotal — Part A (Core Solids Only)
                  </td>
                )}
                {trailingCols.map((col) => (
                  <td
                    key={col.key}
                    className={`py-2.5 px-3 ${
                      col.key === 'uom' ? '' : 'text-right tabular-data'
                    } ${
                      col.key === 'netPurchaseOrderQty' ? 'text-red-600 dark:text-red-400' : ''
                    }`}
                  >
                    {subtotalColValue('A', col.key) ?? '—'}
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-100/80 dark:bg-slate-800/60">
                <td
                  colSpan={activeMfrCols.length}
                  className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200"
                >
                  Part B: Film Coating
                </td>
              </tr>
              {partBRows.map((row) => (
                <tr
                  key={row.srNo}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 whitespace-nowrap"
                >
                  {activeMfrCols.map((col) => {
                    const val = bomCellValue(row, col.key);
                    if (col.key === 'rmCode') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'description') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-[250px] truncate"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'releasedStockInHand') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 text-right tabular-data text-emerald-700 dark:text-emerald-400"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'quarantineOnOrderStock') {
                      return (
                        <td
                          key={col.key}
                          className="py-2 px-3 text-right tabular-data text-amber-600 dark:text-amber-400"
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'shortOrExcess') {
                      return (
                        <td
                          key={col.key}
                          className={`py-2 px-3 text-right tabular-data font-medium ${
                            row.shortOrExcess > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    }
                    if (col.key === 'netPurchaseOrderQty') {
                      return (
                        <td
                          key={col.key}
                          className={`py-2 px-3 text-right tabular-data font-semibold ${
                            row.netPurchaseOrderQty > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-400 dark:text-slate-600'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    }
                    return (
                      <td
                        key={col.key}
                        className={`py-2 px-3 ${
                          isMfrNumericCol(col.key)
                            ? 'text-right tabular-data text-slate-700 dark:text-slate-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {val}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="bg-slate-50 dark:bg-slate-950/60 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {leadingTextColsCount > 0 && (
                  <td colSpan={leadingTextColsCount} className="py-2.5 px-3 text-right">
                    Subtotal — Part B (Film Coating Solids Only)
                  </td>
                )}
                {trailingCols.map((col) => (
                  <td
                    key={col.key}
                    className={`py-2.5 px-3 ${
                      col.key === 'uom' ? '' : 'text-right tabular-data'
                    } ${
                      col.key === 'netPurchaseOrderQty' ? 'text-red-600 dark:text-red-400' : ''
                    }`}
                  >
                    {subtotalColValue('B', col.key) ?? '—'}
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-900 text-white dark:bg-slate-800 font-semibold whitespace-nowrap">
                {leadingTextColsCount > 0 && (
                  <td colSpan={leadingTextColsCount} className="py-3 px-3 text-right">
                    Grand Total — Solid Materials (Part A + Part B Solids)
                  </td>
                )}
                {trailingCols.map((col) => (
                  <td
                    key={col.key}
                    className={`py-3 px-3 ${
                      col.key === 'uom' ? '' : 'text-right tabular-data'
                    } ${col.key === 'netPurchaseOrderQty' ? 'text-amber-300' : ''}`}
                  >
                    {subtotalColValue('GRAND', col.key) ?? '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Audited Rectify MFR / BOM Modal */}
      {showRectifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveRectifyMfr(e)}
            className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Audited MFR / BOM Rectification — {formulaWithDraft.productCode}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rectify standard BOM quantities (per 10 Lac tabs), approved sources, or batch parameters with mandatory Audit Trail justification.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-xs text-slate-500 mb-1">Product Name</label>
                <input
                  required
                  value={rectifyProductName}
                  onChange={(e) => setRectifyProductName(e.target.value)}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Target Batch Size</label>
                <input
                  type="number"
                  min={1000}
                  value={rectifyTargetBatch}
                  onChange={(e) => setRectifyTargetBatch(Number(e.target.value))}
                  className="w-full h-9 px-3 text-xs tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Excess Margin (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={rectifyExcessPct}
                  onChange={(e) => setRectifyExcessPct(Number(e.target.value))}
                  className="w-full h-9 px-3 text-xs tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 sticky top-0">
                    <th className="py-2 px-3 font-medium">RM Code</th>
                    <th className="py-2 px-3 font-medium">Material Description</th>
                    <th className="py-2 px-3 font-medium">Approved Source</th>
                    <th className="py-2 px-3 font-medium text-right">Qty / 10 Lac ({'UOM'})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rectifyBomLines.map((line, idx) => (
                    <tr key={`${line.srNo}_${line.rmCode}`}>
                      <td className="py-1.5 px-3 font-mono font-medium">{line.rmCode}</td>
                      <td className="py-1.5 px-3 max-w-[220px] truncate">{line.description}</td>
                      <td className="py-1.5 px-3">
                        <input
                          value={line.approvedSource}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRectifyBomLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, approvedSource: val } : l))
                            );
                          }}
                          className="w-full h-7 px-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.001"
                          value={line.qtyPerStandardBatch}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setRectifyBomLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, qtyPerStandardBatch: val } : l
                              )
                            );
                          }}
                          className="w-24 h-7 px-2 text-right tabular-data rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {rectifyBomDiffs.length > 0 && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1 max-h-24 overflow-y-auto">
                <div className="font-medium text-slate-700 dark:text-slate-300">
                  Audit Diff Preview ({rectifyBomDiffs.length} change(s))
                </div>
                {rectifyBomDiffs.map((d) => (
                  <div key={d.field} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-slate-500">{d.field}:</span>
                    <span className="text-red-600 dark:text-red-400 line-through">{d.before}</span>
                    <span>→</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {d.after}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Mandatory Audit Justification / Reason
              </label>
              <input
                required
                value={rectifyReason}
                onChange={(e) => setRectifyReason(e.target.value)}
                placeholder="e.g., Adjusted disintegrant qty per Change Control CC-2026-19"
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRectifyModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rectifyBomDiffs.length === 0 || !rectifyReason.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 disabled:opacity-40"
              >
                Commit MFR Rectification
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create New MFR Modal */}
      {showNewFormula && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleCreateFormula(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Create Master Formula Record
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Product Code
              </label>
              <input
                required
                value={newProductCode}
                onChange={(e) => setNewProductCode(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Product Name
              </label>
              <input
                required
                value={newProductName}
                onChange={(e) => setNewProductName(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Initial Batch Size (Tabs / Units)
              </label>
              <input
                type="number"
                min={1000}
                required
                value={newBatchSize}
                onChange={(e) => setNewBatchSize(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewFormula(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                Create Formula
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
