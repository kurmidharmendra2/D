import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Edit3,
  Eye,
  FilePlus2,
  History,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { ELogEntry, ELogFieldDef, ELogStatus, ELogTemplate } from '../../types/erp';
import { ExportHistoryButton } from './ExportHistoryModal';

const CATEGORY_LABELS: Record<ELogTemplate['category'], string> = {
  EQUIPMENT_USAGE: 'Equipment Usage',
  AREA_CLEANING: 'Area Cleaning',
  CALIBRATION_BALANCE: 'Calibration / Balance',
  LINE_CLEARANCE: 'Line Clearance',
  TEMP_RH: 'Temperature / RH',
  CUSTOM: 'Custom Logbook',
};

const STATUS_BADGE: Record<ELogStatus, string> = {
  SUBMITTED: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-800',
  CHECKED: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-300 dark:border-sky-800',
  QA_APPROVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
  REJECTED: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800',
};

const STATUS_LABEL: Record<ELogStatus, string> = {
  SUBMITTED: 'Submitted / Completed',
  CHECKED: 'Verified by Supervisor',
  QA_APPROVED: 'Archived / QA Reviewed',
  REJECTED: 'Rejected',
};

const isTemplateApproved = (t: ELogTemplate) =>
  t.status === 'ACTIVE' || (t.status === undefined && t.active !== false);

