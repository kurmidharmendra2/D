import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck,
  FlaskConical,
  GitPullRequest,
  Maximize2,
  MessageSquareWarning,
  Plus,
  Printer,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { downloadCoaPdf } from '../../utils/erpPdfExcel';
import { DEPARTMENTS } from '../../data/erpConstants';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { UniversalPrintModal } from './PrintDocuments';
import { SopQuestionsSetupSection } from './SopQuestionsSetupSection';
import { ControlledSopReaderModal } from './ControlledSopReaderModal';
import type {
  ChangeControlRecord,
  DeviationRecord,
  MarketComplaintRecord,
  QcInspectionLot,
  QcTestParameter,
  SopAuthoredContent,
  SopDocument,
} from '../../types/erp';

type QmTab = 'lots' | 'sops' | 'deviations' | 'capa' | 'ccf' | 'complaints';

export const SapQmView: React.FC = () => {
  const {
    activeOrganisation,
    industryProfile,
    activeUser,
    can,
    isFieldHidden,
    getFieldLabel,
    qcLots,
    sops,
    deviations,
    capas,
    changeControls,
    marketComplaints,
    trainingRecords,
    recordQcResults,
    loginLimsSample,
    decideQcLot,
    createSop,
    updateSopDraftContent,
    reviseSop,
    transitionSopLifecycle,
    attachSopDocx,
    advanceSopApproval,
    toggleSopTraineeDownload,
    uploadSopDocxFile,
    downloadSopTemplate,
    downloadDocument,
    isSuperSuperAdmin,
    createDeviation,
    createCapa,
    closeCapa,
    createChangeControl,
    advanceChangeControl,
    createMarketComplaint,
    updateQmsRecord,
  } = useErp();

  const [tab, setTab] = useState<QmTab>('lots');
  const [testingLot, setTestingLot] = useState<QcInspectionLot | null>(null);
  const [testParams, setTestParams] = useState<QcTestParameter[]>([]);
  const [analystName, setAnalystName] = useState(activeUser?.name ?? 'QC Analyst');
  const [arNumberInput, setArNumberInput] = useState('');
  const [potencyInput, setPotencyInput] = useState<string>('');
  const [lodInput, setLodInput] = useState<string>('');

  const showPotencyLodAr =
    (activeOrganisation?.schemaConfig?.featureFlags?.showPotencyLodAr ?? industryProfile.showPotencyLodAr) &&
    (!isFieldHidden('arNumber') || !isFieldHidden('potencyPct') || !isFieldHidden('lodPct'));
  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueTrainingCount = trainingRecords.filter(
    (t) => t.mandatory && t.result === 'PENDING' && t.dueDate < todayStr
  ).length;

  const [showSopModal, setShowSopModal] = useState(false);
  const [showDevModal, setShowDevModal] = useState(false);
  const [showCapaModal, setShowCapaModal] = useState(false);
  const [showCcfModal, setShowCcfModal] = useState(false);
  const [showSampleModal, setShowSampleModal] = useState(false);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [printSop, setPrintSop] = useState<SopDocument | null>(null);
  const [sopWorkflowTarget, setSopWorkflowTarget] = useState<SopDocument | null>(null);
  const [fullWindowSop, setFullWindowSop] = useState<SopDocument | null>(null);
  const [sopApprovalRemarks, setSopApprovalRemarks] = useState('');
  const [sopUploadError, setSopUploadError] = useState('');
  const [sopDraftDocxFile, setSopDraftDocxFile] = useState<File | null>(null);
  const [sopDraftAnnexureFile, setSopDraftAnnexureFile] = useState<File | null>(null);
  const [annexureNoInput, setAnnexureNoInput] = useState('ANNEX-I');
  const [annexureTitleInput, setAnnexureTitleInput] = useState('');
  const [sopBusy, setSopBusy] = useState(false);
  const [rcaDevTarget, setRcaDevTarget] = useState<DeviationRecord | null>(null);
  const [rcaComplaintTarget, setRcaComplaintTarget] = useState<MarketComplaintRecord | null>(null);
  const [rcaDraft, setRcaDraft] = useState({
    rootCause: '',
    linkedCapaNo: '',
    status: 'INVESTIGATING' as 'OPEN' | 'INVESTIGATING' | 'CLOSED',
  });

  const [sampleForm, setSampleForm] = useState({
    sourceType: 'WM_GRN' as 'WM_GRN' | 'PP_FG_BMR',
    sourceRef: '',
    materialCode: '',
    materialName: '',
    batchNumber: '',
    sampleQty: '100 g',
  });

  const [sopCreationMode, setSopCreationMode] = useState<'AUTHORED' | 'UPLOADED'>('AUTHORED');
  const [sopModalError, setSopModalError] = useState('');
  const [sopAuthoredDraft, setSopAuthoredDraft] = useState<SopAuthoredContent>({
    purpose: '',
    scope: '',
    responsibilities: '',
    precautions: '',
    materialsEquipment: '',
    procedure: '',
    references: '',
    annexuresSummary: '',
    revisionHistory: 'v1.0 — Initial controlled issue.',
  });
  const [editingDraftSopId, setEditingDraftSopId] = useState<string | null>(null);
  const [editDraftContent, setEditDraftContent] = useState<SopAuthoredContent>({});
  const [reviseTarget, setReviseTarget] = useState<SopDocument | null>(null);
  const [reviseForm, setReviseForm] = useState({ newVersion: '', reason: '', changeControlId: '', retrainingImpactNote: '' });
  const [lifecycleTarget, setLifecycleTarget] = useState<{ sop: SopDocument; status: 'REVIEW_DUE' | 'WITHDRAWN' } | null>(null);
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [ccfWorkflowTarget, setCcfWorkflowTarget] = useState<ChangeControlRecord | null>(null);
  const [ccfActionError, setCcfActionError] = useState('');
  const [ccfStepForm, setCcfStepForm] = useState({
    cftMemberName: '',
    cftMemberDept: DEPARTMENTS[4],
    cftMemberRole: 'Reviewer',
    impactAssessment: '',
    implementationSummary: '',
    linkedSopId: '',
    linkedTrainingNos: '',
    effectivenessVerification: '',
  });

  const [sopForm, setSopForm] = useState({
    sopNumber: `SOP-QA-${Math.floor(110 + Math.random() * 880)}`,
    docCategory: 'SOP' as NonNullable<SopDocument['docCategory']>,
    title: '',
    department: DEPARTMENTS[4],
    version: '1.0',
    effectiveDate: new Date().toISOString().slice(0, 10),
    nextReviewDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    trainingRequired: true,
    controlledCopyNo: `CC-${new Date().getFullYear()}-01`,
    status: 'DRAFT' as const,
  });

  const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const PDF_MIME = 'application/pdf';
  const validateSopFile = (file: File | undefined, allowPdf: boolean): string | null => {
    if (!file) return null;
    const lower = file.name.toLowerCase();
    const isDocx = lower.endsWith('.docx');
    const isPdf = lower.endsWith('.pdf');
    if (!isDocx && !(allowPdf && isPdf)) {
      return allowPdf
        ? `Rejected "${file.name}". Only authorized PDF (.pdf) or Microsoft Word (.docx) files are accepted for SOPs.`
        : `Rejected "${file.name}". Only Microsoft Word (.docx) files are accepted for Annexures.`;
    }
    if (isDocx && file.type && file.type !== DOCX_MIME) {
      return `Invalid DOCX MIME type (${file.type}). Upload a genuine .docx document.`;
    }
    if (isPdf && file.type && file.type !== PDF_MIME) {
      return `Invalid PDF MIME type (${file.type}). Upload a genuine .pdf document.`;
    }
    const maxBytes = allowPdf ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      return `File exceeds the ${allowPdf ? '10 MB' : '5 MB'} maximum limit.`;
    }
    if (file.size === 0) {
      return 'Empty file rejected.';
    }
    return null;
  };
  const resolveSopMime = (file: File): string =>
    file.name.toLowerCase().endsWith('.pdf') ? PDF_MIME : DOCX_MIME;
  const readFileBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });

  const [devForm, setDevForm] = useState({
    department: DEPARTMENTS[2],
    batchOrRef: '',
    severity: 'MINOR' as 'MINOR' | 'MAJOR' | 'CRITICAL',
    description: '',
    status: 'OPEN' as const,
    reportedDate: new Date().toISOString().slice(0, 10),
  });

  const [capaForm, setCapaForm] = useState({
    linkedDeviationNo: deviations[0]?.devNumber ?? 'DEV-2026-001',
    actionPlan: '',
    ownerName: activeUser?.name ?? 'QA Lead',
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    status: 'OPEN' as const,
  });

  const [ccfForm, setCcfForm] = useState({
    title: '',
    category: 'Process' as 'Process' | 'Equipment' | 'Specification' | 'Document',
    impactSummary: '',
    requestedBy: activeUser?.name ?? 'Production Lead',
  });

  const [complaintForm, setComplaintForm] = useState({
    customerName: '',
    productName: '',
    batchNumber: '',
    category: 'Quality' as MarketComplaintRecord['category'],
    severity: 'MAJOR' as MarketComplaintRecord['severity'],
    description: '',
    rootCause: '',
    linkedCapaNo: '',
    reportedDate: new Date().toISOString().slice(0, 10),
  });

  const canAdd = can('qm', 'add');
  const canEdit = can('qm', 'edit');
  const canApprove = can('qm', 'approve');

  const openTestEntry = (lot: QcInspectionLot) => {
    setTestingLot(lot);
    setAnalystName(lot.analystName || activeUser?.name || 'QC Chemist');
    setArNumberInput(lot.arNumber || `AR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
    setPotencyInput(lot.potencyPct !== undefined ? String(lot.potencyPct) : '');
    setLodInput(lot.lodPct !== undefined ? String(lot.lodPct) : '');
    setTestParams(
      lot.parameters.map((p) => ({
        ...p,
        observed: p.observed ?? Number(((p.specMin + p.specMax) / 2).toFixed(2)),
      }))
    );
  };

  const statusTone = (status: string) => {
    if (status === 'RELEASED' || status === 'EFFECTIVE' || status === 'CLOSED' || status === 'VERIFIED_CLOSED' || status === 'QA_APPROVED' || status === 'IMPLEMENTED' || status === 'EFFECTIVENESS_VERIFIED') {
      return 'text-emerald-600 dark:text-emerald-400';
    }
    if (status === 'REJECTED' || status === 'CRITICAL' || status === 'OBSOLETE' || status === 'WITHDRAWN') {
      return 'text-rose-600 dark:text-rose-400';
    }
    if (status === 'SUPERSEDED') {
      return 'text-slate-500 dark:text-slate-400';
    }
    return 'text-amber-600 dark:text-amber-400';
  };

  return (
    <div className="space-y-6">
      <div className="erp-card erp-header-wash px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
              Quality Management — {industryProfile.qcLabel} &amp; {industryProfile.qaLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {industryProfile.complianceNote} · Inspection Lots auto-created from GRNs &amp; {industryProfile.recordLabel}
            </p>
          </div>
        </div>
        {canAdd && (
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={() => setShowSampleModal(true)} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5" />
              Login Sample
            </button>
            <button type="button" onClick={() => { setSopCreationMode('AUTHORED'); setSopUploadError(''); setSopModalError(''); setShowSopModal(true); }} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
              + Create SOP (ERP)
            </button>
            <button type="button" onClick={() => { setSopCreationMode('UPLOADED'); setSopUploadError(''); setSopModalError(''); setShowSopModal(true); }} className="px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap shrink-0">
              + Upload SOP (PDF/DOCX)
            </button>
            <button type="button" onClick={() => setShowDevModal(true)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
              + Log Deviation
            </button>
            <button type="button" onClick={() => setShowCapaModal(true)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
              + Log CAPA
            </button>
            <button type="button" onClick={() => setShowComplaintModal(true)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
              + Complaint
            </button>
            <button type="button" onClick={() => setShowCcfModal(true)} className="px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0">
              + Change Control
            </button>
          </div>
        )}
      </div>

      {overdueTrainingCount > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-md px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>GMP Training Alert:</strong> {overdueTrainingCount} mandatory employee training assignment(s) are overdue. Review them in the Training Compliance module before final QA batch release.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'lots' as const, label: `LIMS / QC Lots (${qcLots.length})`, icon: FlaskConical },
          { id: 'sops' as const, label: `EDMS / SOP Control (${sops.length})`, icon: FileCheck },
          { id: 'deviations' as const, label: `Deviations (${deviations.length})`, icon: AlertTriangle },
          { id: 'capa' as const, label: `CAPA (${capas.length})`, icon: ShieldAlert },
          { id: 'ccf' as const, label: `Change Control (${changeControls.length})`, icon: GitPullRequest },
          { id: 'complaints' as const, label: `Market Complaints (${marketComplaints.length})`, icon: MessageSquareWarning },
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

      {/* QC Lots */}
      {tab === 'lots' && (
        <div className="space-y-4">
          {qcLots.map((lot) => (
            <div key={lot.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{lot.lotNumber}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500">{lot.sourceType} ({lot.sourceRef})</span>
                    <span className="text-slate-400">·</span>
                    <span className={`font-bold ${statusTone(lot.status)}`}>{lot.status.replace(/_/g, ' ')}</span>
                    {lot.parameters.some((p) => p.passed === false) && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                        OOS FLAGGED
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                    {lot.materialName} — Batch <span className="font-mono">{lot.batchNumber}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Sample: {lot.sampleQty}
                    {lot.arNumber ? ` · ${getFieldLabel('arNumber', 'AR No.')}: ${lot.arNumber}` : ''}
                    {lot.potencyPct !== undefined ? ` · Potency: ${lot.potencyPct}%` : ''}
                    {lot.lodPct !== undefined ? ` · LOD: ${lot.lodPct}%` : ''}
                    {lot.coaNumber ? ` · CoA: ${lot.coaNumber}` : ''}
                    {lot.analystName ? ` · Analyst: ${lot.analystName}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <DocumentAttachmentsButton module="qm" recordRef={lot.lotNumber} compact />
                  <button
                    type="button"
                    onClick={() => downloadCoaPdf(lot, activeOrganisation)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {industryProfile.showCoa ? 'CoA PDF' : 'Cert PDF'}
                  </button>
                  {canEdit && lot.status !== 'RELEASED' && lot.status !== 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => openTestEntry(lot)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap shrink-0"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Enter Test Results
                    </button>
                  )}
                  {canApprove && lot.status !== 'RELEASED' && lot.status !== 'REJECTED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => decideQcLot(lot.id, 'RELEASED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Release Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => decideQcLot(lot.id, 'REJECTED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded whitespace-nowrap shrink-0"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[11px] text-slate-500 uppercase border-b border-slate-100 dark:border-slate-800">
                      <th className="py-1.5 pr-3">Parameter</th>
                      <th className="py-1.5 px-3 text-right">Spec Limit</th>
                      <th className="py-1.5 px-3 text-right">Observed</th>
                      <th className="py-1.5 pl-3 text-right">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {lot.parameters.map((p) => (
                      <tr key={p.name}>
                        <td className="py-1.5 pr-3 font-medium">{p.name}</td>
                        <td className="py-1.5 px-3 text-right tabular-data text-slate-500">
                          {p.specMin} – {p.specMax} {p.unit}
                        </td>
                        <td className="py-1.5 px-3 text-right tabular-data font-semibold">
                          {p.observed !== null ? `${p.observed} ${p.unit}` : 'Pending'}
                        </td>
                        <td className="py-1.5 pl-3 text-right font-semibold">
                          {p.passed === null ? (
                            <span className="text-slate-400">Pending</span>
                          ) : p.passed ? (
                            <span className="text-emerald-600 dark:text-emerald-400">PASS</span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400">FAIL (OOS)</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SOPs / EDMS */}
      {tab === 'sops' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-4 py-2.5 text-xs">
            <div className="text-slate-600 dark:text-slate-300">
              <strong>Controlled EDMS Creation:</strong> Either <strong>Author structured SOP inside ERP</strong> (Method A) or <strong>Upload authorized PDF / DOCX</strong> (Method B, SHA-256 verified). Metadata-only records cannot become Effective.
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void downloadSopTemplate('sop')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold border border-[#0A6ED1] text-[#0A6ED1] rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> SOP Template (.docx)
              </button>
              <button
                type="button"
                onClick={() => void downloadSopTemplate('annexure')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> Annexure Template (.docx)
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Doc Number &amp; Type</th>
                  <th className="py-2.5 px-3">Document Title</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Version / Files</th>
                  <th className="py-2.5 px-3">Effective / Review</th>
                  <th className="py-2.5 px-3">Workflow Stage</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sops.map((s) => {
                  const stage = s.workflowStage || (s.status === 'EFFECTIVE' ? 'FINAL_QA_APPROVED' : 'DRAFT');
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold">{s.sopNumber}</div>
                        <div className="text-[10px] font-mono text-slate-500">{(s.docCategory || 'SOP').replace(/_/g, ' ')}</div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">{s.title}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{s.department}</td>
                      <td className="py-2.5 px-3 font-mono">
                        <div>v{s.version}{s.controlledCopyNo ? ` · ${s.controlledCopyNo}` : ''}</div>
                        <div className="text-[10px] text-slate-500">
                          {s.creationMode === 'AUTHORED' || (s.authoredContent?.procedure && !s.sopDocxName)
                            ? 'Authored in ERP'
                            : s.sopDocxName
                              ? `File: ${s.sopDocxName}`
                              : 'No file or content yet'}
                          {s.annexures && s.annexures.length > 0 ? ` · ${s.annexures.length} Annex` : ''}
                        </div>
                        {s.sopDocumentChecksum && (
                          <div className="text-[9px] text-slate-400">SHA256: {s.sopDocumentChecksum.slice(0, 12)}…</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 tabular-data text-slate-500">{s.effectiveDate} → {s.nextReviewDate}</td>
                      <td className="py-2.5 px-3 text-[11px] font-semibold text-[#0A6ED1] dark:text-sky-400">
                        {stage.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-3 font-semibold">
                        <span className={statusTone(s.status)}>{s.status.replace(/_/g, ' ')}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSopWorkflowTarget(s);
                              setSopApprovalRemarks('');
                              setSopUploadError('');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap"
                          >
                            <ClipboardCheck className="w-3 h-3" /> Approval / .docx
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintSop(s)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Printer className="w-3 h-3" /> Controlled Print
                          </button>
                          <DocumentAttachmentsButton module="qm" recordRef={s.sopNumber} compact />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Deviations */}
      {tab === 'deviations' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Deviation No.</th>
                <th className="py-2.5 px-3">Department / Ref</th>
                <th className="py-2.5 px-3">Severity</th>
                <th className="py-2.5 px-3">Description &amp; Root Cause (RCA)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">QA Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {deviations.map((d) => (
                <tr key={d.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{d.devNumber}</td>
                  <td className="py-2.5 px-3">
                    <div>{d.department}</div>
                    <div className="text-[11px] font-mono text-slate-500">{d.batchOrRef}</div>
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={d.severity === 'CRITICAL' ? 'text-rose-600 dark:text-rose-400' : d.severity === 'MAJOR' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-600'}>
                      {d.severity}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                    <div>{d.description}</div>
                    {d.rootCause && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <strong>RCA:</strong> {d.rootCause}
                      </div>
                    )}
                    {d.qaClosedBy && (
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                        QA Closed by {d.qaClosedBy}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={statusTone(d.status)}>{d.status}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {(canEdit || canApprove) && d.status !== 'CLOSED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRcaDevTarget(d);
                          setRcaDraft({
                            rootCause: d.rootCause || '',
                            linkedCapaNo: '',
                            status: canApprove ? 'CLOSED' : 'INVESTIGATING',
                          });
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap"
                      >
                        {canApprove ? 'RCA / QA Close' : 'Update RCA'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* CAPA */}
      {tab === 'capa' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">CAPA No.</th>
                <th className="py-2.5 px-3">Linked Deviation</th>
                <th className="py-2.5 px-3">Corrective & Preventive Action Plan</th>
                <th className="py-2.5 px-3">Owner / Due</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {capas.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{c.capaNumber}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{c.linkedDeviationNo}</td>
                  <td className="py-2.5 px-3">{c.actionPlan}</td>
                  <td className="py-2.5 px-3">
                    <div>{c.ownerName}</div>
                    <div className="text-[11px] text-slate-500 tabular-data">{c.dueDate}</div>
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={statusTone(c.status)}>{c.status.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {canApprove && c.status !== 'VERIFIED_CLOSED' && (
                      <button type="button" onClick={() => closeCapa(c.id)} className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0">
                        Verify & Close
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Change Control */}
      {tab === 'ccf' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">CCF No.</th>
                <th className="py-2.5 px-3">Title &amp; Category</th>
                <th className="py-2.5 px-3">CFT &amp; Impact Assessment</th>
                <th className="py-2.5 px-3">Links / Requested By</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Workflow Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {changeControls.map((cc) => (
                <tr key={cc.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{cc.ccfNumber}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{cc.title}</div>
                    <div className="text-[11px] text-slate-500">{cc.category}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    <div>{cc.impactAssessment || cc.impactSummary}</div>
                    {cc.cftMembers && cc.cftMembers.length > 0 && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        CFT: {cc.cftMembers.map((m) => `${m.name} (${m.department})`).join(', ')}
                      </div>
                    )}
                    {cc.effectivenessVerification && (
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                        Effectiveness: {cc.effectivenessVerification}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{cc.requestedBy}</div>
                    {cc.linkedSopNumber && (
                      <div className="text-[10px] font-mono text-[#0A6ED1]">SOP: {cc.linkedSopNumber}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={statusTone(cc.status)}>{cc.status.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {(canEdit || canApprove) && cc.status !== 'CLOSED' && cc.status !== 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCcfWorkflowTarget(cc);
                          setCcfActionError('');
                          setCcfStepForm({
                            cftMemberName: '',
                            cftMemberDept: DEPARTMENTS[4],
                            cftMemberRole: 'Reviewer',
                            impactAssessment: cc.impactAssessment || cc.impactSummary || '',
                            implementationSummary: cc.implementationSummary || '',
                            linkedSopId: cc.linkedSopId || '',
                            linkedTrainingNos: (cc.linkedTrainingNos ?? []).join(', '),
                            effectivenessVerification: cc.effectivenessVerification || '',
                          });
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0"
                      >
                        Manage CCF Stage
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {/* Market Complaints (TrackWise QMS) */}
      {tab === 'complaints' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Complaint No.</th>
                <th className="py-2.5 px-3">Customer &amp; Product</th>
                <th className="py-2.5 px-3">Category / Severity</th>
                <th className="py-2.5 px-3">Description &amp; RCA / CAPA</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">QA Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {marketComplaints.map((mc) => (
                <tr key={mc.id}>
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">{mc.complaintNo}</div>
                    <div className="text-[11px] text-slate-500 tabular-data">{mc.reportedDate}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{mc.customerName}</div>
                    <div className="text-[11px] text-slate-500">
                      {mc.productName} · Batch <span className="font-mono">{mc.batchNumber}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{mc.category}</div>
                    <div className={`text-[11px] font-semibold ${mc.severity === 'CRITICAL' ? 'text-rose-600' : mc.severity === 'MAJOR' ? 'text-amber-600' : 'text-slate-600'}`}>
                      {mc.severity}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                    <div>{mc.description}</div>
                    {mc.rootCause && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <strong>RCA:</strong> {mc.rootCause}
                      </div>
                    )}
                    {mc.linkedCapaNo && (
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        CAPA: {mc.linkedCapaNo}
                      </div>
                    )}
                    {mc.qaClosedBy && (
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                        QA Closed by {mc.qaClosedBy}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={statusTone(mc.status)}>{mc.status}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                      <DocumentAttachmentsButton module="qm" recordRef={mc.complaintNo} compact />
                      {(canEdit || canApprove) && mc.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRcaComplaintTarget(mc);
                            setRcaDraft({
                              rootCause: mc.rootCause || '',
                              linkedCapaNo: mc.linkedCapaNo || '',
                              status: canApprove ? 'CLOSED' : 'INVESTIGATING',
                            });
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap"
                        >
                          {canApprove ? 'RCA / QA Close' : 'Update RCA'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {marketComplaints.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No market complaints logged for this organisation.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {/* Modal: Enter QC Test Results */}
      {testingLot && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Record Lab Observations — {testingLot.lotNumber}</h3>
              <button type="button" onClick={() => setTestingLot(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">QC Analyst Name</label>
                <input value={analystName} onChange={(e) => setAnalystName(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              {showPotencyLodAr && (
                <div className="grid grid-cols-3 gap-2.5 p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <div>
                    <label className="block font-semibold text-[11px] mb-1">{getFieldLabel('arNumber', 'AR No.')}</label>
                    <input
                      value={arNumberInput}
                      onChange={(e) => setArNumberInput(e.target.value)}
                      placeholder="AR-2026-..."
                      className="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[11px] mb-1">Potency (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={potencyInput}
                      onChange={(e) => setPotencyInput(e.target.value)}
                      placeholder="99.2"
                      className="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[11px] mb-1">LOD (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={lodInput}
                      onChange={(e) => setLodInput(e.target.value)}
                      placeholder="0.4"
                      className="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                </div>
              )}
              {testParams.map((p, idx) => (
                <div key={p.name} className="grid grid-cols-3 items-center gap-3 border border-slate-200 dark:border-slate-800 p-2.5 rounded">
                  <div>
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-[11px] text-slate-500">Spec: {p.specMin} – {p.specMax} {p.unit}</div>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    value={p.observed ?? ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTestParams((prev) => prev.map((row, i) => (i === idx ? { ...row, observed: val } : row)));
                    }}
                    className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data"
                  />
                  <div className="text-right font-semibold">
                    {p.observed !== null && p.observed >= p.specMin && p.observed <= p.specMax ? (
                      <span className="text-emerald-600">Within Spec</span>
                    ) : (
                      <span className="text-rose-600">Out of Spec</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTestingLot(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const meta = showPotencyLodAr
                    ? {
                        arNumber: arNumberInput.trim() || undefined,
                        potencyPct: potencyInput !== '' ? Number(potencyInput) : undefined,
                        lodPct: lodInput !== '' ? Number(lodInput) : undefined,
                      }
                    : undefined;
                  recordQcResults(testingLot.id, testParams, analystName, meta);
                  setTestingLot(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Lab Results
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Separated SOP Creation (Method A: Author in ERP | Method B: Upload PDF/DOCX) */}
      {showSopModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">
                {sopCreationMode === 'AUTHORED'
                  ? 'Method A — Author Controlled SOP inside ERP'
                  : 'Method B — Upload Existing SOP (PDF / DOCX)'}
              </h3>
              <button type="button" onClick={() => { setShowSopModal(false); setSopUploadError(''); setSopModalError(''); }} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => { setSopCreationMode('AUTHORED'); setSopUploadError(''); setSopModalError(''); }}
                className={`px-3 py-2 rounded font-semibold border ${sopCreationMode === 'AUTHORED' ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
              >
                Method A: Create SOP inside ERP
              </button>
              <button
                type="button"
                onClick={() => { setSopCreationMode('UPLOADED'); setSopUploadError(''); setSopModalError(''); }}
                className={`px-3 py-2 rounded font-semibold border ${sopCreationMode === 'UPLOADED' ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
              >
                Method B: Upload Existing PDF / DOCX
              </button>
            </div>
            {sopCreationMode === 'UPLOADED' && (
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Download Predefined Templates:</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => void downloadSopTemplate('sop')} className="inline-flex items-center gap-1 font-semibold text-[#0A6ED1] hover:underline">
                    <Download className="w-3 h-3" /> SOP .docx
                  </button>
                  <button type="button" onClick={() => void downloadSopTemplate('annexure')} className="inline-flex items-center gap-1 font-semibold text-[#0A6ED1] hover:underline">
                    <Download className="w-3 h-3" /> Annexure .docx
                  </button>
                </div>
              </div>
            )}
            {(sopUploadError || sopModalError) && (
              <div className="p-2.5 text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded">
                {sopUploadError || sopModalError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div><label className="block font-semibold mb-1">Document No. *</label><input value={sopForm.sopNumber} onChange={(e) => setSopForm({ ...sopForm, sopNumber: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                <div>
                  <label className="block font-semibold mb-1">Category</label>
                  <select value={sopForm.docCategory} onChange={(e) => setSopForm({ ...sopForm, docCategory: e.target.value as NonNullable<SopDocument['docCategory']> })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="SOP">SOP</option>
                    <option value="STP">STP (Test Procedure)</option>
                    <option value="BMR_TEMPLATE">BMR Template</option>
                    <option value="POLICY">Quality Policy</option>
                  </select>
                </div>
                <div><label className="block font-semibold mb-1">Version</label><input value={sopForm.version} onChange={(e) => setSopForm({ ...sopForm, version: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Controlled Copy</label><input value={sopForm.controlledCopyNo} onChange={(e) => setSopForm({ ...sopForm, controlledCopyNo: e.target.value })} placeholder="CC-2026-01" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2"><label className="block font-semibold mb-1">Title *</label><input value={sopForm.title} onChange={(e) => setSopForm({ ...sopForm, title: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div>
                  <label className="block font-semibold mb-1">Department</label>
                  <select value={sopForm.department} onChange={(e) => setSopForm({ ...sopForm, department: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              {sopCreationMode === 'AUTHORED' ? (
                <div className="space-y-2.5 border border-slate-200 dark:border-slate-800 rounded p-3 bg-slate-50/60 dark:bg-slate-950/40">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Structured Controlled SOP Sections (Purpose, Scope &amp; Procedure required for QA activation)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div><label className="block font-semibold mb-1">Purpose *</label><textarea rows={2} value={sopAuthoredDraft.purpose || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, purpose: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">Scope *</label><textarea rows={2} value={sopAuthoredDraft.scope || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, scope: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">Responsibilities</label><textarea rows={2} value={sopAuthoredDraft.responsibilities || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, responsibilities: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">Precautions &amp; Safety</label><textarea rows={2} value={sopAuthoredDraft.precautions || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, precautions: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                  </div>
                  <div><label className="block font-semibold mb-1">Materials &amp; Equipment</label><textarea rows={2} value={sopAuthoredDraft.materialsEquipment || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, materialsEquipment: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                  <div><label className="block font-semibold mb-1">Procedure *</label><textarea rows={4} value={sopAuthoredDraft.procedure || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, procedure: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div><label className="block font-semibold mb-1">References</label><textarea rows={2} value={sopAuthoredDraft.references || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, references: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">Annexures Summary</label><textarea rows={2} value={sopAuthoredDraft.annexuresSummary || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, annexuresSummary: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                  </div>
                  <div><label className="block font-semibold mb-1">Revision History</label><textarea rows={2} value={sopAuthoredDraft.revisionHistory || ''} onChange={(e) => setSopAuthoredDraft({ ...sopAuthoredDraft, revisionHistory: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-slate-200 dark:border-slate-800 rounded p-3 bg-slate-50/60 dark:bg-slate-950/40">
                  <div>
                    <label className="block font-semibold mb-1">Authorized SOP File (.pdf or .docx, max 10 MB) *</label>
                    <input
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        const err = validateSopFile(f, true);
                        if (err) {
                          setSopUploadError(err);
                          setSopDraftDocxFile(null);
                          e.target.value = '';
                          return;
                        }
                        setSopUploadError('');
                        setSopDraftDocxFile(f ?? null);
                      }}
                      className="w-full text-[11px]"
                    />
                    {sopDraftDocxFile && <div className="text-[10px] text-emerald-600 mt-0.5 truncate">✓ {sopDraftDocxFile.name}</div>}
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Annexure File (.docx only, optional)</label>
                    <input
                      type="file"
                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        const err = validateSopFile(f, false);
                        if (err) {
                          setSopUploadError(err);
                          setSopDraftAnnexureFile(null);
                          e.target.value = '';
                          return;
                        }
                        setSopUploadError('');
                        setSopDraftAnnexureFile(f ?? null);
                      }}
                      className="w-full text-[11px]"
                    />
                    {sopDraftAnnexureFile && <div className="text-[10px] text-emerald-600 mt-0.5 truncate">✓ {sopDraftAnnexureFile.name}</div>}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={sopForm.trainingRequired}
                  onChange={(e) => setSopForm({ ...sopForm, trainingRequired: e.target.checked })}
                  className="accent-[#0A6ED1]"
                />
                Mandatory Trainee Reading in Learning / Training Module
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setShowSopModal(false); setSopUploadError(''); setSopModalError(''); }} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                disabled={sopBusy}
                onClick={async () => {
                  if (!sopForm.title.trim()) { setSopModalError('SOP Title is required.'); return; }
                  if (sopCreationMode === 'UPLOADED' && !sopDraftDocxFile) {
                    setSopModalError('Please select an authorized PDF or DOCX SOP file for Method B upload.');
                    return;
                  }
                  if (
                    sopCreationMode === 'AUTHORED' &&
                    (!sopAuthoredDraft.purpose?.trim() || !sopAuthoredDraft.scope?.trim() || !sopAuthoredDraft.procedure?.trim())
                  ) {
                    setSopModalError('Purpose, Scope, and Procedure are required to create a controlled authored SOP draft.');
                    return;
                  }
                  setSopBusy(true);
                  setSopUploadError('');
                  setSopModalError('');
                  try {
                    const created = await createSop({
                      ...sopForm,
                      creationMode: sopCreationMode,
                      authoredContent: sopCreationMode === 'AUTHORED' ? sopAuthoredDraft : undefined,
                      status: 'DRAFT',
                      workflowStage: 'DRAFT',
                    });
                    if (!created) {
                      setSopModalError('Unable to create SOP draft. Check for duplicate SOP number/version.');
                      return;
                    }
                    if (sopCreationMode === 'UPLOADED' && sopDraftDocxFile) {
                      const b64 = await readFileBase64(sopDraftDocxFile);
                      const doc = await uploadSopDocxFile({
                        recordRef: created.sopNumber,
                        fileName: sopDraftDocxFile.name,
                        mimeType: resolveSopMime(sopDraftDocxFile),
                        base64Data: b64,
                        remarks: `Uploaded controlled SOP (${sopDraftDocxFile.name})`,
                      });
                      if (doc) await attachSopDocx({ sopId: created.id, docId: doc.id, fileName: doc.fileName });
                    }
                    if (sopCreationMode === 'UPLOADED' && sopDraftAnnexureFile) {
                      const b64 = await readFileBase64(sopDraftAnnexureFile);
                      const doc = await uploadSopDocxFile({
                        recordRef: created.sopNumber,
                        fileName: sopDraftAnnexureFile.name,
                        mimeType: DOCX_MIME,
                        base64Data: b64,
                        remarks: 'SOP Annexure (.docx)',
                      });
                      if (doc) {
                        await attachSopDocx({
                          sopId: created.id,
                          docId: doc.id,
                          fileName: doc.fileName,
                          isAnnexure: true,
                          annexureNo: 'ANNEX-I',
                          title: doc.fileName,
                        });
                      }
                    }
                    setSopDraftDocxFile(null);
                    setSopDraftAnnexureFile(null);
                    setSopAuthoredDraft({ purpose: '', scope: '', responsibilities: '', precautions: '', materialsEquipment: '', procedure: '', references: '', annexuresSummary: '', revisionHistory: 'v1.0 — Initial controlled issue.' });
                    setShowSopModal(false);
                    setTab('sops');
                  } finally {
                    setSopBusy(false);
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded disabled:opacity-50"
              >
                {sopBusy ? 'Submitting...' : sopCreationMode === 'AUTHORED' ? 'Save Authored SOP Draft' : 'Upload & Submit SOP Draft'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: 5-Tier SOP Approval Workflow & .docx Attachments */}
      {sopWorkflowTarget && (() => {
        const liveSop = sops.find((s) => s.id === sopWorkflowTarget.id) ?? sopWorkflowTarget;
        const stages: Array<{ key: string; label: string; doneBy?: string; doneAt?: string }> = [
          { key: 'DRAFT', label: '1. Drafted / Prepared By', doneBy: liveSop.preparedByName, doneAt: liveSop.preparedAt },
          { key: 'DEPT_TECH_CHECK', label: '2. Dept. Technical Check', doneBy: liveSop.deptTechCheckedByName, doneAt: liveSop.deptTechCheckedAt },
          { key: 'DEPT_HEAD_APPROVAL', label: '3. Dept. Head Approval (HOD)', doneBy: liveSop.deptHeadApprovedByName, doneAt: liveSop.deptHeadApprovedAt },
          { key: 'QA_REVIEW', label: '4. QA Compliance Review', doneBy: liveSop.qaReviewedByName, doneAt: liveSop.qaReviewedAt },
          { key: 'FINAL_QA_APPROVED', label: '5. Final QA Approval (Effective)', doneBy: liveSop.qaFinalApprovedByName, doneAt: liveSop.qaFinalApprovedAt },
        ];
        const stageKeys = stages.map((st) => st.key);
        const curIdx = stageKeys.indexOf(liveSop.workflowStage || (liveSop.status === 'EFFECTIVE' ? 'FINAL_QA_APPROVED' : 'DRAFT'));
        const canDownloadDocx =
          isSuperSuperAdmin || Boolean(activeUser?.isSuperAdmin) || can('qm', 'approve') || can('admin', 'approve');
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="font-mono font-bold text-[#0A6ED1]">{liveSop.sopNumber} · v{liveSop.version}</div>
                  <h3 className="text-sm font-bold">{liveSop.title}</h3>
                  <div className="text-[11px] text-slate-500">{liveSop.department} · Status: <strong>{liveSop.status}</strong></div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFullWindowSop(liveSop)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded bg-[#0A6ED1] text-white hover:bg-[#085CAF]"
                  >
                    <Maximize2 className="w-3 h-3" /> Full Window
                  </button>
                  <button type="button" onClick={() => setSopWorkflowTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
                </div>
              </div>

              {/* 5-Tier Pipeline */}
              <div className="space-y-2">
                <div className="font-bold uppercase text-[10px] text-slate-500">5-Tier Department → QA Sequential Approval Pipeline</div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {stages.map((st, idx) => {
                    const completed = Boolean(st.doneBy) || (curIdx >= idx && liveSop.status !== 'REJECTED');
                    return (
                      <div key={st.key} className={`border rounded p-2 text-[10px] ${completed ? 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20' : 'border-slate-200 dark:border-slate-800'}`}>
                        <div className="font-bold">{st.label}</div>
                        <div className="text-slate-500 mt-0.5">{st.doneBy || 'Pending'}</div>
                        {st.doneAt && <div className="font-mono text-[9px] text-slate-400">{new Date(st.doneAt).toLocaleString()}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Controlled .docx Files */}
              <div className="border border-slate-200 dark:border-slate-800 rounded p-3 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="font-bold">Controlled .docx SOP &amp; Annexures</div>
                  {canDownloadDocx && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(liveSop.allowTraineeDownload)}
                        onChange={(e) => void toggleSopTraineeDownload(liveSop.id, e.target.checked)}
                        className="accent-[#0A6ED1]"
                      />
                      Allow Trainee Download
                    </label>
                  )}
                </div>
                {sopUploadError && <div className="text-[11px] font-semibold text-rose-600">{sopUploadError}</div>}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span>Main SOP: <strong>{liveSop.sopDocxName || 'Not attached'}</strong></span>
                  <div className="flex items-center gap-2">
                    {liveSop.sopDocxId && canDownloadDocx && (
                      <button type="button" onClick={() => void downloadDocument(liveSop.sopDocxId!, liveSop.sopDocxName || `${liveSop.sopNumber}.docx`)} className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded">
                        <Download className="w-3 h-3" /> Download
                      </button>
                    )}
                    {can('qm', 'edit') && !['EFFECTIVE', 'SUPERSEDED', 'WITHDRAWN', 'OBSOLETE'].includes(liveSop.status) && (
                      <label className="inline-flex items-center gap-1 px-2 py-1 border border-[#0A6ED1] text-[#0A6ED1] rounded cursor-pointer font-semibold">
                        <Upload className="w-3 h-3" /> Upload PDF / DOCX
                        <input
                          type="file"
                          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            const err = validateSopFile(f, true);
                            if (err) { setSopUploadError(err); return; }
                            if (!f) return;
                            setSopUploadError('');
                            const b64 = await readFileBase64(f);
                            const doc = await uploadSopDocxFile({ recordRef: liveSop.sopNumber, fileName: f.name, mimeType: resolveSopMime(f), base64Data: b64, remarks: 'Updated SOP file' });
                            if (doc) await attachSopDocx({ sopId: liveSop.id, docId: doc.id, fileName: doc.fileName });
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
                {liveSop.sopDocumentChecksum && (
                  <div className="text-[10px] font-mono text-slate-500">SHA-256 Checksum: {liveSop.sopDocumentChecksum}</div>
                )}
                {(liveSop.annexures ?? []).length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                    {(liveSop.annexures ?? []).map((anx) => (
                      <div key={anx.id} className="flex items-center justify-between text-[11px]">
                        <span><strong className="font-mono">{anx.annexureNo}</strong> — {anx.title} ({anx.fileName})</span>
                        {anx.docId && canDownloadDocx && (
                          <button type="button" onClick={() => void downloadDocument(anx.docId!, anx.fileName || `${anx.annexureNo}.docx`)} className="text-[#0A6ED1] hover:underline">
                            Download
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {can('qm', 'edit') && !['EFFECTIVE', 'SUPERSEDED', 'WITHDRAWN', 'OBSOLETE'].includes(liveSop.status) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <input value={annexureNoInput} onChange={(e) => setAnnexureNoInput(e.target.value)} placeholder="ANNEX-I" className="w-24 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]" />
                    <input value={annexureTitleInput} onChange={(e) => setAnnexureTitleInput(e.target.value)} placeholder="Annexure title" className="flex-1 min-w-[140px] px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]" />
                    <label className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded cursor-pointer font-semibold text-[11px]">
                      <Upload className="w-3 h-3" /> Attach Annexure .docx
                      <input
                        type="file"
                        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          const err = validateSopFile(f, false);
                          if (err) { setSopUploadError(err); return; }
                          if (!f) return;
                          setSopUploadError('');
                          const b64 = await readFileBase64(f);
                          const doc = await uploadSopDocxFile({ recordRef: liveSop.sopNumber, fileName: f.name, mimeType: DOCX_MIME, base64Data: b64, remarks: `Annexure ${annexureNoInput}` });
                          if (doc) {
                            await attachSopDocx({ sopId: liveSop.id, docId: doc.id, fileName: doc.fileName, isAnnexure: true, annexureNo: annexureNoInput, title: annexureTitleInput || doc.fileName });
                            setAnnexureTitleInput('');
                          }
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Lifecycle Controls (Edit Draft / Revise / Review Due / Withdraw) */}
              <div className="flex flex-wrap items-center gap-2 border border-slate-200 dark:border-slate-800 rounded p-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                {can('qm', 'edit') && ['DRAFT', 'REJECTED'].includes(liveSop.status) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDraftSopId(liveSop.id);
                      setEditDraftContent({ ...(liveSop.authoredContent ?? {}) });
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] rounded"
                  >
                    Edit Draft Content
                  </button>
                )}
                {(can('qm', 'edit') || can('qm', 'approve')) && ['EFFECTIVE', 'REVIEW_DUE'].includes(liveSop.status) && (
                  <button
                    type="button"
                    onClick={() => {
                      const parts = String(liveSop.version || '1.0').split('.');
                      const nextVer = parts.length >= 2 && !Number.isNaN(Number(parts[0]))
                        ? `${Number(parts[0]) + 1}.0`
                        : `${liveSop.version}-rev`;
                      setReviseTarget(liveSop);
                      setReviseForm({ newVersion: nextVer, reason: '', changeControlId: '', retrainingImpactNote: '' });
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
                  >
                    Revise SOP (New Draft Version)
                  </button>
                )}
                {can('qm', 'approve') && liveSop.status === 'EFFECTIVE' && (
                  <button
                    type="button"
                    onClick={() => { setLifecycleTarget({ sop: liveSop, status: 'REVIEW_DUE' }); setLifecycleReason(''); }}
                    className="px-2.5 py-1 text-[11px] font-semibold border border-amber-500 text-amber-700 dark:text-amber-300 rounded"
                  >
                    Mark Review Due
                  </button>
                )}
                {can('qm', 'approve') && ['EFFECTIVE', 'REVIEW_DUE'].includes(liveSop.status) && (
                  <button
                    type="button"
                    onClick={() => { setLifecycleTarget({ sop: liveSop, status: 'WITHDRAWN' }); setLifecycleReason(''); }}
                    className="px-2.5 py-1 text-[11px] font-semibold border border-rose-500 text-rose-600 rounded"
                  >
                    Withdraw SOP
                  </button>
                )}
              </div>

              {/* Inline Draft Authored Content Editor */}
              {editingDraftSopId === liveSop.id && (
                <div className="border border-[#0A6ED1]/40 rounded p-3 space-y-2 bg-sky-50/30 dark:bg-sky-950/20">
                  <div className="font-bold text-[11px]">Edit Authored SOP Draft Content</div>
                  <textarea rows={2} placeholder="Purpose" value={editDraftContent.purpose || ''} onChange={(e) => setEditDraftContent({ ...editDraftContent, purpose: e.target.value })} className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                  <textarea rows={2} placeholder="Scope" value={editDraftContent.scope || ''} onChange={(e) => setEditDraftContent({ ...editDraftContent, scope: e.target.value })} className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                  <textarea rows={3} placeholder="Procedure" value={editDraftContent.procedure || ''} onChange={(e) => setEditDraftContent({ ...editDraftContent, procedure: e.target.value })} className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingDraftSopId(null)} className="px-2.5 py-1 border border-slate-300 rounded">Cancel</button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateSopDraftContent({ sopId: liveSop.id, authoredContent: editDraftContent });
                        setEditingDraftSopId(null);
                      }}
                      className="px-3 py-1 bg-[#0A6ED1] text-white font-semibold rounded"
                    >
                      Save Draft Content
                    </button>
                  </div>
                </div>
              )}

              {/* Action Controls */}
              {liveSop.workflowStage !== 'FINAL_QA_APPROVED' && !['SUPERSEDED', 'WITHDRAWN', 'OBSOLETE'].includes(liveSop.status) && (can('qm', 'edit') || can('qm', 'approve')) && (
                <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded p-3 bg-slate-50/50 dark:bg-slate-950/40">
                  <label className="block font-semibold">Reviewer / Approver Remarks</label>
                  <input value={sopApprovalRemarks} onChange={(e) => setSopApprovalRemarks(e.target.value)} placeholder="Enter verification remarks..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={async () => { await advanceSopApproval({ sopId: liveSop.id, decision: 'REJECT', remarks: sopApprovalRemarks }); setSopApprovalRemarks(''); }} className="px-3 py-1.5 font-semibold border border-rose-500 text-rose-600 rounded">
                      Reject / Return
                    </button>
                    <button type="button" onClick={async () => { await advanceSopApproval({ sopId: liveSop.id, decision: 'APPROVE', remarks: sopApprovalRemarks }); setSopApprovalRemarks(''); }} className="px-3.5 py-1.5 font-semibold bg-emerald-600 text-white rounded">
                      Approve &amp; Advance Stage
                    </button>
                  </div>
                </div>
              )}

              {/* Controlled Training Rules & Mapped Q&A Setup */}
              <SopQuestionsSetupSection sop={liveSop} />

              {/* Audit Trail */}
              <div className="space-y-1.5">
                <div className="font-bold uppercase text-[10px] text-slate-500">SOP Approval Audit Trail</div>
                <div className="border border-slate-200 dark:border-slate-800 rounded overflow-hidden">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-[10px] uppercase text-slate-500">
                        <th className="py-1.5 px-2.5">Stage</th>
                        <th className="py-1.5 px-2.5">Actor</th>
                        <th className="py-1.5 px-2.5">Timestamp</th>
                        <th className="py-1.5 px-2.5">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(liveSop.approvalTrail ?? []).length === 0 ? (
                        <tr><td colSpan={4} className="py-3 text-center text-slate-400">No workflow transitions recorded yet.</td></tr>
                      ) : (liveSop.approvalTrail ?? []).map((tr, i) => (
                        <tr key={`${tr.timestamp}-${i}`}>
                          <td className="py-1.5 px-2.5 font-semibold">{tr.stage.replace(/_/g, ' ')} ({tr.action})</td>
                          <td className="py-1.5 px-2.5">{tr.actorName} <span className="text-slate-400">({tr.actorUserId})</span></td>
                          <td className="py-1.5 px-2.5 font-mono">{new Date(tr.timestamp).toLocaleString()}</td>
                          <td className="py-1.5 px-2.5">{tr.remarks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Deviation */}
      {showDevModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Log Quality Deviation</h3>
              <button type="button" onClick={() => setShowDevModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Batch / Ref</label><input value={devForm.batchOrRef} onChange={(e) => setDevForm({ ...devForm, batchOrRef: e.target.value })} placeholder="B-2026-01" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div>
                  <label className="block font-semibold mb-1">Severity</label>
                  <select value={devForm.severity} onChange={(e) => setDevForm({ ...devForm, severity: e.target.value as 'MINOR' | 'MAJOR' | 'CRITICAL' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="MINOR">MINOR</option>
                    <option value="MAJOR">MAJOR</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
              </div>
              <div><label className="block font-semibold mb-1">Description</label><textarea rows={3} value={devForm.description} onChange={(e) => setDevForm({ ...devForm, description: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDevModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!devForm.description.trim()) return; createDeviation(devForm); setShowDevModal(false); setTab('deviations'); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Submit Deviation</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: CAPA */}
      {showCapaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Initiate CAPA</h3>
              <button type="button" onClick={() => setShowCapaModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block font-semibold mb-1">Linked Deviation No.</label><input value={capaForm.linkedDeviationNo} onChange={(e) => setCapaForm({ ...capaForm, linkedDeviationNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Action Plan</label><textarea rows={3} value={capaForm.actionPlan} onChange={(e) => setCapaForm({ ...capaForm, actionPlan: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Owner</label><input value={capaForm.ownerName} onChange={(e) => setCapaForm({ ...capaForm, ownerName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Target Date</label><input type="date" value={capaForm.dueDate} onChange={(e) => setCapaForm({ ...capaForm, dueDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCapaModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!capaForm.actionPlan.trim()) return; createCapa(capaForm); setShowCapaModal(false); setTab('capa'); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Create CAPA</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Change Control */}
      {showCcfModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Propose Change Control (CCF)</h3>
              <button type="button" onClick={() => setShowCcfModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block font-semibold mb-1">Title</label><input value={ccfForm.title} onChange={(e) => setCcfForm({ ...ccfForm, title: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select value={ccfForm.category} onChange={(e) => setCcfForm({ ...ccfForm, category: e.target.value as 'Process' | 'Equipment' | 'Specification' | 'Document' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option>Process</option><option>Equipment</option><option>Specification</option><option>Document</option>
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Impact Summary</label><textarea rows={2} value={ccfForm.impactSummary} onChange={(e) => setCcfForm({ ...ccfForm, impactSummary: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCcfModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!ccfForm.title.trim()) return; createChangeControl(ccfForm); setShowCcfModal(false); setTab('ccf'); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Submit CCF</button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: LIMS Sample Login */}
      {showSampleModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">LIMS Sample Login (Auto Lot &amp; AR No.)</h3>
              <button type="button" onClick={() => setShowSampleModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Source Type</label>
                  <select value={sampleForm.sourceType} onChange={(e) => setSampleForm({ ...sampleForm, sourceType: e.target.value as 'WM_GRN' | 'PP_FG_BMR' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="WM_GRN">WM GRN (Raw / Pack)</option>
                    <option value="PP_FG_BMR">PP BMR (Finished Goods)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Source Ref No.</label>
                  <input value={sampleForm.sourceRef} onChange={(e) => setSampleForm({ ...sampleForm, sourceRef: e.target.value })} placeholder="GRN-2026-..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Material Code *</label>
                  <input value={sampleForm.materialCode} onChange={(e) => setSampleForm({ ...sampleForm, materialCode: e.target.value })} placeholder="RM-101" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Batch Number *</label>
                  <input value={sampleForm.batchNumber} onChange={(e) => setSampleForm({ ...sampleForm, batchNumber: e.target.value })} placeholder="B-2026-09" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Material Name *</label>
                <input value={sampleForm.materialName} onChange={(e) => setSampleForm({ ...sampleForm, materialName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Sample Quantity</label>
                <input value={sampleForm.sampleQty} onChange={(e) => setSampleForm({ ...sampleForm, sampleQty: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSampleModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!sampleForm.materialCode.trim() || !sampleForm.materialName.trim() || !sampleForm.batchNumber.trim()) return;
                  void loginLimsSample(sampleForm);
                  setShowSampleModal(false);
                  setTab('lots');
                  setSampleForm({ sourceType: 'WM_GRN', sourceRef: '', materialCode: '', materialName: '', batchNumber: '', sampleQty: '100 g' });
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Create Lot &amp; AR No.
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Log Market Complaint */}
      {showComplaintModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Log Market Complaint (TrackWise QMS)</h3>
              <button type="button" onClick={() => setShowComplaintModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block font-semibold mb-1">Customer Name *</label><input value={complaintForm.customerName} onChange={(e) => setComplaintForm({ ...complaintForm, customerName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Product Name *</label><input value={complaintForm.productName} onChange={(e) => setComplaintForm({ ...complaintForm, productName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Batch Number *</label><input value={complaintForm.batchNumber} onChange={(e) => setComplaintForm({ ...complaintForm, batchNumber: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Category</label>
                  <select value={complaintForm.category} onChange={(e) => setComplaintForm({ ...complaintForm, category: e.target.value as MarketComplaintRecord['category'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="Quality">Quality</option>
                    <option value="Packaging">Packaging</option>
                    <option value="Labelling">Labelling</option>
                    <option value="Adverse Event">Adverse Event</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Severity</label>
                  <select value={complaintForm.severity} onChange={(e) => setComplaintForm({ ...complaintForm, severity: e.target.value as MarketComplaintRecord['severity'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="MINOR">MINOR</option>
                    <option value="MAJOR">MAJOR</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
              </div>
              <div><label className="block font-semibold mb-1">Description *</label><textarea rows={3} value={complaintForm.description} onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Linked CAPA No. (optional)</label><input value={complaintForm.linkedCapaNo} onChange={(e) => setComplaintForm({ ...complaintForm, linkedCapaNo: e.target.value })} placeholder="CAPA-2026-..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowComplaintModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!complaintForm.customerName.trim() || !complaintForm.productName.trim() || !complaintForm.description.trim()) return;
                  void createMarketComplaint({
                    customerName: complaintForm.customerName.trim(),
                    productName: complaintForm.productName.trim(),
                    batchNumber: complaintForm.batchNumber.trim() || 'N/A',
                    category: complaintForm.category,
                    severity: complaintForm.severity,
                    description: complaintForm.description.trim(),
                    rootCause: complaintForm.rootCause.trim() || undefined,
                    linkedCapaNo: complaintForm.linkedCapaNo.trim() || undefined,
                    reportedDate: complaintForm.reportedDate,
                  });
                  setShowComplaintModal(false);
                  setTab('complaints');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Submit Complaint
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: TrackWise RCA & QA Closure (Deviation or Complaint) */}
      {(rcaDevTarget || rcaComplaintTarget) && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">
                RCA &amp; QA Disposition — {rcaDevTarget ? rcaDevTarget.devNumber : rcaComplaintTarget?.complaintNo}
              </h3>
              <button type="button" onClick={() => { setRcaDevTarget(null); setRcaComplaintTarget(null); }} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Root Cause Analysis (RCA)</label>
                <textarea rows={3} value={rcaDraft.rootCause} onChange={(e) => setRcaDraft({ ...rcaDraft, rootCause: e.target.value })} placeholder="Document verified root cause and investigation findings..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              {rcaComplaintTarget && (
                <div>
                  <label className="block font-semibold mb-1">Linked CAPA No.</label>
                  <input value={rcaDraft.linkedCapaNo} onChange={(e) => setRcaDraft({ ...rcaDraft, linkedCapaNo: e.target.value })} placeholder="CAPA-2026-..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select value={rcaDraft.status} onChange={(e) => setRcaDraft({ ...rcaDraft, status: e.target.value as 'OPEN' | 'INVESTIGATING' | 'CLOSED' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="OPEN">OPEN</option>
                  <option value="INVESTIGATING">INVESTIGATING</option>
                  {canApprove && <option value="CLOSED">CLOSED (QA Sign-Off)</option>}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setRcaDevTarget(null); setRcaComplaintTarget(null); }} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (rcaDevTarget) {
                    updateQmsRecord({
                      entity: 'deviation',
                      recordId: rcaDevTarget.id,
                      rootCause: rcaDraft.rootCause.trim() || undefined,
                      status: rcaDraft.status,
                    });
                  } else if (rcaComplaintTarget) {
                    updateQmsRecord({
                      entity: 'complaint',
                      recordId: rcaComplaintTarget.id,
                      rootCause: rcaDraft.rootCause.trim() || undefined,
                      linkedCapaNo: rcaDraft.linkedCapaNo.trim() || undefined,
                      status: rcaDraft.status,
                    });
                  }
                  setRcaDevTarget(null);
                  setRcaComplaintTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded"
              >
                Save QA Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Controlled EDMS Watermarked Print */}
      {printSop && (
        <UniversalPrintModal
          title={`${(printSop.docCategory || 'SOP').replace(/_/g, ' ')} — Controlled Document`}
          subtitle={`${printSop.department} · Version ${printSop.version}`}
          docNo={printSop.sopNumber}
          watermark="CONTROLLED COPY"
          org={activeOrganisation}
          fields={[
            { label: 'Document Number', value: printSop.sopNumber },
            { label: 'Category', value: (printSop.docCategory || 'SOP').replace(/_/g, ' ') },
            { label: 'Title', value: printSop.title },
            { label: 'Department', value: printSop.department },
            { label: 'Version', value: `v${printSop.version}` },
            { label: 'Controlled Copy No.', value: printSop.controlledCopyNo || 'MASTER' },
            { label: 'Effective Date', value: printSop.effectiveDate },
            { label: 'Next Review Date', value: printSop.nextReviewDate },
            { label: 'LMS Training Required', value: printSop.trainingRequired === false ? 'No' : 'Yes (Mandatory)' },
            { label: 'Status', value: printSop.status.replace(/_/g, ' ') },
          ]}
          onClose={() => setPrintSop(null)}
        />
      )}

      {/* Full-Window 100vw x 100vh SOP Reader Mode */}
      {fullWindowSop && (
        <ControlledSopReaderModal
          target={{
            id: `sop_preview_${fullWindowSop.id}`,
            organisation_id: activeOrganisation?.organisation_id ?? fullWindowSop.organisation_id,
            trainingNo: fullWindowSop.sopNumber,
            empCode: activeUser?.id || 'USER',
            empName: activeUser?.name || 'Reviewer',
            department: fullWindowSop.department,
            category: 'SOP',
            trainingType: 'SOP_REVISION',
            topicTitle: fullWindowSop.title,
            sopId: fullWindowSop.id,
            sopRef: fullWindowSop.sopNumber,
            sopVersion: fullWindowSop.version,
            trainerName: fullWindowSop.qaFinalApprovedByName || 'QA / EDMS',
            scheduledDate: fullWindowSop.effectiveDate || new Date().toISOString().slice(0, 10),
            dueDate: fullWindowSop.nextReviewDate || new Date().toISOString().slice(0, 10),
            retrainingDueDate: fullWindowSop.nextReviewDate || '',
            passScorePct: fullWindowSop.passingScorePercent ?? 80,
            result: 'PENDING',
            mandatory: fullWindowSop.trainingRequired !== false,
            minReadMinutes: Math.max(1, Math.round((fullWindowSop.minReadingSeconds ?? 300) / 60)),
            minReadingSeconds: fullWindowSop.minReadingSeconds ?? 300,
          }}
          onClose={() => setFullWindowSop(null)}
        />
      )}

      {/* Modal: Revise SOP (creates new DRAFT version while keeping current EFFECTIVE revision active) */}
      {reviseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold">Revise SOP — {reviseTarget.sopNumber} (v{reviseTarget.version})</h3>
              <button type="button" onClick={() => setReviseTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px] text-slate-500">
              Creates a new DRAFT revision. Current v{reviseTarget.version} remains EFFECTIVE until QA gives final approval to the new version.
            </p>
            <div>
              <label className="block font-semibold mb-1">New Version *</label>
              <input value={reviseForm.newVersion} onChange={(e) => setReviseForm({ ...reviseForm, newVersion: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Linked Change Control (optional)</label>
              <select value={reviseForm.changeControlId} onChange={(e) => setReviseForm({ ...reviseForm, changeControlId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                <option value="">None</option>
                {changeControls.map((cc) => <option key={cc.id} value={cc.id}>{cc.ccfNumber} — {cc.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Revision Reason *</label>
              <textarea rows={2} value={reviseForm.reason} onChange={(e) => setReviseForm({ ...reviseForm, reason: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Retraining Impact Note</label>
              <input value={reviseForm.retrainingImpactNote} onChange={(e) => setReviseForm({ ...reviseForm, retrainingImpactNote: e.target.value })} placeholder="e.g. Retrain Production & QC operators within 14 days" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setReviseTarget(null)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                disabled={!reviseForm.newVersion.trim() || !reviseForm.reason.trim()}
                onClick={async () => {
                  const res = await reviseSop({
                    sopId: reviseTarget.id,
                    newVersion: reviseForm.newVersion.trim(),
                    reason: reviseForm.reason.trim(),
                    changeControlId: reviseForm.changeControlId || undefined,
                    retrainingImpactNote: reviseForm.retrainingImpactNote.trim() || undefined,
                  });
                  if (res) {
                    setReviseTarget(null);
                    setSopWorkflowTarget(res);
                  }
                }}
                className="px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded disabled:opacity-50"
              >
                Create Draft Revision
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Mark Review Due / Withdraw SOP */}
      {lifecycleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold">
                {lifecycleTarget.status === 'WITHDRAWN' ? 'Withdraw Controlled SOP' : 'Mark SOP Review Due'} — {lifecycleTarget.sop.sopNumber}
              </h3>
              <button type="button" onClick={() => setLifecycleTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Mandatory Justification / Reason *</label>
              <textarea rows={3} value={lifecycleReason} onChange={(e) => setLifecycleReason(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLifecycleTarget(null)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                disabled={!lifecycleReason.trim()}
                onClick={async () => {
                  const res = await transitionSopLifecycle({
                    sopId: lifecycleTarget.sop.id,
                    status: lifecycleTarget.status,
                    reason: lifecycleReason.trim(),
                  });
                  if (res) setLifecycleTarget(null);
                }}
                className={`px-3.5 py-1.5 font-semibold text-white rounded disabled:opacity-50 ${lifecycleTarget.status === 'WITHDRAWN' ? 'bg-rose-600' : 'bg-amber-600'}`}
              >
                Confirm {lifecycleTarget.status === 'WITHDRAWN' ? 'Withdrawal' : 'Review Due'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Change Control End-to-End Lifecycle Manager */}
      {ccfWorkflowTarget && (() => {
        const liveCcf = changeControls.find((c) => c.id === ccfWorkflowTarget.id) ?? ccfWorkflowTarget;
        const nextStageMap: Record<string, ChangeControlRecord['status'] | null> = {
          PROPOSED: 'CFT_ASSIGNED',
          CFT_ASSIGNED: 'IMPACT_ASSESSED',
          IMPACT_ASSESSED: 'QA_APPROVED',
          QA_APPROVED: 'IMPLEMENTED',
          IMPLEMENTED: 'EFFECTIVENESS_VERIFIED',
          EFFECTIVENESS_VERIFIED: 'CLOSED',
        };
        const nextStatus = nextStageMap[liveCcf.status] ?? null;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <div>
                  <div className="font-mono font-bold text-[#0A6ED1]">{liveCcf.ccfNumber}</div>
                  <h3 className="text-sm font-bold">{liveCcf.title}</h3>
                  <div className="text-[11px] text-slate-500">Current Stage: <strong>{liveCcf.status.replace(/_/g, ' ')}</strong></div>
                </div>
                <button type="button" onClick={() => setCcfWorkflowTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
              </div>
              {ccfActionError && (
                <div className="p-2 text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-rose-700 rounded">
                  {ccfActionError}
                </div>
              )}
              {liveCcf.status === 'PROPOSED' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div><label className="block font-semibold mb-1">CFT Reviewer *</label><input value={ccfStepForm.cftMemberName} onChange={(e) => setCcfStepForm({ ...ccfStepForm, cftMemberName: e.target.value })} placeholder="Name" className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                  <div>
                    <label className="block font-semibold mb-1">Department</label>
                    <select value={ccfStepForm.cftMemberDept} onChange={(e) => setCcfStepForm({ ...ccfStepForm, cftMemberDept: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                      {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div><label className="block font-semibold mb-1">Role</label><input value={ccfStepForm.cftMemberRole} onChange={(e) => setCcfStepForm({ ...ccfStepForm, cftMemberRole: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                </div>
              )}
              {(liveCcf.status === 'CFT_ASSIGNED' || liveCcf.status === 'IMPACT_ASSESSED') && (
                <div>
                  <label className="block font-semibold mb-1">Formal Impact Assessment *</label>
                  <textarea rows={3} value={ccfStepForm.impactAssessment} onChange={(e) => setCcfStepForm({ ...ccfStepForm, impactAssessment: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
              )}
              {liveCcf.status === 'QA_APPROVED' && (
                <div className="space-y-2">
                  <div>
                    <label className="block font-semibold mb-1">Implementation Summary *</label>
                    <textarea rows={2} value={ccfStepForm.implementationSummary} onChange={(e) => setCcfStepForm({ ...ccfStepForm, implementationSummary: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Link Controlled SOP (optional)</label>
                    <select value={ccfStepForm.linkedSopId} onChange={(e) => setCcfStepForm({ ...ccfStepForm, linkedSopId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                      <option value="">None</option>
                      {sops.map((s) => <option key={s.id} value={s.id}>{s.sopNumber} v{s.version} — {s.title}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Linked Training Numbers (comma-separated, optional)</label>
                    <input value={ccfStepForm.linkedTrainingNos} onChange={(e) => setCcfStepForm({ ...ccfStepForm, linkedTrainingNos: e.target.value })} placeholder="TRN-2026-001, TRN-2026-002" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                  </div>
                </div>
              )}
              {liveCcf.status === 'IMPLEMENTED' && (
                <div>
                  <label className="block font-semibold mb-1">Effectiveness Verification *</label>
                  <textarea rows={3} value={ccfStepForm.effectivenessVerification} onChange={(e) => setCcfStepForm({ ...ccfStepForm, effectivenessVerification: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCcfWorkflowTarget(null)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
                {canApprove && ['PROPOSED', 'CFT_ASSIGNED', 'IMPACT_ASSESSED'].includes(liveCcf.status) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await advanceChangeControl({ ccfId: liveCcf.id, nextStatus: 'REJECTED' });
                      if (res) setCcfWorkflowTarget(null);
                    }}
                    className="px-3 py-1.5 border border-rose-500 text-rose-600 font-semibold rounded"
                  >
                    Reject
                  </button>
                )}
                {nextStatus && (
                  <button
                    type="button"
                    onClick={async () => {
                      setCcfActionError('');
                      const res = await advanceChangeControl({
                        ccfId: liveCcf.id,
                        nextStatus,
                        cftMembers:
                          nextStatus === 'CFT_ASSIGNED' && ccfStepForm.cftMemberName.trim()
                            ? [{ name: ccfStepForm.cftMemberName.trim(), department: ccfStepForm.cftMemberDept, role: ccfStepForm.cftMemberRole }]
                            : undefined,
                        impactAssessment: ccfStepForm.impactAssessment.trim() || undefined,
                        implementationSummary: ccfStepForm.implementationSummary.trim() || undefined,
                        linkedSopId: ccfStepForm.linkedSopId || undefined,
                        linkedTrainingNos: ccfStepForm.linkedTrainingNos
                          ? ccfStepForm.linkedTrainingNos.split(',').map((t) => t.trim()).filter(Boolean)
                          : undefined,
                        effectivenessVerification: ccfStepForm.effectivenessVerification.trim() || undefined,
                      });
                      if (res) setCcfWorkflowTarget(null);
                      else setCcfActionError('Transition rejected. Ensure required fields and QA Maker-Checker privileges are satisfied.');
                    }}
                    className="px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
                  >
                    Advance to {nextStatus.replace(/_/g, ' ')}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
