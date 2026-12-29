import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  FileText,
  FolderOpen,
  IndianRupee,
  LogOut,
  Plus,
  Printer,
  Save,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { downloadFnfSettlementPdf, downloadPayslipPdf } from '../../utils/erpPdfExcel';
import { round2, sum4 } from '../../utils/precisionCalc';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import type { Employee, EmployeeLedgerEntry, HrLetterRecord } from '../../types/erp';

type ProfileTab =
  | 'joining'
  | 'ctc'
  | 'payslips'
  | 'ledger'
  | 'training'
  | 'letters'
  | 'documents'
  | 'exit';

const TABS: Array<{ key: ProfileTab; label: string; icon: React.ReactNode }> = [
  { key: 'joining', label: 'Joining & Core', icon: <UserCheck className="w-3.5 h-3.5" /> },
  { key: 'ctc', label: 'CTC & Comp', icon: <IndianRupee className="w-3.5 h-3.5" /> },
  { key: 'payslips', label: 'Pay Slips', icon: <Download className="w-3.5 h-3.5" /> },
  { key: 'ledger', label: 'Financial Ledger', icon: <Wallet className="w-3.5 h-3.5" /> },
  { key: 'training', label: 'Training & SOP', icon: <BookOpen className="w-3.5 h-3.5" /> },
  { key: 'letters', label: 'HR Letters', icon: <FileSignature className="w-3.5 h-3.5" /> },
  { key: 'documents', label: 'Documents Vault', icon: <FolderOpen className="w-3.5 h-3.5" /> },
  { key: 'exit', label: 'Exit & FnF', icon: <LogOut className="w-3.5 h-3.5" /> },
];

