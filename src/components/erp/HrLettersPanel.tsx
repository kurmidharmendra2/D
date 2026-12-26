import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import { useErp } from '../../context/ErpContext';
import { stampDemoWatermark } from '../../utils/erpPdfExcel';
import type { Employee, HrLetterRecord, HrLetterType } from '../../types/erp';

const LETTER_TYPE_LABELS: Record<HrLetterType, string> = {
  OFFER_LETTER: 'Offer Letter',
  APPOINTMENT_LETTER: 'Appointment Letter',
  CONFIRMATION_LETTER: 'Confirmation Letter',
  INCREMENT_APPRAISAL: 'Increment / Appraisal Letter',
  TRANSFER_PROMOTION: 'Transfer / Promotion Letter',
  WARNING_SHOW_CAUSE: 'Warning / Show-Cause Notice',
  EXPERIENCE_CERTIFICATE: 'Experience Certificate',
  RELIEVING_LETTER: 'Relieving Letter',
};

function buildDefaultLetterContent(
  type: HrLetterType,
  emp: Employee,
  orgName: string,
  effectiveDate: string
): { subject: string; bodyText: string } {
  const gross = emp.basicSalary + emp.hra + emp.allowances;
  const ctcText = `₹${gross.toLocaleString('en-IN')}/month`;
  switch (type) {
    case 'OFFER_LETTER':
      return {
        subject: `Offer of Employment — ${emp.designation} (${emp.empCode})`,
        bodyText: `Dear ${emp.name},\n\nWe are pleased to offer you the position of ${emp.designation} in the ${emp.department} department at ${orgName}, effective ${effectiveDate}.\n\nYour indicative monthly gross compensation will be ${ctcText} (Basic ₹${emp.basicSalary.toLocaleString('en-IN')}, HRA ₹${emp.hra.toLocaleString('en-IN')}, Allowances ₹${emp.allowances.toLocaleString('en-IN')}).\n\nPlease sign and return a copy as acceptance of this offer.\n\nWarm regards,\nHuman Resources\n${orgName}`,
      };
    case 'APPOINTMENT_LETTER':
      return {
        subject: `Letter of Appointment — ${emp.empCode}`,
        bodyText: `Dear ${emp.name},\n\nFurther to your acceptance, you are formally appointed as ${emp.designation} (${emp.department}), reporting to ${emp.reportingManager}, effective ${emp.joiningDate}.\n\nYour monthly compensation structure stands at ${ctcText}. You will abide by all company policies, GMP/EHS guidelines, and confidentiality obligations.\n\nSincerely,\nHuman Resources\n${orgName}`,
      };
    case 'CONFIRMATION_LETTER':
      return {
        subject: `Confirmation of Employment — ${emp.empCode}`,
        bodyText: `Dear ${emp.name},\n\nWe are pleased to confirm your permanent employment as ${emp.designation} in ${emp.department} effective ${effectiveDate}, following successful completion of your probation review.\n\nWe look forward to your continued contribution at ${orgName}.\n\nRegards,\nHuman Resources\n${orgName}`,
      };
    case 'INCREMENT_APPRAISAL':
      return {
        subject: `Annual Appraisal & Compensation Revision — ${emp.empCode}`,
        bodyText: `Dear ${emp.name},\n\nIn recognition of your performance rating (${emp.appraisalRating}/5.0 — ${emp.appraisalNote}), we are pleased to revise your compensation effective ${effectiveDate}. Your revised baseline gross compensation is ${ctcText}.\n\nThank you for your dedication to ${orgName}.\n\nBest regards,\nHuman Resources\n${orgName}`,
      };
    case 'TRANSFER_PROMOTION':
      return {
        subject: `Promotion / Departmental Transfer Order — ${emp.empCode}`,
        bodyText: `Dear ${emp.name},\n\nEffective ${effectiveDate}, you are assigned the role of ${emp.designation} in the ${emp.department} department, reporting to ${emp.reportingManager}.\n\nAll other terms and conditions of your employment remain unchanged.\n\nRegards,\nHuman Resources\n${orgName}`,
      };
    case 'WARNING_SHOW_CAUSE':
      return {
        subject: `Show-Cause / Advisory Warning Notice — ${emp.empCode}`,
        bodyText: `Dear ${emp.name},\n\nThis notice is issued with reference to adherence to SOP, attendance, or workplace conduct requirements observed on ${effectiveDate}. Please submit your written explanation to HR within 3 working days.\n\nSincerely,\nHuman Resources\n${orgName}`,
      };
    case 'EXPERIENCE_CERTIFICATE':
      return {
        subject: `To Whomsoever It May Concern — Experience Certificate (${emp.empCode})`,
        bodyText: `This is to certify that ${emp.name} (Employee ID: ${emp.empCode}) has been employed with ${orgName} from ${emp.joiningDate} to ${effectiveDate} as ${emp.designation} in the ${emp.department} department.\n\nDuring this tenure, we found ${emp.name} to be sincere, diligent, and professional in fulfilling assigned duties.\n\nWe wish ${emp.name} success in future endeavors.\n\nHuman Resources\n${orgName}`,
      };
    case 'RELIEVING_LETTER':
      return {
        subject: `Relieving Letter — ${emp.empCode}`,
        bodyText: `Dear ${emp.name},\n\nThis confirms that you are formally relieved from your duties as ${emp.designation} (${emp.department}) at ${orgName} at the close of working hours on ${effectiveDate}, subject to final clearance of company assets.\n\nWe thank you for your service and wish you the very best.\n\nSincerely,\nHuman Resources\n${orgName}`,
      };
  }
}