export const ELogView: React.FC = () => {
  const {
    activeUser,
    isSuperSuperAdmin,
    can,
    eLogTemplates,
    eLogEntries,
    createELogTemplate,
    updateELogTemplate,
    approveELogTemplate,
    rejectELogTemplate,
    createELogEntry,
    checkELogEntry,
    approveELogEntry,
    rejectELogEntry,
    notify,
  } = useErp();

  const [tab, setTab] = useState<'entries' | 'templates'>('entries');
  const [search, setSearch] = useState('');
  const [templateFilter, setTemplateFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ELogStatus>('ALL');

  // New Entry Modal
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [equipmentOrAreaRef, setEquipmentOrAreaRef] = useState('');
  const [activityDate, setActivityDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryValues, setEntryValues] = useState<Record<string, string | number | boolean>>({});
  const [entryRemarks, setEntryRemarks] = useState('');

  // Inspect / Workflow Sign-Off Modal
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [signRemarks, setSignRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // New / Edit Template Modal
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplCode, setTplCode] = useState('');
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState<ELogTemplate['category']>('CUSTOM');
  const [tplDept, setTplDept] = useState(activeUser?.department || 'Production');
  const [tplDesc, setTplDesc] = useState('');
  const [tplFields, setTplFields] = useState<ELogFieldDef[]>([
    { key: 'observation', label: 'Observation / Reading', type: 'text', required: true },
  ]);

  const approvedTemplates = useMemo(
    () => eLogTemplates.filter((t) => isTemplateApproved(t) || isSuperSuperAdmin),
    [eLogTemplates, isSuperSuperAdmin]
  );

  const activeEntry: ELogEntry | null = useMemo(
    () => eLogEntries.find((e) => e.id === activeEntryId) ?? null,
    [eLogEntries, activeEntryId]
  );

  const selectedTemplate: ELogTemplate | undefined = useMemo(
    () => approvedTemplates.find((t) => t.id === selectedTemplateId) ?? approvedTemplates[0],
    [approvedTemplates, selectedTemplateId]
  );

  const canApproveTemplate =
    isSuperSuperAdmin || can('elog', 'approve') || can('qm', 'approve');

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eLogEntries.filter((e) => {
      if (templateFilter !== 'ALL' && e.templateId !== templateFilter) return false;
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (
        q &&
        !`${e.entryNo} ${e.templateCode} ${e.templateTitle} ${e.equipmentOrAreaRef} ${e.department} ${e.initiatedByName}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [eLogEntries, templateFilter, statusFilter, search]);

  const counts = useMemo(() => {
    return {
      total: eLogEntries.length,
      submitted: eLogEntries.filter((e) => e.status === 'SUBMITTED').length,
      checked: eLogEntries.filter((e) => e.status === 'CHECKED').length,
      approved: eLogEntries.filter((e) => e.status === 'QA_APPROVED').length,
    };
  }, [eLogEntries]);

  const openNewEntry = (tplId?: string) => {
    const target = eLogTemplates.find((t) => t.id === tplId) ?? eLogTemplates[0];
    if (!target) {
      notify('Create a logbook template first before initiating an entry.', 'error');
      return;
    }
    setSelectedTemplateId(target.id);
    const defaults: Record<string, string | number | boolean> = {};
    target.fields.forEach((f) => {
      if (f.type === 'boolean') defaults[f.key] = false;
      else if (f.type === 'select' && f.options?.length) defaults[f.key] = f.options[0];
      else defaults[f.key] = '';
    });
    setEntryValues(defaults);
    setEquipmentOrAreaRef('');
    setActivityDate(new Date().toISOString().slice(0, 10));
    setEntryRemarks('');
    setShowEntryModal(true);
  };

  const handleTemplateChange = (id: string) => {
    setSelectedTemplateId(id);
    const target = eLogTemplates.find((t) => t.id === id);
    const defaults: Record<string, string | number | boolean> = {};
    target?.fields.forEach((f) => {
      if (f.type === 'boolean') defaults[f.key] = false;
      else if (f.type === 'select' && f.options?.length) defaults[f.key] = f.options[0];
      else defaults[f.key] = '';
    });
    setEntryValues(defaults);
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;
    if (!equipmentOrAreaRef.trim()) {
      notify('Equipment / Area Reference is required.', 'error');
      return;
    }
    for (const f of selectedTemplate.fields) {
      const val = entryValues[f.key];
      if (f.required && (val === undefined || val === '' || val === null)) {
        notify(`Required field missing: ${f.label}`, 'error');
        return;
      }
    }
    setSubmitting(true);
    try {
      const created = await createELogEntry({
        templateId: selectedTemplate.id,
        department: selectedTemplate.department,
        equipmentOrAreaRef: equipmentOrAreaRef.trim(),
        activityDate,
        values: entryValues,
        remarks: entryRemarks.trim(),
      });
      if (created) {
        setShowEntryModal(false);
        setActiveEntryId(created.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheck = async (entry: ELogEntry) => {
    setSubmitting(true);
    try {
      const updated = await checkELogEntry(entry.id, signRemarks.trim() || undefined);
      if (updated) setSignRemarks('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (entry: ELogEntry) => {
    setSubmitting(true);
    try {
      const updated = await approveELogEntry(entry.id, signRemarks.trim() || undefined);
      if (updated) setSignRemarks('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async (entry: ELogEntry) => {
    if (!signRemarks.trim()) {
      notify('Please enter rejection remarks before rejecting an eLog entry.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await rejectELogEntry(entry.id, signRemarks.trim());
      if (updated) setSignRemarks('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddFieldRow = () => {
    setTplFields((prev) => [
      ...prev,
      { key: `field_${prev.length + 1}`, label: '', type: 'text', required: false },
    ]);
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplCode.trim() || !tplTitle.trim()) {
      notify('Template Code and Title are required.', 'error');
      return;
    }
    const cleanFields = tplFields
      .filter((f) => f.label.trim().length > 0)
      .map((f, idx) => ({
        ...f,
        key: f.label
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `field_${idx + 1}`,
      }));
    if (cleanFields.length === 0) {
      notify('Add at least one logbook field.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      let saved: ELogTemplate | null = null;
      if (editingTemplateId) {
        saved = await updateELogTemplate({
          templateId: editingTemplateId,
          title: tplTitle.trim(),
          category: tplCategory,
          department: tplDept.trim() || 'Operations',
          description: tplDesc.trim() || undefined,
          fields: cleanFields,
        });
      } else {
        saved = await createELogTemplate({
          templateCode: tplCode.trim().toUpperCase(),
          title: tplTitle.trim(),
          category: tplCategory,
          department: tplDept.trim() || 'Operations',
          description: tplDesc.trim() || undefined,
          fields: cleanFields,
        });
      }
      if (saved) {
        setShowTemplateModal(false);
        setEditingTemplateId(null);
        setTplCode('');
        setTplTitle('');
        setTplDesc('');
        setTplFields([{ key: 'observation', label: 'Observation / Reading', type: 'text', required: true }]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openEditTemplate = (tpl: ELogTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplCode(tpl.templateCode);
    setTplTitle(tpl.title);
    setTplCategory(tpl.category);
    setTplDept(tpl.department);
    setTplDesc(tpl.description || '');
    setTplFields(tpl.fields.map((f) => ({ ...f })));
    setShowTemplateModal(true);
  };

  const canCheckEntry = (entry: ELogEntry) => {
    if (entry.status !== 'SUBMITTED') return false;
    if (!isSuperSuperAdmin && !can('elog', 'edit') && !can('elog', 'approve')) return false;
    if (!isSuperSuperAdmin && entry.initiatedByUserId === activeUser?.id) return false;
    return true;
  };

  const canApproveEntry = (entry: ELogEntry) => {
    if (entry.status !== 'CHECKED') return false;
    if (!isSuperSuperAdmin && !can('elog', 'approve')) return false;
    if (
      !isSuperSuperAdmin &&
      (entry.initiatedByUserId === activeUser?.id || entry.checkedByUserId === activeUser?.id)
    ) {
      return false;
    }
    return true;
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-[#0A6ED1]/10 text-[#0A6ED1] dark:text-sky-400 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Electronic Logbook (eLog)
            </h2>
            <p className="text-xs text-slate-500">
              <span>
                QA approval is required only for creating/modifying master templates — daily entries save directly as Submitted / Completed.
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportHistoryButton activeModule="elog" label="Export History" />
          {can('elog', 'add') && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingTemplateId(null);
                  setTplCode('');
                  setTplTitle('');
                  setTplDesc('');
                  setTplFields([{ key: 'observation', label: 'Observation / Reading', type: 'text', required: true }]);
                  setShowTemplateModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>+ New Template</span>
              </button>
              <button
                type="button"
                onClick={() => openNewEntry()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Daily Log Entry</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Daily Entries', value: counts.total, tone: 'text-slate-900 dark:text-white' },
          { label: 'Submitted / Completed', value: counts.submitted, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Supervisor Verified', value: counts.checked, tone: 'text-sky-600 dark:text-sky-400' },
          {
            label: 'Templates Pending QA',
            value: eLogTemplates.filter((t) => !isTemplateApproved(t)).length,
            tone: 'text-amber-600 dark:text-amber-400',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3.5"
          >
            <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
            <div className={`text-xl font-bold font-mono tabular-data mt-1 ${kpi.tone}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('entries')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                tab === 'entries'
                  ? 'bg-[#0A6ED1] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Logbook Entries ({eLogEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('templates')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                tab === 'templates'
                  ? 'bg-[#0A6ED1] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Templates ({eLogTemplates.length})
            </button>
          </div>

          {tab === 'entries' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search entry, equipment, user..."
                  className="pl-8 pr-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded w-48"
                />
              </div>
              <select
                value={templateFilter}
                onChange={(e) => setTemplateFilter(e.target.value)}
                className="px-2 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
              >
                <option value="ALL">All Templates</option>
                {eLogTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.templateCode} — {t.title}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ELogStatus)}
                className="px-2 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
              >
                <option value="ALL">All Statuses</option>
                <option value="SUBMITTED">Submitted (Awaiting Check)</option>
                <option value="CHECKED">Checked (Awaiting QA)</option>
                <option value="QA_APPROVED">QA Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          )}
        </div>

        {tab === 'entries' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Entry No</th>
                  <th className="px-4 py-2.5 font-semibold">Logbook Template</th>
                  <th className="px-4 py-2.5 font-semibold">Equipment / Area</th>
                  <th className="px-4 py-2.5 font-semibold">Step 1: Initiated</th>
                  <th className="px-4 py-2.5 font-semibold">Step 2: Checked</th>
                  <th className="px-4 py-2.5 font-semibold">Step 3: QA Approved</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No electronic logbook entries recorded yet. Click <strong>+ New Log Entry</strong> to initiate one.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono font-bold text-[#0A6ED1] dark:text-sky-400 whitespace-nowrap">
                        {entry.entryNo}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">{entry.templateTitle}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {entry.templateCode} · {entry.department}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{entry.equipmentOrAreaRef}</div>
                        <div className="text-[10px] font-mono text-slate-500">{entry.activityDate}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{entry.initiatedByName}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(entry.initiatedAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {entry.checkedByName ? (
                          <>
                            <div className="font-medium text-slate-800 dark:text-slate-200">{entry.checkedByName}</div>
                            <div className="text-[10px] text-slate-500">
                              {entry.checkedAt ? new Date(entry.checkedAt).toLocaleString() : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {entry.qaApprovedByName ? (
                          <>
                            <div className="font-medium text-emerald-700 dark:text-emerald-400">{entry.qaApprovedByName}</div>
                            <div className="text-[10px] text-slate-500">
                              {entry.qaApprovedAt ? new Date(entry.qaApprovedAt).toLocaleString() : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${STATUS_BADGE[entry.status]}`}>
                          {STATUS_LABEL[entry.status]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveEntryId(entry.id);
                            setSignRemarks('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {canCheckEntry(entry)
                            ? 'Check'
                            : canApproveEntry(entry)
                            ? 'QA Approve'
                            : 'View'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {eLogTemplates.map((tpl) => {
              const approved = isTemplateApproved(tpl);
              const rejected = tpl.status === 'REJECTED';
              return (
                <div
                  key={tpl.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 bg-slate-50/50 dark:bg-slate-950/50 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold text-[#0A6ED1] dark:text-sky-400">
                        {tpl.templateCode} · v{tpl.version || '1.0'}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                          approved
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                            : rejected
                            ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                            : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        {approved ? 'Active (QA Approved)' : rejected ? 'Rejected' : 'Pending QA Approval'}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">{tpl.title}</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      <span>{CATEGORY_LABELS[tpl.category]} · Dept: {tpl.department} · {tpl.fields.length} field(s)</span>
                    </p>
                    {tpl.description && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">{tpl.description}</p>
                    )}
                    {tpl.qaApprovedByName && (
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-1.5 font-mono">
                        QA: {tpl.qaApprovedByName}
                        {tpl.qaApprovedAt ? ` · ${new Date(tpl.qaApprovedAt).toLocaleDateString()}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {can('elog', 'add') && (
                      approved || isSuperSuperAdmin ? (
                        <button
                          type="button"
                          onClick={() => openNewEntry(tpl.id)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Record Daily Entry</span>
                        </button>
                      ) : (
                        <div className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded bg-amber-100/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Locked — Pending QA Approval</span>
                        </div>
                      )
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {can('elog', 'edit') && (
                        <button
                          type="button"
                          onClick={() => openEditTemplate(tpl)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-white dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </button>
                      )}
                      {!approved && canApproveTemplate && (
                        <>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={async () => {
                              setSubmitting(true);
                              try {
                                await approveELogTemplate(tpl.id, 'Structure reviewed and approved by QA.');
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <ShieldCheck className="w-3 h-3" /> QA Approve
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={async () => {
                              setSubmitting(true);
                              try {
                                await rejectELogTemplate(tpl.id, 'Returned for revision by QA.');
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold rounded bg-rose-600 hover:bg-rose-700 text-white"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* New Entry Modal */}
      {showEntryModal && selectedTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitEntry}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  <span>Daily Operational Log Entry</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  <span>Saves immediately as Submitted / Completed — no QA approval required for daily entries.</span>
                </p>
              </div>
              <button type="button" onClick={() => setShowEntryModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Active QA-Approved Template *</span>
                  <select
                    value={selectedTemplate.id}
                    onChange={(e) => handleTemplateChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    {approvedTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.templateCode} — {t.title} ({t.department}){!isTemplateApproved(t) ? ' [PENDING QA]' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Equipment / Area / Balance Ref *</span>
                  <input
                    required
                    type="text"
                    value={equipmentOrAreaRef}
                    onChange={(e) => setEquipmentOrAreaRef(e.target.value)}
                    placeholder="e.g., EQ-BLD-01 / Granulation Room 2"
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Activity Date *</span>
                  <input
                    required
                    type="date"
                    value={activityDate}
                    onChange={(e) => setActivityDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Logbook Parameters ({selectedTemplate.fields.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedTemplate.fields.map((field) => (
                    <label key={field.key} className="space-y-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {field.label}
                        {field.unit ? ` (${field.unit})` : ''}
                        {field.required ? ' *' : ''}
                      </span>
                      {field.type === 'select' ? (
                        <select
                          required={field.required}
                          value={String(entryValues[field.key] ?? '')}
                          onChange={(e) => setEntryValues((p) => ({ ...p, [field.key]: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                        >
                          {(field.options ?? []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'boolean' ? (
                        <div className="flex items-center gap-2 py-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(entryValues[field.key])}
                            onChange={(e) => setEntryValues((p) => ({ ...p, [field.key]: e.target.checked }))}
                          />
                          <span className="text-slate-600 dark:text-slate-300">Verified / Compliant</span>
                        </div>
                      ) : (
                        <input
                          required={field.required}
                          type={field.type === 'number' ? 'number' : field.type === 'datetime' ? 'datetime-local' : 'text'}
                          step={field.type === 'number' ? 'any' : undefined}
                          value={String(entryValues[field.key] ?? '')}
                          onChange={(e) =>
                            setEntryValues((p) => ({
                              ...p,
                              [field.key]: field.type === 'number' ? e.target.value : e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      )}
                    </label>
                  ))}
                </div>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Initiator Remarks</span>
                <textarea
                  rows={2}
                  value={entryRemarks}
                  onChange={(e) => setEntryRemarks(e.target.value)}
                  placeholder="Optional observation or batch cross-reference..."
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                />
              </label>

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-2.5 text-[11px] text-slate-500">
                Auto-captured electronic signature: <strong>{activeUser?.name}</strong> ({activeUser?.roleTitle}) · Timestamp captured on server.
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] disabled:opacity-60 text-white"
              >
                {submitting ? 'Submitting...' : 'Submit & Lock Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inspect & 3-Tier Sign-Off Modal */}
      {activeEntry && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="font-mono text-[#0A6ED1] dark:text-sky-400">{activeEntry.entryNo}</span>
                  <span>{activeEntry.templateTitle}</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activeEntry.templateCode} · {activeEntry.equipmentOrAreaRef} · {activeEntry.activityDate}
                </p>
              </div>
              <button type="button" onClick={() => setActiveEntryId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* 3-Tier Timeline */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-2.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <ClipboardCheck className="w-3.5 h-3.5" /> Step 1: Initiated
                  </div>
                  <div className="font-semibold mt-1">{activeEntry.initiatedByName}</div>
                  <div className="text-[10px] text-slate-500">{new Date(activeEntry.initiatedAt).toLocaleString()}</div>
                </div>
                <div
                  className={`p-2.5 rounded border ${
                    activeEntry.checkedByName
                      ? 'border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Step 2: Superior Check
                  </div>
                  <div className="font-semibold mt-1">{activeEntry.checkedByName || 'Pending'}</div>
                  <div className="text-[10px] text-slate-500">
                    {activeEntry.checkedAt ? new Date(activeEntry.checkedAt).toLocaleString() : 'Awaiting distinct user'}
                  </div>
                </div>
                <div
                  className={`p-2.5 rounded border ${
                    activeEntry.qaApprovedByName
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> Step 3: QA Approval
                  </div>
                  <div className="font-semibold mt-1">{activeEntry.qaApprovedByName || 'Pending'}</div>
                  <div className="text-[10px] text-slate-500">
                    {activeEntry.qaApprovedAt ? new Date(activeEntry.qaApprovedAt).toLocaleString() : 'Awaiting QA approver'}
                  </div>
                </div>
              </div>

              {/* Recorded Values */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Recorded Parameters (Immutable)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(activeEntry.values).map(([k, v]) => (
                    <div
                      key={k}
                      className="px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    >
                      <div className="text-[10px] uppercase text-slate-500 font-semibold">{k.replace(/_/g, ' ')}</div>
                      <div className="font-medium text-slate-900 dark:text-white mt-0.5">
                        {typeof v === 'boolean' ? (v ? 'YES / VERIFIED' : 'NO') : String(v || '—')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Workflow Action Controls */}
              {(activeEntry.status === 'SUBMITTED' || activeEntry.status === 'CHECKED') && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Sign-Off / Rejection Remarks
                    </span>
                    <textarea
                      rows={2}
                      value={signRemarks}
                      onChange={(e) => setSignRemarks(e.target.value)}
                      placeholder="Enter verification remarks (mandatory if rejecting)..."
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {canCheckEntry(activeEntry) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleCheck(activeEntry)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Step 2: Verify & Check
                      </button>
                    )}
                    {canApproveEntry(activeEntry) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleApprove(activeEntry)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Step 3: Final QA Approve
                      </button>
                    )}
                    {(canCheckEntry(activeEntry) || canApproveEntry(activeEntry)) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReject(activeEntry)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject Entry
                      </button>
                    )}
                    {!canCheckEntry(activeEntry) && !canApproveEntry(activeEntry) && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-400">
                        Maker-Checker Lock: A different authorized user must execute the next sign-off stage.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Immutable Audit Trail */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Immutable Entry Audit Trail
                </div>
                <div className="space-y-1.5">
                  {activeEntry.auditTrail.map((log, idx) => (
                    <div
                      key={`${log.timestamp}-${idx}`}
                      className="px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{log.stage}</span>{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{log.userName}</span>{' '}
                        <span className="text-slate-500">({log.userRole})</span>
                        {log.remarks && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{log.remarks}</div>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Template Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTemplate}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  <span>{editingTemplateId ? 'Modify Master Template (Requires QA Re-Approval)' : 'Create Master eLog Template (Pending QA Approval)'}</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  <span>Saving sets status to Pending QA Approval until an authorized QA user approves and activates this version.</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowTemplateModal(false);
                  setEditingTemplateId(null);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold">Template Code *</span>
                  <input
                    required
                    disabled={Boolean(editingTemplateId)}
                    value={tplCode}
                    onChange={(e) => setTplCode(e.target.value)}
                    placeholder="e.g., ELG-HVAC-06"
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded font-mono disabled:opacity-60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Category</span>
                  <select
                    value={tplCategory}
                    onChange={(e) => setTplCategory(e.target.value as ELogTemplate['category'])}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold">Logbook Title *</span>
                  <input
                    required
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="e.g., HVAC Differential Pressure Log"
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Department</span>
                  <input
                    value={tplDept}
                    onChange={(e) => setTplDept(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Description</span>
                  <input
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    placeholder="SOP ref or purpose"
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-slate-500">
                    Dynamic Fields
                  </span>
                  <button
                    type="button"
                    onClick={handleAddFieldRow}
                    className="text-[#0A6ED1] dark:text-sky-400 font-semibold hover:underline"
                  >
                    + Add Field
                  </button>
                </div>
                {tplFields.map((f, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={f.label}
                      onChange={(e) =>
                        setTplFields((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                        )
                      }
                      placeholder="Field label"
                      className="col-span-5 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                    />
                    <select
                      value={f.type}
                      onChange={(e) =>
                        setTplFields((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, type: e.target.value as ELogFieldDef['type'] } : item
                          )
                        )
                      }
                      className="col-span-3 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="boolean">Checkbox</option>
                      <option value="datetime">Date/Time</option>
                    </select>
                    <input
                      value={f.unit ?? ''}
                      onChange={(e) =>
                        setTplFields((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, unit: e.target.value } : item))
                        )
                      }
                      placeholder="Unit"
                      className="col-span-2 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                    />
                    <label className="col-span-1 flex items-center justify-center" title="Required">
                      <input
                        type="checkbox"
                        checked={Boolean(f.required)}
                        onChange={(e) =>
                          setTplFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, required: e.target.checked } : item))
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setTplFields((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-rose-500 hover:text-rose-700 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] disabled:opacity-60 text-white"
              >
                {submitting ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
