import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  HelpCircle,
  Lock,
  MonitorUp,
  Plus,
  Printer,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  ENTERPRISE_SUITE_MODULES,
  SUITE_FAQ_ENTRIES,
  SUITE_MODULE_MAP,
  type SuiteModuleKey,
} from '../../config/enterpriseSuite.config';
import type { ModuleKey, SuiteRecord } from '../../types/erp';
import { ESignApprovalModal } from './ESignApprovalModal';

interface EnterpriseSuiteViewProps {
  moduleKey: SuiteModuleKey;
  onNavigateModule: (mod: ModuleKey) => void;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatFixed(val: number | undefined, decimals = 2): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function statusBadgeClass(status: string): string {
  if (/APPROVED|EFFECTIVE|RELEASED|CLOSED|VERIFIED|COMPLIANT|LIVE|ACTIVE|DELIVERED|ONLINE|PASS|PUBLISHED|LOCKED/i.test(status)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
  }
  if (/OOS|OVERDUE|CRITICAL|HIGH|ALERT|RECALL|HOLD|REJECTED|REVOKED|BLOCKED|EXPIRED/i.test(status)) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
  }
  if (/REVIEW|PENDING|REQUESTED|DUE|PROGRESS|AT_RISK|ACTION_REQUIRED|CHECKED_OUT|ROTATION/i.test(status)) {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
  }
  return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800';
}

