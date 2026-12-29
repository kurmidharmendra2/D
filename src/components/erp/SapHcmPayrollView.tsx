import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Banknote,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  FileText,
  Fingerprint,
  GraduationCap,
  LogOut,
  Play,
  Plus,
  Square,
  Users,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { downloadFnfSettlementPdf, downloadPayslipPdf, exportTableToExcel } from '../../utils/erpPdfExcel';
import { DEPARTMENTS } from '../../data/erpConstants';
import { CORPORATE_DEPARTMENTS, DESIGNATION_LADDER } from '../../utils/erpGovernance';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { EmployeeProfile360Modal } from './EmployeeProfile360Modal';
import { HrLettersPanel } from './HrLettersPanel';
import type { AttendanceLog, Employee, ExitClearanceCase, ExitDepartmentKey, LmsCourse, PayslipRecord } from '../../types/erp';

type HcmTab = 'employees' | 'timeoffice' | 'leaves' | 'talent' | 'letters' | 'payroll' | 'exit';

export const SapHcmPayrollView: React.FC<{ initialTab?: 'hcm' | 'payroll' }> = ({ initialTab = 'hcm' }) => {
  const {
    activeOrganisation,
    isGuestMode,
    can,
    employees,
    attendanceLogs,
    leaveRequests,
    jobRequisitions,
    lmsCourses,
    payrollRuns,
    payslips,
    exitClearances,
    trainingRecords,
    hrLetters,
    createEmployee,
    advanceOnboarding,
    toggleOnboardingChecklistItem,
    submitAppraisal,
    biometricCheckIn,
    createLeaveRequest,
    decideLeaveRequest,
    createJobRequisition,
    createLmsCourse,
    incrementLmsCompletion,
    runMonthlyPayroll,
    initiateEmployeeExit,
    clearDepartmentNoDues,
    generateFnfSettlement,
  } = useErp();

  const [tab, setTab] = useState<HcmTab>(initialTab === 'payroll' ? 'payroll' : 'employees');
  const [payrollMonth, setPayrollMonth] = useState(new Date().toISOString().slice(0, 7));
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showReqModal, setShowReqModal] = useState(false);
  const [showLmsModal, setShowLmsModal] = useState(false);
  const [profileTarget, setProfileTarget] = useState<Employee | null>(null);

  const [reqForm, setReqForm] = useState({
    title: '',
    department: DEPARTMENTS[2],
    openings: 2,
    hiringManager: 'Plant Head',
  });

  const [lmsForm, setLmsForm] = useState({
    courseCode: `LMS-${Math.floor(110 + Math.random() * 880)}`,
    title: '',
    category: 'GMP & Compliance' as LmsCourse['category'],
    mandatory: true,
    assignedEmployees: 12,
    completedEmployees: 0,
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  });
  const [clearDeptTarget, setClearDeptTarget] = useState<{
    exitCase: ExitClearanceCase;
    deptKey: ExitDepartmentKey;
    deptLabel: string;
  } | null>(null);
  const [fnfTarget, setFnfTarget] = useState<ExitClearanceCase | null>(null);
  const [appraisalTarget, setAppraisalTarget] = useState<Employee | null>(null);
  const [checklistTargetId, setChecklistTargetId] = useState<string | null>(null);
  const [payslipPreview, setPayslipPreview] = useState<PayslipRecord | null>(null);

  const [exitForm, setExitForm] = useState({
    empId: '',
    exitType: 'RESIGNATION' as ExitClearanceCase['exitType'],
    resignationDate: new Date().toISOString().slice(0, 10),
    noticePeriodDays: 30,
    lastWorkingDay: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    reason: 'Personal career progression',
  });
  const [recoveryInput, setRecoveryInput] = useState(0);
  const [clearRemarksInput, setClearRemarksInput] = useState('Assets & tools returned; zero dues.');
  const [fnfDaysInput, setFnfDaysInput] = useState({ payableDays: 22, leaveEncashmentDays: 6 });

  const [bioEmpId, setBioEmpId] = useState('');
  const [bioDate, setBioDate] = useState(new Date().toISOString().slice(0, 10));
  const [bioShift, setBioShift] = useState('General (09:00-18:00)');
  const [bioInTime, setBioInTime] = useState('09:05');
  const [bioOutTime, setBioOutTime] = useState('18:30');
  const [bioStatus, setBioStatus] = useState<AttendanceLog['status']>('PRESENT');
  const [bioLateMark, setBioLateMark] = useState(false);
  const [bioEarlyOutMark, setBioEarlyOutMark] = useState(false);
  const [bioOtHours, setBioOtHours] = useState(0);

  const todayStr = new Date().toISOString().slice(0, 10);
  const checklistTarget = checklistTargetId ? employees.find((e) => e.id === checklistTargetId) ?? null : null;

  const [appraisalRating, setAppraisalRating] = useState(4.5);
  const [appraisalNote, setAppraisalNote] = useState('Consistent GMP compliance & operational delivery');

  useEffect(() => {
    setTab(initialTab === 'payroll' ? 'payroll' : 'employees');
  }, [initialTab]);

  const [empForm, setEmpForm] = useState<Omit<Employee, 'id' | 'organisation_id'>>({
    empCode: `EMP-${Math.floor(110 + Math.random() * 880)}`,
    name: '',
    department: CORPORATE_DEPARTMENTS[2],
    designation: 'Executive',
    reportingManager: 'Operations Head',
    email: '',
    joiningDate: new Date().toISOString().slice(0, 10),
    shiftName: 'General (09:00-18:00)',
    basicSalary: 35000,
    hra: 14000,
    allowances: 8000,
    pfDeductionPct: 12,
    esiDeductionPct: 0.75,
    taxDeduction: 2500,
    appraisalRating: 4.0,
    appraisalNote: 'New joiner baseline',
    onboardingCompleted: 0,
    onboardingTotal: 5,
    provisionUserAccount: false,
    status: 'ACTIVE',
  });

  const [leaveForm, setLeaveForm] = useState({
    empCode: '',
    empName: '',
    department: '',
    leaveType: 'PAID_EARNED' as const,
    fromDate: new Date().toISOString().slice(0, 10),
    toDate: new Date().toISOString().slice(0, 10),
    days: 1,
    reason: 'Personal / Planned leave',
  });

  const canHcmAdd = can('hcm', 'add');
  const canHcmEdit = can('hcm', 'edit');
  const canHcmApprove = can('hcm', 'approve');
  const canPayrollApprove = can('payroll', 'approve');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Human Capital Management — HR, Time Office & Automated Payroll Engine
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Employee Master, Biometric/Geo-Check-In Attendance, Leave Approvals & 1-Click Monthly Payroll Run auto-posting Salary Journal to Finance & Accounting
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canHcmAdd && (
            <>
              <button type="button" onClick={() => setShowLeaveModal(true)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                + Apply Leave
              </button>
              <button type="button" onClick={() => setShowExitModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-300 rounded hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0">
                <LogOut className="w-3.5 h-3.5" />
                Initiate Exit
              </button>
              <button type="button" onClick={() => setShowEmpModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0">
                <Plus className="w-3.5 h-3.5" />
                Onboard Employee
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'employees' as const, label: `Employee Master & HR (${employees.length})`, icon: Users },
          { id: 'timeoffice' as const, label: `Time Office & Biometric (${attendanceLogs.length})`, icon: Clock },
          { id: 'leaves' as const, label: `Leave Workflow (${leaveRequests.length})`, icon: CalendarClock },
          { id: 'talent' as const, label: `Talent, Hiring & LMS (${jobRequisitions.length + lmsCourses.length})`, icon: GraduationCap },
          { id: 'letters' as const, label: `HR Letters & Certs (${hrLetters.length})`, icon: FileText },
          { id: 'payroll' as const, label: `Payroll Engine & Payslips (${payslips.length})`, icon: Banknote },
          { id: 'exit' as const, label: `Exit & F&F Settlement (${exitClearances.length})`, icon: LogOut },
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

      {/* Employees */}
      {tab === 'employees' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Emp Code & Name</th>
                <th className="py-2.5 px-3">Department & Designation</th>
                <th className="py-2.5 px-3">Shift Roster</th>
                <th className="py-2.5 px-3 text-right">Monthly CTC</th>
                <th className="py-2.5 px-3">Onboarding</th>
                <th className="py-2.5 px-3">Appraisal</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {employees.map((emp) => {
                const gross = emp.basicSalary + emp.hra + emp.allowances;
                const overdueCnt = trainingRecords.filter(
                  (t) => t.empCode === emp.empCode && t.mandatory && t.result === 'PENDING' && t.dueDate < todayStr
                ).length;
                return (
                  <tr key={emp.id}>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => setProfileTarget(emp)}
                        className="text-left group"
                      >
                        <div className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400 group-hover:underline">{emp.empCode}</div>
                        <div className="font-semibold flex items-center gap-1.5 flex-wrap group-hover:underline">
                          <span>{emp.name}</span>
                          {overdueCnt > 0 && (
                            <span
                              title={`${overdueCnt} overdue mandatory training(s)`}
                              className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-rose-600 dark:text-rose-400"
                            >
                              <AlertTriangle className="w-3 h-3" /> {overdueCnt} Overdue Training
                            </span>
                          )}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div>{emp.designation}</div>
                      <div className="text-[11px] text-slate-500">{emp.department}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{emp.shiftName}</td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{gross.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 tabular-data">
                      <button
                        type="button"
                        onClick={() => setChecklistTargetId(emp.id)}
                        className={`font-semibold underline-offset-2 hover:underline ${
                          emp.onboardingCompleted >= emp.onboardingTotal ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        {emp.onboardingCompleted}/{emp.onboardingTotal} steps
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#0A6ED1] dark:text-sky-400 tabular-data">{emp.appraisalRating}/5.0</div>
                      <div className="text-[11px] text-slate-500 max-w-[160px] truncate">{emp.appraisalNote}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                        <button
                          type="button"
                          onClick={() => setProfileTarget(emp)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] rounded whitespace-nowrap shrink-0 hover:bg-sky-50 dark:hover:bg-sky-950/30"
                        >
                          <Users className="w-3 h-3" /> 360° Profile
                        </button>
                        <DocumentAttachmentsButton module="hcm" recordRef={emp.empCode} compact />
                        {canHcmEdit && emp.onboardingCompleted < emp.onboardingTotal && (
                          <button type="button" onClick={() => advanceOnboarding(emp.id)} className="px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded whitespace-nowrap shrink-0">
                            +1 Onboard
                          </button>
                        )}
                        {canHcmEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setAppraisalTarget(emp);
                              setAppraisalRating(emp.appraisalRating);
                              setAppraisalNote(emp.appraisalNote);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded whitespace-nowrap shrink-0"
                          >
                            <Award className="w-3 h-3" /> Appraise
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Time Office */}
      {tab === 'timeoffice' && (
        <div className="space-y-4">
          {canHcmAdd && employees.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs items-end">
                <div className="col-span-2 sm:col-span-2">
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Employee</label>
                  <select
                    value={bioEmpId}
                    onChange={(e) => setBioEmpId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  >
                    <option value="">Select Employee – Mandatory</option>
                    {employees.filter((e) => e.status === 'ACTIVE').map((e) => (
                      <option key={e.id} value={e.id}>{e.empCode} — {e.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Date</label>
                  <input type="date" value={bioDate} onChange={(e) => setBioDate(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Shift</label>
                  <select value={bioShift} onChange={(e) => setBioShift(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="General (09:00-18:00)">General</option>
                    <option value="Shift A (06:00-14:00)">Shift A</option>
                    <option value="Shift B (14:00-22:00)">Shift B</option>
                    <option value="Shift C (22:00-06:00)">Shift C</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">In-Time</label>
                  <input type="time" value={bioInTime} onChange={(e) => setBioInTime(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Out-Time</label>
                  <input type="time" value={bioOutTime} onChange={(e) => setBioOutTime(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                  <select value={bioStatus} onChange={(e) => setBioStatus(e.target.value as AttendanceLog['status'])} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="PRESENT">PRESENT</option>
                    <option value="LATE">LATE</option>
                    <option value="HALF_DAY">HALF_DAY</option>
                    <option value="LEAVE">LEAVE</option>
                    <option value="OD">OD (On Duty)</option>
                    <option value="ABSENT">ABSENT</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={bioLateMark} onChange={(e) => setBioLateMark(e.target.checked)} className="accent-[#0A6ED1]" />
                    Late Mark
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={bioEarlyOutMark} onChange={(e) => setBioEarlyOutMark(e.target.checked)} className="accent-[#0A6ED1]" />
                    Early Out Mark
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">OT Hours:</span>
                    <input type="number" min={0} max={8} value={bioOtHours} onChange={(e) => setBioOtHours(Number(e.target.value))} className="w-16 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={!bioEmpId}
                  onClick={() => {
                    if (!bioEmpId) return;
                    biometricCheckIn(bioEmpId, bioOtHours, {
                      date: bioDate,
                      shiftName: bioShift,
                      checkInTime: bioInTime,
                      outTime: bioOutTime,
                      status: bioStatus,
                      lateMark: bioLateMark,
                      earlyOutMark: bioEarlyOutMark,
                    });
                  }}
                  className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded whitespace-nowrap shrink-0"
                >
                  <Fingerprint className="w-4 h-4" />
                  Record Attendance (Synced to Payroll)
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date · In / Out</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Shift</th>
                  <th className="py-2.5 px-3">Flags</th>
                  <th className="py-2.5 px-3 text-right">OT Hours</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attendanceLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 px-3 tabular-data">
                      {a.date} · {a.checkInTime}{a.outTime ? ` – ${a.outTime}` : ''}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-semibold">{a.empCode}</span> · {a.empName}
                    </td>
                    <td className="py-2.5 px-3">{a.shiftName}</td>
                    <td className="py-2.5 px-3 text-[11px] text-amber-600 dark:text-amber-400">
                      {[a.lateMark ? 'Late' : '', a.earlyOutMark ? 'Early Out' : ''].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">{a.overtimeHours} hrs</td>
                    <td className="py-2.5 px-3 font-semibold">
                      <span className={a.status === 'PRESENT' || a.status === 'OD' ? 'text-emerald-600' : a.status === 'ABSENT' ? 'text-rose-600' : 'text-amber-600'}>
                        {a.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Leaves */}
      {tab === 'leaves' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Leave No.</th>
                <th className="py-2.5 px-3">Employee</th>
                <th className="py-2.5 px-3">Type & Reason</th>
                <th className="py-2.5 px-3">Dates (Days)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaveRequests.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{l.leaveNo}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold">{l.empName}</div>
                    <div className="text-[11px] text-slate-500">{l.empCode} · {l.department}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{l.leaveType.replace(/_/g, ' ')}</div>
                    <div className="text-[11px] text-slate-500">{l.reason}</div>
                  </td>
                  <td className="py-2.5 px-3 tabular-data">{l.fromDate} → {l.toDate} ({l.days}d)</td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={l.status === 'APPROVED' ? 'text-emerald-600' : l.status === 'REJECTED' ? 'text-rose-600' : 'text-amber-600'}>
                      {l.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5">
                    {canHcmApprove && l.status === 'PENDING' && (
                      <>
                        <button type="button" onClick={() => decideLeaveRequest(l.id, 'APPROVED')} className="px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0">Approve</button>
                        <button type="button" onClick={() => decideLeaveRequest(l.id, 'REJECTED')} className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded whitespace-nowrap shrink-0">Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Talent Management: Recruitment & LMS */}
      {tab === 'talent' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#0A6ED1]" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Recruitment &amp; Job Requisitions ({jobRequisitions.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">Approved headcount hiring pipeline by department</p>
                </div>
              </div>
              {canHcmAdd && (
                <button
                  type="button"
                  onClick={() => setShowReqModal(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> New Job Requisition
                </button>
              )}
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Req Code</th>
                  <th className="py-2.5 px-3">Role Title &amp; Department</th>
                  <th className="py-2.5 px-3">Hiring Manager</th>
                  <th className="py-2.5 px-3 text-right">Hired / Openings</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {jobRequisitions.map((req) => (
                  <tr key={req.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{req.reqCode}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{req.title}</div>
                      <div className="text-[11px] text-slate-500">{req.department}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{req.hiringManager}</td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">{req.hiredCount} / {req.openings}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#0A6ED1] dark:text-sky-400">{req.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#0A6ED1]" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Learning Management System (LMS) Training Courses ({lmsCourses.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">Mandatory GMP, EHS, SAP &amp; compliance training completion tracking</p>
                </div>
              </div>
              {canHcmAdd && (
                <button
                  type="button"
                  onClick={() => setShowLmsModal(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Assign LMS Course
                </button>
              )}
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Course Code</th>
                  <th className="py-2.5 px-3">Title &amp; Category</th>
                  <th className="py-2.5 px-3">Due Date</th>
                  <th className="py-2.5 px-3 text-right">Completion</th>
                  <th className="py-2.5 px-3 text-right">Record Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lmsCourses.map((c) => {
                  const pct = c.assignedEmployees ? Math.round((c.completedEmployees / c.assignedEmployees) * 100) : 0;
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 px-3 font-mono font-semibold">{c.courseCode}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.title}</div>
                        <div className="text-[11px] text-slate-500">{c.category} {c.mandatory ? '· Mandatory' : ''}</div>
                      </td>
                      <td className="py-2.5 px-3 tabular-data text-slate-500">{c.dueDate}</td>
                      <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                        <span className={pct >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#0A6ED1] dark:text-sky-400'}>
                          {c.completedEmployees}/{c.assignedEmployees} ({pct}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {canHcmEdit && c.completedEmployees < c.assignedEmployees && (
                          <button
                            type="button"
                            onClick={() => incrementLmsCompletion(c.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:border-[#0A6ED1] whitespace-nowrap shrink-0"
                          >
                            +1 Completion
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Automated Payroll Engine */}
      {/* HR Issued Letters & Certificates Repository */}
      {tab === 'letters' && <HrLettersPanel />}

      {tab === 'payroll' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">One-Click Monthly Payroll Engine</h3>
              <p className="text-xs text-slate-500 mt-1">
                Automatically aggregates Time Office attendance, paid leaves &amp; overtime (1.5x rate), calculates PF/ESI/PT/LWF/TDS deductions, issues Payslips, and posts the total Salary Journal Entry into Finance & Accounting.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="month"
                value={payrollMonth}
                onChange={(e) => setPayrollMonth(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
              {!isGuestMode && (
                <button
                  type="button"
                  onClick={() =>
                    exportTableToExcel(
                      'Payroll Register',
                      ['Payslip No', 'Month', 'Emp Code', 'Name', 'Present', 'Paid Leaves', 'OT Hrs', 'Gross', 'OT Pay', 'Net Payable'],
                      payslips.map((p) => [p.payslipNo, p.month, p.empCode, p.empName, p.presentDays, p.paidLeaveDays, p.overtimeHours, p.grossEarnings, p.overtimePay, p.netPayable]),
                      `Payroll_Register_${activeOrganisation?.organisation_id ?? 'ORG'}.xlsx`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Excel Register
                </button>
              )}
              {canPayrollApprove && (
                <button
                  type="button"
                  onClick={() => runMonthlyPayroll(payrollMonth)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run Payroll & Post to FI
                </button>
              )}
            </div>
          </div>

          {/* Payroll Runs History */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Run Code</th>
                  <th className="py-2.5 px-3">Month</th>
                  <th className="py-2.5 px-3 text-right">Headcount</th>
                  <th className="py-2.5 px-3 text-right">Gross + OT</th>
                  <th className="py-2.5 px-3 text-right">Deductions</th>
                  <th className="py-2.5 px-3 text-right">Net Disbursed</th>
                  <th className="py-2.5 px-3">FI Journal Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payrollRuns.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{r.runCode}</td>
                    <td className="py-2.5 px-3 font-semibold">{r.month}</td>
                    <td className="py-2.5 px-3 text-right tabular-data">{r.employeeCount}</td>
                    <td className="py-2.5 px-3 text-right tabular-data">₹{r.totalGross.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 text-right tabular-data text-rose-600">-₹{r.totalDeductions.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 text-right tabular-data font-bold text-emerald-600 dark:text-emerald-400">₹{r.totalNetPayable.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 font-mono text-[#0A6ED1] dark:text-sky-400">
                      <CheckCircle2 className="w-3.5 h-3.5 inline mr-1 text-emerald-600" />
                      {r.fiJournalEntryNo}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Payslips */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Payslip No.</th>
                  <th className="py-2.5 px-3">Month & Employee</th>
                  <th className="py-2.5 px-3 text-right">Attendance (P + L / W)</th>
                  <th className="py-2.5 px-3 text-right">OT Pay</th>
                  <th className="py-2.5 px-3 text-right">Net Payable</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payslips.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{p.payslipNo}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{p.empName} ({p.empCode})</div>
                      <div className="text-[11px] text-slate-500">{p.month} · {p.department}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data">{p.presentDays} + {p.paidLeaveDays} / {p.workingDays}d</td>
                    <td className="py-2.5 px-3 text-right tabular-data">₹{p.overtimePay.toLocaleString('en-IN')} ({p.overtimeHours}h)</td>
                    <td className="py-2.5 px-3 text-right tabular-data font-bold">₹{p.netPayable.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 text-right space-x-1.5">
                      <button type="button" onClick={() => setPayslipPreview(p)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded whitespace-nowrap shrink-0">
                        <FileText className="w-3 h-3" /> View
                      </button>
                      {!isGuestMode && (
                        <button type="button" onClick={() => downloadPayslipPdf(p, activeOrganisation)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0">
                          <Download className="w-3 h-3" /> PDF
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Employee Exit & Multi-Department No-Dues + F&F Settlement */}
      {tab === 'exit' && (
        <div className="space-y-4">
          {exitClearances.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-8 text-center text-xs text-slate-500">
              No active employee exit cases in {activeOrganisation?.organisation_id}.
            </div>
          ) : (
            exitClearances.map((ec) => {
              const allCleared = ec.clearances.every((c) => c.status === 'CLEARED');
              return (
                <div
                  key={ec.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{ec.exitNo}</span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{ec.empName}</span>
                        <span className="font-mono text-slate-500">({ec.empCode})</span>
                        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">{ec.status}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ec.designation} · {ec.department} · Type: {ec.exitType}
                        {ec.resignationDate ? ` · Resigned: ${ec.resignationDate}` : ''}
                        {ec.noticePeriodDays ? ` · Notice: ${ec.noticePeriodDays}d` : ''}
                        {` · LWD: ${ec.lastWorkingDay}`}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <DocumentAttachmentsButton module="hcm" recordRef={ec.exitNo} compact />
                      {ec.status !== 'SETTLED' && allCleared && canHcmApprove && (
                        <button
                          type="button"
                          onClick={() => {
                            setFnfTarget(ec);
                            setFnfDaysInput({ payableDays: 22, leaveEncashmentDays: 6 });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          Generate F&amp;F Settlement
                        </button>
                      )}
                      {ec.fnfSettlement && !isGuestMode && (
                        <button
                          type="button"
                          onClick={() => downloadFnfSettlementPdf(ec, activeOrganisation)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
                        >
                          <Download className="w-3.5 h-3.5" />
                          F&amp;F PDF ({ec.fnfSettlement.settlementNo})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Multi-Department No-Dues Clearance Matrix (incl. QA & HR) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
                    {ec.clearances.map((clr) => (
                      <div
                        key={clr.departmentKey}
                        className="border border-slate-200 dark:border-slate-800 rounded p-3 text-xs space-y-2 bg-slate-50/70 dark:bg-slate-950/60"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {clr.departmentLabel}
                        </div>
                        <div
                          className={`font-mono text-[11px] font-bold ${
                            clr.status === 'CLEARED' ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        >
                          {clr.status}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Recovery: <span className="font-mono tabular-data">₹{clr.recoveryAmount.toLocaleString('en-IN')}</span>
                        </div>
                        {clr.clearedBy && (
                          <div className="text-[11px] text-slate-500 truncate">
                            By {clr.clearedBy} ({clr.clearedAt})
                          </div>
                        )}
                        {clr.status === 'PENDING' && canHcmEdit && ec.status !== 'SETTLED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setClearDeptTarget({
                                exitCase: ec,
                                deptKey: clr.departmentKey,
                                deptLabel: clr.departmentLabel,
                              });
                              setRecoveryInput(0);
                              setClearRemarksInput('No dues / equipment verified & returned.');
                            }}
                            className="w-full py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded hover:border-[#0A6ED1]"
                          >
                            Verify &amp; Clear
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {ec.fnfSettlement && (
                    <div className="p-3.5 rounded bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <span className="font-bold text-emerald-800 dark:text-emerald-300">
                          Settled ({ec.fnfSettlement.settlementNo}) · FI Journal {ec.fnfSettlement.fiJournalEntryNo}
                        </span>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          Salary ({ec.fnfSettlement.payableDays}d): ₹{ec.fnfSettlement.salaryPayable.toLocaleString('en-IN')} + Leave Encashment ({ec.fnfSettlement.leaveEncashmentDays}d): ₹{ec.fnfSettlement.leaveEncashmentAmount.toLocaleString('en-IN')} − Statutory: ₹{ec.fnfSettlement.statutoryDeductions.toLocaleString('en-IN')} − Recovery: ₹{ec.fnfSettlement.recoveryDeductions.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Net F&amp;F Disbursed</div>
                        <div className="text-sm font-bold font-mono text-emerald-700 dark:text-emerald-300 tabular-data">
                          ₹{ec.fnfSettlement.netFnfPayable.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Payslip Modal */}
      {payslipPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-[11px] font-mono text-[#0A6ED1]">SALARY PAYSLIP · {payslipPreview.month}</div>
                <h3 className="text-sm font-bold">{payslipPreview.empName} ({payslipPreview.empCode})</h3>
              </div>
              <button type="button" onClick={() => setPayslipPreview(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs space-y-2 border border-slate-200 dark:border-slate-800 rounded p-4 bg-slate-50 dark:bg-slate-950">
              <div className="flex justify-between"><span>Gross Earnings</span><span className="tabular-data">₹{payslipPreview.grossEarnings.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between"><span>Overtime Pay ({payslipPreview.overtimeHours} hrs)</span><span className="tabular-data">₹{payslipPreview.overtimePay.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-rose-600"><span>Provident Fund (PF)</span><span className="tabular-data">-₹{payslipPreview.pfDeduction.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-rose-600"><span>ESI Contribution</span><span className="tabular-data">-₹{payslipPreview.esiDeduction.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-rose-600"><span>Professional Tax (PT)</span><span className="tabular-data">-₹{(payslipPreview.ptDeduction ?? 0).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-rose-600"><span>Labour Welfare Fund (LWF)</span><span className="tabular-data">-₹{(payslipPreview.lwfDeduction ?? 0).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-rose-600"><span>TDS / Income Tax</span><span className="tabular-data">-₹{payslipPreview.taxDeduction.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between font-bold text-sm pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>Net Payable</span>
                <span className="tabular-data text-emerald-600 dark:text-emerald-400">₹{payslipPreview.netPayable.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayslipPreview(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Close</button>
              {!isGuestMode && (
                <button type="button" onClick={() => downloadPayslipPdf(payslipPreview, activeOrganisation)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals: Employee, Leave, Appraisal */}
      {showEmpModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Onboard Employee</h3>
              <button type="button" onClick={() => setShowEmpModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Emp Code</label><input value={empForm.empCode} onChange={(e) => setEmpForm({ ...empForm, empCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block font-semibold mb-1">Basic Salary (₹)</label><input type="number" value={empForm.basicSalary} onChange={(e) => setEmpForm({ ...empForm, basicSalary: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Full Name *</label><input value={empForm.name} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Department</label>
                <select value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {CORPORATE_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Designation</label>
                <select value={empForm.designation} onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {DESIGNATION_LADDER.map((des) => <option key={des} value={des}>{des}</option>)}
                </select>
              </div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Work Email</label><input type="email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} placeholder="name@company.com" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <label className="col-span-2 inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={Boolean(empForm.provisionUserAccount)}
                  onChange={(e) => setEmpForm({ ...empForm, provisionUserAccount: e.target.checked })}
                  className="accent-[#0A6ED1]"
                />
                <span>Request ERP login account (queued for Admin approval)</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowEmpModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!empForm.name.trim()) return; createEmployee(empForm); setShowEmpModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Save Employee</button>
            </div>
          </div>
        </div>
      )}

      {/* Onboarding Checklist Drawer Modal */}
      {checklistTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold">Onboarding Checklist — {checklistTarget.name}</h3>
                <div className="text-[11px] text-slate-500">{checklistTarget.empCode} · {checklistTarget.onboardingCompleted}/{checklistTarget.onboardingTotal} completed</div>
              </div>
              <button type="button" onClick={() => setChecklistTargetId(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 text-xs">
              {checklistTarget.onboardingChecklist && checklistTarget.onboardingChecklist.length > 0 ? (
                checklistTarget.onboardingChecklist.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!canHcmEdit}
                    onClick={() => toggleOnboardingChecklistItem(checklistTarget.id, item.id)}
                    className="w-full flex items-center gap-2.5 p-2.5 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left disabled:opacity-60"
                  >
                    {item.completed ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className={item.completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200 font-medium'}>
                      {item.label}
                    </span>
                  </button>
                ))
              ) : (
                <div className="text-slate-500 py-2">
                  Legacy onboarding progress: {checklistTarget.onboardingCompleted}/{checklistTarget.onboardingTotal} steps completed.
                </div>
              )}
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setChecklistTargetId(null)} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Close</button>
            </div>
          </div>
        </div>
      )}

      {showLeaveModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Submit Leave Request</h3>
              <button type="button" onClick={() => setShowLeaveModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Employee</label>
                <select
                  value={leaveForm.empCode}
                  onChange={(e) => {
                    const emp = employees.find((x) => x.empCode === e.target.value);
                    if (emp) setLeaveForm({ ...leaveForm, empCode: emp.empCode, empName: emp.name, department: emp.department });
                    else setLeaveForm({ ...leaveForm, empCode: '', empName: '', department: '' });
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="">Select Employee – Mandatory</option>
                  {employees.filter((e) => e.status === 'ACTIVE').map((e) => <option key={e.id} value={e.empCode}>{e.empCode} — {e.name}</option>)}
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Days</label><input type="number" min={1} value={leaveForm.days} onChange={(e) => setLeaveForm({ ...leaveForm, days: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">From Date</label><input type="date" value={leaveForm.fromDate} onChange={(e) => setLeaveForm({ ...leaveForm, fromDate: e.target.value, toDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Reason</label><input value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowLeaveModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" disabled={!leaveForm.empCode} onClick={() => { if (!leaveForm.empCode) return; createLeaveRequest(leaveForm); setShowLeaveModal(false); setTab('leaves'); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] disabled:opacity-50 text-white rounded">Submit Request</button>
            </div>
          </div>
        </div>
      )}

      {appraisalTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Appraisal Review — {appraisalTarget.name}</h3>
              <button type="button" onClick={() => setAppraisalTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block font-semibold mb-1">Rating (1.0 – 5.0)</label><input type="number" step="0.1" min={1} max={5} value={appraisalRating} onChange={(e) => setAppraisalRating(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Review Notes</label><textarea rows={2} value={appraisalNote} onChange={(e) => setAppraisalNote(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAppraisalTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { submitAppraisal(appraisalTarget.id, appraisalRating, appraisalNote); setAppraisalTarget(null); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Save Appraisal</button>
            </div>
          </div>
        </div>
      )}

      {/* Initiate Employee Exit Modal */}
      {showExitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Initiate Employee / Worker Exit Workflow</h3>
              <button type="button" onClick={() => setShowExitModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Employee</label>
                <select
                  value={exitForm.empId}
                  onChange={(e) => setExitForm({ ...exitForm, empId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="">Select Employee – Mandatory</option>
                  {employees.filter((e) => e.status !== 'OFFBOARDED').map((e) => (
                    <option key={e.id} value={e.id}>{e.empCode} — {e.name} ({e.status})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Exit Type</label>
                <select
                  value={exitForm.exitType}
                  onChange={(e) => setExitForm({ ...exitForm, exitType: e.target.value as ExitClearanceCase['exitType'] })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="RESIGNATION">RESIGNATION</option>
                  <option value="RETIREMENT">RETIREMENT</option>
                  <option value="CONTRACT_END">CONTRACT_END</option>
                  <option value="TERMINATION">TERMINATION</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Resignation Date</label>
                <input type="date" value={exitForm.resignationDate} onChange={(e) => setExitForm({ ...exitForm, resignationDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Notice Period (Days)</label>
                <input type="number" min={0} max={180} value={exitForm.noticePeriodDays} onChange={(e) => setExitForm({ ...exitForm, noticePeriodDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Last Working Day</label>
                <input type="date" value={exitForm.lastWorkingDay} onChange={(e) => setExitForm({ ...exitForm, lastWorkingDay: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Exit Reason</label>
                <input value={exitForm.reason} onChange={(e) => setExitForm({ ...exitForm, reason: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowExitModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                disabled={!exitForm.empId}
                onClick={() => {
                  if (!exitForm.empId) return;
                  initiateEmployeeExit({ ...exitForm, empId: exitForm.empId });
                  setShowExitModal(false);
                  setTab('exit');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] disabled:opacity-50 text-white rounded"
              >
                Create 7-Dept No-Dues Checklist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Department No-Dues Modal */}
      {clearDeptTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">No-Dues Clearance — {clearDeptTarget.deptLabel}</h3>
              <button type="button" onClick={() => setClearDeptTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="text-slate-500">
                Employee: <strong className="text-slate-900 dark:text-white">{clearDeptTarget.exitCase.empName}</strong> ({clearDeptTarget.exitCase.exitNo})
              </div>
              <div>
                <label className="block font-semibold mb-1">Recovery / Asset Damage Deduction (₹)</label>
                <input type="number" min={0} value={recoveryInput} onChange={(e) => setRecoveryInput(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Verification Remarks</label>
                <textarea rows={2} value={clearRemarksInput} onChange={(e) => setClearRemarksInput(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setClearDeptTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  clearDepartmentNoDues({
                    exitId: clearDeptTarget.exitCase.id,
                    departmentKey: clearDeptTarget.deptKey,
                    recoveryAmount: recoveryInput,
                    remarks: clearRemarksInput,
                  });
                  setClearDeptTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded"
              >
                Approve No-Dues Clearance
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate F&F Settlement Modal */}
      {fnfTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Generate F&amp;F Settlement — {fnfTarget.empName}</h3>
              <button type="button" onClick={() => setFnfTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Payable Working Days (Current Month)</label>
                <input type="number" min={1} max={31} value={fnfDaysInput.payableDays} onChange={(e) => setFnfDaysInput({ ...fnfDaysInput, payableDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Earned Leave Encashment Days</label>
                <input type="number" min={0} max={90} value={fnfDaysInput.leaveEncashmentDays} onChange={(e) => setFnfDaysInput({ ...fnfDaysInput, leaveEncashmentDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFnfTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  generateFnfSettlement({
                    exitId: fnfTarget.id,
                    payableDays: fnfDaysInput.payableDays,
                    leaveEncashmentDays: fnfDaysInput.leaveEncashmentDays,
                  });
                  setFnfTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Settle &amp; Post to Finance & Accounting
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: Job Requisition */}
      {showReqModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Publish Job Requisition</h3>
              <button type="button" onClick={() => setShowReqModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2"><label className="block font-semibold mb-1">Role Title</label><input value={reqForm.title} onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Department</label>
                <select value={reqForm.department} onChange={(e) => setReqForm({ ...reqForm, department: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Openings</label><input type="number" min={1} value={reqForm.openings} onChange={(e) => setReqForm({ ...reqForm, openings: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Hiring Manager</label><input value={reqForm.hiringManager} onChange={(e) => setReqForm({ ...reqForm, hiringManager: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReqModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!reqForm.title.trim()) return; createJobRequisition(reqForm); setShowReqModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Publish Requisition</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Assign LMS Course */}
      {showLmsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Assign LMS Training Course</h3>
              <button type="button" onClick={() => setShowLmsModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Course Code</label><input value={lmsForm.courseCode} onChange={(e) => setLmsForm({ ...lmsForm, courseCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select value={lmsForm.category} onChange={(e) => setLmsForm({ ...lmsForm, category: e.target.value as LmsCourse['category'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="GMP & Compliance">GMP &amp; Compliance</option>
                  <option value="Safety & EHS">Safety &amp; EHS</option>
                  <option value="SAP Operations">SAP Operations</option>
                  <option value="Leadership">Leadership</option>
                </select>
              </div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Course Title</label><input value={lmsForm.title} onChange={(e) => setLmsForm({ ...lmsForm, title: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Assigned Staff</label><input type="number" min={1} value={lmsForm.assignedEmployees} onChange={(e) => setLmsForm({ ...lmsForm, assignedEmployees: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Due Date</label><input type="date" value={lmsForm.dueDate} onChange={(e) => setLmsForm({ ...lmsForm, dueDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowLmsModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!lmsForm.title.trim()) return; createLmsCourse(lmsForm); setShowLmsModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Assign Course</button>
            </div>
          </div>
        </div>
      )}

      {profileTarget && (
        <EmployeeProfile360Modal
          employee={profileTarget}
          onClose={() => setProfileTarget(null)}
        />
      )}
    </div>
  );
};