export const EmployeeProfile360Modal: React.FC<{
  employee: Employee;
  onClose: () => void;
}> = ({ employee, onClose }) => {
  const {
    activeOrganisation,
    isGuestMode,
    can,
    employees,
    payslips,
    employeeLedgers,
    trainingRecords,
    hrLetters,
    documents,
    exitClearances,
    updateEmployeeProfile,
    createEmployeeLedgerEntry,
    downloadDocument,
  } = useErp();

  // Always pick the latest updated employee object from workspace
  const emp = useMemo(
    () => employees.find((e) => e.id === employee.id) ?? employee,
    [employees, employee]
  );

  const canEdit = can('hcm', 'edit');
  const canAdd = can('hcm', 'add');

  const [activeTab, setActiveTab] = useState<ProfileTab>('joining');
  const [previewLetter, setPreviewLetter] = useState<HrLetterRecord | null>(null);

  // Editable core / statutory fields
  const [coreForm, setCoreForm] = useState({
    phone: emp.phone || '',
    personalEmail: emp.personalEmail || '',
    address: emp.address || '',
    probationStatus: emp.probationStatus || (emp.status === 'OFFBOARDED' ? 'EXITED' : emp.status === 'ON_NOTICE' ? 'NOTICE' : 'CONFIRMED'),
    confirmationDate: emp.confirmationDate || '',
    uan: emp.uan || '',
    esicNo: emp.esicNo || '',
    pan: emp.pan || '',
    bankName: emp.bankName || '',
    bankAccountNo: emp.bankAccountNo || '',
    bankIfsc: emp.bankIfsc || '',
  });

  // Editable CTC revision fields
  const [ctcForm, setCtcForm] = useState({
    basicSalary: emp.basicSalary,
    hra: emp.hra,
    allowances: emp.allowances,
    effectiveDate: new Date().toISOString().slice(0, 10),
    ctcReason: 'Annual Increment / Revision',
  });

  // Financial Ledger Add form
  const [ledgerForm, setLedgerForm] = useState({
    type: 'ADVANCE' as EmployeeLedgerEntry['type'],
    amount: 0,
    date: new Date().toISOString().slice(0, 10),
    description: '',
    refNo: '',
  });

  const handlePhotoUpload = (file: File | undefined) => {
    if (!file || !canEdit) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 200;
        const scale = Math.min(1, max / Math.max(1, img.width));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        void updateEmployeeProfile({ empId: emp.id, photoDataUrl: canvas.toDataURL('image/jpeg', 0.8) });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  // Filtered 360° records
  const empPayslips = useMemo(
    () => payslips.filter((p) => p.empCode === emp.empCode),
    [payslips, emp.empCode]
  );

  const empLedgers = useMemo(
    () =>
      [...employeeLedgers]
        .filter((l) => l.empId === emp.id || l.empCode === emp.empCode)
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)),
    [employeeLedgers, emp.id, emp.empCode]
  );

  const totalDebit = useMemo(() => sum4(empLedgers.map((l) => l.debit)), [empLedgers]);
  const totalCredit = useMemo(() => sum4(empLedgers.map((l) => l.credit)), [empLedgers]);
  const netBalance = round2(totalDebit - totalCredit);

  const empTrainings = useMemo(
    () => trainingRecords.filter((t) => t.empCode === emp.empCode),
    [trainingRecords, emp.empCode]
  );

  const empLetters = useMemo(
    () =>
      hrLetters
        .filter((l) => l.empId === emp.id || l.empCode === emp.empCode)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [hrLetters, emp.id, emp.empCode]
  );

  const empDocs = useMemo(
    () =>
      documents
        .filter((d) => d.recordRef === emp.empCode && d.status !== 'DELETED')
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    [documents, emp.empCode]
  );

  const empExits = useMemo(
    () => exitClearances.filter((x) => x.empId === emp.id || x.empCode === emp.empCode),
    [exitClearances, emp.id, emp.empCode]
  );

  // CTC Calculations
  const monthlyGross = round2(emp.basicSalary + emp.hra + emp.allowances);
  const pfDed = round2((emp.basicSalary * (emp.pfDeductionPct || 0)) / 100);
  const esiDed = monthlyGross <= 21000 ? round2((monthlyGross * (emp.esiDeductionPct || 0)) / 100) : 0;
  const taxDed = round2(emp.taxDeduction || 0);
  const estNetMonthly = round2(Math.max(0, monthlyGross - pfDed - esiDed - taxDed));
  const annualCtc = round2(monthlyGross * 12);

  const ctcHistory = emp.ctcHistory?.length
    ? emp.ctcHistory
    : [
        {
          effectiveDate: emp.joiningDate,
          basicSalary: emp.basicSalary,
          hra: emp.hra,
          allowances: emp.allowances,
          annualCtc,
          reason: 'Initial Joining Structure',
        },
      ];

  const initials = emp.name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-5">
      <div className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-4 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-3.5 min-w-0">
            <label
              className={`w-12 h-12 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 ${
                canEdit ? 'cursor-pointer' : ''
              }`}
              title={canEdit ? 'Click to upload employee photo' : emp.name}
            >
              {emp.photoDataUrl ? (
                <img src={emp.photoDataUrl} alt={emp.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{initials}</span>
              )}
              {canEdit && (
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePhotoUpload(e.target.files?.[0])}
                />
              )}
            </label>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{emp.empCode}</span>
                <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">{emp.name}</h2>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                    emp.status === 'ACTIVE'
                      ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:bg-emerald-950/40'
                      : emp.status === 'ON_NOTICE'
                      ? 'border-amber-300 text-amber-700 bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:bg-amber-950/40'
                      : 'border-slate-300 text-slate-600 bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:bg-slate-800'
                  }`}
                >
                  {emp.status}
                </span>
              </div>
              <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap mt-0.5">
                <span className="inline-flex items-center gap-1"><Briefcase className="w-3 h-3" /> {emp.designation}</span>
                <span>·</span>
                <span>{emp.department}</span>
                <span>·</span>
                <span>DOJ: <span className="font-mono">{emp.joiningDate}</span></span>
                <span>·</span>
                <span>Reports to: {emp.reportingManager}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
            aria-label="Close Employee 360 Profile"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 8-Section Tab Bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 px-4 bg-white dark:bg-slate-900">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === t.key
                  ? 'border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* 1. Joining & Core Details */}
          {activeTab === 'joining' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Employment & Hierarchy</div>
                  <div><span className="text-slate-500">Employee ID:</span> <span className="font-mono font-bold">{emp.empCode}</span></div>
                  <div><span className="text-slate-500">Department:</span> <strong>{emp.department}</strong></div>
                  <div><span className="text-slate-500">Designation:</span> <strong>{emp.designation}</strong></div>
                  <div><span className="text-slate-500">Reporting Manager:</span> {emp.reportingManager}</div>
                  <div><span className="text-slate-500">Shift Roster:</span> {emp.shiftName}</div>
                  <div><span className="text-slate-500">Work Email:</span> <span className="font-mono">{emp.email}</span></div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Tenure & Onboarding</div>
                  <div><span className="text-slate-500">Date of Joining:</span> <span className="font-mono font-semibold">{emp.joiningDate}</span></div>
                  <div><span className="text-slate-500">Probation Status:</span> <strong>{emp.probationStatus || coreForm.probationStatus}</strong></div>
                  <div><span className="text-slate-500">Confirmation Date:</span> <span className="font-mono">{emp.confirmationDate || '—'}</span></div>
                  <div><span className="text-slate-500">Onboarding:</span> <span className="tabular-data font-semibold">{emp.onboardingCompleted}/{emp.onboardingTotal} steps</span></div>
                  <div><span className="text-slate-500">Appraisal Rating:</span> <span className="font-bold text-[#0A6ED1] tabular-data">{emp.appraisalRating}/5.0</span></div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Statutory & Bank Summary</div>
                  <div><span className="text-slate-500">UAN (PF):</span> <span className="font-mono">{emp.uan || '—'}</span></div>
                  <div><span className="text-slate-500">ESIC No.:</span> <span className="font-mono">{emp.esicNo || '—'}</span></div>
                  <div><span className="text-slate-500">PAN:</span> <span className="font-mono">{emp.pan || '—'}</span></div>
                  <div><span className="text-slate-500">Bank:</span> {emp.bankName || '—'}</div>
                  <div><span className="text-slate-500">Account / IFSC:</span> <span className="font-mono">{emp.bankAccountNo ? `${emp.bankAccountNo} · ${emp.bankIfsc || ''}` : '—'}</span></div>
                </div>
              </div>

              {canEdit && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
                  <div className="font-bold text-slate-700 dark:text-slate-200">Update Contact, Probation & Statutory / Bank IDs</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div><label className="block font-semibold mb-1">Phone / Mobile</label><input value={coreForm.phone} onChange={(e) => setCoreForm({ ...coreForm, phone: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div><label className="block font-semibold mb-1">Personal Email</label><input value={coreForm.personalEmail} onChange={(e) => setCoreForm({ ...coreForm, personalEmail: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div>
                      <label className="block font-semibold mb-1">Probation / Confirmation Status</label>
                      <select value={coreForm.probationStatus} onChange={(e) => setCoreForm({ ...coreForm, probationStatus: e.target.value as NonNullable<Employee['probationStatus']> })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                        <option value="PROBATION">PROBATION</option>
                        <option value="CONFIRMED">CONFIRMED</option>
                        <option value="NOTICE">NOTICE</option>
                        <option value="EXITED">EXITED</option>
                      </select>
                    </div>
                    <div><label className="block font-semibold mb-1">Confirmation Date</label><input type="date" value={coreForm.confirmationDate} onChange={(e) => setCoreForm({ ...coreForm, confirmationDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">UAN Number</label><input value={coreForm.uan} onChange={(e) => setCoreForm({ ...coreForm, uan: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div><label className="block font-semibold mb-1">ESIC Number</label><input value={coreForm.esicNo} onChange={(e) => setCoreForm({ ...coreForm, esicNo: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div><label className="block font-semibold mb-1">PAN Number</label><input value={coreForm.pan} onChange={(e) => setCoreForm({ ...coreForm, pan: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div><label className="block font-semibold mb-1">Bank Name</label><input value={coreForm.bankName} onChange={(e) => setCoreForm({ ...coreForm, bankName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">Bank Account No.</label><input value={coreForm.bankAccountNo} onChange={(e) => setCoreForm({ ...coreForm, bankAccountNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div><label className="block font-semibold mb-1">IFSC Code</label><input value={coreForm.bankIfsc} onChange={(e) => setCoreForm({ ...coreForm, bankIfsc: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div className="sm:col-span-2"><label className="block font-semibold mb-1">Address</label><input value={coreForm.address} onChange={(e) => setCoreForm({ ...coreForm, address: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void updateEmployeeProfile({ empId: emp.id, ...coreForm })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Core Details
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. CTC & Compensation Structure */}
          {activeTab === 'ctc' && (
            <div className="space-y-4">
              {isGuestMode ? (
                <div className="p-4 border border-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded text-amber-800 dark:text-amber-300">
                  Compensation figures are redacted in Guest Demo mode.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-data">
                    <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                      <div className="text-[10px] uppercase text-slate-500">Annual CTC</div>
                      <div className="text-base font-bold">₹{annualCtc.toLocaleString('en-IN')}</div>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                      <div className="text-[10px] uppercase text-slate-500">Monthly Gross</div>
                      <div className="text-base font-bold">₹{monthlyGross.toLocaleString('en-IN')}</div>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                      <div className="text-[10px] uppercase text-slate-500">Est. Deductions (PF/ESI/TDS)</div>
                      <div className="text-base font-bold text-rose-600">₹{round2(pfDed + esiDed + taxDed).toLocaleString('en-IN')}</div>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                      <div className="text-[10px] uppercase text-slate-500">Est. Monthly Net Pay</div>
                      <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">₹{estNetMonthly.toLocaleString('en-IN')}</div>
                    </div>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                    <div className="bg-slate-50 dark:bg-slate-950/60 px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-800">Current Monthly Breakdown</div>
                    <table className="w-full text-xs border-collapse tabular-data">
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        <tr><td className="py-2 px-3">Basic Salary</td><td className="py-2 px-3 text-right font-mono font-semibold">₹{emp.basicSalary.toLocaleString('en-IN')}</td></tr>
                        <tr><td className="py-2 px-3">House Rent Allowance (HRA)</td><td className="py-2 px-3 text-right font-mono font-semibold">₹{emp.hra.toLocaleString('en-IN')}</td></tr>
                        <tr><td className="py-2 px-3">Special & Other Allowances</td><td className="py-2 px-3 text-right font-mono font-semibold">₹{emp.allowances.toLocaleString('en-IN')}</td></tr>
                        <tr className="bg-slate-50 dark:bg-slate-950/40 font-semibold"><td className="py-2 px-3">Gross Earnings</td><td className="py-2 px-3 text-right font-mono">₹{monthlyGross.toLocaleString('en-IN')}</td></tr>
                        <tr><td className="py-2 px-3 text-rose-600">Provident Fund ({emp.pfDeductionPct}%)</td><td className="py-2 px-3 text-right font-mono text-rose-600">− ₹{pfDed.toLocaleString('en-IN')}</td></tr>
                        <tr><td className="py-2 px-3 text-rose-600">ESIC ({emp.esiDeductionPct}%)</td><td className="py-2 px-3 text-right font-mono text-rose-600">− ₹{esiDed.toLocaleString('en-IN')}</td></tr>
                        <tr><td className="py-2 px-3 text-rose-600">Income Tax / TDS</td><td className="py-2 px-3 text-right font-mono text-rose-600">− ₹{taxDed.toLocaleString('en-IN')}</td></tr>
                        <tr className="bg-emerald-50/50 dark:bg-emerald-950/20 font-bold"><td className="py-2 px-3">Estimated Net Monthly Take-Home</td><td className="py-2 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400">₹{estNetMonthly.toLocaleString('en-IN')}</td></tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                    <div className="bg-slate-50 dark:bg-slate-950/60 px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-800">CTC & Increment History</div>
                    <table className="w-full text-xs border-collapse tabular-data">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500">
                          <th className="py-2 px-3 text-left">Effective Date</th>
                          <th className="py-2 px-3 text-right">Basic</th>
                          <th className="py-2 px-3 text-right">HRA</th>
                          <th className="py-2 px-3 text-right">Allowances</th>
                          <th className="py-2 px-3 text-right">Annual CTC</th>
                          <th className="py-2 px-3 text-left">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ctcHistory.map((h, i) => (
                          <tr key={`${h.effectiveDate}-${i}`}>
                            <td className="py-2 px-3 font-mono">{h.effectiveDate}</td>
                            <td className="py-2 px-3 text-right font-mono">₹{h.basicSalary.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono">₹{h.hra.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono">₹{h.allowances.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold">₹{h.annualCtc.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3">{h.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {canEdit && (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
                      <div className="font-bold">Record Increment / CTC Revision</div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div><label className="block font-semibold mb-1">Basic</label><input type="number" value={ctcForm.basicSalary} onChange={(e) => setCtcForm({ ...ctcForm, basicSalary: Number(e.target.value) })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
                        <div><label className="block font-semibold mb-1">HRA</label><input type="number" value={ctcForm.hra} onChange={(e) => setCtcForm({ ...ctcForm, hra: Number(e.target.value) })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
                        <div><label className="block font-semibold mb-1">Allowances</label><input type="number" value={ctcForm.allowances} onChange={(e) => setCtcForm({ ...ctcForm, allowances: Number(e.target.value) })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
                        <div><label className="block font-semibold mb-1">Effective Date</label><input type="date" value={ctcForm.effectiveDate} onChange={(e) => setCtcForm({ ...ctcForm, effectiveDate: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                        <div><label className="block font-semibold mb-1">Reason</label><input value={ctcForm.ctcReason} onChange={(e) => setCtcForm({ ...ctcForm, ctcReason: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void updateEmployeeProfile({ empId: emp.id, ...ctcForm })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
                        >
                          <Save className="w-3.5 h-3.5" /> Apply CTC Revision
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 3. Pay Slips */}
          {activeTab === 'payslips' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              <table className="w-full text-xs border-collapse tabular-data">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
                    <th className="py-2.5 px-3 text-left">Payslip No.</th>
                    <th className="py-2.5 px-3 text-left">Month</th>
                    <th className="py-2.5 px-3 text-right">Present / Days</th>
                    <th className="py-2.5 px-3 text-right">Gross</th>
                    <th className="py-2.5 px-3 text-right">Deductions</th>
                    <th className="py-2.5 px-3 text-right">Net Pay</th>
                    <th className="py-2.5 px-3 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {empPayslips.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-400">No payslips generated yet for {emp.empCode}.</td></tr>
                  ) : empPayslips.map((ps) => {
                    const totDed = round2(ps.pfDeduction + ps.esiDeduction + (ps.ptDeduction || 0) + (ps.lwfDeduction || 0) + ps.taxDeduction);
                    return (
                      <tr key={ps.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{ps.payslipNo}</td>
                        <td className="py-2.5 px-3">{ps.month}</td>
                        <td className="py-2.5 px-3 text-right">{ps.presentDays}/{ps.workingDays}</td>
                        <td className="py-2.5 px-3 text-right font-mono">₹{ps.grossEarnings.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-rose-600">₹{totDed.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">₹{ps.netPayable.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => downloadPayslipPdf(ps, activeOrganisation)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Download className="w-3 h-3" /> PDF
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. Employee Financial Ledger */}
          {activeTab === 'ledger' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 tabular-data">
                <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                  <div className="text-[10px] uppercase text-slate-500">Total Debits (Adv/Loan/Ded)</div>
                  <div className="text-base font-bold text-rose-600">₹{totalDebit.toLocaleString('en-IN')}</div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                  <div className="text-[10px] uppercase text-slate-500">Total Credits (Reimb/Settled)</div>
                  <div className="text-base font-bold text-emerald-600">₹{totalCredit.toLocaleString('en-IN')}</div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded p-3">
                  <div className="text-[10px] uppercase text-slate-500">Net Balance</div>
                  <div className={`text-base font-bold ${netBalance > 0 ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    ₹{Math.abs(netBalance).toLocaleString('en-IN')} {netBalance > 0 ? 'Receivable' : netBalance < 0 ? 'Payable' : 'Settled'}
                  </div>
                </div>
              </div>

              {canAdd && !isGuestMode && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 bg-slate-50/50 dark:bg-slate-950/40 space-y-2.5">
                  <div className="font-bold">Post Ledger Entry (Advance / Loan / Reimbursement / Deduction / Settlement)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end">
                    <div>
                      <label className="block font-semibold mb-1">Type</label>
                      <select value={ledgerForm.type} onChange={(e) => setLedgerForm({ ...ledgerForm, type: e.target.value as EmployeeLedgerEntry['type'] })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                        <option value="ADVANCE">ADVANCE (DR)</option>
                        <option value="LOAN">LOAN (DR)</option>
                        <option value="DEDUCTION">DEDUCTION (DR)</option>
                        <option value="REIMBURSEMENT">REIMBURSEMENT (CR)</option>
                        <option value="SETTLEMENT">SETTLEMENT (CR)</option>
                      </select>
                    </div>
                    <div><label className="block font-semibold mb-1">Date</label><input type="date" value={ledgerForm.date} onChange={(e) => setLedgerForm({ ...ledgerForm, date: e.target.value })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <div><label className="block font-semibold mb-1">Amount (₹)</label><input type="number" min={1} value={ledgerForm.amount} onChange={(e) => setLedgerForm({ ...ledgerForm, amount: Number(e.target.value) })} className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
                    <div><label className="block font-semibold mb-1">Ref No.</label><input value={ledgerForm.refNo} onChange={(e) => setLedgerForm({ ...ledgerForm, refNo: e.target.value })} placeholder="Voucher / Bill" className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                    <div><label className="block font-semibold mb-1">Description</label><input value={ledgerForm.description} onChange={(e) => setLedgerForm({ ...ledgerForm, description: e.target.value })} placeholder="Narration" className="w-full px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!ledgerForm.amount || ledgerForm.amount <= 0) return;
                        await createEmployeeLedgerEntry({
                          empId: emp.id,
                          empCode: emp.empCode,
                          type: ledgerForm.type,
                          date: ledgerForm.date,
                          amount: ledgerForm.amount,
                          description: ledgerForm.description || ledgerForm.type,
                          refNo: ledgerForm.refNo || undefined,
                        });
                        setLedgerForm({ ...ledgerForm, amount: 0, description: '', refNo: '' });
                      }}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
                    >
                      <Plus className="w-3.5 h-3.5" /> Post Entry
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
                <table className="w-full text-xs border-collapse tabular-data">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
                      <th className="py-2 px-3 text-left">Entry No.</th>
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-left">Type</th>
                      <th className="py-2 px-3 text-left">Description / Ref</th>
                      <th className="py-2 px-3 text-right">Debit (₹)</th>
                      <th className="py-2 px-3 text-right">Credit (₹)</th>
                      <th className="py-2 px-3 text-right">Running Bal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {empLedgers.length === 0 ? (
                      <tr><td colSpan={7} className="py-6 text-center text-slate-400">No financial ledger entries recorded for {emp.empCode}.</td></tr>
                    ) : (() => {
                      let running = 0;
                      return empLedgers.map((l) => {
                        running = round2(running + l.debit - l.credit);
                        return (
                          <tr key={l.id}>
                            <td className="py-2 px-3 font-mono font-semibold">{l.entryNo}</td>
                            <td className="py-2 px-3 font-mono">{l.date}</td>
                            <td className="py-2 px-3 font-semibold">{l.type}</td>
                            <td className="py-2 px-3">{l.description}{l.refNo ? <span className="text-slate-400 font-mono"> · {l.refNo}</span> : null}</td>
                            <td className="py-2 px-3 text-right font-mono text-rose-600">{l.debit > 0 ? l.debit.toLocaleString('en-IN') : '—'}</td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-600">{l.credit > 0 ? l.credit.toLocaleString('en-IN') : '—'}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold">₹{running.toLocaleString('en-IN')}</td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. Training & SOP Records */}
          {activeTab === 'training' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              <table className="w-full text-xs border-collapse tabular-data">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
                    <th className="py-2.5 px-3 text-left">Training / SOP Ref</th>
                    <th className="py-2.5 px-3 text-left">Topic & Category</th>
                    <th className="py-2.5 px-3 text-right">Read Time</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-3 text-left">Due / Retrain</th>
                    <th className="py-2.5 px-3 text-left">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {empTrainings.length === 0 ? (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-400">No SOP or training records assigned to {emp.empCode}.</td></tr>
                  ) : empTrainings.map((tr) => {
                    const mins = tr.loggedReadSeconds ? Math.floor(tr.loggedReadSeconds / 60) : 0;
                    const secs = tr.loggedReadSeconds ? tr.loggedReadSeconds % 60 : 0;
                    return (
                      <tr key={tr.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold">{tr.trainingNo}</div>
                          {tr.sopRef && <div className="text-[10px] font-mono text-slate-400">SOP: {tr.sopRef}</div>}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold">{tr.topicTitle}</div>
                          <div className="text-[10px] text-slate-500">{tr.category} · {tr.trainingType}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {tr.loggedReadSeconds ? (
                            <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3 text-slate-400" /> {mins}m {secs}s</span>
                          ) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold">
                          {tr.assessmentScore !== undefined ? `${tr.assessmentScore}%` : tr.quizScorePct !== undefined ? `${tr.quizScorePct}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          <div>Due: {tr.dueDate}</div>
                          {tr.retrainingDueDate && <div className="text-slate-400">Retrain: {tr.retrainingDueDate}</div>}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">
                          <span className={tr.result === 'PASS' ? 'text-emerald-600' : tr.result === 'FAIL' ? 'text-rose-600' : 'text-amber-600'}>
                            {tr.result}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* 6. HR Letters Issued */}
          {activeTab === 'letters' && (
            <div className="space-y-3">
              <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
                      <th className="py-2.5 px-3 text-left">Letter No.</th>
                      <th className="py-2.5 px-3 text-left">Type & Subject</th>
                      <th className="py-2.5 px-3 text-left">Effective Date</th>
                      <th className="py-2.5 px-3 text-left">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {empLetters.length === 0 ? (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-400">No HR letters issued yet for {emp.empCode}.</td></tr>
                    ) : empLetters.map((ltr) => (
                      <tr key={ltr.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{ltr.letterNo}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold">{ltr.letterType.replace(/_/g, ' ')}</div>
                          <div className="text-[11px] text-slate-500">{ltr.subject}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{ltr.effectiveDate}</td>
                        <td className="py-2.5 px-3 font-semibold">{ltr.status}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setPreviewLetter(ltr)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Printer className="w-3 h-3" /> View / Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {previewLetter && (
                <div className="border-2 border-slate-300 dark:border-slate-700 rounded-md p-5 bg-white text-slate-900 space-y-3">
                  <div className="flex items-start justify-between border-b border-slate-300 pb-3">
                    <div>
                      <div className="font-mono text-xs font-bold text-[#0A6ED1]">{previewLetter.letterNo}</div>
                      <h4 className="text-sm font-bold">{previewLetter.subject}</h4>
                      <div className="text-[11px] text-slate-500">{previewLetter.letterType.replace(/_/g, ' ')} · Effective {previewLetter.effectiveDate}</div>
                    </div>
                    <div className="flex items-center gap-2 print:hidden">
                      <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded">
                        <Printer className="w-3 h-3" /> Print
                      </button>
                      <button type="button" onClick={() => setPreviewLetter(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div className="whitespace-pre-wrap text-xs leading-relaxed">{previewLetter.bodyText}</div>
                  <div className="text-[10px] text-slate-500 pt-2 border-t border-slate-200">
                    Prepared by: {previewLetter.createdByName || 'HR'} · Approved by: {previewLetter.approvedByName || 'Pending'} · Status: {previewLetter.status}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 7. Documents Vault */}
          {activeTab === 'documents' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border border-slate-200 dark:border-slate-800 rounded-md p-3.5 bg-slate-50/50 dark:bg-slate-950/40">
                <div>
                  <div className="font-bold">KYC, Certificates & Compliance Vault ({emp.empCode})</div>
                  <div className="text-[11px] text-slate-500">Upload Aadhaar/PAN, degrees, previous experience letters, and signed policy forms.</div>
                </div>
                <DocumentAttachmentsButton module="hcm" recordRef={emp.empCode} />
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
                      <th className="py-2.5 px-3 text-left">File Name</th>
                      <th className="py-2.5 px-3 text-left">Version</th>
                      <th className="py-2.5 px-3 text-left">Uploaded By</th>
                      <th className="py-2.5 px-3 text-left">Timestamp</th>
                      <th className="py-2.5 px-3 text-right">Download</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {empDocs.length === 0 ? (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-400">No documents uploaded yet in vault for {emp.empCode}.</td></tr>
                    ) : empDocs.map((doc) => (
                      <tr key={doc.id}>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center gap-1.5 font-semibold"><FileText className="w-3.5 h-3.5 text-[#0A6ED1]" /> {doc.fileName}</div>
                          {doc.remarks && <div className="text-[10px] text-slate-500">{doc.remarks}</div>}
                        </td>
                        <td className="py-2.5 px-3 font-mono">v{doc.version}</td>
                        <td className="py-2.5 px-3">{doc.uploadedByName}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">{new Date(doc.uploadedAt).toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => void downloadDocument(doc.id, doc.fileName)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Download className="w-3 h-3" /> Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 8. Exit & Full-and-Final (FnF) Details */}
          {activeTab === 'exit' && (
            <div className="space-y-4">
              {empExits.length === 0 ? (
                <div className="border border-slate-200 dark:border-slate-800 rounded-md p-6 text-center text-slate-500">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
                  <div className="font-semibold text-slate-800 dark:text-slate-100">Active Employee — No Exit Case Initiated</div>
                  <div className="text-[11px] mt-1">Resignation tracking, departmental clearances (IT, Admin, Store, Finance, HOD), and FnF settlement appear here once offboarding is initiated from the Exit tab.</div>
                </div>
              ) : empExits.map((ex) => (
                <div key={ex.id} className="border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <div className="font-mono font-bold text-[#0A6ED1]">{ex.exitNo}</div>
                      <div className="font-bold text-sm">{ex.exitType.replace(/_/g, ' ')} — {ex.status.replace(/_/g, ' ')}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Resignation/Initiated: <span className="font-mono">{ex.resignationDate || ex.initiatedDate}</span> · Notice: {ex.noticePeriodDays ?? '—'} days · Exit/LWD: <span className="font-mono font-semibold">{ex.lastWorkingDay}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">Reason: {ex.reason}</div>
                    </div>
                    {ex.fnfSettlement && (
                      <button
                        type="button"
                        onClick={() => downloadFnfSettlementPdf(ex, activeOrganisation)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded shrink-0"
                      >
                        <Download className="w-3 h-3" /> FnF PDF
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] font-bold uppercase text-slate-500 mb-2">Departmental No-Dues Clearance Checklist</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {ex.clearances.map((c) => (
                        <div key={c.departmentKey} className="border border-slate-200 dark:border-slate-800 rounded p-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">{c.departmentLabel}</div>
                            {c.clearedBy && <div className="text-[10px] text-slate-400">By {c.clearedBy}</div>}
                          </div>
                          <span className={`text-[10px] font-bold ${c.status === 'CLEARED' ? 'text-emerald-600' : 'text-amber-600'}`}>
                            {c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {ex.fnfSettlement && (
                    <div className="bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 rounded p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-data">
                      <div><span className="text-[10px] uppercase text-slate-500 block">FnF Settlement No.</span><span className="font-mono font-bold">{ex.fnfSettlement.settlementNo}</span></div>
                      <div><span className="text-[10px] uppercase text-slate-500 block">Settled On</span><span className="font-mono">{ex.fnfSettlement.settledAt?.slice(0, 10) || '—'}</span></div>
                      <div><span className="text-[10px] uppercase text-slate-500 block">Net FnF Payable</span><span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">₹{ex.fnfSettlement.netFnfPayable.toLocaleString('en-IN')}</span></div>
                      <div><span className="text-[10px] uppercase text-slate-500 block">FI Journal Ref</span><span className="font-mono font-semibold">{ex.fnfSettlement.fiJournalEntryNo || '—'}</span></div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 dark:border-slate-800 px-5 py-3 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60 text-xs">
          <span className="text-slate-500">360° Lifecycle View · {emp.empCode} ({activeOrganisation?.organisation_id ?? ''})</span>
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
            Close Profile
          </button>
        </div>
      </div>
    </div>
  );
};