export const EnterpriseSuiteView: React.FC<EnterpriseSuiteViewProps> = ({
  moduleKey,
  onNavigateModule,
}) => {
  const def = SUITE_MODULE_MAP[moduleKey];
  const {
    activeUser,
    activeOrganisation,
    activeOrgId,
    isGuestMode,
    can,
    suiteRecords = [],
    auditLogs = [],
    purchaseOrders = [],
    purchaseRequisitions = [],
    stockBatches = [],
    vendors = [],
    customers = [],
    equipment = [],
    sops = [],
    qcLots = [],
    deviations = [],
    capas = [],
    apInvoices = [],
    arInvoices = [],
    productionOrders = [],
    employees = [],
    calibrationRecords = [],
    createSuiteRecord,
    updateSuiteRecord,
    deleteSuiteRecord,
    runSuiteAction,
    refreshActiveUserStatus,
    askHelpingBot,
    notify,
  } = useErp();

  const canAdd = can(moduleKey, 'add');
  const canEdit = can(moduleKey, 'edit');
  const canDelete = can(moduleKey, 'delete');
  const canPrint = can(moduleKey, 'print');
  const canApprove = can(moduleKey, 'approve');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SuiteRecord | null>(null);
  const [esignTarget, setEsignTarget] = useState<SuiteRecord | null>(null);
  const [printPreviewRecord, setPrintPreviewRecord] = useState<SuiteRecord | null>(null);
  const [masterTab, setMasterTab] = useState<'materials' | 'vendors' | 'customers' | 'equipment' | 'sops'>('materials');
  const [faqQuery, setFaqQuery] = useState('');
  const [faqCat, setFaqCat] = useState('ALL');
  const [gptScope, setGptScope] = useState<string>(moduleKey);
  const [gptPrompt, setGptPrompt] = useState('');
  const [gptLoading, setGptLoading] = useState(false);
  const [gptHistory, setGptHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string; mode?: string }>>([]);
  const [screenStreamActive, setScreenStreamActive] = useState(false);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formStatus, setFormStatus] = useState(def.statusOptions[0]);
  const [formDept, setFormDept] = useState(activeUser?.department || 'Operations');
  const [formOwner, setFormOwner] = useState(activeUser?.name || '');
  const [formAmount, setFormAmount] = useState('');
  const [formQty, setFormQty] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formVersion, setFormVersion] = useState('v1.0');
  const [formData, setFormData] = useState<Record<string, string>>({});

  const records = useMemo(
    () =>
      suiteRecords.filter(
        (r) => r.moduleKey === moduleKey && r.organisation_id === activeOrgId && !r.isDeleted
      ),
    [suiteRecords, moduleKey, activeOrgId]
  );

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.recordCode.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        JSON.stringify(r.data).toLowerCase().includes(q)
      );
    });
  }, [records, search, statusFilter]);

  const approvedCount = records.filter((r) =>
    /APPROVED|EFFECTIVE|RELEASED|CLOSED|VERIFIED|COMPLIANT|LIVE|ACTIVE|DELIVERED|ONLINE|LOCKED/i.test(r.status)
  ).length;
  const totalAmount = records.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormTitle('');
    setFormStatus(def.statusOptions[0]);
    setFormDept(activeUser?.department || 'Operations');
    setFormOwner(activeUser?.name || '');
    setFormAmount('');
    setFormQty('');
    setFormDueDate('');
    setFormVersion('v1.0');
    const defaults: Record<string, string> = {};
    def.fields.forEach((f) => {
      if (f.options && f.options.length > 0) defaults[f.key] = f.options[0];
    });
    if (moduleKey === 'suite_screen_share') {
      defaults.sessionCode = `SCR-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
    setFormData(defaults);
    setShowFormModal(true);
  };

  const openEditModal = (rec: SuiteRecord) => {
    setEditingRecord(rec);
    setFormTitle(rec.title);
    setFormStatus(rec.status);
    setFormDept(rec.department);
    setFormOwner(rec.ownerName);
    setFormAmount(rec.amount !== undefined ? String(rec.amount) : '');
    setFormQty(rec.quantity !== undefined ? String(rec.quantity) : '');
    setFormDueDate(rec.dueDate || '');
    setFormVersion(rec.version || 'v1.0');
    const strData: Record<string, string> = {};
    Object.entries(rec.data || {}).forEach(([k, v]) => {
      strData[k] = String(v ?? '');
    });
    setFormData(strData);
    setShowFormModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const payload = {
      title: formTitle.trim(),
      status: formStatus,
      department: formDept.trim() || 'Operations',
      ownerName: formOwner.trim() || activeUser?.name || 'Staff',
      amount: formAmount !== '' ? Number(formAmount) : undefined,
      quantity: formQty !== '' ? Number(formQty) : undefined,
      unit: def.defaultUnit,
      dueDate: formDueDate || undefined,
      version: formVersion || undefined,
      data: formData,
    };
    const ok = editingRecord
      ? await updateSuiteRecord(moduleKey, editingRecord.id, payload)
      : await createSuiteRecord(moduleKey, payload);
    if (ok) {
      setShowFormModal(false);
      setEditingRecord(null);
    }
  };

  const handleExportCsv = () => {
    if (!canPrint) {
      notify('Print/Export privilege is required to export records.', 'error');
      return;
    }
    const fieldKeys = def.fields.map((f) => f.key);
    const headers = ['Code', 'Title', 'Status', 'Owner', 'Department', 'Due Date', 'Amount', 'Quantity', ...def.fields.map((f) => f.label)];
    const rows = filteredRecords.map((r) => [
      r.recordCode,
      r.title,
      r.status,
      r.ownerName,
      r.department,
      r.dueDate || '',
      r.amount !== undefined ? r.amount.toFixed(2) : '',
      r.quantity !== undefined ? r.quantity.toFixed(4) : '',
      ...fieldKeys.map((k) => String(r.data?.[k] ?? '')),
    ]);
    downloadCsv(`${moduleKey}-${activeOrgId}.csv`, headers, rows);
  };

  const handleGptSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = gptPrompt.trim();
    if (!q || gptLoading) return;
    setGptPrompt('');
    const nextHist = [...gptHistory, { role: 'user' as const, text: q }];
    setGptHistory(nextHist);
    setGptLoading(true);
    const res = await askHelpingBot({
      question: q,
      history: nextHist.slice(-6).map((h) => ({ role: h.role, text: h.text })),
      currentModule: gptScope,
    });
    setGptLoading(false);
    if (res.ok && res.reply) {
      setGptHistory((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply!, mode: res.personaShortLabel || 'GPT Copilot' },
      ]);
    } else {
      setGptHistory((prev) => [
        ...prev,
        { role: 'assistant', text: res.error || 'Could not reach AI Copilot right now.' },
      ]);
    }
  };

  const handleStartScreenShare = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        notify('Screen capture API is not available in this browser.', 'error');
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
      }
      setScreenStreamActive(true);
      stream.getVideoTracks()[0].onended = () => {
        setScreenStreamActive(false);
        if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
      };
      notify('Local screen preview started. Generate/share session code above for support.', 'success');
    } catch {
      notify('Screen sharing cancelled or blocked by browser permissions.', 'info');
    }
  };

  const handleStopScreenShare = () => {
    const stream = screenVideoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
    setScreenStreamActive(false);
  };

  // Live BI & Insight calculations strictly from active tenant data
  const nowMs = Date.now();
  const insights = useMemo(() => {
    const items: Array<{ id: string; severity: 'HIGH' | 'MEDIUM' | 'INFO'; title: string; detail: string; module: ModuleKey }> = [];
    const agedPrs = purchaseRequisitions.filter((p) => p.status === 'PENDING_APPROVAL' && nowMs - (Date.parse(p.createdAt) || nowMs) >= 48 * 3600000);
    if (agedPrs.length > 0 && can('mm', 'view')) {
      items.push({ id: 'ins-pr', severity: 'HIGH', title: `${agedPrs.length} PR(s) pending approval > 48 hrs`, detail: agedPrs.slice(0, 3).map((p) => p.prNumber).join(', '), module: 'mm' });
    }
    const lowStock = stockBatches.filter((b) => b.qty <= b.reorderLevel);
    if (lowStock.length > 0 && can('wm', 'view')) {
      items.push({ id: 'ins-stock', severity: 'HIGH', title: `${lowStock.length} batch(es) at or below reorder level`, detail: lowStock.slice(0, 3).map((b) => b.materialName).join(', '), module: 'wm' });
    }
    const expiring = stockBatches.filter((b) => {
      const ms = Date.parse(b.expiryDate);
      return Number.isFinite(ms) && ms - nowMs <= 60 * 86400000 && ms >= nowMs;
    });
    if (expiring.length > 0 && can('wm', 'view')) {
      items.push({ id: 'ins-exp', severity: 'MEDIUM', title: `${expiring.length} batch(es) expiring within 60 days`, detail: expiring.slice(0, 3).map((b) => `${b.batchNumber} (${b.expiryDate})`).join(', '), module: 'wm' });
    }
    const overdueCal = calibrationRecords.filter((c) => {
      const ms = Date.parse(c.nextDueDate);
      return Number.isFinite(ms) && ms < nowMs;
    });
    if (overdueCal.length > 0 && can('pm', 'view')) {
      items.push({ id: 'ins-cal', severity: 'HIGH', title: `${overdueCal.length} instrument calibration(s) overdue`, detail: overdueCal.slice(0, 3).map((c) => c.equipmentName).join(', '), module: 'pm' });
    }
    const openDevs = deviations.filter((d) => d.status !== 'CLOSED');
    if (openDevs.length > 0 && can('qm', 'view')) {
      items.push({ id: 'ins-dev', severity: 'MEDIUM', title: `${openDevs.length} open QMS deviation(s)`, detail: `${capas.filter((c) => c.status !== 'VERIFIED_CLOSED').length} CAPA(s) active`, module: 'qm' });
    }
    if (items.length === 0) {
      items.push({ id: 'ins-ok', severity: 'INFO', title: 'No critical operational anomalies detected', detail: `Tenant ${activeOrgId} is operating within configured SLA thresholds.`, module: 'dashboard' });
    }
    return items;
  }, [purchaseRequisitions, stockBatches, calibrationRecords, deviations, capas, activeOrgId, can, nowMs]);

  const masterRows = useMemo(() => {
    if (masterTab === 'materials') {
      if (!can('wm', 'view')) return { headers: ['Material', 'Batch', 'Qty', 'UOM', 'Status'], rows: [] };
      return {
        headers: ['Code', 'Material Name', 'Batch No.', 'Qty', 'UOM', 'Bin', 'QC Status'],
        rows: stockBatches.map((b) => [b.materialCode, b.materialName, b.batchNumber, b.qty.toFixed(2), b.uom, b.binLocation, b.qcStatus]),
      };
    }
    if (masterTab === 'vendors') {
      if (!can('mm', 'view')) return { headers: ['Code', 'Vendor', 'GSTIN', 'Rating', 'Status'], rows: [] };
      return {
        headers: ['Code', 'Vendor Name', 'Category', 'GSTIN', 'Rating', 'Terms', 'Status'],
        rows: vendors.map((v) => [v.code, v.name, v.category, v.gstin, v.rating, v.paymentTerms, v.status]),
      };
    }
    if (masterTab === 'customers') {
      if (!can('sd', 'view')) return { headers: ['Code', 'Customer', 'GSTIN', 'Credit Limit', 'City'], rows: [] };
      return {
        headers: ['Code', 'Customer Name', 'GSTIN', 'Credit Limit', 'City', 'Status'],
        rows: customers.map((c) => [c.code, c.name, c.gstin, c.creditLimit.toFixed(2), c.city || '', c.status]),
      };
    }
    if (masterTab === 'equipment') {
      if (!can('pm', 'view')) return { headers: ['Code', 'Equipment', 'Area', 'Status'], rows: [] };
      return {
        headers: ['Code', 'Equipment Name', 'Area / Line', 'Next Cal Date', 'Status'],
        rows: equipment.map((eq) => [eq.equipmentCode, eq.name, eq.location || '', eq.calibrationDue || '', eq.operationalStatus]),
      };
    }
    if (!can('qm', 'view') && !can('training', 'view')) return { headers: ['SOP No', 'Title', 'Version', 'Status'], rows: [] };
    return {
      headers: ['SOP Code', 'Title', 'Department', 'Version', 'Effective Date', 'Status'],
      rows: sops.map((s) => [s.sopNumber, s.title, s.department, s.version, s.effectiveDate || '', s.status]),
    };
  }, [masterTab, stockBatches, vendors, customers, equipment, sops, can]);

  const authAuditRows = useMemo(
    () =>
      auditLogs.filter((a) =>
        /auth|login|lock|password|rbac|role|security|privilege|root|ams|pam/i.test(
          `${a.module} ${a.action} ${a.newValue}`
        )
      ),
    [auditLogs]
  );

  const faqEntries = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    const dynamicEntries = records.map((r) => ({
      id: r.id,
      category: String(r.data.topicCategory || 'General'),
      question: String(r.data.question || r.title),
      answer: String(r.data.answer || ''),
      relatedModule: 'suite_faq' as ModuleKey,
    }));
    return [...SUITE_FAQ_ENTRIES, ...dynamicEntries].filter((e) => {
      if (e.relatedModule !== 'suite_faq' && !can(e.relatedModule, 'view')) return false;
      if (faqCat !== 'ALL' && e.category !== faqCat) return false;
      if (!q) return true;
      return e.question.toLowerCase().includes(q) || e.answer.toLowerCase().includes(q) || e.category.toLowerCase().includes(q);
    });
  }, [faqQuery, faqCat, records, can]);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              #{def.index} · {def.category}
            </span>
            {def.requiresMakerChecker && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                <ShieldCheck className="w-3 h-3" />
                Maker-Checker
              </span>
            )}
            {isGuestMode && (
              <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                DEMO SANDBOX
              </span>
            )}
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white mt-1.5">
            {def.label}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{def.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {def.linkedCoreModule && can(def.linkedCoreModule, 'view') && (
            <button
              type="button"
              onClick={() => onNavigateModule(def.linkedCoreModule!)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open {def.linkedCoreModule.toUpperCase()}
            </button>
          )}
          {canPrint && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
          {canAdd && moduleKey !== 'suite_bi' && moduleKey !== 'suite_insight' && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Record
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Organisation Scope</div>
          <div className="text-sm font-mono font-bold text-[#0A6ED1] dark:text-sky-400 mt-1">{activeOrgId}</div>
          <div className="text-[11px] text-slate-500 truncate">{activeOrganisation?.name || 'Active Tenant'}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Active Records</div>
          <div className="text-lg font-bold font-mono tabular-data text-slate-900 dark:text-white mt-0.5">{records.length}</div>
          <div className="text-[11px] text-slate-500">{approvedCount} approved / active</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Effective Rights</div>
          <div className="flex flex-wrap gap-1 mt-1.5 text-[10px] font-mono font-bold">
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">V</span>
            {canAdd && <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800">A</span>}
            {canEdit && <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800">E</span>}
            {canDelete && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">D</span>}
            {canPrint && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">P</span>}
            {canApprove && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">AP</span>}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {def.hasAmountField ? 'Total Value (₹)' : 'Pending Actions'}
          </div>
          <div className="text-lg font-bold font-mono tabular-data text-slate-900 dark:text-white mt-0.5">
            {def.hasAmountField ? formatFixed(totalAmount, 2) : records.length - approvedCount}
          </div>
          <div className="text-[11px] text-slate-500">{isGuestMode ? 'DEMO Watermark Active' : 'Audit Trail Chained'}</div>
        </div>
      </div>

      {/* SPECIALIZED PANEL: Screen Sharing Live Capture */}
      {moduleKey === 'suite_screen_share' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <MonitorUp className="w-4 h-4 text-[#0A6ED1]" />
              Live Support Screen Preview (Browser Capture)
            </div>
            {screenStreamActive ? (
              <button
                type="button"
                onClick={handleStopScreenShare}
                className="px-3 py-1.5 rounded bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                Stop Capture
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartScreenShare()}
                className="px-3 py-1.5 rounded bg-[#0A6ED1] text-white text-xs font-semibold hover:bg-[#085CAF]"
              >
                Start Screen Preview
              </button>
            )}
          </div>
          {screenStreamActive && (
            <video
              ref={screenVideoRef}
              autoPlay
              muted
              className="w-full max-h-64 rounded border border-slate-200 dark:border-slate-700 bg-black"
            />
          )}
        </div>
      )}

      {/* SPECIALIZED PANEL: BI Analytics */}
      {moduleKey === 'suite_bi' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <BarChart3 className="w-4 h-4 text-[#0A6ED1]" />
            Live Tenant KPI Drill-Down ({activeOrgId})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { label: 'Purchase Orders (MM)', value: purchaseOrders.length, pct: Math.min(100, purchaseOrders.length * 14), visible: can('mm', 'view') },
              { label: 'Inventory Batches (WM)', value: stockBatches.length, pct: Math.min(100, stockBatches.length * 10), visible: can('wm', 'view') },
              { label: 'Production Orders (PP)', value: productionOrders.length, pct: Math.min(100, productionOrders.length * 20), visible: can('pp', 'view') },
              { label: 'QC Lots (QM / LIMS)', value: qcLots.length, pct: Math.min(100, qcLots.length * 16), visible: can('qm', 'view') },
              { label: 'Open AP / AR Invoices (FI)', value: apInvoices.length + arInvoices.length, pct: Math.min(100, (apInvoices.length + arInvoices.length) * 12), visible: can('fi', 'view') },
              { label: 'Workforce Headcount (HCM)', value: employees.length, pct: Math.min(100, employees.length * 10), visible: can('hcm', 'view') },
            ]
              .filter((b) => b.visible)
              .map((metric) => (
                <div key={metric.label} className="border border-slate-200 dark:border-slate-800 rounded p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{metric.label}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-data">{metric.value}</span>
                  </div>
                  <div className="w-full h-2 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-[#0A6ED1]" style={{ width: `${Math.max(8, metric.pct)}%` }} />
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* SPECIALIZED PANEL: Operational Insight Anomalies */}
      {moduleKey === 'suite_insight' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <Sparkles className="w-4 h-4 text-[#0A6ED1]" />
            Real-Time Anomaly & Bottleneck Radar
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {insights.map((item) => (
              <div
                key={item.id}
                className="border border-slate-200 dark:border-slate-800 rounded p-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        item.severity === 'HIGH'
                          ? 'text-rose-600'
                          : item.severity === 'MEDIUM'
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                      }`}
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{item.detail}</p>
                </div>
                {can(item.module, 'view') && (
                  <button
                    type="button"
                    onClick={() => onNavigateModule(item.module)}
                    className="text-[11px] font-semibold text-[#0A6ED1] dark:text-sky-400 hover:underline shrink-0"
                  >
                    Open →
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SPECIALIZED PANEL: Context-Aware GPT (ALL Module) */}
      {moduleKey === 'suite_gpt' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Bot className="w-4 h-4 text-[#0A6ED1]" />
              Context-Aware AI Copilot (RBAC & Tenant Isolated)
            </div>
            <select
              aria-label="Select Copilot module context"
              value={gptScope}
              onChange={(e) => setGptScope(e.target.value)}
              className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="suite_gpt">All Permitted Modules</option>
              {ENTERPRISE_SUITE_MODULES.filter((m) => can(m.key, 'view')).map((m) => (
                <option key={m.key} value={m.key}>
                  #{m.index} {m.shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-3 space-y-2 max-h-72 overflow-y-auto bg-slate-50/50 dark:bg-slate-950/40 text-xs">
            {gptHistory.length === 0 ? (
              <div className="text-slate-500">
                Ask about any authorized module (e.g., &quot;Summarize overdue approvals and open deviations&quot;, &quot;Draft a CAPA 5-Why&quot;, &quot;Explain PAM360 check-out rules&quot;).
              </div>
            ) : (
              gptHistory.map((turn, idx) => (
                <div key={idx} className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-lg px-3 py-2 whitespace-pre-wrap ${
                      turn.role === 'user'
                        ? 'bg-[#0A6ED1] text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {turn.mode && (
                      <div className="text-[9px] font-mono uppercase text-[#0A6ED1] dark:text-sky-400 mb-1">
                        {turn.mode}
                      </div>
                    )}
                    {turn.text}
                  </div>
                </div>
              ))
            )}
            {gptLoading && <div className="text-slate-500">Analyzing authorized ERP context...</div>}
          </div>
          <form onSubmit={(e) => void handleGptSend(e)} className="flex gap-2">
            <input
              type="text"
              value={gptPrompt}
              onChange={(e) => setGptPrompt(e.target.value)}
              placeholder={`Ask Copilot across ${activeOrgId}...`}
              className="flex-1 h-9 px-3 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={gptLoading || !gptPrompt.trim()}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white text-xs font-semibold disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Ask GPT
            </button>
          </form>
        </div>
      )}

      {/* SPECIALIZED PANEL: Master Sheet Live Consolidated Grid */}
      {moduleKey === 'suite_master_sheet' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['materials', 'vendors', 'customers', 'equipment', 'sops'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMasterTab(t)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold capitalize ${
                    masterTab === t
                      ? 'bg-[#0A6ED1] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {canPrint && (
              <button
                type="button"
                onClick={() => downloadCsv(`master-sheet-${masterTab}-${activeOrgId}.csv`, masterRows.headers, masterRows.rows)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A6ED1] dark:text-sky-400 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Export {masterTab} CSV
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  {masterRows.headers.map((h) => (
                    <th key={h} className="py-2 px-3 font-semibold whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {masterRows.rows.slice(0, 25).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">{cell}</td>
                    ))}
                  </tr>
                ))}
                {masterRows.rows.length === 0 && (
                  <tr>
                    <td colSpan={masterRows.headers.length} className="py-6 text-center text-slate-500">
                      No records available or View privilege not granted for this master domain.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SPECIALIZED PANEL: AD Audit Plus Live Security Feed */}
      {moduleKey === 'suite_ad_audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0A6ED1]" />
            Live Authentication, Lockout & Privilege Audit Feed ({authAuditRows.length})
          </div>
          <div className="overflow-x-auto max-h-60">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="py-2 px-3 font-semibold">Timestamp</th>
                  <th className="py-2 px-3 font-semibold">User</th>
                  <th className="py-2 px-3 font-semibold">Action</th>
                  <th className="py-2 px-3 font-semibold">Record / Ref</th>
                  <th className="py-2 px-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {authAuditRows.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">{new Date(log.timestamp).toLocaleString()}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{log.userName}</td>
                    <td className="py-2 px-3 font-mono text-[11px] font-semibold">{log.action}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{log.recordRef}</td>
                    <td className="py-2 px-3 truncate max-w-xs">{log.newValue}</td>
                  </tr>
                ))}
                {authAuditRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No authentication/security audit events visible for your current role.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SPECIALIZED PANEL: FAQ Knowledge Base */}
      {moduleKey === 'suite_faq' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder="Search troubleshooting guides & SOP workflows..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <select
              value={faqCat}
              onChange={(e) => setFaqCat(e.target.value)}
              className="h-9 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All Categories</option>
              {['Security & IT', 'Docs & EDMS', 'QA/LIMS & QMS', 'Supply Chain', 'HR & Payroll', 'BI & AI', 'General'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            {faqEntries.map((item) => (
              <div key={item.id} className="border border-slate-200 dark:border-slate-800 rounded p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <HelpCircle className="w-3.5 h-3.5 text-[#0A6ED1] shrink-0" />
                    {item.question}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 shrink-0">{item.category}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">{item.answer}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Standard Tenant-Isolated Record Table (All 32 Modules) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${def.shortLabel} records...`}
              className="w-full h-8 pl-8 pr-3 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="ALL">All Statuses</option>
            {def.statusOptions.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Code</th>
                <th className="py-2.5 px-3 font-semibold">Title & Key Metadata</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Owner / Dept</th>
                {def.hasAmountField && <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Amount</th>}
                {def.hasQtyField && <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Qty</th>}
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredRecords.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono text-[11px] font-bold text-[#0A6ED1] dark:text-sky-400 whitespace-nowrap">
                    {rec.recordCode}
                    {rec.version && <div className="text-[10px] text-slate-400">{rec.version}</div>}
                  </td>
                  <td className="py-2.5 px-3 min-w-[220px]">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{rec.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                      {def.fields.slice(0, 3).map((f) => {
                        const val = rec.data?.[f.key];
                        if (val === undefined || val === '') return null;
                        return (
                          <span key={f.key}>
                            <strong className="font-medium text-slate-600 dark:text-slate-400">{f.label}:</strong>{' '}
                            {String(val)}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="text-slate-800 dark:text-slate-200">{rec.ownerName}</div>
                    <div className="text-[10px] text-slate-500">{rec.department}</div>
                  </td>
                  {def.hasAmountField && (
                    <td className="py-2.5 px-3 text-right font-mono tabular-data whitespace-nowrap">
                      {formatFixed(rec.amount, 2)}
                    </td>
                  )}
                  {def.hasQtyField && (
                    <td className="py-2.5 px-3 text-right font-mono tabular-data whitespace-nowrap">
                      {rec.quantity !== undefined ? `${formatFixed(rec.quantity, 2)} ${rec.unit || ''}` : '—'}
                    </td>
                  )}
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClass(rec.status)}`}>
                      {rec.status}
                    </span>
                    {rec.approvedByName && (
                      <div className="inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        <Lock className="w-2.5 h-2.5" />
                        E-Signed &amp; Locked: {rec.approvedByName}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {def.actionLabel && (canEdit || canApprove) && (
                        <button
                          type="button"
                          onClick={() => void runSuiteAction(moduleKey, rec.id)}
                          title={def.actionLabel}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {def.shortLabel === 'PAM360'
                            ? rec.status === 'CHECKED_OUT' ? 'Check-In' : 'Check-Out'
                            : def.shortLabel === 'Email Archive'
                              ? rec.legalHold ? 'Unhold' : 'Hold'
                              : 'Action'}
                        </button>
                      )}
                      {canApprove && !rec.approvedByUserId && (
                        <button
                          type="button"
                          onClick={() => setEsignTarget(rec)}
                          title="Password-Verified E-Sign Approval"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          E-Sign
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            if (rec.approvedByUserId) {
                              notify('Approved record is locked — any edit should be documented as a controlled revision.', 'info');
                            }
                            openEditModal(rec);
                          }}
                          title={rec.approvedByUserId ? 'Locked (Controlled Revision)' : 'Edit record'}
                          className={`p-1.5 rounded border ${
                            rec.approvedByUserId
                              ? 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                              : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {rec.approvedByUserId ? <Lock className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {canPrint && (
                        <button
                          type="button"
                          onClick={() => setPrintPreviewRecord(rec)}
                          title="Print preview"
                          className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void deleteSuiteRecord(moduleKey, rec.id)}
                          title="Soft-delete record"
                          className="p-1.5 rounded border border-rose-300 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredRecords.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No records match your current filter in {def.shortLabel}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingRecord ? `Edit ${editingRecord.recordCode}` : `New ${def.shortLabel} Record`}
              </h3>
              <button type="button" onClick={() => setShowFormModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto text-xs">
              {editingRecord?.approvedByUserId && (
                <div className="flex items-start gap-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    This record was E-Signed by <strong>{editingRecord.approvedByName}</strong>. Changes are tracked as a controlled revision in the audit trail.
                  </span>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Title *</label>
                <input
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {def.statusOptions.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Department</label>
                  <input
                    value={formDept}
                    onChange={(e) => setFormDept(e.target.value)}
                    className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Owner</label>
                  <input
                    value={formOwner}
                    onChange={(e) => setFormOwner(e.target.value)}
                    className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              {(def.hasAmountField || def.hasQtyField) && (
                <div className="grid grid-cols-2 gap-3">
                  {def.hasAmountField && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Amount (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={formAmount}
                        onChange={(e) => setFormAmount(e.target.value)}
                        className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  )}
                  {def.hasQtyField && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Quantity ({def.defaultUnit || 'Unit'})
                      </label>
                      <input
                        type="number"
                        step="0.0001"
                        value={formQty}
                        onChange={(e) => setFormQty(e.target.value)}
                        className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  )}
                </div>
              )}
              {def.fields.map((field) => (
                <div key={field.key}>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {field.label} {field.required ? '*' : ''}
                  </label>
                  {field.type === 'select' ? (
                    <select
                      value={formData[field.key] ?? ''}
                      onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                      className="w-full h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      rows={2}
                      value={formData[field.key] ?? ''}
                      onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                      className="w-full p-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  ) : (
                    <input
                      type={field.type === 'secret' ? 'password' : field.type === 'date' ? 'date' : field.type === 'number' || field.type === 'decimal' || field.type === 'currency' ? 'number' : 'text'}
                      step={field.type === 'decimal' ? '0.0001' : field.type === 'currency' ? '0.01' : undefined}
                      required={field.required}
                      placeholder={field.placeholder}
                      value={formData[field.key] ?? ''}
                      onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                      className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white text-xs font-semibold"
              >
                {editingRecord ? 'Save Changes' : 'Create Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Controlled Print Preview Modal (with mandatory DEMO watermark in Guest Mode) */}
      {printPreviewRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="relative w-full max-w-xl bg-white text-slate-900 border border-slate-300 rounded-md shadow-2xl overflow-hidden">
            {isGuestMode && (
              <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-15 rotate-[-24deg] text-6xl font-black tracking-widest text-rose-700">
                DEMO
              </div>
            )}
            <div className="p-6 space-y-3 relative z-10 text-xs">
              <div className="flex items-start justify-between border-b border-slate-300 pb-3">
                <div>
                  <div className="text-[10px] font-mono text-slate-500">{activeOrgId} · {activeOrganisation?.name}</div>
                  <h3 className="text-base font-bold mt-0.5">{def.label} — {printPreviewRecord.recordCode}</h3>
                </div>
                <span className="font-mono text-xs font-bold px-2 py-0.5 border border-slate-400 rounded">
                  {printPreviewRecord.status}
                </span>
              </div>
              <div className="font-semibold text-sm">{printPreviewRecord.title}</div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div><strong>Owner:</strong> {printPreviewRecord.ownerName}</div>
                <div><strong>Department:</strong> {printPreviewRecord.department}</div>
                <div><strong>Created By:</strong> {printPreviewRecord.createdByName}</div>
                <div><strong>Due Date:</strong> {printPreviewRecord.dueDate || '—'}</div>
                {printPreviewRecord.amount !== undefined && (
                  <div><strong>Amount:</strong> ₹{formatFixed(printPreviewRecord.amount, 2)}</div>
                )}
                {printPreviewRecord.approvedByName && (
                  <div><strong>Approved By:</strong> {printPreviewRecord.approvedByName}</div>
                )}
              </div>
              <div className="border-t border-slate-200 pt-2 space-y-1 text-[11px]">
                {def.fields.map((f) => (
                  <div key={f.key}>
                    <strong>{f.label}:</strong> {String(printPreviewRecord.data?.[f.key] ?? '—')}
                  </div>
                ))}
              </div>
            </div>
            <div className="px-6 py-3 bg-slate-100 border-t border-slate-200 flex justify-end gap-2 relative z-10">
              <button
                type="button"
                onClick={() => setPrintPreviewRecord(null)}
                className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold bg-white"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#0A6ED1] text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password-Verified Electronic Signature Approval Modal */}
      {esignTarget && (
        <ESignApprovalModal
          open={Boolean(esignTarget)}
          title={`E-Sign Approval — ${def.shortLabel}`}
          moduleKey={moduleKey}
          moduleLabel={def.label}
          recordId={esignTarget.id}
          recordRef={esignTarget.recordCode}
          stage="FINAL_APPROVAL"
          documentVersion={esignTarget.version || 'v1.0'}
          documentSnapshot={{
            recordCode: esignTarget.recordCode,
            title: esignTarget.title,
            status: esignTarget.status,
            amount: esignTarget.amount,
            quantity: esignTarget.quantity,
            data: esignTarget.data,
          }}
          onClose={() => setEsignTarget(null)}
          onSuccess={({ decision }) => {
            notify(`E-Sign recorded (${decision.replace(/_/g, ' ')}) for ${esignTarget.recordCode}.`, 'success');
            setEsignTarget(null);
            void refreshActiveUserStatus();
          }}
        />
      )}
    </div>
  );
};