const NEW_CANDIDATE_OPTION = '__NEW__';

interface CandidateDraft {
  name: string;
  designation: string;
  department: string;
  email: string;
  mobile: string;
  address: string;
  basicSalary: string;
  hra: string;
  allowances: string;
}

const EMPTY_CANDIDATE: CandidateDraft = {
  name: '',
  designation: '',
  department: '',
  email: '',
  mobile: '',
  address: '',
  basicSalary: '',
  hra: '',
  allowances: '',
};

function buildCandidateLetterContent(
  type: HrLetterType,
  cand: CandidateDraft,
  orgName: string,
  effectiveDate: string
): { subject: string; bodyText: string; monthlyGross: number } {
  const name = cand.name.trim() || '[Candidate Name]';
  const designation = cand.designation.trim() || '[Designation]';
  const department = cand.department.trim() || '[Department]';
  const basic = Math.max(0, Number(cand.basicSalary) || 0);
  const hra = Math.max(0, Number(cand.hra) || 0);
  const allowances = Math.max(0, Number(cand.allowances) || 0);
  const gross = basic + hra + allowances;
  const annualCtc = gross * 12;
  const ctcLine =
    gross > 0
      ? `₹${gross.toLocaleString('en-IN')}/month (Annual CTC: ₹${annualCtc.toLocaleString('en-IN')}; Basic ₹${basic.toLocaleString('en-IN')}, HRA ₹${hra.toLocaleString('en-IN')}, Allowances ₹${allowances.toLocaleString('en-IN')})`
      : 'As mutually discussed and finalized during onboarding';
  const addressLine = cand.address.trim() ? `\nAddress: ${cand.address.trim()}` : '';
  const contactLine =
    cand.email.trim() || cand.mobile.trim()
      ? `\nContact: ${[cand.email.trim(), cand.mobile.trim()].filter(Boolean).join(' | ')}`
      : '';

  if (type === 'OFFER_LETTER') {
    return {
      subject: `Offer of Employment — ${designation} (${name})`,
      bodyText: `To,\n${name}${addressLine}${contactLine}\n\nDear ${name},\n\nWe are pleased to offer you the position of ${designation} in the ${department} department at ${orgName}, with an expected joining date of ${effectiveDate}.\n\nYour indicative compensation structure will be ${ctcLine}.\n\nThis offer is contingent upon satisfactory verification of your educational credentials, prior employment records, and standard onboarding documentation.\n\nPlease sign and return a copy of this letter as acceptance of the offer.\n\nWarm regards,\nHuman Resources\n${orgName}`,
      monthlyGross: gross,
    };
  }
  return {
    subject: `${LETTER_TYPE_LABELS[type]} — ${name} (${designation})`,
    bodyText: `To,\n${name}${addressLine}${contactLine}\n\nDear ${name},\n\nThis ${LETTER_TYPE_LABELS[type].toLowerCase()} is issued for the role of ${designation} in the ${department} department at ${orgName}, effective ${effectiveDate}.\n\nCompensation reference: ${ctcLine}.\n\nRegards,\nHuman Resources\n${orgName}`,
    monthlyGross: gross,
  };
}

