import React, { useMemo, useState } from 'react';
import { Layers, Plus, Scale, Trash2, CheckCircle2, AlertTriangle, Lock } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { calculateAdjustedDispensingQty } from '../../utils/erpGovernance';
import {
  WeighingBalanceCaptureBox,
  type VerifiedBalanceCapturePayload,
} from './WeighingBalanceCaptureBox';
import type { BomFormula, WarehouseStockBatch } from '../../types/erp';

interface SplitAllocationRow {
  rowKey: string;
  materialCode: string;
  materialName: string;
  materialType: 'RM' | 'PM';
  uom: string;
  isApi: boolean;
  standardQty: number;
  targetQty: number;
  potencyPct: number;
  lodPct: number;
  batchId: string;
  draftQty: number;
  balanceCapture: VerifiedBalanceCapturePayload | null;
  balanceValid: boolean;
}

function round4(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10000) / 10000;
}

function sortBatchesFefoFifo(batches: WarehouseStockBatch[]): WarehouseStockBatch[] {
  return [...batches].sort((a, b) => {
    const expCmp = (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31');
    if (expCmp !== 0) return expCmp;
    return (a.receivedDate || '9999-12-31').localeCompare(b.receivedDate || '9999-12-31');
  });
}

function formatLocationId(b: WarehouseStockBatch): string {
  return `${b.rackZone} / ${b.binLocation}`;
}

export const BomDispensingPanel: React.FC = () => {
  const {
    activeUser,
    activeOrganisation,
    industryProfile,
    isSuperSuperAdmin,
    boms,
    productionOrders,
    stockBatches,
    postBomDispensing,
    can,
  } = useErp();

  const canEdit = can('wm', 'edit');
  const isSuperAdminOverride = Boolean(
    isSuperSuperAdmin ||
      (activeUser &&
        activeUser.status === 'ACTIVE' &&
        !activeUser.isGuest &&
        (activeUser.isSuperDeveloper ||
          activeUser.isSuperAdmin ||
          activeUser.roleTemplate === 'SUPER_ADMIN'))
  );

  const requireWeighingBalance = Boolean(
    activeOrganisation?.schemaConfig?.featureFlags?.requireWeighingBalance ??
      industryProfile.requireWeighingBalance
  );

  const [selectedProdOrderId, setSelectedProdOrderId] = useState<string>('');
  const [selectedBomId, setSelectedBomId] = useState<string>('');
  const [customOrderNo, setCustomOrderNo] = useState<string>('');
  const [rows, setRows] = useState<SplitAllocationRow[]>([]);
  const [activeWeighRowKey, setActiveWeighRowKey] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const activeBom: BomFormula | null = useMemo(
    () => boms.find((b) => b.id === selectedBomId) ?? null,
    [boms, selectedBomId]
  );

  const activeProdOrder = useMemo(
    () => productionOrders.find((p) => p.id === selectedProdOrderId) ?? null,
    [productionOrders, selectedProdOrderId]
  );

  const effectiveProdOrderNo = activeProdOrder?.orderNumber || customOrderNo.trim();

  // Group eligible batches by materialCode sorted FEFO / FIFO
  const eligibleBatchesByMat = useMemo(() => {
    const map = new Map<string, WarehouseStockBatch[]>();
    for (const b of stockBatches) {
      if (b.materialType === 'FG') continue;
      if (!isSuperAdminOverride && (b.qcStatus !== 'UNRESTRICTED_USE' || b.qty <= 0)) continue;
      const list = map.get(b.materialCode) ?? [];
      list.push(b);
      map.set(b.materialCode, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(k, sortBatchesFefoFifo(list));
    }
    return map;
  }, [stockBatches, isSuperAdminOverride]);

  // Compute draft reserved quantities per batchId across all rows (does NOT mutate stockBatches)
  const draftReservedByBatch = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of rows) {
      if (!r.batchId) continue;
      const qty =
        requireWeighingBalance && r.balanceCapture ? r.balanceCapture.netWeight : r.draftQty;
      totals.set(r.batchId, round4((totals.get(r.batchId) ?? 0) + (qty > 0 ? qty : 0)));
    }
    return totals;
  }, [rows, requireWeighingBalance]);

  const buildRowsForBom = (bom: BomFormula, scaleFactor: number): SplitAllocationRow[] => {
    const result: SplitAllocationRow[] = [];
    bom.components.forEach((comp, idx) => {
      const candidates = eligibleBatchesByMat.get(comp.materialCode) ?? [];
      const firstBatch = candidates[0] ?? null;
      const overageFactor = 1 + (comp.overagePct || 0) / 100;
      const stdQty = round4(comp.qtyPerBatch * scaleFactor * overageFactor);
      const isApi = Boolean(comp.isApi || comp.potencyLodRequired);
      const potencyPct = firstBatch?.potencyPct ?? comp.defaultPotencyPct ?? 100;
      const lodPct = firstBatch?.lodPct ?? comp.defaultLodPct ?? 0;
      const targetQty = isApi
        ? round4(calculateAdjustedDispensingQty(stdQty, potencyPct, lodPct))
        : stdQty;

      if (candidates.length === 0) {
        result.push({
          rowKey: `${bom.id}-${comp.materialCode}-${idx}-0`,
          materialCode: comp.materialCode,
          materialName: comp.materialName,
          materialType: comp.materialType,
          uom: comp.uom,
          isApi,
          standardQty: stdQty,
          targetQty,
          potencyPct,
          lodPct,
          batchId: '',
          draftQty: targetQty,
          balanceCapture: null,
          balanceValid: false,
        });
        return;
      }

      // Auto-allocate in FEFO/FIFO order across locations/batches when needed
      let remaining = targetQty;
      let splitIdx = 0;
      for (const b of candidates) {
        if (remaining <= 0) break;
        const alloc = round4(Math.min(remaining, Math.max(0, b.qty)));
        if (alloc <= 0 && splitIdx > 0) continue;
        result.push({
          rowKey: `${bom.id}-${comp.materialCode}-${idx}-${splitIdx}`,
          materialCode: comp.materialCode,
          materialName: comp.materialName,
          materialType: comp.materialType,
          uom: comp.uom,
          isApi,
          standardQty: stdQty,
          targetQty,
          potencyPct: b.potencyPct ?? potencyPct,
          lodPct: b.lodPct ?? lodPct,
          batchId: b.id,
          draftQty: alloc > 0 ? alloc : remaining,
          balanceCapture: null,
          balanceValid: false,
        });
        remaining = round4(remaining - alloc);
        splitIdx += 1;
      }

      if (result.filter((r) => r.materialCode === comp.materialCode).length === 0) {
        result.push({
          rowKey: `${bom.id}-${comp.materialCode}-${idx}-0`,
          materialCode: comp.materialCode,
          materialName: comp.materialName,
          materialType: comp.materialType,
          uom: comp.uom,
          isApi,
          standardQty: stdQty,
          targetQty,
          potencyPct,
          lodPct,
          batchId: firstBatch?.id ?? '',
          draftQty: targetQty,
          balanceCapture: null,
          balanceValid: false,
        });
      }
    });
    return result;
  };

  const handleLoadSelection = (bomId: string, prodOrderId: string) => {
    setSelectedBomId(bomId);
    setSelectedProdOrderId(prodOrderId);
    setActiveWeighRowKey(null);
    const bom = boms.find((b) => b.id === bomId);
    if (!bom) {
      setRows([]);
      return;
    }
    const po = productionOrders.find((p) => p.id === prodOrderId);
    const scale =
      po && bom.batchSize > 0 && po.plannedQty > 0 ? po.plannedQty / bom.batchSize : 1;
    setRows(buildRowsForBom(bom, scale));
  };

  const handleAddSplit = (source: SplitAllocationRow) => {
    const candidates = eligibleBatchesByMat.get(source.materialCode) ?? [];
    const usedIds = new Set(rows.filter((r) => r.materialCode === source.materialCode).map((r) => r.batchId));
    const nextBatch = candidates.find((b) => !usedIds.has(b.id)) ?? candidates[0];
    const newRow: SplitAllocationRow = {
      ...source,
      rowKey: `${source.materialCode}-split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      batchId: nextBatch?.id ?? '',
      draftQty: 0,
      balanceCapture: null,
      balanceValid: false,
    };
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.rowKey === source.rowKey);
      if (idx === -1) return [...prev, newRow];
      const next = [...prev];
      next.splice(idx + 1, 0, newRow);
      return next;
    });
  };

  const handleRemoveSplit = (rowKey: string) => {
    setRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
    if (activeWeighRowKey === rowKey) setActiveWeighRowKey(null);
  };

  const rowIssues = useMemo(() => {
    return rows.map((r) => {
      const batch = stockBatches.find((b) => b.id === r.batchId);
      const qty =
        requireWeighingBalance && r.balanceCapture ? r.balanceCapture.netWeight : r.draftQty;
      const totalForBatch = r.batchId ? draftReservedByBatch.get(r.batchId) ?? 0 : 0;
      const insufficient = Boolean(batch && totalForBatch > batch.qty);
      const missingBatch = !r.batchId || !batch;
      const missingWeight = requireWeighingBalance
        ? !r.balanceCapture || !r.balanceValid
        : qty <= 0;
      const blockedByStock = insufficient && !isSuperAdminOverride;
      return {
        rowKey: r.rowKey,
        qty,
        batch,
        totalForBatch,
        insufficient,
        missingBatch,
        missingWeight,
        blockedByStock,
        ready: !missingBatch && !missingWeight && !blockedByStock,
      };
    });
  }, [rows, stockBatches, draftReservedByBatch, requireWeighingBalance, isSuperAdminOverride]);

  const allReady = rows.length > 0 && Boolean(effectiveProdOrderNo) && rowIssues.every((i) => i.ready);
  const readyCount = rowIssues.filter((i) => i.ready).length;

  const handlePost = async () => {
    if (!allReady || !canEdit || posting) return;
    setPosting(true);
    try {
      const payloadLines = rows.map((r) => {
        if (requireWeighingBalance && r.balanceCapture) {
          return {
            batchId: r.batchId,
            materialCode: r.materialCode,
            materialName: r.materialName,
            materialType: r.materialType,
            targetQty: r.targetQty,
            grossWeight: r.balanceCapture.grossWeight,
            tareWeight: r.balanceCapture.tareWeight,
            netWeight: r.balanceCapture.netWeight,
            balanceId: r.balanceCapture.balanceId,
            rawBalanceReading: r.balanceCapture.rawBalanceReading,
            rawBalanceUnit: r.balanceCapture.rawBalanceUnit,
            toleranceValue: r.balanceCapture.toleranceValue,
            captureMode: r.balanceCapture.captureMode,
            overrideConfirmed: r.balanceCapture.overrideConfirmed,
            Overridden_By_User_ID: r.balanceCapture.Overridden_By_User_ID,
            Overridden_By_Role: r.balanceCapture.Overridden_By_Role,
          };
        }
        return {
          batchId: r.batchId,
          materialCode: r.materialCode,
          materialName: r.materialName,
          materialType: r.materialType,
          targetQty: r.targetQty,
          grossWeight: r.draftQty,
          tareWeight: 0,
          netWeight: r.draftQty,
          captureMode: 'MANUAL_NON_BALANCE' as const,
        };
      });

      const res = await postBomDispensing({
        productionOrderNo: effectiveProdOrderNo,
        bomId: activeBom?.id,
        productCode: activeBom?.productCode,
        lines: payloadLines,
      });
      if (res) {
        setRows([]);
        setActiveWeighRowKey(null);
      }
    } finally {
      setPosting(false);
    }
  };

  if (!canEdit) return null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#0A6ED1]" />
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              BOM-Driven Multi-Location Dispensing (Draft Reservation → Atomic Post)
            </h3>
            <p className="text-[11px] text-slate-500">
              FEFO/FIFO location splits · Potency/LOD adjusted for API lines · Deducts batch &amp; bin only on Confirm
            </p>
          </div>
        </div>
        {requireWeighingBalance && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
              isSuperAdminOverride
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isSuperAdminOverride ? (
              <>
                <Scale className="w-3 h-3" /> Balance + Admin Override
              </>
            ) : (
              <>
                <Lock className="w-3 h-3" /> Balance Hardware Locked
              </>
            )}
          </span>
        )}
      </div>

      {/* Selector Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Production Batch / Work Order
          </label>
          <select
            value={selectedProdOrderId}
            onChange={(e) => {
              const id = e.target.value;
              const po = productionOrders.find((p) => p.id === id);
              const matchedBom = po
                ? boms.find((b) => b.bomCode === po.bomCode || b.productCode === po.productCode)
                : undefined;
              handleLoadSelection(matchedBom?.id || selectedBomId, id);
            }}
            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
          >
            <option value="">— Select Production Order —</option>
            {productionOrders.map((po) => (
              <option key={po.id} value={po.id}>
                {po.orderNumber} · {po.productName} (Batch {po.batchNumber})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Product / BOM Formula
          </label>
          <select
            value={selectedBomId}
            onChange={(e) => handleLoadSelection(e.target.value, selectedProdOrderId)}
            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
          >
            <option value="">— Select Product BOM —</option>
            {boms.map((b) => (
              <option key={b.id} value={b.id}>
                {b.bomCode} — {b.productName} ({b.components.length} RM/PM)
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Manual Batch / Order Ref (Optional)
          </label>
          <input
            value={activeProdOrder ? activeProdOrder.orderNumber : customOrderNo}
            disabled={Boolean(activeProdOrder)}
            onChange={(e) => setCustomOrderNo(e.target.value)}
            placeholder="e.g. PRO-2026-009"
            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 disabled:opacity-60 font-mono"
          />
        </div>
      </div>

      {boms.length === 0 && (
        <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-[11px] text-slate-500">
          No BOM formulas found for this organisation yet. Create a BOM in Production Planning to enable BOM-driven multi-location dispensing.
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-3">
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2 px-2.5">Material &amp; Type</th>
                  <th className="py-2 px-2.5 text-right">Target Qty</th>
                  <th className="py-2 px-2.5">Batch / Location (FEFO/FIFO)</th>
                  <th className="py-2 px-2.5 text-right">Live Avail</th>
                  <th className="py-2 px-2.5 text-right">Draft Issue Qty</th>
                  <th className="py-2 px-2.5 text-right">Status / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r, idx) => {
                  const issue = rowIssues[idx];
                  const candidates = eligibleBatchesByMat.get(r.materialCode) ?? [];
                  const selectedBatch = issue?.batch;
                  const sameMatRows = rows.filter((x) => x.materialCode === r.materialCode);
                  const remainingAfterDraft = selectedBatch
                    ? round4(selectedBatch.qty - (draftReservedByBatch.get(selectedBatch.id) ?? 0))
                    : 0;
                  const isWeighOpen = activeWeighRowKey === r.rowKey;

                  return (
                    <React.Fragment key={r.rowKey}>
                      <tr className={issue?.insufficient ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''}>
                        <td className="py-2 px-2.5">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {r.materialName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {r.materialCode} · {r.materialType}
                            {r.isApi ? ` · API (Pot ${r.potencyPct}% / LOD ${r.lodPct}%)` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-data">
                          <div className="font-semibold">
                            {r.targetQty} {r.uom}
                          </div>
                          {r.isApi && r.targetQty !== r.standardQty && (
                            <div className="text-[10px] text-slate-500">Std {r.standardQty}</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5">
                          <select
                            value={r.batchId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const nextBatch = candidates.find((c) => c.id === nextId);
                              setRows((prev) =>
                                prev.map((row) =>
                                  row.rowKey === r.rowKey
                                    ? {
                                        ...row,
                                        batchId: nextId,
                                        potencyPct: nextBatch?.potencyPct ?? row.potencyPct,
                                        lodPct: nextBatch?.lodPct ?? row.lodPct,
                                        targetQty: row.isApi
                                          ? round4(
                                              calculateAdjustedDispensingQty(
                                                row.standardQty,
                                                nextBatch?.potencyPct ?? row.potencyPct,
                                                nextBatch?.lodPct ?? row.lodPct
                                              )
                                            )
                                          : row.standardQty,
                                        balanceCapture: null,
                                        balanceValid: false,
                                      }
                                    : row
                                )
                              );
                            }}
                            className="w-full max-w-[260px] px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]"
                          >
                            <option value="">— Select Batch / Bin —</option>
                            {candidates.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.batchNumber} @ {formatLocationId(b)} ({b.qty} {b.uom} · Exp {b.expiryDate})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-data">
                          {selectedBatch ? (
                            <>
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {selectedBatch.qty} {selectedBatch.uom}
                              </div>
                              <div
                                className={`text-[10px] ${
                                  remainingAfterDraft < 0
                                    ? 'text-rose-600 dark:text-rose-400 font-bold'
                                    : 'text-slate-500'
                                }`}
                              >
                                After draft: {remainingAfterDraft}
                              </div>
                            </>
                          ) : (
                            <span className="text-rose-600 text-[10px]">No stock</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-data">
                          {requireWeighingBalance ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <span
                                className={`px-2 py-1 rounded border text-[11px] font-bold ${
                                  r.balanceCapture && r.balanceValid
                                    ? r.balanceCapture.captureMode === 'MANUAL_SUPER_ADMIN_OVERRIDE'
                                      ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                                      : 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                                    : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500'
                                }`}
                              >
                                {r.balanceCapture
                                  ? `${r.balanceCapture.netWeight} ${r.uom}`
                                  : `Pending (${r.draftQty || r.targetQty})`}
                              </span>
                            </div>
                          ) : (
                            <input
                              type="number"
                              step="0.001"
                              min={0}
                              value={r.draftQty}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setRows((prev) =>
                                  prev.map((row) =>
                                    row.rowKey === r.rowKey ? { ...row, draftQty: val } : row
                                  )
                                );
                              }}
                              className="w-24 px-2 py-1 text-right border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {requireWeighingBalance && selectedBatch && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveWeighRowKey(isWeighOpen ? null : r.rowKey)
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded border whitespace-nowrap ${
                                  r.balanceValid
                                    ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300'
                                    : 'border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400'
                                }`}
                              >
                                <Scale className="w-3 h-3" />
                                {isWeighOpen ? 'Hide' : r.balanceValid ? 'Re-weigh' : 'Weigh'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAddSplit(r)}
                              title="Split across another location/batch"
                              className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[10px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <Plus className="w-3 h-3" /> Split
                            </button>
                            {sameMatRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSplit(r.rowKey)}
                                title="Remove split line"
                                className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isWeighOpen && selectedBatch && (
                        <tr>
                          <td colSpan={6} className="p-3 bg-slate-50/80 dark:bg-slate-950/50">
                            <WeighingBalanceCaptureBox
                              key={`${r.rowKey}-${selectedBatch.id}`}
                              materialUom={r.uom}
                              targetQty={r.targetQty}
                              maxAvailableQty={selectedBatch.qty}
                              onCaptureChange={(payload, valid) => {
                                setRows((prev) =>
                                  prev.map((row) =>
                                    row.rowKey === r.rowKey
                                      ? {
                                          ...row,
                                          balanceCapture: payload,
                                          balanceValid: valid,
                                        }
                                      : row
                                  )
                                );
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {allReady ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  All {rows.length} BOM line(s) ready (Draft hold active — stock deducts on Confirm)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {readyCount}/{rows.length} lines ready
                  {!effectiveProdOrderNo ? ' · Enter/select Production Order' : ''}
                  {rowIssues.some((i) => i.blockedByStock) ? ' · Insufficient batch stock' : ''}
                  {requireWeighingBalance && rowIssues.some((i) => i.missingWeight)
                    ? ' · Complete balance capture (or Admin override)'
                    : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setActiveWeighRowKey(null);
                }}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Clear Draft
              </button>
              <button
                type="button"
                disabled={!allReady || posting}
                onClick={handlePost}
                className="px-4 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {posting ? 'Posting...' : 'Post / Confirm Dispensing'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
