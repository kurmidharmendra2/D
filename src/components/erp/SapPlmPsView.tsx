import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Beaker,
  Briefcase,
  FlaskRound,
  FolderKanban,
  Plus,
  Thermometer,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { WbsTask } from '../../types/erp';

type SubTab = 'formulas' | 'trials' | 'stability' | 'capex' | 'wbs';

export const SapPlmPsView: React.FC<{ initialTab?: 'plm' | 'ps' }> = ({ initialTab = 'plm' }) => {
  const {
    activeUser,
    industryProfile,
    can,
    plmFormulas,
    plmTrials,
    stabilityStudies,
    capexProjects,
    wbsTasks,
    costCenters,
    createPlmFormula,
    promotePlmToBom,
    createCapexProject,
    recordCapexSpend,
  } = useErp();

  const [tab, setTab] = useState<SubTab>(initialTab === 'ps' ? 'capex' : 'formulas');
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [showCapexModal, setShowCapexModal] = useState(false);
  const [spendTarget, setSpendTarget] = useState<WbsTask | null>(null);
  const [spendAmt, setSpendAmt] = useState(125000);
  const [spendNote, setSpendNote] = useState('Vendor milestone billing settled');

  useEffect(() => {
    setTab(initialTab === 'ps' ? 'capex' : 'formulas');
  }, [initialTab]);

  const [formulaForm, setFormulaForm] = useState({
    formulaCode: `RD-FRM-${Math.floor(110 + Math.random() * 880)}`,
    productName: '',
    therapeuticOrUse: 'Analgesic Solid Oral',
    version: '1.0',
    batchSize: 5000,
    uom: 'Tablets',
    status: 'APPROVED' as const,
  });

  const [capexForm, setCapexForm] = useState({
    projectCode: `CAPEX-2026-${Math.floor(10 + Math.random() * 89)}`,
    name: '',
    costCenterCode: costCenters[0]?.code ?? 'CC-PS-01',
    managerName: activeUser?.name ?? 'Project Manager',
    totalBudget: 2500000,
    spentAmount: 0,
    progressPct: 10,
    targetEndDate: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    status: 'ACTIVE' as const,
  });

  const canPlmAdd = can('plm', 'add');
  const canPlmApprove = can('plm', 'approve');
  const canPsAdd = can('ps', 'add');
  const canPsEdit = can('ps', 'edit');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Product Lifecycle Management (R&D) & Project Management (CapEx Project Systems)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {industryProfile.formulaLabel} &amp; R&amp;D (1-click promotion to active {industryProfile.productionLabel}) · WBS CapEx Project spend synced to Finance & Accounting/CO
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canPlmAdd && (tab === 'formulas' || tab === 'trials' || tab === 'stability') && (
            <button type="button" onClick={() => setShowFormulaModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5" />
              New R&D Formula
            </button>
          )}
          {canPsAdd && (tab === 'capex' || tab === 'wbs') && (
            <button type="button" onClick={() => setShowCapexModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5" />
              New CapEx Project
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'formulas' as const, label: `R&D Formulations (${plmFormulas.length})`, icon: Beaker },
          { id: 'trials' as const, label: `Trial Batches (${plmTrials.length})`, icon: FlaskRound },
          { id: 'stability' as const, label: `Stability Studies (${stabilityStudies.length})`, icon: Thermometer },
          { id: 'capex' as const, label: `CapEx Projects (${capexProjects.length})`, icon: Briefcase },
          { id: 'wbs' as const, label: `WBS Tasks & Spend (${wbsTasks.length})`, icon: FolderKanban },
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

      {/* Formulations */}
      {tab === 'formulas' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {plmFormulas.map((f) => (
            <div key={f.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-xs font-bold text-[#0A6ED1] dark:text-sky-400">
                    {f.formulaCode} · v{f.version}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{f.productName}</div>
                  <div className="text-[11px] text-slate-500">{f.therapeuticOrUse} · Batch Size: {f.batchSize.toLocaleString('en-IN')} {f.uom}</div>
                </div>
                <span className={`text-xs font-semibold ${f.status === 'PROMOTED_TO_BOM' || f.status === 'APPROVED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
                  {f.status.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs space-y-1">
                {f.components.map((c) => (
                  <div key={c.materialCode} className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>{c.materialName}</span>
                    <span className="font-mono tabular-data">{c.qtyPerBatch} {c.uom}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] font-mono text-slate-500">
                  {f.promotedBomCode ? `Promoted BOM: ${f.promotedBomCode}` : 'Not yet in Production'}
                </span>
                {canPlmApprove && f.status !== 'PROMOTED_TO_BOM' && (
                  <button
                    type="button"
                    onClick={() => promotePlmToBom(f.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap shrink-0"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Promote to Production BOM
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Trials */}
      {tab === 'trials' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Trial Code</th>
                <th className="py-2.5 px-3">Formula & Product</th>
                <th className="py-2.5 px-3">Trial Date</th>
                <th className="py-2.5 px-3 text-right">Yield %</th>
                <th className="py-2.5 px-3">Observations</th>
                <th className="py-2.5 px-3">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {plmTrials.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{t.trialCode}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{t.productName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{t.formulaCode}</div>
                  </td>
                  <td className="py-2.5 px-3 tabular-data">{t.trialDate}</td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">{t.yieldPct}%</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{t.observations}</td>
                  <td className="py-2.5 px-3 font-bold">
                    <span className={t.outcome === 'PASS' ? 'text-emerald-600' : 'text-amber-600'}>{t.outcome}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Stability */}
      {tab === 'stability' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Study Code</th>
                <th className="py-2.5 px-3">Formula / Batch</th>
                <th className="py-2.5 px-3">Chamber Condition</th>
                <th className="py-2.5 px-3">Timepoint</th>
                <th className="py-2.5 px-3 text-right">Assay %</th>
                <th className="py-2.5 px-3">Next Pull</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stabilityStudies.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{s.studyCode}</td>
                  <td className="py-2.5 px-3 font-mono">{s.formulaCode} · {s.batchNo}</td>
                  <td className="py-2.5 px-3">{s.condition}</td>
                  <td className="py-2.5 px-3 font-semibold">{s.timepoint}</td>
                  <td className="py-2.5 px-3 text-right tabular-data font-bold">{s.assayPct}%</td>
                  <td className="py-2.5 px-3 tabular-data">{s.nextPullDate}</td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={s.status === 'COMPLIANT' ? 'text-emerald-600' : 'text-rose-600'}>{s.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* CapEx Projects */}
      {tab === 'capex' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {capexProjects.map((p) => {
            const spendPct = p.totalBudget ? Math.min(100, Math.round((p.spentAmount / p.totalBudget) * 100)) : 0;
            return (
              <div key={p.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#0A6ED1] dark:text-sky-400">{p.projectCode} · {p.costCenterCode}</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{p.name}</div>
                    <div className="text-[11px] text-slate-500">PM: {p.managerName} · Target: {p.targetEndDate}</div>
                  </div>
                  <span className="text-xs font-semibold text-emerald-600">{p.status}</span>
                </div>
                <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                  <div className="h-full bg-[#0A6ED1]" style={{ width: `${spendPct}%` }} />
                </div>
                <div className="flex justify-between text-xs tabular-data">
                  <span>Spent: <strong>₹{p.spentAmount.toLocaleString('en-IN')}</strong> ({spendPct}%)</span>
                  <span>Budget: <strong>₹{p.totalBudget.toLocaleString('en-IN')}</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* WBS Tasks */}
      {tab === 'wbs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">WBS Code</th>
                <th className="py-2.5 px-3">Project & Deliverable</th>
                <th className="py-2.5 px-3">Owner</th>
                <th className="py-2.5 px-3 text-right">Actual / Budget</th>
                <th className="py-2.5 px-3">Milestone</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {wbsTasks.map((w) => (
                <tr key={w.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{w.wbsCode}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{w.title}</div>
                    <div className="text-[11px] font-mono text-slate-500">{w.projectCode}</div>
                  </td>
                  <td className="py-2.5 px-3">{w.ownerName}</td>
                  <td className="py-2.5 px-3 text-right tabular-data">
                    <strong>₹{w.actualCost.toLocaleString('en-IN')}</strong> / ₹{w.budgetAllocated.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 tabular-data">{w.milestoneDate}</td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={w.status === 'COMPLETED' ? 'text-emerald-600' : 'text-sky-600'}>{w.status.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {canPsEdit && (
                      <button
                        type="button"
                        onClick={() => setSpendTarget(w)}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0"
                      >
                        Record Spend (FI/CO)
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      {showFormulaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">New R&D Formulation</h3>
              <button type="button" onClick={() => setShowFormulaModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Formula Code</label><input value={formulaForm.formulaCode} onChange={(e) => setFormulaForm({ ...formulaForm, formulaCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Batch Size</label><input type="number" value={formulaForm.batchSize} onChange={(e) => setFormulaForm({ ...formulaForm, batchSize: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Product Name</label><input value={formulaForm.productName} onChange={(e) => setFormulaForm({ ...formulaForm, productName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowFormulaModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!formulaForm.productName.trim()) return;
                  createPlmFormula({
                    ...formulaForm,
                    components: [
                      { materialCode: 'RM-101', materialName: 'Paracetamol IP API Grade', materialType: 'RM', qtyPerBatch: 120, uom: 'KG' },
                      { materialCode: 'PM-301', materialName: 'Alu-PVC Blister Foil 250mm', materialType: 'PM', qtyPerBatch: 40, uom: 'KG' },
                    ],
                  });
                  setShowFormulaModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Formula
              </button>
            </div>
          </div>
        </div>
      )}

      {showCapexModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">New CapEx Project</h3>
              <button type="button" onClick={() => setShowCapexModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Project Code</label><input value={capexForm.projectCode} onChange={(e) => setCapexForm({ ...capexForm, projectCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Budget (₹)</label><input type="number" value={capexForm.totalBudget} onChange={(e) => setCapexForm({ ...capexForm, totalBudget: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Project Name</label><input value={capexForm.name} onChange={(e) => setCapexForm({ ...capexForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCapexModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!capexForm.name.trim()) return; createCapexProject(capexForm); setShowCapexModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Create Project</button>
            </div>
          </div>
        </div>
      )}

      {spendTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Record CapEx Spend — {spendTarget.wbsCode}</h3>
              <button type="button" onClick={() => setSpendTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block font-semibold mb-1">Amount (₹)</label><input type="number" value={spendAmt} onChange={(e) => setSpendAmt(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">FI/CO Narration</label><input value={spendNote} onChange={(e) => setSpendNote(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSpendTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { recordCapexSpend(spendTarget.id, spendAmt, spendNote); setSpendTarget(null); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Post to FI & CO</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
