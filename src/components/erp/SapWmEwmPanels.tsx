import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Lock,
  Package,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Thermometer,
  Unlock,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type {
  BatchRecallRecord,
  ElectronicSignatureRecord,
  PartialDrumRecord,
  WmTaskType,
  WmWorkflowMode,
} from '../../types/erp';

// ---------------------------------------------------------------------------
// Tab 1: Hierarchy, Storage Types (902-999), Bins & Storage Units / Partial Drums
// ---------------------------------------------------------------------------
export const SapWmHierarchyBinsPanel: React.FC<{ search: string }> = ({ search }) => {
  const {
    can,
    stockBatches,
    wmStorageTypes,
    wmBins,
    storageUnits,
    partialDrumRecords,
    upsertWmBin,
    setWmBinBlock,
    createStorageUnit,
    splitOrReturnPartialDrum,
  } = useErp();

  const canAdd = can('wm', 'add');
  const canEdit = can('wm', 'edit');
  const q = search.trim().toLowerCase();

  const [showBinModal, setShowBinModal] = useState(false);
  const [binForm, setBinForm] = useState({
    storageTypeCode: 'RM1',
    sectionCode: 'API',
    binCode: '',
    maxWeightKg: 1500,
    minStockQty: 150,
    maxStockQty: 1000,
  });

  const [showSuModal, setShowSuModal] = useState(false);
  const [suForm, setSuForm] = useState({
    materialCode: stockBatches[0]?.materialCode || 'RM-101',
    batchNumber: stockBatches[0]?.batchNumber || '',
    binCode: wmBins[0]?.binCode || 'APP-A1-01',
    containerType: 'DRUM' as const,
    netWeightKg: 50,
    tareWeightKg: 4,
  });

  const [partialTarget, setPartialTarget] = useState<string | null>(null);
  const [partialForm, setPartialForm] = useState({
    issuedQty: 10,
    returnBinCode: 'APP-A1-01',
    resealed: true,
    containerCondition: 'GOOD' as PartialDrumRecord['containerCondition'],
  });

  const filteredBins = wmBins.filter(
    (b) => !q || b.binCode.toLowerCase().includes(q) || b.storageTypeCode.toLowerCase().includes(q)
  );
  const filteredSus = storageUnits.filter(
    (s) =>
      !q ||
      s.lenum.toLowerCase().includes(q) ||
      s.batchNumber.toLowerCase().includes(q) ||
      s.materialName.toLowerCase().includes(q) ||
      s.binCode.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      {/* Storage Types (902 - 999) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Pharmaceutical Storage Types — WH01 ({wmStorageTypes.length})
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Company → Plant → Storage Location → Warehouse (WH01) → Storage Type → Section → Bin → SU (LENUM) → Quant
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">Code</th>
                <th className="py-2 px-3">Zone / Description</th>
                <th className="py-2 px-3">GMP Class</th>
                <th className="py-2 px-3">Temp (°C)</th>
                <th className="py-2 px-3">RH (%)</th>
                <th className="py-2 px-3">Putaway Strategy</th>
                <th className="py-2 px-3">Allowed QC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {wmStorageTypes.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{st.code}</td>
                  <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{st.name}</td>
                  <td className="py-2 px-3 font-mono text-[11px]">{st.gmpClass}</td>
                  <td className="py-2 px-3 tabular-data">{st.tempMinC}–{st.tempMaxC}°C</td>
                  <td className="py-2 px-3 tabular-data">{st.rhMinPct}–{st.rhMaxPct}%</td>
                  <td className="py-2 px-3 font-mono text-[11px]">{st.putawayStrategy.replace(/_/g, ' ')}</td>
                  <td className="py-2 px-3 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {st.allowedQcStatuses.join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Storage Bins (LAGP) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Storage Bins & Capacity (LAGP — {filteredBins.length})
          </h3>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowBinModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
            >
              <Plus className="w-3 h-3" />
              Add Bin
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">Bin Code</th>
                <th className="py-2 px-3">Type / Sec</th>
                <th className="py-2 px-3">Capacity Utilization</th>
                <th className="py-2 px-3 text-right">Min / Max Qty</th>
                <th className="py-2 px-3">Locks</th>
                {canEdit && <th className="py-2 px-3 text-right">Block Controls</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredBins.map((b) => {
                const pct = b.maxWeightKg > 0 ? Math.min(100, Math.round((b.occupiedWeightKg / b.maxWeightKg) * 100)) : 0;
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">{b.binCode}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {b.storageTypeCode} / {b.sectionCode}
                    </td>
                    <td className="py-2 px-3 min-w-[180px]">
                      <div className="flex justify-between text-[10px] tabular-data mb-1">
                        <span>{b.occupiedWeightKg} / {b.maxWeightKg} kg</span>
                        <span className="font-bold">{pct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                        <div
                          className={`h-full ${pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right tabular-data text-[11px] text-slate-600 dark:text-slate-400">
                      {b.minStockQty ?? 0} / {b.maxStockQty ?? 0}
                    </td>
                    <td className="py-2 px-3 text-[11px] font-semibold">
                      {b.putawayBlocked || b.pickingBlocked || b.inventoryBlocked ? (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                          <Lock className="w-3 h-3" />
                          {[
                            b.putawayBlocked ? 'PUT' : '',
                            b.pickingBlocked ? 'PICK' : '',
                            b.inventoryBlocked ? 'PI' : '',
                          ]
                            .filter(Boolean)
                            .join('·')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Unlock className="w-3 h-3" />
                          Open
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="py-2 px-3 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void setWmBinBlock({ binId: b.id, putawayBlocked: !b.putawayBlocked })}
                          className="px-2 py-0.5 text-[10px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {b.putawayBlocked ? 'Unblock Put' : 'Block Put'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void setWmBinBlock({ binId: b.id, pickingBlocked: !b.pickingBlocked })}
                          className="px-2 py-0.5 text-[10px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {b.pickingBlocked ? 'Unblock Pick' : 'Block Pick'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Storage Units / Drums (LEIN) & Partial Drum Genealogy */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#0A6ED1]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Storage Units & Drums (LENUM — {filteredSus.length}) · Partial Returns ({partialDrumRecords.length})
            </h3>
          </div>
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                setSuForm((f) => ({
                  ...f,
                  batchNumber: stockBatches[0]?.batchNumber || f.batchNumber,
                  materialCode: stockBatches[0]?.materialCode || f.materialCode,
                }));
                setShowSuModal(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
            >
              <Plus className="w-3 h-3" />
              Register SU / Drum
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">LENUM Barcode</th>
                <th className="py-2 px-3">Material & Batch</th>
                <th className="py-2 px-3">Type / Bin</th>
                <th className="py-2 px-3 text-right">Net / Gross (kg)</th>
                <th className="py-2 px-3">QC / Status</th>
                {canAdd && <th className="py-2 px-3 text-right">Partial Drum</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSus.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">
                    {s.lenum}
                    {s.parentLenum && <div className="text-[10px] font-normal text-sky-600">Parent: {s.parentLenum}</div>}
                  </td>
                  <td className="py-2 px-3">
                    <div className="font-medium">{s.materialName}</div>
                    <div className="text-[10px] font-mono text-slate-500">{s.materialCode} · Batch {s.batchNumber}</div>
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px]">{s.containerType} · {s.binCode}</td>
                  <td className="py-2 px-3 text-right tabular-data">{s.netWeightKg} / {s.grossWeightKg}</td>
                  <td className="py-2 px-3 font-semibold text-[11px]">{s.qcStatus} · {s.status}</td>
                  {canAdd && (
                    <td className="py-2 px-3 text-right">
                      {s.status === 'ACTIVE' && s.netWeightKg > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPartialForm({
                              issuedQty: Math.max(1, Math.round(s.netWeightKg * 0.25 * 100) / 100),
                              returnBinCode: s.binCode,
                              resealed: true,
                              containerCondition: 'GOOD',
                            });
                            setPartialTarget(s.lenum);
                          }}
                          className="px-2 py-1 text-[10px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded"
                        >
                          Split / Return
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {filteredSus.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                    No Storage Units registered yet. Click &ldquo;Register SU / Drum&rdquo; to track pallet/drum barcodes and partial returns.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Bin Modal */}
      {showBinModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Add / Update Storage Bin</h3>
              <button type="button" onClick={() => setShowBinModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Storage Type</label>
              <select
                value={binForm.storageTypeCode}
                onChange={(e) => setBinForm({ ...binForm, storageTypeCode: e.target.value })}
                className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950"
              >
                {wmStorageTypes.map((st) => <option key={st.id} value={st.code}>{st.code} — {st.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Bin Code</label>
                <input value={binForm.binCode} onChange={(e) => setBinForm({ ...binForm, binCode: e.target.value })} placeholder="APP-C1-01" className="w-full px-2 py-1.5 border rounded font-mono bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Section</label>
                <input value={binForm.sectionCode} onChange={(e) => setBinForm({ ...binForm, sectionCode: e.target.value })} className="w-full px-2 py-1.5 border rounded font-mono bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max Weight (kg)</label>
                <input type="number" value={binForm.maxWeightKg} onChange={(e) => setBinForm({ ...binForm, maxWeightKg: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Min Stock Qty</label>
                <input type="number" value={binForm.minStockQty} onChange={(e) => setBinForm({ ...binForm, minStockQty: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBinModal(false)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!binForm.binCode.trim()) return;
                  await upsertWmBin(binForm);
                  setShowBinModal(false);
                }}
                className="px-3 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
              >
                Save Bin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register SU Modal */}
      {showSuModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Register Storage Unit (LENUM)</h3>
              <button type="button" onClick={() => setShowSuModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Batch</label>
              <select
                value={suForm.batchNumber}
                onChange={(e) => {
                  const b = stockBatches.find((x) => x.batchNumber === e.target.value);
                  setSuForm({ ...suForm, batchNumber: e.target.value, materialCode: b?.materialCode || suForm.materialCode });
                }}
                className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950"
              >
                {stockBatches.map((b) => <option key={b.id} value={b.batchNumber}>{b.batchNumber} — {b.materialName}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Bin</label>
                <select value={suForm.binCode} onChange={(e) => setSuForm({ ...suForm, binCode: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                  {wmBins.map((b) => <option key={b.id} value={b.binCode}>{b.binCode} ({b.storageTypeCode})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Net Wt (kg)</label>
                <input type="number" value={suForm.netWeightKg} onChange={(e) => setSuForm({ ...suForm, netWeightKg: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSuModal(false)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!suForm.batchNumber) return;
                  await createStorageUnit(suForm);
                  setShowSuModal(false);
                }}
                className="px-3 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
              >
                Register SU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Partial Drum Split/Return Modal */}
      {partialTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Partial Drum Return — {partialTarget}</h3>
              <button type="button" onClick={() => setPartialTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Issued Qty</label>
                <input type="number" value={partialForm.issuedQty} onChange={(e) => setPartialForm({ ...partialForm, issuedQty: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Return Bin</label>
                <select value={partialForm.returnBinCode} onChange={(e) => setPartialForm({ ...partialForm, returnBinCode: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                  {wmBins.map((b) => <option key={b.id} value={b.binCode}>{b.binCode}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Container Condition</label>
                <select
                  value={partialForm.containerCondition}
                  onChange={(e) => setPartialForm({ ...partialForm, containerCondition: e.target.value as PartialDrumRecord['containerCondition'] })}
                  className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950"
                >
                  <option value="GOOD">GOOD (Resealed)</option>
                  <option value="MINOR_DENT">MINOR DENT</option>
                  <option value="DAMAGED_HOLD">DAMAGED — PLACE ON HOLD</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPartialTarget(null)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await splitOrReturnPartialDrum({ parentLenum: partialTarget, ...partialForm });
                  setPartialTarget(null);
                }}
                className="px-3 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
              >
                Create Partial Drum & Return WT
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Tab 2: Unified Transfer Orders (TO) & EWM Warehouse Tasks (WT / WO)
// ---------------------------------------------------------------------------
export const SapWmTasksPanel: React.FC<{ search: string }> = ({ search }) => {
  const {
    can,
    stockBatches,
    wmBins,
    warehouseTasks,
    createWarehouseTask,
    confirmWarehouseTask,
    triggerWmReplenishmentTasks,
  } = useErp();

  const canAdd = can('wm', 'add');
  const canEdit = can('wm', 'edit');
  const q = search.trim().toLowerCase();

  const [showTaskModal, setShowTaskModal] = useState(false);
  const [form, setForm] = useState({
    docMode: 'WAREHOUSE_TASK' as WmWorkflowMode,
    taskType: 'PUTAWAY' as WmTaskType,
    batchNumber: stockBatches[0]?.batchNumber || '',
    qty: 50,
    destStorageType: 'RM1',
    destBinCode: '',
    priority: 'NORMAL' as const,
  });

  const filtered = warehouseTasks.filter(
    (t) =>
      !q ||
      t.taskNo.toLowerCase().includes(q) ||
      t.batchNumber.toLowerCase().includes(q) ||
      t.destBinCode.toLowerCase().includes(q) ||
      t.taskType.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Hybrid WM/EWM Task Engine — supports both traditional <strong>Transfer Orders (TO-)</strong> and modern <strong>Warehouse Tasks (WT- / WO-)</strong> with atomic stock &amp; capacity updates.
        </div>
        {canAdd && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void triggerWmReplenishmentTasks()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Auto-Replenish Low Bins
            </button>
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, batchNumber: stockBatches[0]?.batchNumber || f.batchNumber }));
                setShowTaskModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
            >
              <Plus className="w-3.5 h-3.5" />
              New TO / Warehouse Task
            </button>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="py-2.5 px-3">Task / TO No.</th>
              <th className="py-2.5 px-3">Mode / Type</th>
              <th className="py-2.5 px-3">Material & Batch</th>
              <th className="py-2.5 px-3">Route</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3">Status</th>
              {canEdit && <th className="py-2.5 px-3 text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">
                  {t.taskNo}
                  {t.warehouseOrderNo && <div className="text-[10px] font-normal text-slate-500">{t.warehouseOrderNo}</div>}
                </td>
                <td className="py-2.5 px-3">
                  <div className="font-semibold text-[11px]">{t.taskType.replace(/_/g, ' ')}</div>
                  <div className="text-[10px] font-mono text-slate-500">{t.docMode}</div>
                </td>
                <td className="py-2.5 px-3">
                  <div className="font-medium">{t.materialName}</div>
                  <div className="text-[10px] font-mono text-slate-500">{t.batchNumber}{t.lenum ? ` · ${t.lenum}` : ''}</div>
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                  {t.sourceBinCode} <ArrowRight className="inline w-3 h-3 text-slate-400" /> {t.destBinCode}
                </td>
                <td className="py-2.5 px-3 text-right tabular-data font-medium">{t.qty} {t.uom}</td>
                <td className="py-2.5 px-3">
                  <span className={`font-semibold ${t.status === 'CONFIRMED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {t.status}
                  </span>
                </td>
                {canEdit && (
                  <td className="py-2.5 px-3 text-right">
                    {t.status === 'OPEN' || t.status === 'IN_PROGRESS' ? (
                      <button
                        type="button"
                        onClick={() => void confirmWarehouseTask(t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Confirm
                      </button>
                    ) : (
                      <span className="text-[10px] text-slate-400">{t.confirmedBy || 'Done'}</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                  No Transfer Orders or Warehouse Tasks queued.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showTaskModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Create Transfer Order / Warehouse Task</h3>
              <button type="button" onClick={() => setShowTaskModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Workflow Mode</label>
                <select value={form.docMode} onChange={(e) => setForm({ ...form, docMode: e.target.value as WmWorkflowMode })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                  <option value="WAREHOUSE_TASK">EWM Warehouse Task (WT)</option>
                  <option value="TRANSFER_ORDER">WM Transfer Order (TO)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Task Type</label>
                <select value={form.taskType} onChange={(e) => setForm({ ...form, taskType: e.target.value as WmTaskType })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                  <option value="PUTAWAY">PUTAWAY</option>
                  <option value="BIN_TO_BIN">BIN_TO_BIN</option>
                  <option value="PICKING">PICKING (QC+Expiry Interlock)</option>
                  <option value="DISPENSING_STAGE">DISPENSING_STAGE</option>
                  <option value="REPLENISHMENT">REPLENISHMENT</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Stock Batch</label>
                <select value={form.batchNumber} onChange={(e) => setForm({ ...form, batchNumber: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                  {stockBatches.map((b) => (
                    <option key={b.id} value={b.batchNumber}>
                      {b.batchNumber} — {b.materialName} ({b.qty} {b.uom} · {b.qcStatus})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Quantity</label>
                <input type="number" value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Dest Bin (blank = Auto)</label>
                <select value={form.destBinCode} onChange={(e) => setForm({ ...form, destBinCode: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                  <option value="">Auto-suggest by strategy</option>
                  {wmBins.map((b) => <option key={b.id} value={b.binCode}>{b.binCode} ({b.storageTypeCode})</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTaskModal(false)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const res = await createWarehouseTask({
                    ...form,
                    destBinCode: form.destBinCode || undefined,
                  });
                  if (res) setShowTaskModal(false);
                }}
                className="px-3.5 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
              >
                Create Task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Tab 3: Dispensing Booths, Temp/RH, RF Handheld Mode & Server E-Signature
// ---------------------------------------------------------------------------
export const SapWmGmpRfPanel: React.FC = () => {
  const {
    dispensingBooths,
    wmStorageTypes,
    tempRhLogs,
    warehouseTasks,
    electronicSignatures,
    recordBoothLineClearance,
    logTempRhReading,
    confirmWarehouseTask,
    signGmpRecord,
  } = useErp();

  const [rfMode, setRfMode] = useState(false);
  const [lcBooth, setLcBooth] = useState<string | null>(null);
  const [lcForm, setLcForm] = useState({
    processOrderNo: 'PRO-2026-001',
    previousMaterialCleared: true,
    equipmentCleaned: true,
    envWithinLimits: true,
    balanceCalibrated: true,
    tempC: 21,
    rhPct: 45,
  });

  const [envForm, setEnvForm] = useState({
    storageTypeCode: 'RM1',
    tempC: 21.5,
    rhPct: 48,
    applyHoldOnExcursion: false,
  });

  const [showSignModal, setShowSignModal] = useState(false);
  const [signForm, setSignForm] = useState({
    recordRef: warehouseTasks[0]?.taskNo || 'WM-GMP-CHECK',
    meaning: 'QA_RELEASED' as ElectronicSignatureRecord['meaning'],
    reason: '',
    password: '',
  });

  const openTasks = warehouseTasks.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Pharmaceutical GMP controls with server-verified cryptographic electronic signatures and touch-first RF Handheld execution mode.
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSignModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-emerald-600 text-emerald-700 dark:text-emerald-400 rounded"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Server E-Sign Record
          </button>
          <button
            type="button"
            onClick={() => setRfMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded ${rfMode ? 'bg-slate-900 text-white' : 'bg-[#0A6ED1] text-white'}`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            {rfMode ? 'Exit RF Handheld Mode' : 'Launch RF Handheld UI'}
          </button>
        </div>
      </div>

      {rfMode && (
        <div className="bg-slate-950 text-white border-2 border-[#0A6ED1] rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="font-mono text-sm font-bold">RF HANDHELD — WH01 ({openTasks.length} OPEN)</div>
            <div className="text-[11px] text-sky-400">Barcode-First Touch Terminal</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {openTasks.slice(0, 6).map((t) => (
              <div key={t.id} className="bg-slate-900 border border-slate-700 rounded-md p-3 space-y-2">
                <div className="flex justify-between font-mono text-xs font-bold">
                  <span>{t.taskNo}</span>
                  <span className="text-amber-400">{t.taskType}</span>
                </div>
                <div className="text-xs text-slate-300">{t.materialName} · Batch {t.batchNumber}</div>
                <div className="font-mono text-sm text-emerald-400">
                  {t.sourceBinCode} → {t.destBinCode} ({t.qty} {t.uom})
                </div>
                <button
                  type="button"
                  onClick={() => void confirmWarehouseTask(t.id)}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold rounded"
                >
                  SCAN & CONFIRM MOVE
                </button>
              </div>
            ))}
            {openTasks.length === 0 && (
              <div className="col-span-full py-8 text-center text-sm text-slate-400">
                No open Warehouse Tasks / Transfer Orders assigned.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dispensing Booths & Mandatory Line Clearance */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {dispensingBooths.map((b) => (
          <div key={b.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-2 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono font-bold text-slate-900 dark:text-white">{b.boothCode}</div>
                <div className="text-slate-600 dark:text-slate-400">{b.boothName}</div>
              </div>
              <span className={`font-bold text-[11px] ${b.lineClearanceStatus === 'CLEARED' ? 'text-emerald-600' : b.lineClearanceStatus === 'BLOCKED' ? 'text-rose-600' : 'text-amber-600'}`}>
                {b.lineClearanceStatus}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 text-slate-600 dark:text-slate-300">
              <div>RLAF: <strong>{b.rlafStatus}</strong></div>
              <div>Clean: <strong>{b.cleaningStatus}</strong></div>
              <div>Cal: <strong>{b.calibrationStatus}</strong></div>
            </div>
            <div className="text-[11px] text-slate-500">
              Limits: {b.tempMinC}–{b.tempMaxC}°C · {b.rhMinPct}–{b.rhMaxPct}% RH
              {b.currentProcessOrder ? ` · Order ${b.currentProcessOrder}` : ''}
            </div>
            <button
              type="button"
              onClick={() => setLcBooth(b.boothCode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded mt-1"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Record Line Clearance
            </button>
          </div>
        ))}
      </div>

      {/* Temp / RH Excursion Logger */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
          <Thermometer className="w-4 h-4 text-[#0A6ED1]" />
          Temperature & Relative Humidity Monitor ({tempRhLogs.length})
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-[10px] font-semibold mb-1">Zone</label>
            <select value={envForm.storageTypeCode} onChange={(e) => setEnvForm({ ...envForm, storageTypeCode: e.target.value })} className="px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
              {wmStorageTypes.map((st) => <option key={st.id} value={st.code}>{st.code} ({st.tempMinC}–{st.tempMaxC}°C)</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold mb-1">Temp (°C)</label>
            <input type="number" step="0.1" value={envForm.tempC} onChange={(e) => setEnvForm({ ...envForm, tempC: Number(e.target.value) })} className="w-24 px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold mb-1">RH (%)</label>
            <input type="number" step="0.5" value={envForm.rhPct} onChange={(e) => setEnvForm({ ...envForm, rhPct: Number(e.target.value) })} className="w-24 px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] pb-1.5">
            <input type="checkbox" checked={envForm.applyHoldOnExcursion} onChange={(e) => setEnvForm({ ...envForm, applyHoldOnExcursion: e.target.checked })} />
            Auto-hold stock on excursion
          </label>
          <button
            type="button"
            onClick={() => void logTempRhReading(envForm)}
            className="px-3 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
          >
            Log Reading
          </button>
        </div>
        {tempRhLogs.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto text-[11px]">
            {tempRhLogs.slice(0, 10).map((l) => (
              <div key={l.id} className="py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono font-semibold">{l.storageTypeCode} · {l.tempC}°C / {l.rhPct}% RH</span>
                <span className={l.isExcursion ? 'text-rose-600 font-bold' : 'text-emerald-600 font-semibold'}>
                  {l.isExcursion ? 'EXCURSION' : 'IN SPEC'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Electronic Signature Register */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold uppercase tracking-wider">
          Append-Only Cryptographic E-Signature Log ({electronicSignatures.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2 px-3">Signature ID</th>
                <th className="py-2 px-3">Record / Meaning</th>
                <th className="py-2 px-3">Signer</th>
                <th className="py-2 px-3">SHA-256 Digest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {electronicSignatures.slice(0, 10).map((sig) => (
                <tr key={sig.id}>
                  <td className="py-2 px-3 font-mono text-[11px]">{sig.signatureId.slice(0, 18)}…</td>
                  <td className="py-2 px-3 font-semibold">{sig.recordRef} · {sig.meaning}</td>
                  <td className="py-2 px-3">{sig.signerName} ({sig.signerRole})</td>
                  <td className="py-2 px-3 font-mono text-[10px] text-slate-500">{sig.documentHashSha256.slice(0, 20)}…</td>
                </tr>
              ))}
              {electronicSignatures.length === 0 && (
                <tr><td colSpan={4} className="py-5 text-center text-slate-500">No server-signed GMP records yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Line Clearance Modal */}
      {lcBooth && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Line Clearance — {lcBooth}</h3>
              <button type="button" onClick={() => setLcBooth(null)}><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Process Order</label>
              <input value={lcForm.processOrderNo} onChange={(e) => setLcForm({ ...lcForm, processOrderNo: e.target.value })} className="w-full px-2 py-1.5 border rounded font-mono bg-white dark:bg-slate-950" />
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={lcForm.previousMaterialCleared} onChange={(e) => setLcForm({ ...lcForm, previousMaterialCleared: e.target.checked })} />Previous material cleared</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={lcForm.equipmentCleaned} onChange={(e) => setLcForm({ ...lcForm, equipmentCleaned: e.target.checked })} />Equipment & booth cleaned</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={lcForm.envWithinLimits} onChange={(e) => setLcForm({ ...lcForm, envWithinLimits: e.target.checked })} />Temp & RH within limits</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={lcForm.balanceCalibrated} onChange={(e) => setLcForm({ ...lcForm, balanceCalibrated: e.target.checked })} />Weighing balance calibration valid</label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setLcBooth(null)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await recordBoothLineClearance({ boothCode: lcBooth, ...lcForm });
                  setLcBooth(null);
                }}
                className="px-3.5 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
              >
                Submit Clearance
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Server-Verified Electronic Signature Modal */}
      {showSignModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Server-Verified Electronic Signature</h3>
              <button type="button" onClick={() => setShowSignModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px] text-slate-500">
              Your account password is verified server-side and bound cryptographically (HMAC-SHA256) to the record hash.
            </p>
            <div>
              <label className="block font-semibold mb-1">Record Reference</label>
              <input value={signForm.recordRef} onChange={(e) => setSignForm({ ...signForm, recordRef: e.target.value })} className="w-full px-2 py-1.5 border rounded font-mono bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Meaning</label>
              <select value={signForm.meaning} onChange={(e) => setSignForm({ ...signForm, meaning: e.target.value as ElectronicSignatureRecord['meaning'] })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                <option value="QA_RELEASED">QA_RELEASED</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REVIEWED">REVIEWED</option>
                <option value="REJECTED">REJECTED</option>
                <option value="HOLD">HOLD</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Reason for Signing</label>
              <input value={signForm.reason} onChange={(e) => setSignForm({ ...signForm, reason: e.target.value })} placeholder="Required GMP reason" className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Re-enter Password</label>
              <input type="password" value={signForm.password} onChange={(e) => setSignForm({ ...signForm, password: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSignModal(false)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!signForm.password || !signForm.reason.trim()) return;
                  const res = await signGmpRecord({
                    recordId: signForm.recordRef,
                    recordRef: signForm.recordRef,
                    meaning: signForm.meaning,
                    reason: signForm.reason,
                    password: signForm.password,
                  });
                  if (res) {
                    setSignForm({ ...signForm, password: '' });
                    setShowSignModal(false);
                  }
                }}
                className="px-3.5 py-1.5 bg-emerald-600 text-white font-semibold rounded"
              >
                Verify & Sign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Tab 4: GMP Exception Center, Batch Recall, Genealogy & AI Advisory
// ---------------------------------------------------------------------------
export const SapWmExceptionsGenealogyPanel: React.FC = () => {
  const {
    can,
    stockBatches,
    grns,
    qcLots,
    dispensings,
    productionOrders,
    dispatches,
    storageUnits,
    partialDrumRecords,
    wmExceptions,
    batchRecalls,
    initiateBatchRecall,
  } = useErp();

  const canRecall = can('qm', 'approve');
  const [batchQuery, setBatchQuery] = useState(stockBatches[0]?.batchNumber || '');
  const [showRecallModal, setShowRecallModal] = useState(false);
  const [recallForm, setRecallForm] = useState({
    batchNumber: stockBatches[0]?.batchNumber || '',
    severity: 'CLASS_I' as BatchRecallRecord['severity'],
    reason: '',
  });

  const liveExceptions = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const list = [...wmExceptions];
    for (const b of stockBatches) {
      if (b.qty > 0 && b.expiryDate < today && !list.some((e) => e.exceptionType === 'EXPIRED_MATERIAL' && e.batchNumber === b.batchNumber)) {
        list.push({
          id: `exp-${b.id}`,
          organisation_id: b.organisation_id,
          exceptionType: 'EXPIRED_MATERIAL',
          severity: 'HIGH',
          referenceDoc: b.batchNumber,
          batchNumber: b.batchNumber,
          message: `${b.materialName} (${b.batchNumber}) expired on ${b.expiryDate} — picking/dispensing blocked.`,
          status: 'OPEN',
          createdAt: today,
        });
      }
    }
    return list;
  }, [wmExceptions, stockBatches]);

  const trace = useMemo(() => {
    const q = batchQuery.trim().toLowerCase();
    const matched = stockBatches.filter((b) => !q || b.batchNumber.toLowerCase().includes(q) || b.materialName.toLowerCase().includes(q));
    const batchSet = new Set(matched.map((b) => b.batchNumber.toLowerCase()));
    const match = (val?: string) => Boolean(val && (batchSet.has(val.toLowerCase()) || (q && val.toLowerCase().includes(q))));
    return {
      batches: matched,
      grns: grns.filter((g) => match(g.batchNumber)),
      qcs: qcLots.filter((l) => match(l.batchNumber)),
      sus: storageUnits.filter((s) => match(s.batchNumber)),
      partials: partialDrumRecords.filter((p) => match(p.batchNumber)),
      disps: dispensings.filter((d) => match(d.batchNumber)),
      prods: productionOrders.filter((p) => match(p.batchNumber)),
      dispatches: dispatches.filter((d) => match(d.batchNumber)),
    };
  }, [batchQuery, stockBatches, grns, qcLots, storageUnits, partialDrumRecords, dispensings, productionOrders, dispatches]);

  return (
    <div className="space-y-6">
      {/* AI Advisory Strip (Strictly Human-in-the-Loop) */}
      <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-md p-3 text-xs space-y-1">
        <div className="flex items-center gap-1.5 font-bold text-sky-800 dark:text-sky-300">
          <Sparkles className="w-3.5 h-3.5" />
          Warehouse AI Decision Support (Advisory Only — Never Auto-Executes GMP Actions)
        </div>
        <div className="text-[11px] text-sky-900 dark:text-sky-200">
          {liveExceptions.length} active exception(s) detected · {batchRecalls.filter((r) => r.status !== 'CLOSED').length} active recall(s) ·{' '}
          {stockBatches.filter((b) => Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / 86400000) <= 120).length} near-expiry batch(es) recommended for FEFO priority.
        </div>
      </div>

      {/* Exception Center & Recall */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            GMP Exception Center ({liveExceptions.length})
          </div>
          {canRecall && (
            <button
              type="button"
              onClick={() => setShowRecallModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded"
            >
              <ShieldAlert className="w-3 h-3" />
              Initiate Batch Recall
            </button>
          )}
        </div>
        {liveExceptions.length === 0 ? (
          <div className="text-slate-500 py-3">No open GMP, expiry, excursion, or recall exceptions.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {liveExceptions.slice(0, 12).map((e) => (
              <div key={e.id} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <span className={`font-mono font-bold mr-2 ${e.severity === 'HIGH' ? 'text-rose-600' : 'text-amber-600'}`}>
                    [{e.severity}] {e.exceptionType}
                  </span>
                  <span>{e.message}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-500 shrink-0">{e.referenceDoc}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Forward & Backward Batch Genealogy */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            <GitBranch className="w-4 h-4 text-[#0A6ED1]" />
            End-to-End Batch Genealogy Trace (Forward &amp; Backward)
          </div>
          <input
            value={batchQuery}
            onChange={(e) => setBatchQuery(e.target.value)}
            placeholder="Enter batch number or material..."
            className="w-64 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
          />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">GRN / Source</div>
            <div className="text-base font-bold tabular-data mt-0.5">{trace.grns.length}</div>
            <div className="text-[10px] font-mono text-slate-500 truncate">{trace.grns[0]?.grnNumber || '—'}</div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">QC Lots</div>
            <div className="text-base font-bold tabular-data mt-0.5">{trace.qcs.length}</div>
            <div className="text-[10px] font-mono text-slate-500 truncate">{trace.qcs[0]?.status || '—'}</div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">SUs / Partial Drums</div>
            <div className="text-base font-bold tabular-data mt-0.5">{trace.sus.length} / {trace.partials.length}</div>
            <div className="text-[10px] font-mono text-slate-500 truncate">{trace.sus[0]?.lenum || '—'}</div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">Dispense / Prod / Dispatch</div>
            <div className="text-base font-bold tabular-data mt-0.5">
              {trace.disps.length} / {trace.prods.length} / {trace.dispatches.length}
            </div>
            <div className="text-[10px] font-mono text-slate-500 truncate">{trace.dispatches[0]?.challanNumber || '—'}</div>
          </div>
        </div>
      </div>

      {/* Initiate Batch Recall Modal */}
      {showRecallModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold text-rose-600">Initiate Batch Recall</h3>
              <button type="button" onClick={() => setShowRecallModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Batch</label>
              <select value={recallForm.batchNumber} onChange={(e) => setRecallForm({ ...recallForm, batchNumber: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                {stockBatches.map((b) => <option key={b.id} value={b.batchNumber}>{b.batchNumber} — {b.materialName}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Recall Classification</label>
              <select value={recallForm.severity} onChange={(e) => setRecallForm({ ...recallForm, severity: e.target.value as BatchRecallRecord['severity'] })} className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950">
                <option value="CLASS_I">CLASS I (Critical)</option>
                <option value="CLASS_II">CLASS II (Major)</option>
                <option value="CLASS_III">CLASS III (Minor)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Reason / QA Reference</label>
              <input value={recallForm.reason} onChange={(e) => setRecallForm({ ...recallForm, reason: e.target.value })} placeholder="OOS / Stability failure / Regulatory notice" className="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowRecallModal(false)} className="px-3 py-1.5 border rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!recallForm.reason.trim()) return;
                  const res = await initiateBatchRecall(recallForm);
                  if (res) setShowRecallModal(false);
                }}
                className="px-3.5 py-1.5 bg-rose-600 text-white font-semibold rounded"
              >
                Block Batch &amp; Recall
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
