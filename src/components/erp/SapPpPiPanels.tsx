import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  Cpu,
  FlaskConical,
  Layers,
  Lock,
  PackageCheck,
  PlayCircle,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { calculateAdjustedDispensingQty } from '../../utils/erpGovernance';
import type { PpPotencyCalcMethod, PpProcessOrderLifecycleStatus } from '../../types/erp';

const LIFECYCLE_STEPS: PpProcessOrderLifecycleStatus[] = [
  'CRTD',
  'PREL',
  'REL',
  'PCNF',
  'CNF',
  'DLV',
  'TECO',
  'CLSD',
];

const DEFAULT_PHASE_LIST = [
  { phaseNo: '0010', phaseName: 'Sifting & Dispensing Verification' },
  { phaseNo: '0020', phaseName: 'Wet Granulation' },
  { phaseNo: '0030', phaseName: 'Fluid Bed Drying' },
  { phaseNo: '0040', phaseName: 'Blending & Lubrication' },
  { phaseNo: '0050', phaseName: 'Compression' },
  { phaseNo: '0060', phaseName: 'Film Coating' },
  { phaseNo: '0070', phaseName: 'Blister / Primary & Secondary Packing' },
];

function computePotencyPreview(stdQty: number, pot: number, lod: number, method: PpPotencyCalcMethod): number {
  if (!Number.isFinite(stdQty) || stdQty <= 0) return 0;
  if (method === 'AS_IS') return Number(stdQty.toFixed(4));
  if (method === 'ASSAY_ONLY') return pot > 0 ? Number((stdQty * (100 / pot)).toFixed(4)) : stdQty;
  if (method === 'LOD_ONLY') return lod >= 0 && lod < 99 ? Number((stdQty * (100 / (100 - lod))).toFixed(4)) : stdQty;
  return calculateAdjustedDispensingQty(stdQty, pot, lod);
}

