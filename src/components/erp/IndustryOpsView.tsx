import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { getIndustryPresetForIndustry } from '../../utils/erpGovernance';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import type { IndustryOpsRecord } from '../../types/erp';

const CORE_CROSS_INDUSTRY_STACK = [
  { code: 'ERP Core', desc: 'Finance, Accounting, Supply Chain & Procurement' },
  { code: 'HCM / HRMS', desc: 'Payroll, Recruitment, Attendance & HR Letters' },
  { code: 'CRM', desc: 'Sales Pipeline, Quotations & Customer Support' },
  { code: 'BI & Analytics', desc: 'Executive Dashboards, KPIs & Reporting' },
  { code: 'DMS & Collab', desc: 'Controlled Documents, SOPs & Version Vault' },
  { code: 'GRC', desc: 'Governance, Risk, Audit Trails & Compliance' },
];

type SectorKey = 'PHARMA' | 'AUTO' | 'MFG' | 'IT' | 'SERVICES' | 'MARKETING';

const SECTOR_MODULE_SUITES: Record<SectorKey, { label: string; modules: string[] }> = {
  PHARMA: {
    label: 'Pharmaceutical & Life Sciences',
    modules: ['QMS', 'LIMS', 'MES / eBMR', 'RIM', 'Pharmacovigilance', 'Serialization & Track-and-Trace'],
  },
  AUTO: {
    label: 'Automobile & Automotive Components',
    modules: ['PLM', 'CAD / CAM / CAE Spec Repo', 'SCM & JIT / JIS', 'DMS (Dealer Mgmt)', 'Connected Vehicle / Telematics'],
  },
  MFG: {
    label: 'General Manufacturing',
    modules: ['MES', 'WMS', 'EAM / CMMS', 'SCADA / IIoT Telemetry', 'APS (Advanced Planning)'],
  },
  IT: {
    label: 'IT & Software',
    modules: ['ALM & Agile', 'VCS & CI / CD', 'ITSM', 'Cloud & DevOps Observability', 'IAM & Cybersecurity'],
  },
  SERVICES: {
    label: 'Services',
    modules: ['PSA (Professional Services)', 'FSM (Field Service)', 'CLM (Contract Lifecycle)', 'TMS (Transport / Time Mgmt)'],
  },
  MARKETING: {
    label: 'Marketing, Advertising & Media',
    modules: ['Marketing Automation', 'DAM (Digital Assets)', 'CMS & DXP', 'AdTech & Social Media Planner'],
  },
};

function resolveSectorKey(industry?: string): SectorKey {
  const txt = (industry || '').toLowerCase();
  if (txt.includes('pharma') || txt.includes('bio') || txt.includes('health') || txt.includes('life')) return 'PHARMA';
  if (txt.includes('auto') || txt.includes('vehicle') || txt.includes('motor')) return 'AUTO';
  if (txt.includes('it') || txt.includes('soft') || txt.includes('tech') || txt.includes('saas')) return 'IT';
  if (txt.includes('market') || txt.includes('media') || txt.includes('advert') || txt.includes('agency')) return 'MARKETING';
  if (txt.includes('service') || txt.includes('consult') || txt.includes('logistic')) return 'SERVICES';
  return 'MFG';
}