export const HrLettersPanel: React.FC = () => {
  const {
    activeOrganisation,
    isGuestMode,
    can,
    employees,
    hrLetters,
    createHrLetter,
    advanceHrLetterStatus,
  } = useErp();

  const canAdd = can('hcm', 'add');
  const canEdit = can('hcm', 'edit');
  const canApprove = can('hcm', 'approve');

  const [empSearch, setEmpSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [previewLetter, setPreviewLetter] = useState<HrLetterRecord | null>(null);
  const [formError, setFormError] = useState('');
  const [bodyManuallyEdited, setBodyManuallyEdited] = useState(false);
  const [candidate, setCandidate] = useState<CandidateDraft>(EMPTY_CANDIDATE);

  const orgName = activeOrganisation?.name ?? 'Dharmendra Enterprise';
  const today = new Date().toISOString().slice(0, 10);

  const [draft, setDraft] = useState<{
    empId: string;
    letterType: HrLetterType;
    effectiveDate: string;
    subject: string;
    bodyText: string;
  }>(() => {
    const first = employees[0];
    const built = first
      ? buildDefaultLetterContent('OFFER_LETTER', first, orgName, today)
      : buildCandidateLetterContent('OFFER_LETTER', EMPTY_CANDIDATE, orgName, today);
    return {
      empId: first?.id ?? NEW_CANDIDATE_OPTION,
      letterType: 'OFFER_LETTER',
      effectiveDate: today,
      subject: built.subject,
      bodyText: built.bodyText,
    };
  });

  const isNewCandidate = draft.empId === NEW_CANDIDATE_OPTION;

  const applyTemplate = (
    empId: string,
    letterType: HrLetterType,
    effectiveDate: string,
    candOverride?: CandidateDraft
  ) => {
    setFormError('');
    if (empId === NEW_CANDIDATE_OPTION) {
      const nextType = empId !== draft.empId ? 'OFFER_LETTER' : letterType;
      const built = buildCandidateLetterContent(nextType, candOverride ?? candidate, orgName, effectiveDate);
      setBodyManuallyEdited(false);
      setDraft({ empId, letterType: nextType, effectiveDate, subject: built.subject, bodyText: built.bodyText });
      return;
    }
    const emp = employees.find((e) => e.id === empId);
    if (!emp) {
      setDraft((d) => ({ ...d, empId, letterType, effectiveDate }));
      return;
    }
    const built = buildDefaultLetterContent(letterType, emp, orgName, effectiveDate);
    setBodyManuallyEdited(false);
    setDraft({ empId, letterType, effectiveDate, subject: built.subject, bodyText: built.bodyText });
  };

  const updateCandidateField = (field: keyof CandidateDraft, value: string) => {
    const nextCand = { ...candidate, [field]: value };
    setCandidate(nextCand);
    setFormError('');
    if (!bodyManuallyEdited) {
      const built = buildCandidateLetterContent(draft.letterType, nextCand, orgName, draft.effectiveDate);
      setDraft((d) => ({ ...d, subject: built.subject, bodyText: built.bodyText }));
    }
  };

  const candidateMonthlyGross = useMemo(() => {
    return (
      Math.max(0, Number(candidate.basicSalary) || 0) +
      Math.max(0, Number(candidate.hra) || 0) +
      Math.max(0, Number(candidate.allowances) || 0)
    );
  }, [candidate.basicSalary, candidate.hra, candidate.allowances]);

  const filteredLetters = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return hrLetters.filter((l) => {
      if (typeFilter !== 'ALL' && l.letterType !== typeFilter) return false;
      if (q && !l.empCode.toLowerCase().includes(q) && !l.empName.toLowerCase().includes(q) && !l.letterNo.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [hrLetters, empSearch, typeFilter]);

  const exportLetterPdf = (letter: HrLetterRecord) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFillColor(10, 110, 209);
    doc.rect(0, 0, 595, 68, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.text(orgName, 40, 32);
    doc.setFontSize(9);
    doc.text(
      `${activeOrganisation?.organisation_id ?? ''}  |  ${activeOrganisation?.city ?? ''}  |  Ref: ${letter.letterNo}`,
      40,
      50
    );

    doc.setTextColor(30, 41, 59);
    doc.setFontSize(11);
    doc.text(`Date: ${letter.effectiveDate}`, 40, 96);
    const idLabel = letter.isExternalCandidate ? 'Candidate Ref' : 'Employee ID';
    doc.text(`${idLabel}: ${letter.empCode}  |  Department: ${letter.department}`, 40, 114);
    doc.text(`Type: ${LETTER_TYPE_LABELS[letter.letterType]}  |  Status: ${letter.status}`, 40, 132);

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    const subjectLines = doc.splitTextToSize(`Subject: ${letter.subject}`, 515);
    doc.text(subjectLines, 40, 166);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const bodyLines = doc.splitTextToSize(letter.bodyText, 515);
    doc.text(bodyLines, 40, 206);

    const signY = Math.min(720, Math.max(460, 240 + bodyLines.length * 14));
    doc.setDrawColor(100, 116, 139);
    doc.line(40, signY, 210, signY);
    doc.line(370, signY, 540, signY);
    doc.setFontSize(9);
    doc.text(`HR Verified: ${letter.verifiedByName || 'Pending'}`, 40, signY + 14);
    doc.text(`Approved By: ${letter.approvedByName || 'Pending'}`, 370, signY + 14);
    doc.text('Digitally archived with immutable audit trail.', 40, 804);

    stampDemoWatermark(doc, isGuestMode);
    doc.save(`${letter.letterNo}_${letter.empCode}.pdf`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-[#0A6ED1]" />
            HR Issued Letters &amp; Certificates Repository
          </h3>
          <p className="text-xs text-slate-500">
            Generate, route through HR verification &amp; approval (DRAFT → HR_VERIFIED → APPROVED → ISSUED), export PDF &amp; archive by Employee ID or Candidate Ref.
          </p>
        </div>
        {canAdd && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setCandidate(EMPTY_CANDIDATE);
                setFormError('');
                setBodyManuallyEdited(false);
                applyTemplate(NEW_CANDIDATE_OPTION, 'OFFER_LETTER', today, EMPTY_CANDIDATE);
                setShowModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 dark:border-sky-500 rounded whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> New Candidate Offer Letter
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setBodyManuallyEdited(false);
                const first = employees[0];
                if (first) applyTemplate(first.id, draft.letterType, today);
                else applyTemplate(NEW_CANDIDATE_OPTION, 'OFFER_LETTER', today, EMPTY_CANDIDATE);
                setShowModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Generate HR Letter
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          value={empSearch}
          onChange={(e) => setEmpSearch(e.target.value)}
          placeholder="Search by Emp/Candidate ID, Name, or Letter No..."
          className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 min-w-[230px]"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
        >
          <option value="ALL">All Letter Types</option>
          {(Object.keys(LETTER_TYPE_LABELS) as HrLetterType[]).map((lt) => (
            <option key={lt} value={lt}>{LETTER_TYPE_LABELS[lt]}</option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
              <th className="py-2.5 px-3">Letter No. &amp; Type</th>
              <th className="py-2.5 px-3">Employee / Candidate</th>
              <th className="py-2.5 px-3">Subject &amp; Effective Date</th>
              <th className="py-2.5 px-3">Workflow Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredLetters.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  No HR letters archived yet. Click &ldquo;Generate HR Letter&rdquo; or &ldquo;New Candidate Offer Letter&rdquo; to create one.
                </td>
              </tr>
            ) : (
              filteredLetters.map((ltr) => (
                <tr key={ltr.id}>
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{ltr.letterNo}</div>
                    <div className="text-[11px] text-slate-500">{LETTER_TYPE_LABELS[ltr.letterType]}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{ltr.empName}</span>
                      {ltr.isExternalCandidate && (
                        <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">(New)</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{ltr.empCode} · {ltr.department}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium truncate max-w-xs">{ltr.subject}</div>
                    <div className="text-[11px] font-mono text-slate-400">Eff: {ltr.effectiveDate}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`font-bold ${
                        ltr.status === 'ISSUED'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ltr.status === 'APPROVED'
                            ? 'text-[#0A6ED1] dark:text-sky-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {ltr.status}
                    </span>
                    {ltr.verifiedByName && <div className="text-[10px] text-slate-400">Ver: {ltr.verifiedByName}</div>}
                    {ltr.approvedByName && <div className="text-[10px] text-slate-400">App: {ltr.approvedByName}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setPreviewLetter(ltr)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Printer className="w-3 h-3" /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => exportLetterPdf(ltr)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Download className="w-3 h-3" /> PDF
                      </button>
                      {canEdit && ltr.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => void advanceHrLetterStatus(ltr.id, 'HR_VERIFIED')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-sky-600 text-white rounded"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Verify
                        </button>
                      )}
                      {canApprove && ltr.status === 'HR_VERIFIED' && (
                        <button
                          type="button"
                          onClick={() => void advanceHrLetterStatus(ltr.id, 'APPROVED')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
                        >
                          <ShieldCheck className="w-3 h-3" /> Approve
                        </button>
                      )}
                      {canApprove && ltr.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => void advanceHrLetterStatus(ltr.id, 'ISSUED')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                        >
                          <Send className="w-3 h-3" /> Issue
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Generate Letter Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">
                {isNewCandidate ? 'Generate Offer Letter — New Candidate (Not Listed)' : 'Generate HR Letter / Certificate'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Employee / Recipient *</label>
                <select
                  value={draft.empId}
                  onChange={(e) => applyTemplate(e.target.value, draft.letterType, draft.effectiveDate)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value={NEW_CANDIDATE_OPTION}>+ New Candidate (Not Listed)</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.empCode} — {e.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Letter Type *</label>
                <select
                  value={draft.letterType}
                  onChange={(e) => applyTemplate(draft.empId, e.target.value as HrLetterType, draft.effectiveDate)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  {(Object.keys(LETTER_TYPE_LABELS) as HrLetterType[]).map((lt) => (
                    <option key={lt} value={lt}>{LETTER_TYPE_LABELS[lt]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{isNewCandidate ? 'Joining / Effective Date' : 'Effective Date'}</label>
                <input
                  type="date"
                  value={draft.effectiveDate}
                  onChange={(e) => applyTemplate(draft.empId, draft.letterType, e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>

              {isNewCandidate && (
                <>
                  <div className="sm:col-span-3 border-t border-slate-200 dark:border-slate-800 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Candidate Full Name *</label>
                      <input
                        value={candidate.name}
                        onChange={(e) => updateCandidateField('name', e.target.value)}
                        placeholder="e.g. Rajesh Verma"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Designation *</label>
                      <input
                        value={candidate.designation}
                        onChange={(e) => updateCandidateField('designation', e.target.value)}
                        placeholder="e.g. QC Executive"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Department *</label>
                      <input
                        value={candidate.department}
                        onChange={(e) => updateCandidateField('department', e.target.value)}
                        placeholder="e.g. Quality Control"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Email</label>
                      <input
                        type="email"
                        value={candidate.email}
                        onChange={(e) => updateCandidateField('email', e.target.value)}
                        placeholder="candidate@example.com"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Mobile</label>
                      <input
                        value={candidate.mobile}
                        onChange={(e) => updateCandidateField('mobile', e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Address / City</label>
                      <input
                        value={candidate.address}
                        onChange={(e) => updateCandidateField('address', e.target.value)}
                        placeholder="City, State"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Basic / Month (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={candidate.basicSalary}
                        onChange={(e) => updateCandidateField('basicSalary', e.target.value)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">HRA / Month (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={candidate.hra}
                        onChange={(e) => updateCandidateField('hra', e.target.value)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Allowances / Month (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={candidate.allowances}
                        onChange={(e) => updateCandidateField('allowances', e.target.value)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                      />
                    </div>
                    {candidateMonthlyGross > 0 && (
                      <div className="sm:col-span-3 text-[11px] text-slate-600 dark:text-slate-300">
                        Gross Monthly: <span className="font-mono font-bold">₹{candidateMonthlyGross.toLocaleString('en-IN')}</span>
                        {' · '}Annual CTC: <span className="font-mono font-bold">₹{(candidateMonthlyGross * 12).toLocaleString('en-IN')}</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="sm:col-span-3">
                <label className="block font-semibold mb-1">Subject</label>
                <input
                  value={draft.subject}
                  onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-3">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">
                    {isNewCandidate
                      ? 'Editable Letter Body (Auto-Populated from Candidate Details)'
                      : 'Editable Letter Body (Auto-Populated from Employee Master)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => applyTemplate(draft.empId, draft.letterType, draft.effectiveDate)}
                    className="text-[11px] font-semibold text-[#0A6ED1] dark:text-sky-400 hover:underline"
                  >
                    Refresh Template
                  </button>
                </div>
                <textarea
                  rows={10}
                  value={draft.bodyText}
                  onChange={(e) => {
                    setBodyManuallyEdited(true);
                    setDraft((d) => ({ ...d, bodyText: e.target.value }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 leading-relaxed"
                />
              </div>
            </div>
            {formError && (
              <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{formError}</div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setFormError('');
                  if (isNewCandidate) {
                    if (!candidate.name.trim() || !candidate.designation.trim() || !candidate.department.trim()) {
                      setFormError('Please enter Candidate Full Name, Designation, and Department.');
                      return;
                    }
                    const saved = await createHrLetter({
                      isExternalCandidate: true,
                      candidateName: candidate.name.trim(),
                      candidateEmail: candidate.email.trim() || undefined,
                      candidateMobile: candidate.mobile.trim() || undefined,
                      candidateAddress: candidate.address.trim() || undefined,
                      designation: candidate.designation.trim(),
                      department: candidate.department.trim(),
                      proposedMonthlyGross: candidateMonthlyGross > 0 ? candidateMonthlyGross : undefined,
                      letterType: draft.letterType,
                      subject: draft.subject.trim() || `${LETTER_TYPE_LABELS[draft.letterType]} — ${candidate.name.trim()}`,
                      bodyText: draft.bodyText,
                      effectiveDate: draft.effectiveDate,
                    });
                    if (saved) setShowModal(false);
                    return;
                  }
                  if (!draft.empId || !draft.subject.trim()) {
                    setFormError('Please select an employee and enter a subject.');
                    return;
                  }
                  const saved = await createHrLetter(draft);
                  if (saved) setShowModal(false);
                }}
                className="px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save as DRAFT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Preview Modal */}
      {previewLetter && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="relative bg-white text-slate-900 border border-slate-300 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4 text-xs print:border-0 print:shadow-none">
            {isGuestMode && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden select-none">
                <span className="-rotate-35 text-7xl font-black tracking-[0.28em] text-rose-600/20 border-4 border-rose-600/20 px-8 py-2 rounded-lg">
                  DEMO
                </span>
              </div>
            )}
            <div className="flex items-start justify-between border-b-2 border-[#0A6ED1] pb-3">
              <div>
                <h3 className="text-lg font-bold">{orgName}</h3>
                <div className="text-[11px] text-slate-500">
                  {activeOrganisation?.organisation_id} · {activeOrganisation?.city}
                </div>
              </div>
              <div className="text-right font-mono text-[11px]">
                <div className="font-bold">{previewLetter.letterNo}</div>
                <div>{previewLetter.effectiveDate}</div>
                <div className="text-[#0A6ED1] font-bold">{previewLetter.status}</div>
              </div>
            </div>
            <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
              <span>{previewLetter.isExternalCandidate ? 'Candidate Ref' : 'Employee ID'}: <strong className="font-mono">{previewLetter.empCode}</strong></span>
              <span>Name: <strong>{previewLetter.empName}</strong></span>
              <span>Role: <strong>{previewLetter.designation}</strong> ({previewLetter.department})</span>
              {previewLetter.candidateEmail && <span>Email: {previewLetter.candidateEmail}</span>}
              {previewLetter.candidateMobile && <span>Mobile: {previewLetter.candidateMobile}</span>}
            </div>
            <div className="font-bold text-sm">{previewLetter.subject}</div>
            <div className="whitespace-pre-wrap leading-relaxed text-[12px] text-slate-800">{previewLetter.bodyText}</div>
            <div className="grid grid-cols-2 gap-6 pt-10 text-[11px] text-center">
              <div className="border-t border-slate-400 pt-1">HR Verified: {previewLetter.verifiedByName || 'Pending'}</div>
              <div className="border-t border-slate-400 pt-1">Approved By: {previewLetter.approvedByName || 'Pending'}</div>
            </div>
            <div className="flex justify-end gap-2 print:hidden pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setPreviewLetter(null)} className="px-3 py-1.5 border border-slate-300 rounded">
                Close
              </button>
              <button
                type="button"
                onClick={() => exportLetterPdf(previewLetter)}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold border border-slate-300 rounded"
              >
                <Download className="w-3.5 h-3.5" /> Export PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