// ----------------------------------------------------------------------------
// 1. MASTER DATA, RECIPES & PRODUCTION VERSIONS (CRHD / C201-03 / C223)
// ----------------------------------------------------------------------------
export const PpMasterDataPanel: React.FC = () => {
  const {
    can,
    boms,
    ppWorkCenters,
    ppMasterRecipes,
    ppProductionVersions,
    upsertPpWorkCenter,
    upsertPpMasterRecipe,
    approvePpMasterRecipe,
    upsertPpProductionVersion,
  } = useErp();
  const canEdit = can('pp', 'edit');
  const canApprove = can('pp', 'approve');

  const [wcCode, setWcCode] = useState('WC-REACT-01');
  const [wcName, setWcName] = useState('API Reactor Vessel 2000L');
  const [wcCap, setWcCap] = useState(15000);

  const [recCode, setRecCode] = useState(`REC-${boms[0]?.productCode ?? 'FG-01'}`);
  const [recBomId, setRecBomId] = useState(boms[0]?.id ?? '');

  const [pvCode, setPvCode] = useState('0001');
  const [pvBomId, setPvBomId] = useState(boms[0]?.id ?? '');
  const [pvRecId, setPvRecId] = useState(ppMasterRecipes[0]?.id ?? '');

  const selectedBom = boms.find((b) => b.id === recBomId) ?? boms[0];

  return (
    <div className="space-y-5">
      {/* Work Centers / Resources (CRHD) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#0A6ED1]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Resources &amp; Work Centers (CR01–CR03 · CRHD)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500">{ppWorkCenters.length} registered</span>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Code</label>
              <input
                value={wcCode}
                onChange={(e) => setWcCode(e.target.value)}
                className="w-32 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Resource Name</label>
              <input
                value={wcName}
                onChange={(e) => setWcName(e.target.value)}
                className="w-56 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Capacity / Shift</label>
              <input
                type="number"
                value={wcCap}
                onChange={(e) => setWcCap(Number(e.target.value))}
                className="w-28 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                void upsertPpWorkCenter({
                  code: wcCode,
                  name: wcName,
                  capacityPerShift: wcCap,
                  category: 'REACTOR',
                  areaClass: 'GRADE_D',
                })
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded"
            >
              <Plus className="w-3.5 h-3.5" /> Save Work Center
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Code</th>
                <th className="py-2 px-2">Name</th>
                <th className="py-2 px-2">Category</th>
                <th className="py-2 px-2">Area</th>
                <th className="py-2 px-2 text-right">Cap / Shift</th>
                <th className="py-2 px-2 text-right">Rates (M/L/OH ₹/hr)</th>
                <th className="py-2 px-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ppWorkCenters.map((w) => (
                <tr key={w.id}>
                  <td className="py-2 px-2 font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">{w.code}</td>
                  <td className="py-2 px-2 font-medium">{w.name}</td>
                  <td className="py-2 px-2">{w.category}</td>
                  <td className="py-2 px-2 font-mono">{w.areaClass}</td>
                  <td className="py-2 px-2 text-right tabular-data">{w.capacityPerShift.toLocaleString('en-IN')} {w.capacityUom}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-data">
                    {w.machineRatePerHr} / {w.laborRatePerHr} / {w.overheadRatePerHr}
                  </td>
                  <td className="py-2 px-2 font-semibold text-emerald-600 dark:text-emerald-400">{w.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Master Recipes (C201-C203) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0A6ED1]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Master Recipes &amp; Ordered Phases (C201–C203)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500">{ppMasterRecipes.length} recipes</span>
        </div>

        {canEdit && selectedBom && (
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Recipe Code</label>
              <input
                value={recCode}
                onChange={(e) => setRecCode(e.target.value)}
                className="w-40 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Product BOM</label>
              <select
                value={selectedBom.id}
                onChange={(e) => {
                  const b = boms.find((x) => x.id === e.target.value);
                  setRecBomId(e.target.value);
                  if (b) setRecCode(`REC-${b.productCode}`);
                }}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              >
                {boms.map((b) => (
                  <option key={b.id} value={b.id}>{b.productCode} — {b.productName}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                void upsertPpMasterRecipe({
                  recipeCode: recCode,
                  productCode: selectedBom.productCode,
                  productName: selectedBom.productName,
                  stdBatchSize: selectedBom.batchSize,
                  uom: selectedBom.uom,
                  version: '1.0',
                })
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded"
            >
              <Plus className="w-3.5 h-3.5" /> Create 7-Phase Recipe
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Recipe</th>
                <th className="py-2 px-2">Product</th>
                <th className="py-2 px-2">Version</th>
                <th className="py-2 px-2 text-right">Phases</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 px-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ppMasterRecipes.length === 0 ? (
                <tr><td colSpan={6} className="py-4 text-center text-slate-400">No Master Recipes yet. Create one above to link with a BOM.</td></tr>
              ) : (
                ppMasterRecipes.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-2 font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">{r.recipeCode}</td>
                    <td className="py-2 px-2">{r.productName} <span className="font-mono text-slate-500">({r.productCode})</span></td>
                    <td className="py-2 px-2 font-mono">v{r.version}</td>
                    <td className="py-2 px-2 text-right">{r.phases.length}</td>
                    <td className="py-2 px-2 font-semibold">
                      <span className={r.status === 'APPROVED' ? 'text-emerald-600' : 'text-amber-600'}>{r.status}</span>
                    </td>
                    <td className="py-2 px-2 text-right">
                      {canApprove && r.status !== 'APPROVED' ? (
                        <button
                          type="button"
                          onClick={() => void approvePpMasterRecipe(r.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                        >
                          <ShieldCheck className="w-3 h-3" /> QA Approve
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{r.approvedBy ? `Approved by ${r.approvedBy}` : '—'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Production Versions (C223) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Production Versions (C223 · BOM + Approved Recipe)
          </h3>
          <span className="text-[11px] font-mono text-slate-500">{ppProductionVersions.length} versions</span>
        </div>

        {canEdit && boms.length > 0 && ppMasterRecipes.length > 0 && (
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Version</label>
              <input
                value={pvCode}
                onChange={(e) => setPvCode(e.target.value)}
                className="w-24 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">BOM</label>
              <select
                value={pvBomId || boms[0].id}
                onChange={(e) => setPvBomId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              >
                {boms.map((b) => <option key={b.id} value={b.id}>{b.bomCode} ({b.productCode})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Master Recipe</label>
              <select
                value={pvRecId || ppMasterRecipes[0].id}
                onChange={(e) => setPvRecId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              >
                {ppMasterRecipes.map((r) => <option key={r.id} value={r.id}>{r.recipeCode} [{r.status}]</option>)}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                void upsertPpProductionVersion({
                  versionCode: pvCode,
                  bomId: pvBomId || boms[0].id,
                  recipeId: pvRecId || ppMasterRecipes[0].id,
                })
              }
              className="px-3 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded"
            >
              Link Production Version
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Version</th>
                <th className="py-2 px-2">Product</th>
                <th className="py-2 px-2">BOM</th>
                <th className="py-2 px-2">Master Recipe</th>
                <th className="py-2 px-2">Valid From</th>
                <th className="py-2 px-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ppProductionVersions.length === 0 ? (
                <tr><td colSpan={6} className="py-4 text-center text-slate-400">No Production Versions linked yet.</td></tr>
              ) : (
                ppProductionVersions.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2 px-2 font-mono font-bold text-[#0A6ED1]">{v.versionCode}</td>
                    <td className="py-2 px-2">{v.productName}</td>
                    <td className="py-2 px-2 font-mono">{v.bomCode} / Alt {v.bomAlternative}</td>
                    <td className="py-2 px-2 font-mono">{v.recipeCode}</td>
                    <td className="py-2 px-2 font-mono">{v.validFrom}</td>
                    <td className="py-2 px-2 font-semibold text-emerald-600">{v.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 2. MRP, PLANNED ORDERS & LIFECYCLE (MD01 / COR7 / CRTD→CLSD)
// ----------------------------------------------------------------------------
export const PpMrpLifecyclePanel: React.FC = () => {
  const {
    can,
    boms,
    equipment,
    productionOrders,
    ppPlannedOrders,
    runPpMrpEngine,
    convertPlannedOrderToProcessOrder,
    advanceProcessOrderStatus,
  } = useErp();
  const canAdd = can('pp', 'add');
  const canEdit = can('pp', 'edit');

  const [mrpBomId, setMrpBomId] = useState(boms[0]?.id ?? '');
  const [batches, setBatches] = useState(1);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              MRP Engine &amp; Planned Orders (MD01 / MD11 / COR7)
            </h3>
            <p className="text-[11px] text-slate-500">
              Checks valid non-expired unrestricted stock, generates Planned Orders and Draft PRs in Procurement & Materials Management, then converts to Process Orders (CRTD).
            </p>
          </div>
          {canAdd && boms.length > 0 && (
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <select
                value={mrpBomId || boms[0].id}
                onChange={(e) => setMrpBomId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              >
                {boms.map((b) => <option key={b.id} value={b.id}>{b.bomCode} — {b.productName}</option>)}
              </select>
              <input
                type="number"
                min={1}
                max={20}
                value={batches}
                onChange={(e) => setBatches(Math.max(1, Number(e.target.value)))}
                className="w-16 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => void runPpMrpEngine({ bomId: mrpBomId || boms[0].id, targetBatches: batches, generatePrs: true })}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded"
              >
                <PlayCircle className="w-3.5 h-3.5" /> Run MRP
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Planned Order</th>
                <th className="py-2 px-2">Product</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2">Required Date</th>
                <th className="py-2 px-2">Shortage PRs</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 px-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ppPlannedOrders.length === 0 ? (
                <tr><td colSpan={7} className="py-4 text-center text-slate-400">Run MRP above to generate Planned Orders.</td></tr>
              ) : (
                ppPlannedOrders.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-2 font-mono font-semibold text-[#0A6ED1]">{p.plannedOrderNo}</td>
                    <td className="py-2 px-2">{p.productName}</td>
                    <td className="py-2 px-2 text-right tabular-data">{p.plannedQty.toLocaleString('en-IN')} {p.uom}</td>
                    <td className="py-2 px-2 font-mono">{p.requiredDate}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-amber-600">
                      {p.shortagePrRefs && p.shortagePrRefs.length > 0 ? p.shortagePrRefs.join(', ') : 'Stock OK'}
                    </td>
                    <td className="py-2 px-2 font-semibold">{p.status}{p.convertedOrderNo ? ` → ${p.convertedOrderNo}` : ''}</td>
                    <td className="py-2 px-2 text-right">
                      {canAdd && p.status !== 'CONVERTED' ? (
                        <button
                          type="button"
                          onClick={() =>
                            void convertPlannedOrderToProcessOrder({
                              plannedOrderId: p.id,
                              equipmentId: equipment[0]?.id,
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                        >
                          Convert to Process Order
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Process Order Lifecycle Stepper */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
          Process Order Lifecycle Governance (CRTD → PREL → REL → PCNF → CNF → DLV → TECO → CLSD)
        </h3>
        <div className="space-y-3">
          {productionOrders.map((po) => {
            const curLc: PpProcessOrderLifecycleStatus =
              po.lifecycleStatus || (po.status === 'COMPLETED_FG_HOLD' || po.status === 'QC_RELEASED' ? 'DLV' : 'REL');
            const curIdx = LIFECYCLE_STEPS.indexOf(curLc);
            const nextStep = curIdx >= 0 && curIdx < LIFECYCLE_STEPS.length - 1 ? LIFECYCLE_STEPS[curIdx + 1] : null;
            return (
              <div key={po.id} className="border border-slate-200 dark:border-slate-800 rounded p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{po.orderNumber}</span>
                    <span className="ml-2 text-slate-500">{po.productName} · Batch {po.batchNumber}</span>
                    {po.qualityHoldActive && (
                      <span className="ml-2 inline-flex items-center gap-1 font-bold text-rose-600">
                        <AlertOctagon className="w-3 h-3" /> QUALITY HOLD
                      </span>
                    )}
                  </div>
                  {canEdit && nextStep && (
                    <button
                      type="button"
                      onClick={() => void advanceProcessOrderStatus({ orderId: po.id, targetStatus: nextStep })}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded"
                    >
                      Advance → {nextStep}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {LIFECYCLE_STEPS.map((st, idx) => (
                    <span
                      key={st}
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border ${
                        idx < curIdx
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-400'
                          : idx === curIdx
                            ? 'bg-[#0A6ED1] border-[#0A6ED1] text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-400 dark:bg-slate-950 dark:border-slate-800'
                      }`}
                    >
                      {st}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 3. MRN (311 / 261 / 262), POTENCY/LOD CALCULATOR & SEQUENTIAL PHASES
// ----------------------------------------------------------------------------
export const PpMrnShopFloorPanel: React.FC = () => {
  const {
    can,
    productionOrders,
    ppMrns,
    ppPhaseConfirmations,
    createPpMrn,
    issuePpMrn,
    confirmPpPhase,
  } = useErp();
  const canAdd = can('pp', 'add');
  const canEdit = can('pp', 'edit');
  const canIssueWm = can('wm', 'edit');

  const [selOrderNo, setSelOrderNo] = useState(productionOrders[0]?.orderNumber ?? '');
  const [mvtType, setMvtType] = useState<'311' | '261' | '262'>('261');
  const [potencyMethod, setPotencyMethod] = useState<PpPotencyCalcMethod>('STANDARD_BOTH');

  // Interactive potency/LOD preview calculator
  const [calcStd, setCalcStd] = useState(50);
  const [calcPot, setCalcPot] = useState(98.5);
  const [calcLod, setCalcLod] = useState(1.2);
  const adjustedPreview = useMemo(
    () => computePotencyPreview(calcStd, calcPot, calcLod, potencyMethod),
    [calcStd, calcPot, calcLod, potencyMethod]
  );

  // Sequential phase confirmation state
  const [phaseOrderNo, setPhaseOrderNo] = useState(productionOrders[0]?.orderNumber ?? '');
  const [phaseNo, setPhaseNo] = useState('0010');
  const [observedParams, setObservedParams] = useState('22.1C / 16 Pa / Balance OK');

  const orderConfs = ppPhaseConfirmations.filter((c) => c.productionOrderNo === (phaseOrderNo || productionOrders[0]?.orderNumber));
  const donePhases = new Set(orderConfs.map((c) => c.phaseNo));

  return (
    <div className="space-y-5">
      {/* Configurable API Potency / LOD Engine */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[#0A6ED1]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Configurable API Potency &amp; LOD Adjustment Calculator
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500">Prevents dried-basis double correction</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs items-end">
          <div>
            <label className="block text-[11px] font-semibold mb-1">Calculation Method</label>
            <select
              value={potencyMethod}
              onChange={(e) => setPotencyMethod(e.target.value as PpPotencyCalcMethod)}
              className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              <option value="STANDARD_BOTH">Potency + LOD (As-Is Basis)</option>
              <option value="ASSAY_ONLY">Assay Only (Dried Basis)</option>
              <option value="LOD_ONLY">LOD Only</option>
              <option value="AS_IS">No Adjustment (As-Is)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1">Std Qty (Kg)</label>
            <input type="number" step="0.1" value={calcStd} onChange={(e) => setCalcStd(Number(e.target.value))} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1">Potency / Assay %</label>
            <input type="number" step="0.1" value={calcPot} onChange={(e) => setCalcPot(Number(e.target.value))} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1">LOD %</label>
            <input type="number" step="0.1" value={calcLod} onChange={(e) => setCalcLod(Number(e.target.value))} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
          </div>
          <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded px-3 py-1.5">
            <div className="text-[10px] font-semibold text-sky-700 dark:text-sky-300 uppercase">Dispense Qty</div>
            <div className="text-sm font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{adjustedPreview} Kg</div>
          </div>
        </div>
      </div>

      {/* Material Requisition Notes (311 / 261 / 262) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Production Material Requisition Notes (MRN · Mvt 311 / 261 / 262)
          </h3>
          {canAdd && productionOrders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={selOrderNo || productionOrders[0].orderNumber}
                onChange={(e) => setSelOrderNo(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              >
                {productionOrders.map((o) => <option key={o.id} value={o.orderNumber}>{o.orderNumber} ({o.batchNumber})</option>)}
              </select>
              <select
                value={mvtType}
                onChange={(e) => setMvtType(e.target.value as '311' | '261' | '262')}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              >
                <option value="261">261 (GI to Order)</option>
                <option value="311">311 (Staging Transfer)</option>
                <option value="262">262 (Return Unused)</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  void createPpMrn({
                    productionOrderNo: selOrderNo || productionOrders[0].orderNumber,
                    movementType: mvtType,
                    potencyMethod,
                  })
                }
                className="px-3 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded"
              >
                Create MRN
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">MRN</th>
                <th className="py-2 px-2">Order</th>
                <th className="py-2 px-2">Mvt</th>
                <th className="py-2 px-2">Method</th>
                <th className="py-2 px-2">MATDOC</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 px-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ppMrns.length === 0 ? (
                <tr><td colSpan={7} className="py-4 text-center text-slate-400">No MRNs created yet.</td></tr>
              ) : (
                ppMrns.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-2 font-mono font-semibold text-[#0A6ED1]">{m.mrnNumber}</td>
                    <td className="py-2 px-2 font-mono">{m.productionOrderNo}</td>
                    <td className="py-2 px-2 font-mono font-bold">{m.movementType}</td>
                    <td className="py-2 px-2 text-[11px]">{m.potencyMethod}</td>
                    <td className="py-2 px-2 font-mono">{m.matDocNumber || '—'}</td>
                    <td className="py-2 px-2 font-semibold">{m.status}</td>
                    <td className="py-2 px-2 text-right">
                      {canIssueWm && m.status === 'DRAFT' ? (
                        <button
                          type="button"
                          onClick={() => void issuePpMrn({ mrnId: m.id, idempotencyKey: `idem-${m.id}` })}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                        >
                          Issue / Post {m.movementType}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{m.issuedBy || '—'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sequential Shop-Floor Phase Execution */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0A6ED1]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Sequential Shop-Floor Phase Confirmations (COR6N / CORK)
            </h3>
          </div>
          {productionOrders.length > 0 && (
            <select
              value={phaseOrderNo || productionOrders[0].orderNumber}
              onChange={(e) => setPhaseOrderNo(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
            >
              {productionOrders.map((o) => <option key={o.id} value={o.orderNumber}>{o.orderNumber} — {o.batchNumber}</option>)}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {DEFAULT_PHASE_LIST.map((p, idx) => {
            const done = donePhases.has(p.phaseNo);
            const prevLocked = idx > 0 && !donePhases.has(DEFAULT_PHASE_LIST[idx - 1].phaseNo);
            return (
              <button
                key={p.phaseNo}
                type="button"
                onClick={() => setPhaseNo(p.phaseNo)}
                className={`text-left p-2.5 rounded border ${
                  phaseNo === p.phaseNo ? 'border-[#0A6ED1] bg-sky-50/60 dark:bg-sky-950/30' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                  <span>Phase {p.phaseNo}</span>
                  {done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : prevLocked ? (
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <Activity className="w-3.5 h-3.5 text-amber-500" />
                  )}
                </div>
                <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">{p.phaseName}</div>
              </button>
            );
          })}
        </div>

        {canEdit && productionOrders.length > 0 && (
          <div className="flex flex-wrap items-end gap-2 text-xs pt-2">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-[11px] font-semibold mb-1">Observed Parameters (Phase {phaseNo})</label>
              <input
                value={observedParams}
                onChange={(e) => setObservedParams(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                void confirmPpPhase({
                  productionOrderNo: phaseOrderNo || productionOrders[0].orderNumber,
                  phaseNo,
                  observedParams,
                })
              }
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded"
            >
              Confirm Phase {phaseNo}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 4. IPQC, DEVIATIONS, FG HANDOVER, COSTING/SETTLEMENT & ADVISORY AI
// ----------------------------------------------------------------------------
export const PpIpqcCostingPanel: React.FC = () => {
  const {
    can,
    productionOrders,
    ppIpqcChecks,
    ppDeviations,
    ppFgHandovers,
    ppOrderCostings,
    recordPpIpqcCheck,
    closePpDeviation,
    postFgGoodsReceiptAndHandover,
    calculateAndSettlePpOrderCost,
  } = useErp();

  const canQmAdd = can('qm', 'add');
  const canQmApprove = can('qm', 'approve');
  const canPpEdit = can('pp', 'edit');
  const canCoApprove = can('co', 'approve');

  const [orderNo, setOrderNo] = useState(productionOrders[0]?.orderNumber ?? '');
  const [paramName, setParamName] = useState('Average Tablet Weight');
  const [obsVal, setObsVal] = useState(502);
  const [isCritical, setIsCritical] = useState(true);
  const [packSize, setPackSize] = useState('10 x 10 Blister');

  const activeOrder = productionOrders.find((o) => o.orderNumber === orderNo) ?? productionOrders[0];

  const advisoryInsights = useMemo(() => {
    const items: Array<{ severity: string; title: string; detail: string }> = [];
    const holds = productionOrders.filter((o) => o.qualityHoldActive);
    if (holds.length > 0) {
      items.push({
        severity: 'HIGH',
        title: `${holds.length} order(s) under Quality Hold`,
        detail: `Investigate IPQC OOS & close linked deviation(s) for ${holds.map((h) => h.orderNumber).join(', ')}.`,
      });
    }
    const openCrit = ppDeviations.filter((d) => d.severity === 'CRITICAL' && d.status !== 'CLOSED');
    if (openCrit.length > 0) {
      items.push({
        severity: 'HIGH',
        title: `${openCrit.length} open CRITICAL deviation(s)`,
        detail: 'QA sign-off required before FG Goods Receipt or release.',
      });
    }
    const highVar = ppOrderCostings.filter((c) => Math.abs(c.variancePct) > 5);
    if (highVar.length > 0) {
      items.push({
        severity: 'MEDIUM',
        title: `${highVar.length} order(s) exceed ±5% cost variance`,
        detail: `Audit consumption & conversion hours on ${highVar.map((c) => c.productionOrderNo).join(', ')}.`,
      });
    }
    if (items.length === 0) {
      items.push({
        severity: 'LOW',
        title: 'No active production anomalies detected',
        detail: 'All visible orders pass IPQC, deviation, and cost variance thresholds.',
      });
    }
    return items;
  }, [productionOrders, ppDeviations, ppOrderCostings]);

  return (
    <div className="space-y-5">
      {/* Advisory-Only AI Production Intelligence */}
      <div className="bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900 rounded-md p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0A6ED1] dark:text-sky-400">
          <Sparkles className="w-4 h-4" />
          Advisory Production Intelligence (Decision-Support Only · Never Auto-Approves GMP Actions)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
          {advisoryInsights.map((ins, i) => (
            <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded p-2.5">
              <div className="font-bold text-slate-900 dark:text-white">{ins.title}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{ins.detail}</div>
            </div>
          ))}
        </div>
      </div>

      {/* IPQC Check Entry (QE51N) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
          In-Process Quality Control (IPQC · QE51N) &amp; Auto Quality Hold
        </h3>
        {canQmAdd && activeOrder && (
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <select
              value={activeOrder.orderNumber}
              onChange={(e) => setOrderNo(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
            >
              {productionOrders.map((o) => <option key={o.id} value={o.orderNumber}>{o.orderNumber} ({o.batchNumber})</option>)}
            </select>
            <input
              value={paramName}
              onChange={(e) => setParamName(e.target.value)}
              className="w-48 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
            <input
              type="number"
              value={obsVal}
              onChange={(e) => setObsVal(Number(e.target.value))}
              className="w-24 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              placeholder="Obs"
            />
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
              <input type="checkbox" checked={isCritical} onChange={(e) => setIsCritical(e.target.checked)} />
              Critical CQA
            </label>
            <button
              type="button"
              onClick={() =>
                void recordPpIpqcCheck({
                  productionOrderNo: activeOrder.orderNumber,
                  phaseNo: '0050',
                  parameterName: paramName,
                  specMin: 480,
                  specMax: 520,
                  observedValue: obsVal,
                  uom: 'mg',
                  isCritical,
                })
              }
              className="px-3 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded"
            >
              Record IPQC (480–520 mg)
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Check No.</th>
                <th className="py-2 px-2">Order</th>
                <th className="py-2 px-2">Parameter</th>
                <th className="py-2 px-2 text-right">Observed / Spec</th>
                <th className="py-2 px-2">Result</th>
                <th className="py-2 px-2">Deviation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ppIpqcChecks.length === 0 ? (
                <tr><td colSpan={6} className="py-3 text-center text-slate-400">No IPQC checks recorded yet.</td></tr>
              ) : (
                ppIpqcChecks.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2 px-2 font-mono">{c.checkNo}</td>
                    <td className="py-2 px-2 font-mono">{c.productionOrderNo}</td>
                    <td className="py-2 px-2">{c.parameterName} {c.isCritical ? '(Critical)' : ''}</td>
                    <td className="py-2 px-2 text-right font-mono">{c.observedValue} {c.uom} ({c.specMin}–{c.specMax})</td>
                    <td className={`py-2 px-2 font-bold ${c.result === 'PASS' ? 'text-emerald-600' : 'text-rose-600'}`}>{c.result}</td>
                    <td className="py-2 px-2 font-mono">{c.deviationNo || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Deviations & QA Closure */}
      {ppDeviations.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-400">
            <AlertTriangle className="w-4 h-4" /> Production Deviations &amp; CAPA Closure
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2 px-2">Deviation</th>
                  <th className="py-2 px-2">Order</th>
                  <th className="py-2 px-2">Severity</th>
                  <th className="py-2 px-2">Title</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 px-2 text-right">QA Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ppDeviations.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-2 font-mono font-semibold">{d.deviationNo}</td>
                    <td className="py-2 px-2 font-mono">{d.productionOrderNo}</td>
                    <td className="py-2 px-2 font-bold text-rose-600">{d.severity}</td>
                    <td className="py-2 px-2">{d.title}</td>
                    <td className="py-2 px-2 font-semibold">{d.status}</td>
                    <td className="py-2 px-2 text-right">
                      {canQmApprove && d.status !== 'CLOSED' ? (
                        <button
                          type="button"
                          onClick={() =>
                            void closePpDeviation({
                              deviationId: d.id,
                              rootCause: 'Compression turret drift corrected & re-verified',
                              capaRef: 'CAPA-PP-01',
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                        >
                          QA Close &amp; Clear Hold
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{d.qaApprovedBy || '—'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FG Handover (101) & Production Costing / KO88 Settlement */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <PackageCheck className="w-4 h-4 text-[#0A6ED1]" /> FG GR (101) &amp; Handover
            </div>
            {canPpEdit && activeOrder && (
              <div className="flex items-center gap-2">
                <input
                  value={packSize}
                  onChange={(e) => setPackSize(e.target.value)}
                  className="w-28 px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() =>
                    void postFgGoodsReceiptAndHandover({
                      productionOrderNo: activeOrder.orderNumber,
                      actualQty: Math.round(activeOrder.plannedQty * 0.99),
                      packSize,
                    })
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
                >
                  Post 101 Handover
                </button>
              </div>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            {ppFgHandovers.length === 0 ? (
              <p className="text-slate-400">No FG handover documents posted yet.</p>
            ) : (
              ppFgHandovers.map((h) => (
                <div key={h.id} className="flex items-center justify-between border border-slate-100 dark:border-slate-800 rounded px-2.5 py-1.5">
                  <div>
                    <div className="font-mono font-semibold">{h.handoverNo} · {h.matDoc101}</div>
                    <div className="text-[11px] text-slate-500">{h.productionOrderNo} · Batch {h.batchNumber} · BPR {h.bprNumber}</div>
                  </div>
                  <div className="text-right font-mono font-bold text-emerald-600">{h.qtyHandedOver} {h.uom}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Coins className="w-4 h-4 text-[#0A6ED1]" /> Costing &amp; Settlement (KO88)
            </div>
            {canCoApprove && activeOrder && (
              <button
                type="button"
                onClick={() => void calculateAndSettlePpOrderCost(activeOrder.orderNumber)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
              >
                Calculate &amp; Settle {activeOrder.orderNumber}
              </button>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            {ppOrderCostings.length === 0 ? (
              <p className="text-slate-400">No orders costed/settled yet.</p>
            ) : (
              ppOrderCostings.map((c) => (
                <div key={c.id} className="border border-slate-100 dark:border-slate-800 rounded px-2.5 py-2 space-y-0.5">
                  <div className="flex justify-between font-mono font-bold">
                    <span>{c.productionOrderNo} · {c.settlementDocNo}</span>
                    <span className="text-emerald-600">{c.status}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                    <span>Actual: ₹{c.totalActualCost.toLocaleString('en-IN')}</span>
                    <span>Var: {c.variancePct}%</span>
                    <span>Dr ₹{c.glDebitTotal} = Cr ₹{c.glCreditTotal}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