export const IndustryOpsView: React.FC = () => {
  const {
    activeOrganisation,
    can,
    getModuleLabel,
    industryOpsRecords,
    createIndustryOpsRecord,
    updateIndustryOpsStatus,
    deleteRecord,
  } = useErp();

  const preset = useMemo(
    () => getIndustryPresetForIndustry(activeOrganisation?.industry),
    [activeOrganisation?.industry]
  );
  const sectorKey = useMemo(() => resolveSectorKey(activeOrganisation?.industry), [activeOrganisation?.industry]);
  const sectorSuite = SECTOR_MODULE_SUITES[sectorKey];
  const [selectedSectorModule, setSelectedSectorModule] = useState<string>('ALL');

  const canAdd = can('industry_ops', 'add');
  const canEdit = can('industry_ops', 'edit');
  const canDelete = can('industry_ops', 'delete');

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: preset.specializedModuleTitle,
    refCode: '',
    ownerName: '',
    metricLabel:
      preset.specializedModuleMode === 'PHARMA_STABILITY_PV'
        ? 'Assay / Severity'
        : preset.specializedModuleMode === 'LOGISTICS_FLEET_COLDCHAIN'
          ? 'Temp Range (°C)'
          : preset.specializedModuleMode === 'CONSTRUCTION_BOQ_SITE'
            ? 'BOQ Complete %'
            : preset.specializedModuleMode === 'IT_SPRINT_SLA'
              ? 'SLA Adherence'
              : preset.specializedModuleMode === 'RETAIL_POS_DEALER'
                ? 'Promo / Margin'
                : 'Calibration Status',
    metricValue: '',
    secondaryValue: '',
    targetDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    status: 'ACTIVE' as IndustryOpsRecord['status'],
    notes: '',
  });

  const scopedRecords = useMemo(
    () =>
      industryOpsRecords.filter((r) => {
        const modeOk = r.mode === preset.specializedModuleMode || industryOpsRecords.length <= 5;
        if (!modeOk) return false;
        if (selectedSectorModule !== 'ALL') {
          return r.category.toLowerCase() === selectedSectorModule.toLowerCase();
        }
        return true;
      }),
    [industryOpsRecords, preset.specializedModuleMode, selectedSectorModule]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#0A6ED1]" />
            {getModuleLabel('industry_ops', preset.specializedModuleTitle)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Auto-provisioned for <strong>{preset.label}</strong> ({activeOrganisation?.organisation_id}) · {preset.description}
          </p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Entry
          </button>
        )}
      </div>

      {/* Organization-Type Adaptive Enterprise Suite Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Core Cross-Industry Stack (Active for All Organisations)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CORE_CROSS_INDUSTRY_STACK.map((item) => (
              <div key={item.code} className="border border-slate-200 dark:border-slate-800 rounded px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950/60">
                <div className="text-xs font-bold text-[#0A6ED1] dark:text-sky-400">{item.code}</div>
                <div className="text-[10px] text-slate-500 truncate" title={item.desc}>{item.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Sector Execution Modules — {sectorSuite.label}
            </span>
            {selectedSectorModule !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedSectorModule('ALL')}
                className="text-[10px] font-semibold text-[#0A6ED1] hover:underline"
              >
                Show All
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {sectorSuite.modules.map((mod) => {
              const active = selectedSectorModule === mod;
              return (
                <button
                  key={mod}
                  type="button"
                  onClick={() => {
                    setSelectedSectorModule(active ? 'ALL' : mod);
                    setForm((f) => ({ ...f, category: mod }));
                  }}
                  className={`px-2.5 py-1.5 rounded border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#0A6ED1]'
                  }`}
                >
                  {mod}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
              <th className="py-2.5 px-3">Code &amp; Title</th>
              <th className="py-2.5 px-3">Category &amp; Ref</th>
              <th className="py-2.5 px-3">Owner</th>
              <th className="py-2.5 px-3">Key Metric</th>
              <th className="py-2.5 px-3">Target Date</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions &amp; Docs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {scopedRecords.map((rec) => (
              <tr key={rec.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                <td className="py-2.5 px-3">
                  <div className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{rec.recordCode}</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{rec.title}</div>
                  {rec.notes && <div className="text-[11px] text-slate-500 max-w-xs truncate">{rec.notes}</div>}
                </td>
                <td className="py-2.5 px-3">
                  <div>{rec.category}</div>
                  <div className="text-[11px] font-mono text-slate-500">Ref: {rec.refCode}</div>
                </td>
                <td className="py-2.5 px-3">{rec.ownerName}</td>
                <td className="py-2.5 px-3">
                  <div className="font-semibold tabular-data">{rec.metricLabel}: {rec.metricValue}</div>
                  {rec.secondaryValue && <div className="text-[11px] text-slate-500">{rec.secondaryValue}</div>}
                </td>
                <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">{rec.targetDate}</td>
                <td className="py-2.5 px-3">
                  <span
                    className={`font-bold ${
                      rec.status === 'COMPLETED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : rec.status === 'ALERT'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#0A6ED1] dark:text-sky-400'
                    }`}
                  >
                    {rec.status}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex items-center gap-1.5 justify-end">
                    <DocumentAttachmentsButton module="industry_ops" recordRef={rec.recordCode} />
                    {canEdit && rec.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() => updateIndustryOpsStatus(rec.id, 'COMPLETED')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Complete
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteRecord('industry_ops', 'industryOpsRecords', rec.id)}
                        className="p-1 text-rose-600 border border-rose-300 dark:border-rose-800 rounded"
                        title="Delete record"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {scopedRecords.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  No records yet for {preset.specializedModuleTitle}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">New {preset.specializedModuleTitle} Entry</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Title *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Linked Ref Code</label>
                <input
                  value={form.refCode}
                  onChange={(e) => setForm({ ...form, refCode: e.target.value })}
                  placeholder="Batch / EQP / Site / Route"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{form.metricLabel}</label>
                <input
                  value={form.metricValue}
                  onChange={(e) => setForm({ ...form, metricValue: e.target.value })}
                  placeholder="Value"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Target Date</label>
                <input
                  type="date"
                  value={form.targetDate}
                  onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Notes / Observations</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!form.title.trim()) return;
                  createIndustryOpsRecord({ ...form, mode: preset.specializedModuleMode });
                  setShowModal(false);
                  setForm({ ...form, title: '', refCode: '', metricValue: '', notes: '' });
                }}
                className="px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
