import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import { useErp } from '../../context/ErpContext';
import { DEPARTMENTS } from '../../data/erpDemoSeed';
import { stampDemoWatermark } from '../../utils/erpPdfExcel';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { ControlledSopReaderModal } from './ControlledSopReaderModal';
import type { EmployeeTrainingRecord } from '../../types/erp';

export const TrainingComplianceView: React.FC = () => {
  const {
    activeOrganisation,
    activeUser,
    isGuestMode,
    isSuperSuperAdmin,
    can,
    getModuleLabel,
    employees,
    sops,
    trainingRecords,
    trainingAuditLogs,
    trainingEscalationAlerts,
    createTrainingRecord,
    completeTrainingRecord,
    unlockTrainingRetraining,
    deleteRecord,
  } = useErp();

  const canAdd = can('training', 'add');
  const canEdit = can('training', 'edit');
  const canDelete = can('training', 'delete');
  const canUnlockRetraining =
    isSuperSuperAdmin ||
    Boolean(activeUser?.isSuperAdmin) ||
    can('qm', 'approve') ||
    can('training', 'approve') ||
    can('hcm', 'approve');

  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [filterOverdueOnly, setFilterOverdueOnly] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [showRoleMatrix, setShowRoleMatrix] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assessTarget, setAssessTarget] = useState<EmployeeTrainingRecord | null>(null);
  const [assessScore, setAssessScore] = useState(88);
  const [assessRemarks, setAssessRemarks] = useState('Assessment evaluated and verified.');

  // Controlled SOP Reader & Assessment modal target
  const [readerTarget, setReaderTarget] = useState<EmployeeTrainingRecord | null>(null);
  const openSopReader = (rec: EmployeeTrainingRecord) => {
    setReaderTarget(rec);
  };

  const downloadCertificatePdf = (rec: EmployeeTrainingRecord) => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setDrawColor(10, 110, 209);
    doc.setLineWidth(4);
    doc.rect(28, 28, 786, 539);
    doc.setLineWidth(1);
    doc.rect(38, 38, 766, 519);

    doc.setTextColor(10, 110, 209);
    doc.setFontSize(14);
    doc.text(activeOrganisation?.name ?? 'Dharmendra Enterprise', 421, 95, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(28);
    doc.setFont('helvetica', 'bold');
    doc.text('CERTIFICATE OF GMP / SOP TRAINING', 421, 150, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(13);
    doc.text('This certifies that', 421, 205, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text(`${rec.empName} (${rec.empCode})`, 421, 240, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text(`Department: ${rec.department}`, 421, 265, { align: 'center' });

    doc.setFontSize(13);
    doc.text(`has successfully completed mandatory training on`, 421, 310, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`${rec.topicTitle}${rec.sopRef ? ` (${rec.sopRef})` : ''}`, 421, 340, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    const readMin = Math.round((rec.loggedReadSeconds ?? (rec.minReadMinutes ?? 5) * 60) / 60);
    doc.text(
      `Score: ${rec.assessmentScore ?? '—'}%  |  Result: ${rec.result}  |  Read Duration: ${readMin} min  |  Cert Ref: ${rec.certificateDocRef || `CERT-${rec.trainingNo}`}`,
      421,
      385,
      { align: 'center' }
    );
    doc.text(
      `Completed: ${rec.completionDate || '—'}  |  Re-Training Due: ${rec.retrainingDueDate || 'Annual'}  |  Digital Sign: ${rec.digitalSignatureBy || rec.trainerName}`,
      421,
      408,
      { align: 'center' }
    );

    doc.line(130, 480, 310, 480);
    doc.line(530, 480, 710, 480);
    doc.setFontSize(10);
    doc.text(`Trainee: ${rec.empName}`, 220, 496, { align: 'center' });
    doc.text(`Trainer / QA: ${rec.trainerName}`, 620, 496, { align: 'center' });

    stampDemoWatermark(doc, isGuestMode);
    doc.save(`${rec.certificateDocRef || rec.trainingNo}_${rec.empCode}.pdf`);
  };

  const [form, setForm] = useState({
    empCode: employees[0]?.empCode ?? '',
    empName: employees[0]?.name ?? '',
    department: employees[0]?.department ?? DEPARTMENTS[0],
    category: 'GMP' as EmployeeTrainingRecord['category'],
    trainingType: 'ANNUAL_REFRESHER' as EmployeeTrainingRecord['trainingType'],
    topicTitle: '',
    sopRef: 'SOP-QA-',
    trainerName: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    passScorePct: 80,
    minReadMinutes: 5,
    mandatory: true,
    remarks: '',
  });

  const todayStr = new Date().toISOString().slice(0, 10);

  const isOverdue = (r: EmployeeTrainingRecord) =>
    r.mandatory && r.result !== 'PASS' && r.dueDate < todayStr;

  const stats = useMemo(() => {
    const total = trainingRecords.length;
    const passed = trainingRecords.filter((r) => r.result === 'PASS').length;
    const overdue = trainingRecords.filter(isOverdue).length;
    const pending = trainingRecords.filter((r) => r.result === 'PENDING').length;
    return { total, passed, overdue, pending };
  }, [trainingRecords]);

  const filtered = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return trainingRecords.filter((r) => {
      if (filterCat !== 'ALL' && r.category !== filterCat) return false;
      if (filterOverdueOnly && !isOverdue(r)) return false;
      if (
        q &&
        !r.empCode.toLowerCase().includes(q) &&
        !r.empName.toLowerCase().includes(q) &&
        !r.department.toLowerCase().includes(q) &&
        !r.topicTitle.toLowerCase().includes(q) &&
        !(r.sopRef ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [trainingRecords, filterCat, filterOverdueOnly, empSearch]);

  const lmsRoleMatrix = useMemo(() => {
    const deptSet = new Set<string>([
      ...employees.map((e) => e.department),
      ...sops.map((s) => s.department),
      ...trainingRecords.map((t) => t.department),
    ]);
    return Array.from(deptSet)
      .filter(Boolean)
      .sort()
      .map((dept) => {
        const empCount = employees.filter((e) => e.department === dept).length;
        const mandatorySops = sops.filter(
          (s) => s.department === dept && s.status === 'EFFECTIVE' && s.trainingRequired !== false
        ).length;
        const recs = trainingRecords.filter((r) => r.department === dept);
        const passed = recs.filter((r) => r.result === 'PASS').length;
        const overdue = recs.filter(isOverdue).length;
        const compliancePct = recs.length > 0 ? Math.round((passed / recs.length) * 100) : mandatorySops === 0 ? 100 : 0;
        return { dept, empCount, mandatorySops, assigned: recs.length, passed, overdue, compliancePct };
      });
  }, [employees, sops, trainingRecords]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#0A6ED1]" />
            {getModuleLabel('training', 'Employee Training Management (GMP / SOP)')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Induction, Annual Refresher, SOP Revision &amp; On-the-Job Training with Assessment Scores, Certificates &amp; Overdue Alerts
          </p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={() => {
              const first = employees[0];
              setForm((prev) => ({
                ...prev,
                empCode: prev.empCode || first?.empCode || 'EMP-101',
                empName: prev.empName || first?.name || '',
                department: prev.department || first?.department || DEPARTMENTS[0],
              }));
              setShowAssignModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Assign Training
          </button>
        )}
      </div>

      {/* Retraining Lock Escalation Alert Banner (Supervisor / QA Head) */}
      {trainingEscalationAlerts.filter((a) => a.status === 'OPEN').length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-md px-4 py-3 space-y-1.5 text-xs">
          <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              {trainingEscalationAlerts.filter((a) => a.status === 'OPEN').length} Retraining Escalation Alert(s) — Notified: Reporting Supervisor &amp; QA Head
            </span>
          </div>
          {trainingEscalationAlerts
            .filter((a) => a.status === 'OPEN')
            .slice(0, 5)
            .map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                <span>
                  <strong className="font-mono">{a.trainingNo}</strong> · {a.empName} ({a.empCode}) · {a.sopNumber} — Attempt {a.attemptNumber}/{a.maxAllowedAttempts} ({a.scorePercent}%)
                </span>
                {canUnlockRetraining && (
                  <button
                    type="button"
                    onClick={() => void unlockTrainingRetraining(a.trainingId)}
                    className="px-2 py-0.5 font-semibold bg-amber-600 text-white rounded hover:bg-amber-700"
                  >
                    Unlock Retraining
                  </button>
                )}
              </div>
            ))}
        </div>
      )}

      {/* Overdue Alert Banner */}
      {stats.overdue > 0 && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>
              <strong>{stats.overdue} Overdue Mandatory Training{stats.overdue > 1 ? 's' : ''}</strong> require immediate completion for GMP / QA &amp; HR compliance.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilterOverdueOnly((v) => !v)}
            className="text-xs font-bold text-rose-700 dark:text-rose-300 hover:underline whitespace-nowrap"
          >
            {filterOverdueOnly ? 'Show All Records' : 'Filter Overdue Only →'}
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Assignments', value: stats.total, icon: GraduationCap, tone: 'text-[#0A6ED1] dark:text-sky-400' },
          { label: 'Passed / Certified', value: stats.passed, icon: Award, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Pending Evaluation', value: stats.pending, icon: Clock, tone: 'text-amber-600 dark:text-amber-400' },
          { label: 'Overdue Mandatory', value: stats.overdue, icon: AlertTriangle, tone: 'text-rose-600 dark:text-rose-400' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <span>{kpi.label}</span>
                <Icon className={`w-4 h-4 ${kpi.tone}`} />
              </div>
              <div className={`text-2xl font-bold tabular-data mt-2 ${kpi.tone}`}>{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* Filters, Searchable Employee Lookup & LMS Role Matrix Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'GMP', 'SOP', 'SAFETY', 'ROLE_SPECIFIC'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`px-3 py-1.5 rounded border font-semibold whitespace-nowrap ${
                filterCat === cat
                  ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {cat.replace(/_/g, ' ')}
            </button>
          ))}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              placeholder="Lookup Emp ID, Name, Dept, SOP..."
              className="pl-8 pr-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 min-w-[210px]"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAuditLog((v) => !v)}
            className={`px-3 py-1.5 rounded border font-semibold whitespace-nowrap ${
              showAuditLog
                ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            {showAuditLog ? 'Hide Audit Trail' : `Assessment Audit (${trainingAuditLogs.length})`}
          </button>
          <button
            type="button"
            onClick={() => setShowRoleMatrix((v) => !v)}
            className={`px-3 py-1.5 rounded border font-semibold whitespace-nowrap ${
              showRoleMatrix
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            {showRoleMatrix ? 'Hide LMS Role Matrix' : 'LMS Role Matrix'}
          </button>
        </div>
      </div>

      {showAuditLog && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
            Immutable Controlled Assessment Audit Log
          </div>
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-semibold uppercase text-slate-500">
                <th className="py-2 px-3">User / Emp Code</th>
                <th className="py-2 px-3">SOP / Version</th>
                <th className="py-2 px-3 text-right">Read (s)</th>
                <th className="py-2 px-3 text-right">Attempt</th>
                <th className="py-2 px-3 text-right">Score %</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">UTC Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {trainingAuditLogs.slice(0, 40).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 px-3">
                    <div className="font-sans font-semibold text-slate-900 dark:text-white">{log.employee_name}</div>
                    <div className="text-[10px] text-slate-500">{log.employee_code} · {log.user_id}</div>
                  </td>
                  <td className="py-2 px-3">
                    {log.sop_number} v{log.sop_version}
                    {log.annexure_ids.length > 0 && <div className="text-[10px] text-slate-500">Annexures: {log.annexure_ids.length}</div>}
                  </td>
                  <td className="py-2 px-3 text-right">{log.actual_reading_duration_seconds}s</td>
                  <td className="py-2 px-3 text-right">#{log.attempt_number}</td>
                  <td className="py-2 px-3 text-right font-bold">{log.score_percent}%</td>
                  <td className="py-2 px-3">
                    <span className={log.pass_fail_status === 'PASS' ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                      {log.pass_fail_status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-[10px] text-slate-500">{log.server_timestamp}</td>
                </tr>
              ))}
              {trainingAuditLogs.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center font-sans text-slate-400">
                    No controlled assessment attempts logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showRoleMatrix && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
            Department / Role-Based SOP Coverage Matrix (LMS)
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2 px-3">Department</th>
                <th className="py-2 px-3 text-right">Staff</th>
                <th className="py-2 px-3 text-right">Mandatory SOPs</th>
                <th className="py-2 px-3 text-right">Assigned</th>
                <th className="py-2 px-3 text-right">Completed</th>
                <th className="py-2 px-3 text-right">Overdue</th>
                <th className="py-2 px-3 text-right">Compliance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {lmsRoleMatrix.map((row) => (
                <tr key={row.dept}>
                  <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">{row.dept}</td>
                  <td className="py-2 px-3 text-right tabular-data">{row.empCount}</td>
                  <td className="py-2 px-3 text-right tabular-data">{row.mandatorySops}</td>
                  <td className="py-2 px-3 text-right tabular-data">{row.assigned}</td>
                  <td className="py-2 px-3 text-right tabular-data text-emerald-600 dark:text-emerald-400 font-semibold">{row.passed}</td>
                  <td className="py-2 px-3 text-right tabular-data text-rose-600 dark:text-rose-400 font-semibold">{row.overdue}</td>
                  <td className={`py-2 px-3 text-right tabular-data font-bold ${row.compliancePct >= 80 ? 'text-emerald-600 dark:text-emerald-400' : row.compliancePct >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {row.compliancePct}%
                  </td>
                </tr>
              ))}
              {lmsRoleMatrix.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No department SOP or training data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
              <th className="py-2.5 px-3">Ref &amp; Employee</th>
              <th className="py-2.5 px-3">Topic / SOP</th>
              <th className="py-2.5 px-3">Type &amp; Trainer</th>
              <th className="py-2.5 px-3">Scheduled / Due</th>
              <th className="py-2.5 px-3 text-right">Score</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions &amp; Cert</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((r) => {
              const overdue = isOverdue(r);
              return (
                <tr
                  key={r.id}
                  className={overdue ? 'bg-rose-50/40 dark:bg-rose-950/20' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'}
                >
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{r.trainingNo}</div>
                    <div className="font-semibold text-slate-900 dark:text-white">{r.empName}</div>
                    <div className="text-[11px] text-slate-500">{r.empCode} · {r.department}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{r.topicTitle}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {r.category} {r.sopRef ? `· ${r.sopRef}` : ''} {r.mandatory ? '· Mandatory' : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{r.trainingType.replace(/_/g, ' ')}</div>
                    <div className="text-[11px] text-slate-500">Trainer: {r.trainerName}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    <div>Sched: {r.scheduledDate}</div>
                    <div className={overdue ? 'text-rose-600 font-bold' : 'text-slate-500'}>
                      Due: {r.dueDate} {overdue ? '(OVERDUE)' : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-data">
                    {r.assessmentScore !== undefined ? `${r.assessmentScore}%` : '—'}
                    <div className="text-[10px] text-slate-400 font-normal">Pass ≥{r.passScorePct ?? 80}%</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`font-bold ${
                        r.result === 'PASS'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : r.result === 'FAIL' || overdue
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {r.retrainingLocked
                        ? 'LOCKED'
                        : r.result === 'PASS'
                          ? r.statusLabel || 'Completed & Certified'
                          : overdue && r.result === 'PENDING'
                            ? 'OVERDUE'
                            : r.requiresMandatoryReRead
                              ? 'FAIL (RE-READ REQ)'
                              : r.result}
                    </span>
                    {r.completionDate && (
                      <div className="text-[10px] font-mono text-slate-400">
                        Done: {r.completionDate}
                        {r.retrainingDueDate ? ` · Retrain: ${r.retrainingDueDate}` : ''}
                      </div>
                    )}
                    {r.loggedReadSeconds !== undefined && (
                      <div className="text-[10px] text-slate-400">
                        Read: {Math.floor(r.loggedReadSeconds / 60)}m {r.loggedReadSeconds % 60}s
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                      <DocumentAttachmentsButton module="training" recordRef={r.trainingNo} label="Docs" />
                      <button
                        type="button"
                        onClick={() => openSopReader(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap"
                      >
                        <BookOpen className="w-3 h-3" /> Read SOP
                      </button>
                      {r.result === 'PASS' && (
                        <button
                          type="button"
                          onClick={() => downloadCertificatePdf(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-emerald-600 text-emerald-700 dark:text-emerald-400 rounded whitespace-nowrap"
                        >
                          <Download className="w-3 h-3" /> PDF Cert
                        </button>
                      )}
                      {canUnlockRetraining && r.retrainingLocked && (
                        <button
                          type="button"
                          onClick={() => void unlockTrainingRetraining(r.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-amber-600 text-white rounded whitespace-nowrap"
                        >
                          Unlock Retrain
                        </button>
                      )}
                      {canEdit && r.result !== 'PASS' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAssessTarget(r);
                            setAssessScore(r.assessmentScore ?? 88);
                            setAssessRemarks('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Evaluate
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => deleteRecord('training', 'trainingRecords', r.id)}
                          className="p-1 text-rose-600 border border-rose-300 dark:border-rose-800 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          title="Delete record"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  No training records match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Assign Training Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Assign Employee Training</h3>
              <button type="button" onClick={() => setShowAssignModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Employee</label>
                <select
                  value={form.empCode}
                  onChange={(e) => {
                    const emp = employees.find((x) => x.empCode === e.target.value);
                    setForm({
                      ...form,
                      empCode: e.target.value,
                      empName: emp?.name ?? form.empName,
                      department: emp?.department ?? form.department,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.empCode}>
                      {e.empCode} — {e.name} ({e.department})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as EmployeeTrainingRecord['category'] })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="GMP">GMP</option>
                  <option value="SOP">SOP</option>
                  <option value="SAFETY">Safety / EHS</option>
                  <option value="ROLE_SPECIFIC">Role-Specific</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Training Type</label>
                <select
                  value={form.trainingType}
                  onChange={(e) => setForm({ ...form, trainingType: e.target.value as EmployeeTrainingRecord['trainingType'] })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="INDUCTION">Induction</option>
                  <option value="ANNUAL_REFRESHER">Annual Refresher</option>
                  <option value="SOP_REVISION">SOP Revision</option>
                  <option value="ON_THE_JOB">On-the-Job</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Topic Title *</label>
                <input
                  value={form.topicTitle}
                  onChange={(e) => setForm({ ...form, topicTitle: e.target.value })}
                  placeholder="e.g., cGMP Data Integrity & Deviation Handling"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">SOP Ref</label>
                <input
                  value={form.sopRef}
                  onChange={(e) => setForm({ ...form, sopRef: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Trainer Name *</label>
                <input
                  value={form.trainerName}
                  onChange={(e) => setForm({ ...form, trainerName: e.target.value })}
                  placeholder="QA Lead / Department Trainer"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Scheduled Date</label>
                <input
                  type="date"
                  value={form.scheduledDate}
                  onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Due Date</label>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Pass Score (%)</label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={form.passScorePct}
                  onChange={(e) => setForm({ ...form, passScorePct: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Min Read Timer (5–30 min)</label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={form.minReadMinutes}
                  onChange={(e) => setForm({ ...form, minReadMinutes: Math.max(5, Math.min(30, Number(e.target.value))) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold col-span-2">
                <input
                  type="checkbox"
                  checked={form.mandatory}
                  onChange={(e) => setForm({ ...form, mandatory: e.target.checked })}
                  className="accent-[#0A6ED1]"
                />
                Mandatory Compliance Training
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAssignModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!form.topicTitle.trim()) return;
                  createTrainingRecord(form);
                  setShowAssignModal(false);
                  setForm({ ...form, topicTitle: '', trainerName: '' });
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Create Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Evaluate Training Modal */}
      {assessTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Record Assessment Score</h3>
              <button type="button" onClick={() => setAssessTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">{assessTarget.topicTitle}</div>
              <div className="text-slate-500">{assessTarget.empName} · Pass mark: {assessTarget.passScorePct ?? 80}%</div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Assessment Score (0–100%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={assessScore}
                onChange={(e) => setAssessScore(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Trainer Remarks</label>
              <input
                value={assessRemarks}
                onChange={(e) => setAssessRemarks(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssessTarget(null)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  completeTrainingRecord({
                    trainingId: assessTarget.id,
                    assessmentScore: assessScore,
                    remarks: assessRemarks,
                  });
                  setAssessTarget(null);
                }}
                className="px-3.5 py-1.5 font-semibold bg-emerald-600 text-white rounded"
              >
                Save Result ({assessScore >= (assessTarget.passScorePct ?? 80) ? 'PASS' : 'FAIL'})
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Controlled SOP & Annexure Reader + System-Driven Assessment Modal */}
      {readerTarget && (
        <ControlledSopReaderModal
          key={readerTarget.id}
          target={readerTarget}
          onClose={() => setReaderTarget(null)}
        />
      )}
    </div>
  );
};
