import type {
  ActionPrivilege,
  ApInvoice,
  ArInvoice,
  AttendanceLog,
  BankAccountRecord,
  BomFormula,
  BmrRecord,
  BprRecord,
  BreakdownTicket,
  CapaRecord,
  CapexProject,
  ChangeControlRecord,
  CostCenter,
  Customer,
  DeviationRecord,
  DispatchChallan,
  E2EFlowTrace,
  ELogEntry,
  ELogTemplate,
  Employee,
  EmployeeLedgerEntry,
  EquipmentAsset,
  EmployeeTrainingRecord,
  ErpDatabaseState,
  MaterialDocumentEntry,
  ObycAccountRule,
  ObycTransactionKey,
  VendorPaymentRecord,
  ErpUser,
  ExitClearanceCase,
  ExitDepartmentKey,
  FixedAsset,
  GlJournalEntry,
  GoodsReceiptNote,
  IndustryOpsRecord,
  InternalOrder,
  JobRequisition,
  LeaveRequest,
  LmsCourse,
  MarketingCampaign,
  MaterialDispensing,
  MaterialGatePass,
  ModuleKey,
  PayrollRunRecord,
  PayslipRecord,
  PlmFormula,
  PlmTrialBatch,
  ProductionIngredientLine,
  ProductionOrder,
  ProfitCenter,
  PurchaseOrder,
  PurchaseRequisition,
  QcInspectionLot,
  QcTestParameter,
  Quotation,
  RfqRecord,
  SalesOrder,
  ServiceTicket,
  SopAnnexureItem,
  SopDocument,
  SopWorkflowStage,
  StabilityStudy,
  StockCountRecord,
  TaxComplianceEntry,
  TransportShipment,
  TreasuryTransferRecord,
  UtilityLog,
  VehicleLog,
  Vendor,
  VisitorPass,
  BmrStep,
  CalibrationAuditEntry,
  CalibrationRecord,
  CalibrationTestPoint,
  HrLetterRecord,
  HrLetterType,
  MarketComplaintRecord,
  PmMaintenanceSchedule,
  QualificationStageKey,
  QualificationStageRecord,
  StoreTransferRecord,
  StoreType,
  BalanceConnectionType,
  BalancePresetKey,
  DispensingWeightAuditLog,
  SopQuestionItem,
  SopQuestionType,
  TrainingAssessmentAuditLog,
  TrainingAssessmentSummary,
  TrainingEscalationAlert,
  WarehouseStockBatch,
  WbsTask,
  WeighingBalanceConfig,
  LabelTemplateConfig,
  StockLedgerEntry,
} from '../../../src/types/erp.ts';
import {
  QUALIFICATION_STAGE_ORDER,
} from '../../../src/types/erp.ts';
import {
  buildDefaultBmrSteps,
  buildDefaultQualificationStages,
  calculateAdjustedDispensingQty,
  computeNextDueDate,
  inferDefaultStoreType,
} from '../../../src/utils/erpGovernance.ts';
import { getIndustryProfile } from '../../../src/utils/industryProfile.ts';
import {
  BALANCE_PARSER_PRESETS,
  evaluateWeightTolerance,
  subtractWeightDecimal,
  validateBalanceCalibration,
} from '../../../src/utils/weighingBalance.ts';
import {
  calcGstBreakdown,
  mul4,
  round2,
  round4,
  sub4,
  sum4,
} from '../../../src/utils/precisionCalc.ts';
import { appendServerAudit, checkUserPrivilege, isSuperAdminOrRoot, isSuperSuperAdmin, makeId } from '../../erpStore.ts';
import {
  assertMakerCheckerSeparation,
  buildCfrPart11AuditMeta,
  checkApprovalCapUSD,
  getRoleDefinition,
  USD_PER_INR_APPROX,
} from '../../../src/config/rbac.config.ts';
import { validateGstinFormat } from '../../../src/config/complianceStandards.config.ts';
import {
  appendP2pLink,
  appendPoHistory,
  nextMatDocNumber,
  resolveObycAccount,
} from '../../p2pBackbone.ts';
import { executeWmEwmMutation } from '../../wmMutations.ts';
import { executePpPiMutation } from '../../ppMutations.ts';
import { executeSdO2cMutation } from '../../sdMutations.ts';
import { calculateCustomerCreditExposure, calculateSdAtp, calculateSdPricing } from '../../sdEngine.ts';

import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  type DomainMutationContext,
  type DomainMutationOutcome,
} from '../shared.ts';

export const HCM_DOMAIN_ACTIONS = new Set<string>([
  'createEmployee',
  'advanceOnboarding',
  'toggleOnboardingChecklistItem',
  'submitAppraisal',
  'biometricCheckIn',
  'createLeaveRequest',
  'decideLeaveRequest',
  'runMonthlyPayroll',
  'initiateEmployeeExit',
  'clearDepartmentNoDues',
  'generateFnfSettlement',
  'createJobRequisition',
  'createLmsCourse',
  'incrementLmsCompletion',
  'createTrainingRecord',
  'bulkAssignTraining',
  'completeTrainingRecord',
  'saveSopAssessmentConfig',
  'saveSopQuestion',
  'importSopQuestions',
  'deleteSopQuestion',
  'submitControlledAssessment',
  'unlockTrainingRetraining',
  'createHrLetter',
  'advanceHrLetterStatus',
  'createIndustryOpsRecord',
  'updateIndustryOpsStatus',
  'updateEmployeeProfile',
  'createEmployeeLedgerEntry',
]);

/**
 * Domain mutation executor: HCM / Payroll / Exit / LMS / HR Letters
 */
export function executeHcmDomainMutation(ctx: DomainMutationContext): DomainMutationOutcome | null {
  const { db, user, orgId, actionName, payload, helpers } = ctx;
  const { recordOverrideBypass, requirePriv, assertMakerChecker, assertFinancialApprovalCap } = helpers;

  switch (actionName) {
    case 'createEmployee': {
      requirePriv(user, 'hcm', 'add');
      const checklist = [
        { id: 'chk-id', label: 'KYC & Government ID Verified', completed: true, completedAt: new Date().toISOString().slice(0, 10) },
        { id: 'chk-edu', label: 'Education & Experience Certificates', completed: false },
        { id: 'chk-med', label: 'Medical Fitness & EHS Induction', completed: false },
        { id: 'chk-bank', label: 'Bank Account / PF / ESI Enrollment', completed: false },
        { id: 'chk-it', label: 'ERP Access & Role Privilege Provisioning', completed: Boolean(payload.provisionUserAccount) },
      ];
      const item: Employee = {
        ...payload,
        id: makeId('emp'),
        organisation_id: orgId,
        onboardingChecklist: checklist,
        onboardingCompleted: checklist.filter((c) => c.completed).length,
        onboardingTotal: checklist.length,
      };
      let nextUsers = db.users;
      if (payload.provisionUserAccount && payload.email) {
        const cleanEmail = String(payload.email).trim().toLowerCase();
        const exists = db.users.some((u) => u.organisation_id === orgId && u.email?.toLowerCase() === cleanEmail);
        if (!exists) {
          nextUsers = [
            {
              id: makeId('usr'),
              organisation_id: orgId,
              name: item.name,
              email: cleanEmail,
              department: item.department,
              roleTitle: item.designation,
              roleTemplate: 'STANDARD_OPERATOR',
              status: 'PENDING_ADMIN_APPROVAL',
              requestedByUserId: user.id,
              requestedByName: user.name,
              reportingManager: item.reportingManager,
              linkedEmployeeCode: item.empCode,
              privileges: user.privileges,
              createdAt: new Date().toISOString(),
            },
            ...db.users,
          ];
        }
      }
      return {
        db: {
          ...db,
          employees: [item, ...db.employees],
          users: nextUsers,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM',
            action: 'CREATE',
            recordRef: item.empCode,
            oldValue: 'None',
            newValue: `Onboarded ${item.name} (${item.department} · ${item.designation})${payload.provisionUserAccount ? ' + ERP Account Request queued' : ''}`,
          }),
        },
        message: `Employee ${item.empCode} (${item.name}) added${payload.provisionUserAccount ? ' with ERP login provisioning request.' : '.'}`,
      };
    }

    case 'advanceOnboarding': {
      requirePriv(user, 'hcm', 'edit');
      return {
        db: {
          ...db,
          employees: db.employees.map((e) =>
            e.id === payload.empId && e.organisation_id === orgId
              ? { ...e, onboardingCompleted: Math.min(e.onboardingTotal, e.onboardingCompleted + 1) }
              : e
          ),
        },
        message: 'Onboarding checklist updated.',
      };
    }

    case 'toggleOnboardingChecklistItem': {
      requirePriv(user, 'hcm', 'edit');
      return {
        db: {
          ...db,
          employees: db.employees.map((e) => {
            if (e.id !== payload.empId || e.organisation_id !== orgId) return e;
            const current = e.onboardingChecklist ?? [
              { id: 'chk-id', label: 'KYC & Government ID Verified', completed: e.onboardingCompleted >= 1 },
              { id: 'chk-edu', label: 'Education & Experience Certificates', completed: e.onboardingCompleted >= 2 },
              { id: 'chk-med', label: 'Medical Fitness & EHS Induction', completed: e.onboardingCompleted >= 3 },
              { id: 'chk-bank', label: 'Bank Account / PF / ESI Enrollment', completed: e.onboardingCompleted >= 4 },
              { id: 'chk-it', label: 'ERP Access & Role Privilege Provisioning', completed: e.onboardingCompleted >= 5 },
            ];
            const next = current.map((item) =>
              item.id === payload.itemId
                ? {
                    ...item,
                    completed: !item.completed,
                    completedAt: !item.completed ? new Date().toISOString().slice(0, 10) : undefined,
                  }
                : item
            );
            return {
              ...e,
              onboardingChecklist: next,
              onboardingCompleted: next.filter((c) => c.completed).length,
              onboardingTotal: next.length,
            };
          }),
        },
        message: 'Onboarding document checklist updated.',
      };
    }

    case 'submitAppraisal': {
      requirePriv(user, 'hcm', 'edit');
      return {
        db: {
          ...db,
          employees: db.employees.map((e) =>
            e.id === payload.empId && e.organisation_id === orgId
              ? { ...e, appraisalRating: Number(payload.rating), appraisalNote: payload.note }
              : e
          ),
        },
        message: 'Appraisal rating recorded.',
      };
    }

    case 'biometricCheckIn': {
      requirePriv(user, 'hcm', 'add');
      const emp = db.employees.find((e) => e.id === payload.empId && e.organisation_id === orgId);
      if (!emp) throw new BadRequestError('Employee not found.');
      const now = new Date();
      const inTime = String(payload.checkInTime || now.toTimeString().slice(0, 5));
      const outTime = payload.outTime ? String(payload.outTime) : undefined;
      const status = (payload.status || 'PRESENT') as AttendanceLog['status'];
      const lateMark = Boolean(payload.lateMark ?? (status === 'LATE'));
      const earlyOutMark = Boolean(payload.earlyOutMark);
      const log: AttendanceLog = {
        id: makeId('att'),
        organisation_id: orgId,
        empCode: emp.empCode,
        empName: emp.name,
        department: emp.department,
        date: String(payload.date || now.toISOString().slice(0, 10)),
        shiftName: String(payload.shiftName || emp.shiftName),
        checkInTime: inTime,
        outTime,
        lateMark,
        earlyOutMark,
        geoTag: String(payload.geoTag || 'Plant Biometric Terminal #02 (Verified)'),
        overtimeHours: Number(payload.overtimeHours || 0),
        status,
      };
      return { db: { ...db, attendanceLogs: [log, ...db.attendanceLogs] }, message: `Attendance (${status}) logged for ${emp.name}.` };
    }

    case 'createLeaveRequest': {
      requirePriv(user, 'hcm', 'add');
      const leaveNo = `LVE-${new Date().getFullYear()}-${Math.floor(110 + Math.random() * 880)}`;
      const item: LeaveRequest = {
        ...payload,
        id: makeId('lve'),
        organisation_id: orgId,
        leaveNo,
        status: 'PENDING',
        workflowStage: 'SUBMITTED',
        pendingReviewerRole: 'HR / Dept Manager',
        createdByUserId: user.id,
        createdByName: user.name,
        lastModifiedByUserId: user.id,
        lastModifiedByName: user.name,
      };
      return {
        db: {
          ...db,
          leaveRequests: [item, ...db.leaveRequests],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM',
            action: 'CREATE',
            recordRef: leaveNo,
            oldValue: 'None',
            newValue: `${item.empName} · ${item.leaveType} (${item.days}d) [SUBMITTED]`,
            createdByUserId: user.id,
            createdByName: user.name,
          }),
        },
        message: `Leave Request ${leaveNo} submitted.`,
      };
    }

    case 'decideLeaveRequest': {
      requirePriv(user, 'hcm', 'approve');
      const targetLeave = db.leaveRequests.find((l) => l.id === payload.leaveId && l.organisation_id === orgId);
      if (!targetLeave) throw new BadRequestError('Leave request not found.');
      assertMakerChecker(user, targetLeave, targetLeave.leaveNo);
      const nowIso = new Date().toISOString();
      const stage = payload.status === 'APPROVED' ? 'APPROVED' : 'REJECTED';
      return {
        db: {
          ...db,
          leaveRequests: db.leaveRequests.map((l) =>
            l.id === targetLeave.id
              ? {
                  ...l,
                  status: payload.status,
                  workflowStage: stage,
                  pendingReviewerRole: undefined,
                  approvedByUserId: user.id,
                  approvedByName: user.name,
                  approvedAt: nowIso,
                }
              : l
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM',
            action: payload.status === 'APPROVED' ? 'APPROVE' : 'REJECT',
            recordRef: targetLeave.leaveNo,
            oldValue: targetLeave.status,
            newValue: String(payload.status),
            createdByUserId: targetLeave.createdByUserId,
            createdByName: targetLeave.createdByName,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
          }),
        },
        message: `Leave request ${payload.status}.`,
      };
    }

    case 'runMonthlyPayroll': {
      requirePriv(user, 'payroll', 'approve');
      const month = String(payload.month);
      const activeEmps = db.employees.filter((e) => e.organisation_id === orgId && e.status !== 'OFFBOARDED');
      if (activeEmps.length === 0) throw new BadRequestError('No active employees to process payroll.');
      const runCode = `PAY-${month.replace('-', '')}-${Math.floor(10 + Math.random() * 89)}`;
      const workingDays = 26;
      const generatedPayslips: PayslipRecord[] = activeEmps.map((emp) => {
        const presentLogs = db.attendanceLogs.filter(
          (a) => a.organisation_id === orgId && a.empCode === emp.empCode && a.date.startsWith(month)
        );
        const otHours = presentLogs.reduce((s, a) => s + a.overtimeHours, 0);
        const paidLeaves = db.leaveRequests
          .filter(
            (l) =>
              l.organisation_id === orgId &&
              l.empCode === emp.empCode &&
              l.status === 'APPROVED' &&
              l.leaveType !== 'UNPAID' &&
              l.fromDate.startsWith(month)
          )
          .reduce((s, l) => s + l.days, 0);
        const presentDays = Math.max(presentLogs.length, workingDays - 2);
        const payableDays = Math.min(workingDays, presentDays + paidLeaves);
        const monthlyGross = sum4([emp.basicSalary, emp.hra, emp.allowances]);
        const proratedGross = round2((mul4(monthlyGross, payableDays)) / workingDays);
        const hourlyRate = monthlyGross / (workingDays * 8);
        const overtimePay = round2(mul4(mul4(otHours, hourlyRate), 1.5));
        const pfDeduction = round2(mul4(emp.basicSalary, emp.pfDeductionPct) / 100);
        const esiDeduction = round2(mul4(proratedGross, emp.esiDeductionPct) / 100);
        const ptDeduction = 200;
        const lwfDeduction = 25;
        const taxDeduction = round2(emp.taxDeduction);
        const totalEmpDed = sum4([pfDeduction, esiDeduction, ptDeduction, lwfDeduction, taxDeduction]);
        const netPayable = Math.max(0, round2(sum4([proratedGross, overtimePay]) - totalEmpDed));
        return {
          id: makeId('pslp'),
          organisation_id: orgId,
          payslipNo: `SLP-${month.replace('-', '')}-${emp.empCode.replace(/[^0-9]/g, '')}`,
          payrollRunId: runCode,
          month,
          empCode: emp.empCode,
          empName: emp.name,
          department: emp.department,
          workingDays,
          presentDays,
          paidLeaveDays: paidLeaves,
          overtimeHours: otHours,
          grossEarnings: proratedGross,
          overtimePay,
          pfDeduction,
          esiDeduction,
          ptDeduction,
          lwfDeduction,
          taxDeduction,
          netPayable,
          generatedAt: new Date().toISOString(),
        };
      });
      const totalGross = round2(sum4(generatedPayslips.map((p) => sum4([p.grossEarnings, p.overtimePay]))));
      const totalDeductions = round2(
        sum4(
          generatedPayslips.map((p) =>
            sum4([p.pfDeduction, p.esiDeduction, p.ptDeduction ?? 0, p.lwfDeduction ?? 0, p.taxDeduction])
          )
        )
      );
      const totalNetPayable = round2(sum4(generatedPayslips.map((p) => p.netPayable)));
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(7000 + Math.random() * 2900)}`;
      const payrollRun: PayrollRunRecord = {
        id: makeId('prun'),
        organisation_id: orgId,
        runCode,
        month,
        employeeCount: activeEmps.length,
        totalGross,
        totalDeductions,
        totalNetPayable,
        fiJournalEntryNo: jvNo,
        runBy: user.name,
        runAt: new Date().toISOString(),
      };
      const glPayroll: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: new Date().toISOString().slice(0, 10),
        accountCode: '530100',
        accountName: `Employee Payroll Expense (${month})`,
        costCenterCode: 'CC-HR-01',
        debit: totalGross,
        credit: 0,
        narration: `${runCode} · ${activeEmps.length} employees (Net ₹${totalNetPayable.toLocaleString('en-IN')})`,
        sourceModule: 'PAYROLL',
      };
      return {
        db: {
          ...db,
          payrollRuns: [payrollRun, ...db.payrollRuns],
          payslips: [...generatedPayslips, ...db.payslips],
          glEntries: [glPayroll, ...db.glEntries],
          costCenters: db.costCenters.map((c) =>
            c.code === 'CC-HR-01' && c.organisation_id === orgId ? { ...c, actualSpend: c.actualSpend + totalGross } : c
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP Payroll -> FI',
            action: 'PAYROLL_RUN',
            recordRef: runCode,
            oldValue: `${activeEmps.length} Time Office records`,
            newValue: `Net ₹${totalNetPayable.toLocaleString('en-IN')} posted to FI Journal ${jvNo}`,
          }),
        },
        message: `Payroll ${runCode} executed! Journal ${jvNo} auto-posted into SAP FI.`,
        result: payrollRun,
      };
    }

    case 'initiateEmployeeExit': {
      requirePriv(user, 'hcm', 'add');
      const emp = db.employees.find((e) => e.id === payload.empId && e.organisation_id === orgId);
      if (!emp) throw new BadRequestError('Employee not found.');
      const existing = db.exitClearances.find((x) => x.empId === emp.id && x.organisation_id === orgId);
      if (existing) throw new BadRequestError(`Exit clearance ${existing.exitNo} already initiated for ${emp.name}.`);
      const exitNo = `EXIT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const newCase: ExitClearanceCase = {
        id: makeId('exit'),
        organisation_id: orgId,
        exitNo,
        empId: emp.id,
        empCode: emp.empCode,
        empName: emp.name,
        department: emp.department,
        designation: emp.designation,
        exitType: payload.exitType,
        resignationDate: payload.resignationDate || new Date().toISOString().slice(0, 10),
        noticePeriodDays: Math.max(0, Number(payload.noticePeriodDays ?? 30)),
        initiatedDate: new Date().toISOString().slice(0, 10),
        lastWorkingDay: payload.lastWorkingDay,
        reason: payload.reason,
        status: 'IN_CLEARANCE',
        clearances: [
          { departmentKey: 'WAREHOUSE', departmentLabel: 'Warehouse & Stores (WM)', status: 'PENDING', recoveryAmount: 0 },
          { departmentKey: 'IT_ADMIN', departmentLabel: 'IT & Admin', status: 'PENDING', recoveryAmount: 0 },
          { departmentKey: 'SECURITY_GATE', departmentLabel: 'Security & Gate', status: 'PENDING', recoveryAmount: 0 },
          { departmentKey: 'TIME_OFFICE', departmentLabel: 'Time Office (HCM)', status: 'PENDING', recoveryAmount: 0 },
          { departmentKey: 'FINANCE', departmentLabel: 'Finance & Accounts (FI)', status: 'PENDING', recoveryAmount: 0 },
          { departmentKey: 'QA', departmentLabel: 'Quality Assurance (QA)', status: 'PENDING', recoveryAmount: 0 },
          { departmentKey: 'HR', departmentLabel: 'Human Resources (HR)', status: 'PENDING', recoveryAmount: 0 },
        ],
      };
      return {
        db: {
          ...db,
          employees: db.employees.map((e) => (e.id === emp.id ? { ...e, status: 'ON_NOTICE' } : e)),
          exitClearances: [newCase, ...db.exitClearances],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM Exit',
            action: 'CREATE',
            recordRef: exitNo,
            oldValue: `${emp.empCode} ACTIVE`,
            newValue: `Exit initiated (${payload.exitType}) · 7 Dept No-Dues (incl. QA & HR) created`,
          }),
        },
        message: `Exit workflow ${exitNo} initiated for ${emp.name} with 7-department No-Dues checklist.`,
      };
    }

    case 'clearDepartmentNoDues': {
      requirePriv(user, 'hcm', 'edit');
      const exitCase = db.exitClearances.find((x) => x.id === payload.exitId && x.organisation_id === orgId);
      if (!exitCase) throw new BadRequestError('Exit clearance case not found.');
      if (exitCase.status === 'SETTLED') throw new BadRequestError('F&F already settled.');
      const deptKey = payload.departmentKey as ExitDepartmentKey;
      const updatedClearances = exitCase.clearances.map((c) =>
        c.departmentKey === deptKey
          ? {
              ...c,
              status: 'CLEARED' as const,
              recoveryAmount: Math.max(0, Number(payload.recoveryAmount || 0)),
              clearedBy: user.name,
              clearedAt: new Date().toISOString().slice(0, 10),
              remarks: payload.remarks || 'No dues verified',
            }
          : c
      );
      const allCleared = updatedClearances.every((c) => c.status === 'CLEARED');
      return {
        db: {
          ...db,
          exitClearances: db.exitClearances.map((x) =>
            x.id === exitCase.id
              ? { ...x, clearances: updatedClearances, status: allCleared ? 'READY_FOR_FNF' : 'IN_CLEARANCE' }
              : x
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM Exit',
            action: 'APPROVE',
            recordRef: exitCase.exitNo,
            oldValue: `${deptKey} PENDING`,
            newValue: `${deptKey} CLEARED (Recovery ₹${Number(payload.recoveryAmount || 0)})`,
          }),
        },
        message: allCleared
          ? `All departments cleared for ${exitCase.exitNo}! Ready for Full & Final (F&F) Settlement.`
          : `Department ${deptKey} No-Dues cleared for ${exitCase.exitNo}.`,
      };
    }

    case 'generateFnfSettlement': {
      requirePriv(user, 'hcm', 'approve');
      const exitCase = db.exitClearances.find((x) => x.id === payload.exitId && x.organisation_id === orgId);
      const emp = exitCase ? db.employees.find((e) => e.id === exitCase.empId && e.organisation_id === orgId) : null;
      if (!exitCase || !emp) throw new BadRequestError('Exit case or Employee not found.');
      if (!exitCase.clearances.every((c) => c.status === 'CLEARED')) {
        throw new BadRequestError('All department No-Dues clearances must be CLEARED before generating F&F Settlement.');
      }

      const payableDays = Math.max(1, Math.min(31, Number(payload.payableDays || 22)));
      const leaveEncashmentDays = Math.max(0, Number(payload.leaveEncashmentDays || 6));
      const basicSalary = Number(emp.basicSalary || 0);
      const hra = Number(emp.hra || 0);
      const allowances = Number(emp.allowances || 0);
      const pfPct = Number(emp.pfDeductionPct || 0);
      const taxDed = Number(emp.taxDeduction || 0);
      const monthlyGross = basicSalary + hra + allowances;
      const salaryPayable = Math.round((monthlyGross * payableDays) / 26);
      const leaveEncashmentAmount = Math.round((basicSalary / 26) * leaveEncashmentDays);
      const statutoryDeductions = Math.round((basicSalary * pfPct) / 100) + taxDed;
      const recoveryDeductions = exitCase.clearances.reduce((s, c) => s + Number(c.recoveryAmount || 0), 0);
      const netFnfPayable = Math.max(
        0,
        salaryPayable + leaveEncashmentAmount - statutoryDeductions - recoveryDeductions
      );
      const settlementNo = `FNF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(8100 + Math.random() * 1800)}`;

      const postingDate = new Date().toISOString().slice(0, 10);
      const glFnfDebit: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate,
        accountCode: '530450',
        accountName: `Full & Final Exit Settlement Expense (${emp.empCode})`,
        costCenterCode: 'CC-HR-01',
        debit: netFnfPayable,
        credit: 0,
        narration: `${settlementNo} for ${emp.name} (${exitCase.exitNo})`,
        sourceModule: 'PAYROLL',
      };
      const glFnfCredit: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate,
        accountCode: '210550',
        accountName: `Full & Final Settlement Payable (${emp.empCode})`,
        costCenterCode: 'CC-HR-01',
        debit: 0,
        credit: netFnfPayable,
        narration: `Payable liability for ${settlementNo} (${exitCase.exitNo})`,
        sourceModule: 'PAYROLL',
      };

      const pendingTrainings = (db.trainingRecords ?? []).filter(
        (t) => t.organisation_id === orgId && (t.employeeId === emp.id || t.empCode === emp.empCode) && t.result === 'PENDING'
      ).length;

      // Automatic login deactivation upon final exit approval (preserving historical records)
      let deactivatedCount = 0;
      const nextUsers = db.users.map((u) => {
        if (
          u.organisation_id === orgId &&
          !u.isSuperDeveloper &&
          !u.isSuperAdmin &&
          ((u.linkedEmployeeCode && u.linkedEmployeeCode === emp.empCode) ||
            (emp.email && u.email?.toLowerCase() === emp.email.toLowerCase()))
        ) {
          deactivatedCount += 1;
          return { ...u, status: 'SUSPENDED' as const };
        }
        return u;
      });

      return {
        db: {
          ...db,
          users: nextUsers,
          employees: db.employees.map((e) => (e.id === emp.id ? { ...e, status: 'OFFBOARDED' } : e)),
          exitClearances: db.exitClearances.map((x) =>
            x.id === exitCase.id
              ? {
                  ...x,
                  status: 'SETTLED',
                  fnfSettlement: {
                    settlementNo,
                    payableDays,
                    salaryPayable,
                    leaveEncashmentDays,
                    leaveEncashmentAmount,
                    statutoryDeductions,
                    recoveryDeductions,
                    netFnfPayable,
                    fiJournalEntryNo: jvNo,
                    settledBy: user.name,
                    settledAt: new Date().toISOString(),
                  },
                }
              : x
          ),
          glEntries: [glFnfDebit, glFnfCredit, ...db.glEntries],
          costCenters: db.costCenters.map((c) =>
            c.code === 'CC-HR-01' && c.organisation_id === orgId
              ? { ...c, actualSpend: c.actualSpend + netFnfPayable }
              : c
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM Exit -> FI',
            action: 'EXIT_SETTLEMENT',
            recordRef: settlementNo,
            oldValue: `${exitCase.exitNo} READY_FOR_FNF (${emp.empCode} ON_NOTICE)`,
            newValue: `OFFBOARDED · Balanced ${jvNo} (DR=CR=₹${netFnfPayable.toLocaleString('en-IN')}) · Accounts suspended: ${deactivatedCount} · Pending trainings reviewed: ${pendingTrainings}`,
          }),
        },
        message: `F&F Settlement ${settlementNo} generated (Net ₹${netFnfPayable.toLocaleString('en-IN')}) & posted to SAP FI (${jvNo}).${deactivatedCount > 0 ? ' Linked ERP login deactivated.' : ''}`,
      };
    }

    case 'createJobRequisition': {
      requirePriv(user, 'hcm', 'add');
      const reqCode = `REQ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: JobRequisition = {
        ...payload,
        id: makeId('job'),
        organisation_id: orgId,
        reqCode,
        openings: Math.max(1, Number(payload.openings || 1)),
        hiredCount: 0,
        status: 'OPEN',
      };
      return {
        db: {
          ...db,
          jobRequisitions: [item, ...(db.jobRequisitions ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM Talent',
            action: 'CREATE',
            recordRef: reqCode,
            oldValue: 'None',
            newValue: `${item.title} (${item.openings} openings)`,
          }),
        },
        message: `Job Requisition ${reqCode} published.`,
      };
    }

    case 'createLmsCourse': {
      requirePriv(user, 'hcm', 'add');
      const item: LmsCourse = {
        ...payload,
        id: makeId('lms'),
        organisation_id: orgId,
        assignedEmployees: Math.max(1, Number(payload.assignedEmployees || 1)),
        completedEmployees: Math.max(0, Number(payload.completedEmployees || 0)),
      };
      return {
        db: {
          ...db,
          lmsCourses: [item, ...(db.lmsCourses ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM LMS',
            action: 'CREATE',
            recordRef: item.courseCode,
            oldValue: 'None',
            newValue: `${item.title} (${item.category})`,
          }),
        },
        message: `LMS Training Course ${item.courseCode} assigned.`,
      };
    }

    case 'incrementLmsCompletion': {
      requirePriv(user, 'hcm', 'edit');
      const target = (db.lmsCourses ?? []).find((c) => c.id === payload.courseId && c.organisation_id === orgId);
      if (!target) throw new BadRequestError('LMS course not found.');
      const nextCompleted = Math.min(target.assignedEmployees, target.completedEmployees + 1);
      return {
        db: {
          ...db,
          lmsCourses: (db.lmsCourses ?? []).map((c) =>
            c.id === target.id ? { ...c, completedEmployees: nextCompleted } : c
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM LMS',
            action: 'UPDATE',
            recordRef: target.courseCode,
            oldValue: `${target.completedEmployees}/${target.assignedEmployees}`,
            newValue: `${nextCompleted}/${target.assignedEmployees} Completed`,
          }),
        },
        message: `Recorded training completion for ${target.courseCode} (${nextCompleted}/${target.assignedEmployees}).`,
      };
    }

    case 'createTrainingRecord': {
      requirePriv(user, 'training', 'add');
      const requestedEmpId = String(payload.employeeId || '').trim();
      const requestedEmpCode = String(payload.empCode || '').trim();
      if (!requestedEmpId && !requestedEmpCode) {
        throw new BadRequestError('Select Employee – Mandatory. Blank employee training assignments are not permitted.');
      }

      const emp = db.employees.find(
        (e) =>
          e.organisation_id === orgId &&
          ((requestedEmpId && e.id === requestedEmpId) ||
            (requestedEmpCode && e.empCode.toUpperCase() === requestedEmpCode.toUpperCase()))
      );
      if (!emp) {
        throw new BadRequestError(
          `Employee "${requestedEmpCode || requestedEmpId}" was not found in the authenticated organisation HR Master.`
        );
      }
      if (emp.status !== 'ACTIVE') {
        throw new BadRequestError(
          `Employee ${emp.empCode} (${emp.name}) is ${emp.status} and is not eligible for new training assignments.`
        );
      }
      const requestedPlant = String(payload.plantCode || '').trim();
      if (requestedPlant && emp.plantCode && emp.plantCode.toUpperCase() !== requestedPlant.toUpperCase()) {
        throw new BadRequestError(
          `Employee ${emp.empCode} belongs to plant "${emp.plantCode}" and cannot be assigned under plant "${requestedPlant}".`
        );
      }

      const category = (String(payload.category || 'GMP').trim().toUpperCase()) as EmployeeTrainingRecord['category'];
      const trainingType = (String(payload.trainingType || 'INDUCTION').trim().toUpperCase()) as EmployeeTrainingRecord['trainingType'];
      const allowedCategories = new Set(['SOP', 'GMP', 'SAFETY', 'ROLE_SPECIFIC']);
      if (!allowedCategories.has(category)) {
        throw new BadRequestError(`Invalid training category: ${category}`);
      }

      let linkedSop: SopDocument | undefined;
      let resolvedTopic = String(payload.topicTitle || '').trim();
      let resolvedSopRef: string | undefined;
      let resolvedSopVersion: string | undefined;
      let resolvedSopDocId: string | undefined;
      let resolvedSopChecksum: string | undefined;

      if (category === 'SOP') {
        const reqSopId = String(payload.sopId || '').trim();
        const reqSopRef = String(payload.sopRef || '').trim();
        if (!reqSopId && !reqSopRef) {
          throw new BadRequestError('SOP selection is mandatory when Training Category is SOP.');
        }
        linkedSop = db.sops.find(
          (s) =>
            s.organisation_id === orgId &&
            ((reqSopId && s.id === reqSopId) ||
              (reqSopRef && s.sopNumber.toUpperCase() === reqSopRef.toUpperCase() && s.status === 'EFFECTIVE'))
        );
        if (!linkedSop) {
          throw new BadRequestError(`Referenced SOP "${reqSopRef || reqSopId}" was not found or is not EFFECTIVE in EDMS.`);
        }
        if (linkedSop.status !== 'EFFECTIVE') {
          throw new BadRequestError(
            `SOP ${linkedSop.sopNumber} v${linkedSop.version} is ${linkedSop.status}. Only EFFECTIVE SOPs can be assigned for training.`
          );
        }
        const hasDoc = Boolean(
          linkedSop.sopDocxId &&
            (db.documents ?? []).some(
              (d) => d.id === linkedSop!.sopDocxId && d.organisation_id === orgId && d.status === 'ACTIVE'
            )
        );
        const ac = linkedSop.authoredContent;
        const hasAuthored = Boolean(ac?.purpose?.trim() && ac?.scope?.trim() && ac?.procedure?.trim());
        if (!hasDoc && !hasAuthored) {
          throw new BadRequestError(
            `SOP ${linkedSop.sopNumber} v${linkedSop.version} has no retrievable document or authored procedure content and cannot be assigned.`
          );
        }
        resolvedTopic = linkedSop.title;
        resolvedSopRef = linkedSop.sopNumber;
        resolvedSopVersion = linkedSop.version;
        resolvedSopDocId = linkedSop.sopDocxId;
        resolvedSopChecksum = linkedSop.sopDocumentChecksum;
      } else {
        if (!resolvedTopic && !String(payload.courseCode || '').trim()) {
          throw new BadRequestError('Topic Title or Course Code is mandatory for non-SOP training.');
        }
        if (payload.sopRef && String(payload.sopRef).trim()) {
          throw new BadRequestError('For non-SOP training, do not attach an ad-hoc SOP reference. Use Category = SOP or a Training Course Code.');
        }
      }

      // Prevent duplicate assignment for same employee + same SOP revision (or same topic)
      const duplicateAssignment = (db.trainingRecords ?? []).find((t) => {
        if (t.organisation_id !== orgId) return false;
        const sameEmp = t.employeeId === emp.id || t.empCode.toUpperCase() === emp.empCode.toUpperCase();
        if (!sameEmp) return false;
        if (linkedSop) {
          return (
            (t.sopId === linkedSop.id ||
              (t.sopRef?.toUpperCase() === linkedSop.sopNumber.toUpperCase() && t.sopVersion === linkedSop.version)) &&
            t.result !== 'FAIL'
          );
        }
        return t.category === category && t.topicTitle.toLowerCase() === resolvedTopic.toLowerCase() && t.result === 'PENDING';
      });
      if (duplicateAssignment) {
        throw new ConflictError(
          `Employee ${emp.empCode} is already assigned ${linkedSop ? `${linkedSop.sopNumber} v${linkedSop.version}` : `"${resolvedTopic}"`} (${duplicateAssignment.trainingNo}).`
        );
      }

      // Authoritative trainer verification
      const trainerName = String(payload.trainerName || '').trim();
      const trainerEmpId = String(payload.trainerEmployeeId || '').trim();
      let resolvedTrainerName = trainerName;
      if (trainerEmpId) {
        const trainerEmp = db.employees.find((e) => e.id === trainerEmpId && e.organisation_id === orgId && e.status === 'ACTIVE');
        if (!trainerEmp) throw new BadRequestError('Selected trainer must be an ACTIVE employee in the same organisation.');
        resolvedTrainerName = `${trainerEmp.name} (${trainerEmp.empCode})`;
      }
      if (!resolvedTrainerName) {
        throw new BadRequestError('Authorized trainer selection or name is mandatory.');
      }

      const trainingNo = `TRN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const item: EmployeeTrainingRecord = {
        id: makeId('trn'),
        organisation_id: orgId,
        trainingNo,
        employeeId: emp.id,
        empCode: emp.empCode,
        empName: emp.name,
        department: emp.department,
        designation: emp.designation,
        plantCode: emp.plantCode,
        category,
        trainingType,
        topicTitle: resolvedTopic,
        courseCode: payload.courseCode ? String(payload.courseCode).trim() : undefined,
        sopId: linkedSop?.id,
        sopRef: resolvedSopRef,
        sopVersion: resolvedSopVersion,
        sopDocumentId: resolvedSopDocId,
        sopChecksum: resolvedSopChecksum,
        trainerName: resolvedTrainerName,
        scheduledDate: String(payload.scheduledDate || new Date().toISOString().slice(0, 10)),
        dueDate: String(payload.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)),
        passScorePct: linkedSop?.passingScorePercent ?? Math.max(50, Math.min(100, Number(payload.passScorePct ?? 80))),
        minReadMinutes: Math.max(1, Math.min(120, Number(payload.minReadMinutes ?? 5))),
        minReadingSeconds: linkedSop?.minReadingSeconds ?? Math.max(60, Math.min(7200, Number(payload.minReadMinutes ?? 5) * 60)),
        result: 'PENDING',
        mandatory: Boolean(payload.mandatory ?? true),
        remarks: payload.remarks ? String(payload.remarks).trim() : undefined,
      };
      return {
        db: {
          ...db,
          trainingRecords: [item, ...(db.trainingRecords ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training (GMP)',
            action: 'CREATE',
            recordRef: trainingNo,
            oldValue: 'None',
            newValue: `${emp.empCode} (${emp.name}, ${emp.department}) · ${category}${resolvedSopRef ? ` ${resolvedSopRef} v${resolvedSopVersion}` : ''} · Trainer: ${resolvedTrainerName}`,
          }),
        },
        message: `Training assignment ${trainingNo} created for ${emp.name} (${emp.empCode}).`,
        result: item,
      };
    }

    case 'bulkAssignTraining': {
      requirePriv(user, 'training', 'add');
      const empIds: string[] = Array.isArray(payload.employeeIds) ? payload.employeeIds.map(String) : [];
      if (empIds.length === 0) throw new BadRequestError('Select at least one employee for bulk training assignment.');
      const category = String(payload.category || 'GMP').trim().toUpperCase() as EmployeeTrainingRecord['category'];
      const trainingType = String(payload.trainingType || 'INDUCTION').trim().toUpperCase() as EmployeeTrainingRecord['trainingType'];
      const trainerName = String(payload.trainerName || user.name).trim();
      const linkedSop =
        category === 'SOP'
          ? db.sops.find((s) => s.id === payload.sopId && s.organisation_id === orgId && s.status === 'EFFECTIVE')
          : undefined;
      if (category === 'SOP' && !linkedSop) {
        throw new BadRequestError('An EFFECTIVE SOP must be selected for bulk SOP training assignment.');
      }
      if (category === 'SOP' && linkedSop) {
        const hasDoc = Boolean(
          linkedSop.sopDocxId &&
            (db.documents ?? []).some((d) => d.id === linkedSop.sopDocxId && d.organisation_id === orgId && d.status === 'ACTIVE')
        );
        const ac = linkedSop.authoredContent;
        const hasAuthored = Boolean(ac?.purpose?.trim() && ac?.scope?.trim() && ac?.procedure?.trim());
        if (!hasDoc && !hasAuthored) {
          throw new BadRequestError(`SOP ${linkedSop.sopNumber} v${linkedSop.version} has no retrievable document or authored content.`);
        }
      }
      const topicTitle = linkedSop ? linkedSop.title : String(payload.topicTitle || '').trim();
      if (!topicTitle) throw new BadRequestError('Topic Title is required.');

      const assigned: EmployeeTrainingRecord[] = [];
      const rejected: Array<{ employeeId: string; reason: string }> = [];
      let workingRecords = [...(db.trainingRecords ?? [])];
      for (const empId of empIds) {
        const emp = db.employees.find((e) => e.id === empId && e.organisation_id === orgId);
        if (!emp) {
          rejected.push({ employeeId: empId, reason: 'Not found in organisation HR Master' });
          continue;
        }
        if (emp.status !== 'ACTIVE') {
          rejected.push({ employeeId: emp.empCode, reason: `Ineligible status: ${emp.status}` });
          continue;
        }
        const dup = workingRecords.some(
          (t) =>
            t.organisation_id === orgId &&
            (t.employeeId === emp.id || t.empCode === emp.empCode) &&
            (linkedSop ? t.sopId === linkedSop.id || (t.sopRef === linkedSop.sopNumber && t.sopVersion === linkedSop.version) : t.topicTitle === topicTitle && t.result === 'PENDING')
        );
        if (dup) {
          rejected.push({ employeeId: emp.empCode, reason: 'Already assigned this revision/topic' });
          continue;
        }
        const trn: EmployeeTrainingRecord = {
          id: makeId('trn'),
          organisation_id: orgId,
          trainingNo: `TRN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
          employeeId: emp.id,
          empCode: emp.empCode,
          empName: emp.name,
          department: emp.department,
          designation: emp.designation,
          plantCode: emp.plantCode,
          category,
          trainingType,
          topicTitle,
          sopId: linkedSop?.id,
          sopRef: linkedSop?.sopNumber,
          sopVersion: linkedSop?.version,
          sopDocumentId: linkedSop?.sopDocxId,
          sopChecksum: linkedSop?.sopDocumentChecksum,
          trainerName,
          scheduledDate: String(payload.scheduledDate || new Date().toISOString().slice(0, 10)),
          dueDate: String(payload.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)),
          passScorePct: linkedSop?.passingScorePercent ?? Number(payload.passScorePct ?? 80),
          minReadMinutes: 5,
          minReadingSeconds: linkedSop?.minReadingSeconds ?? 300,
          result: 'PENDING',
          mandatory: Boolean(payload.mandatory ?? true),
        };
        assigned.push(trn);
        workingRecords = [trn, ...workingRecords];
      }
      if (assigned.length === 0) {
        throw new BadRequestError(`No eligible employees could be assigned. Reasons: ${rejected.map((r) => `${r.employeeId}: ${r.reason}`).join('; ')}`);
      }
      return {
        db: {
          ...db,
          trainingRecords: workingRecords,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training (GMP Bulk)',
            action: 'CREATE',
            recordRef: linkedSop ? `${linkedSop.sopNumber} v${linkedSop.version}` : topicTitle,
            oldValue: 'None',
            newValue: `Bulk assigned: ${assigned.length}, Excluded: ${rejected.length}`,
          }),
        },
        message: `Assigned ${assigned.length} eligible employee(s); excluded ${rejected.length} ineligible/duplicate employee(s).`,
        result: { assignedCount: assigned.length, rejected },
      };
    }

    case 'completeTrainingRecord': {
      requirePriv(user, 'training', 'edit');
      const target = (db.trainingRecords ?? []).find((t) => t.id === payload.trainingId && t.organisation_id === orgId);
      if (!target) throw new BadRequestError('Training record not found.');
      const score = Math.max(0, Math.min(100, Number(payload.assessmentScore ?? 0)));
      const passCut = target.passScorePct ?? 80;
      const result: EmployeeTrainingRecord['result'] = score >= passCut ? 'PASS' : 'FAIL';
      const nowIso = new Date().toISOString();
      const readCompleted = Boolean(payload.sopScrolledCompleted ?? target.sopScrolledCompleted);
      const ackedAt = payload.sopAcknowledgedAt || target.sopAcknowledgedAt;
      const hasTrainerVerifyOverride = Boolean(payload.trainerVerified) && (isSuperAdminOrRoot(user) || checkUserPrivilege(user, 'training', 'approve') || checkUserPrivilege(user, 'qm', 'approve'));

      if (result === 'PASS' && target.category === 'SOP' && !readCompleted && !ackedAt && !hasTrainerVerifyOverride) {
        throw new BadRequestError(
          'Employee cannot be qualified for SOP training without completing controlled document reading & acknowledgement (or authorized trainer verification).'
        );
      }

      const completionDate = String(payload.completionDate || nowIso.slice(0, 10));
      const retrainingDueDate =
        result === 'PASS'
          ? String(
              payload.retrainingDueDate ||
                new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
            )
          : target.retrainingDueDate;
      return {
        db: {
          ...db,
          trainingRecords: (db.trainingRecords ?? []).map((t) =>
            t.id === target.id
              ? {
                  ...t,
                  assessmentScore: score,
                  quizScorePct: Number.isFinite(Number(payload.quizScorePct)) ? Number(payload.quizScorePct) : score,
                  completionDate,
                  result,
                  certificateDocRef: result === 'PASS' ? payload.certificateDocRef || t.certificateDocRef || `CERT-${target.trainingNo}` : t.certificateDocRef,
                  loggedReadSeconds: Number.isFinite(Number(payload.loggedReadSeconds))
                    ? Number(payload.loggedReadSeconds)
                    : t.loggedReadSeconds,
                  sopScrolledCompleted: readCompleted,
                  sopAcknowledgedAt: ackedAt || (readCompleted ? nowIso : undefined),
                  digitalSignatureBy: payload.digitalSignatureBy ? String(payload.digitalSignatureBy) : user.name,
                  qualifiedAt: result === 'PASS' ? nowIso : undefined,
                  qualifiedByTrainerId: result === 'PASS' ? user.id : undefined,
                  qualifiedByTrainerName: result === 'PASS' ? user.name : undefined,
                  retrainingDueDate,
                  remarks: payload.remarks ?? t.remarks,
                }
              : t
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training (GMP)',
            action: 'UPDATE',
            recordRef: target.trainingNo,
            oldValue: target.result,
            newValue: `${result} (Score: ${score}% vs Pass ${passCut}% · Read: ${Math.round(Number(payload.loggedReadSeconds ?? target.loggedReadSeconds ?? 0) / 60)}m · Sign: ${payload.digitalSignatureBy || user.name})`,
          }),
        },
        message: `Training ${target.trainingNo} evaluated: ${result} (${score}%).`,
      };
    }

    case 'saveSopAssessmentConfig': {
      const canManage =
        isSuperSuperAdmin(user) ||
        user.isSuperAdmin ||
        checkUserPrivilege(user, 'qm', 'edit') ||
        checkUserPrivilege(user, 'training', 'edit') ||
        checkUserPrivilege(user, 'hcm', 'edit');
      if (!canManage) {
        throw new ForbiddenError('Only authorized QA, HR, Training, or Admin roles can configure SOP reading/assessment rules.');
      }
      const sop = db.sops.find((s) => s.id === payload.sopId && s.organisation_id === orgId);
      if (!sop) throw new BadRequestError('SOP document not found.');

      const minReadingSeconds = Math.max(10, Math.min(7200, Math.round(Number(payload.minReadingSeconds ?? sop.minReadingSeconds ?? 300))));
      const passingScorePercent = Math.max(1, Math.min(100, Number(Number(payload.passingScorePercent ?? sop.passingScorePercent ?? 80).toFixed(2))));
      const assessmentTimeLimitSeconds = Math.max(60, Math.min(7200, Math.round(Number(payload.assessmentTimeLimitSeconds ?? sop.assessmentTimeLimitSeconds ?? 600))));
      const maxAllowedAttempts = Math.max(1, Math.min(10, Math.round(Number(payload.maxAllowedAttempts ?? sop.maxAllowedAttempts ?? 3))));

      const updatedSop = {
        ...sop,
        minReadingSeconds,
        passingScorePercent,
        assessmentTimeLimitSeconds,
        maxAllowedAttempts,
      };
      return {
        db: {
          ...db,
          sops: db.sops.map((s) => (s.id === sop.id ? updatedSop : s)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training / SOP Setup',
            action: 'UPDATE',
            recordRef: sop.sopNumber,
            oldValue: `Read ${sop.minReadingSeconds ?? 300}s · Pass ${sop.passingScorePercent ?? 80}%`,
            newValue: `Read ${minReadingSeconds}s · Pass ${passingScorePercent}% · TimeLimit ${assessmentTimeLimitSeconds}s · MaxAttempts ${maxAllowedAttempts}`,
          }),
        },
        message: `Assessment rules updated for ${sop.sopNumber}.`,
        result: updatedSop,
      };
    }

    case 'saveSopQuestion': {
      const canManage =
        isSuperSuperAdmin(user) ||
        user.isSuperAdmin ||
        checkUserPrivilege(user, 'qm', 'edit') ||
        checkUserPrivilege(user, 'training', 'edit') ||
        checkUserPrivilege(user, 'hcm', 'edit');
      if (!canManage) {
        throw new ForbiddenError('Only authorized QA, HR, Training, or Admin roles can manage SOP assessment questions.');
      }
      const sop = db.sops.find((s) => s.id === payload.sopId && s.organisation_id === orgId);
      if (!sop) throw new BadRequestError('SOP document not found.');

      const questionText = String(payload.questionText || '').trim();
      const questionType = (['MCQ', 'TRUE_FALSE', 'SCENARIO'].includes(String(payload.questionType))
        ? payload.questionType
        : 'MCQ') as SopQuestionType;
      const options =
        questionType === 'TRUE_FALSE'
          ? ['True', 'False']
          : Array.isArray(payload.options)
            ? payload.options.map((o: unknown) => String(o || '').trim()).filter(Boolean)
            : [];
      if (!questionText || options.length < 2) {
        throw new BadRequestError('Question text and at least 2 answer options are required.');
      }
      const correctOptionIndex = Number(payload.correctOptionIndex);
      if (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex >= options.length) {
        throw new BadRequestError('Select a valid correct answer option.');
      }

      const list = db.sopQuestions ?? [];
      const existing = payload.id
        ? list.find((q) => q.id === payload.id && q.organisation_id === orgId)
        : undefined;

      const saved: SopQuestionItem = {
        id: existing?.id ?? makeId('sopq'),
        organisation_id: orgId,
        sopId: sop.id,
        sopNumber: sop.sopNumber,
        annexureId: payload.annexureId ? String(payload.annexureId) : undefined,
        clauseRef: String(payload.clauseRef || sop.sopNumber).trim(),
        questionType,
        questionText,
        options,
        correctOptionIndex,
        createdBy: user.name,
        createdAt: new Date().toISOString(),
      };

      const nextList = existing
        ? list.map((q) => (q.id === existing.id ? saved : q))
        : [saved, ...list];

      return {
        db: {
          ...db,
          sopQuestions: nextList,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training / Q&A Bank',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: `${sop.sopNumber} (${saved.clauseRef})`,
            oldValue: existing ? existing.questionText.slice(0, 80) : 'None',
            newValue: `[${saved.questionType}] ${saved.questionText.slice(0, 80)}`,
          }),
        },
        message: `Saved ${saved.questionType} question for ${sop.sopNumber}.`,
        result: saved,
      };
    }

    case 'importSopQuestions': {
      const canManage =
        isSuperSuperAdmin(user) ||
        user.isSuperAdmin ||
        checkUserPrivilege(user, 'qm', 'edit') ||
        checkUserPrivilege(user, 'training', 'edit') ||
        checkUserPrivilege(user, 'hcm', 'edit');
      if (!canManage) {
        throw new ForbiddenError('Only authorized QA, HR, Training, or Admin roles can import SOP assessment questions.');
      }
      const sop = db.sops.find((s) => s.id === payload.sopId && s.organisation_id === orgId);
      if (!sop) throw new BadRequestError('SOP document not found.');
      const incoming = Array.isArray(payload.questions) ? payload.questions : [];
      if (incoming.length === 0) throw new BadRequestError('No valid questions found in import payload.');

      const nowIso = new Date().toISOString();
      const created: SopQuestionItem[] = [];
      for (const raw of incoming) {
        const qText = String(raw?.questionText || '').trim();
        const qType = (['MCQ', 'TRUE_FALSE', 'SCENARIO'].includes(String(raw?.questionType).toUpperCase())
          ? String(raw.questionType).toUpperCase()
          : 'MCQ') as SopQuestionType;
        const opts =
          qType === 'TRUE_FALSE'
            ? ['True', 'False']
            : Array.isArray(raw?.options)
              ? raw.options.map((o: unknown) => String(o || '').trim()).filter(Boolean)
              : [];
        const cIdx = Number(raw?.correctOptionIndex);
        if (!qText || opts.length < 2 || !Number.isInteger(cIdx) || cIdx < 0 || cIdx >= opts.length) {
          continue;
        }
        created.push({
          id: makeId('sopq'),
          organisation_id: orgId,
          sopId: sop.id,
          sopNumber: sop.sopNumber,
          annexureId: raw?.annexureId ? String(raw.annexureId) : undefined,
          clauseRef: String(raw?.clauseRef || sop.sopNumber).trim(),
          questionType: qType,
          questionText: qText,
          options: opts,
          correctOptionIndex: cIdx,
          createdBy: user.name,
          createdAt: nowIso,
        });
      }
      if (created.length === 0) {
        throw new BadRequestError('Import contained no valid questions with options and correct index.');
      }
      return {
        db: {
          ...db,
          sopQuestions: [...created, ...(db.sopQuestions ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training / Q&A Bank',
            action: 'CREATE',
            recordRef: sop.sopNumber,
            oldValue: 'Bulk Q&A Import',
            newValue: `Imported ${created.length} mapped questions for ${sop.sopNumber}`,
          }),
        },
        message: `Imported ${created.length} question(s) for ${sop.sopNumber}.`,
        result: { count: created.length },
      };
    }

    case 'deleteSopQuestion': {
      const canManage =
        isSuperSuperAdmin(user) ||
        user.isSuperAdmin ||
        checkUserPrivilege(user, 'qm', 'edit') ||
        checkUserPrivilege(user, 'qm', 'delete') ||
        checkUserPrivilege(user, 'training', 'delete') ||
        checkUserPrivilege(user, 'training', 'edit');
      if (!canManage) {
        throw new ForbiddenError('Not authorized to delete SOP assessment questions.');
      }
      const id = String(payload.id || '');
      const existing = (db.sopQuestions ?? []).find((q) => q.id === id && q.organisation_id === orgId);
      if (!existing) throw new BadRequestError('Question not found.');
      return {
        db: {
          ...db,
          sopQuestions: (db.sopQuestions ?? []).filter((q) => q.id !== id),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training / Q&A Bank',
            action: 'DELETE',
            recordRef: existing.sopNumber,
            oldValue: existing.questionText.slice(0, 80),
            newValue: 'Removed question',
          }),
        },
        message: 'Removed SOP assessment question.',
      };
    }

    case 'submitControlledAssessment': {
      if (!isSuperSuperAdmin(user) && !checkUserPrivilege(user, 'training', 'view')) {
        throw new ForbiddenError('Training module access is required to submit an assessment.');
      }
      const target = (db.trainingRecords ?? []).find(
        (t) => t.id === payload.trainingId && t.organisation_id === orgId
      );
      if (!target) throw new BadRequestError('Training assignment not found.');

      if (target.retrainingLocked) {
        if (isSuperAdminOrRoot(user)) {
          recordOverrideBypass(`retraining_lock:${target.trainingNo}`);
        } else {
          throw new ForbiddenError(
            'Maximum assessment attempts reached. Training is locked until QA/HR unlocks retraining.'
          );
        }
      }

      const matchedSop = db.sops.find(
        (s) =>
          s.organisation_id === orgId &&
          (s.id === target.sopId || (target.sopRef && s.sopNumber === target.sopRef))
      );

      const requiredReadSeconds =
        matchedSop?.minReadingSeconds ??
        target.minReadingSeconds ??
        (target.minReadMinutes ?? 5) * 60;
      const actualReadingDurationSeconds = Math.max(
        0,
        Math.round(Number(payload.actualReadingDurationSeconds ?? 0))
      );
      const allDocumentsFullyViewed = Boolean(payload.allDocumentsFullyViewed);

      if (!isSuperAdminOrRoot(user)) {
        if (actualReadingDurationSeconds < requiredReadSeconds) {
          throw new BadRequestError(
            `Minimum reading timer not completed (${actualReadingDurationSeconds}s / ${requiredReadSeconds}s).`
          );
        }
        if (!allDocumentsFullyViewed) {
          throw new BadRequestError(
            'Complete reading the Main SOP and all attached Annexures before submitting the assessment.'
          );
        }
      } else if (actualReadingDurationSeconds < requiredReadSeconds || !allDocumentsFullyViewed) {
        recordOverrideBypass(`sop_training_gate:${target.sopRef || target.trainingNo}`);
      }

      const mappedQuestions = (db.sopQuestions ?? []).filter(
        (q) =>
          q.organisation_id === orgId &&
          matchedSop &&
          (q.sopId === matchedSop.id || q.sopNumber === matchedSop.sopNumber)
      );
      if (mappedQuestions.length === 0) {
        throw new BadRequestError(
          'No Q&A questions are configured for this SOP. Ask QA/HR/Admin to add assessment questions inside SOP Setup.'
        );
      }

      const answersArr = Array.isArray(payload.answers) ? payload.answers : [];
      const answerMap = new Map<string, string>();
      for (const a of answersArr) {
        const qId = String(a?.questionId || '');
        const optText = String(a?.selectedOptionText ?? '');
        if (qId) answerMap.set(qId, optText);
      }

      let attemptedCount = 0;
      let correctCount = 0;
      const missedClauseSet = new Set<string>();

      for (const q of mappedQuestions) {
        const chosenText = answerMap.get(q.id);
        if (chosenText !== undefined && chosenText !== '') {
          attemptedCount += 1;
        }
        const correctIdx = typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : -1;
        const expectedText = correctIdx >= 0 ? q.options[correctIdx] : undefined;
        if (expectedText !== undefined && chosenText === expectedText) {
          correctCount += 1;
        } else {
          const annexureRef =
            q.annexureId && matchedSop
              ? matchedSop.annexures?.find((ax) => ax.id === q.annexureId)?.annexureNo
              : undefined;
          const label = [q.clauseRef || q.sopNumber, annexureRef].filter(Boolean).join(' · ');
          if (label) missedClauseSet.add(label);
        }
      }

      const totalQuestions = mappedQuestions.length;
      const incorrectCount = totalQuestions - correctCount;
      const scorePercent = Number(((correctCount / totalQuestions) * 100).toFixed(2));
      const passingScorePercent =
        matchedSop?.passingScorePercent ?? target.passScorePct ?? 80;
      const passFailStatus: 'PASS' | 'FAIL' =
        scorePercent >= passingScorePercent ? 'PASS' : 'FAIL';
      const attemptNumber = (target.attemptCount ?? 0) + 1;
      const maxAllowedAttempts =
        matchedSop?.maxAllowedAttempts ?? target.maxAllowedAttempts ?? 3;
      const serverTimestamp = new Date().toISOString();
      const missedClauses = Array.from(missedClauseSet);
      const autoSubmittedByTimer = Boolean(payload.autoSubmittedByTimer);

      const retrainingLocked =
        passFailStatus === 'FAIL' && attemptNumber >= maxAllowedAttempts;
      const escalated = retrainingLocked;
      const completionDate = serverTimestamp.slice(0, 10);
      const retrainingDueDate =
        passFailStatus === 'PASS'
          ? new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
          : target.retrainingDueDate;

      const summary: TrainingAssessmentSummary = {
        totalQuestions,
        attemptedCount,
        correctCount,
        incorrectCount,
        scorePercent,
        passingScorePercent,
        passFailStatus,
        missedClauses,
        attemptNumber,
        maxAllowedAttempts,
        retrainingLocked,
        escalated,
        autoSubmittedByTimer,
        serverTimestamp,
      };

      const annexureIds = (matchedSop?.annexures ?? []).map((ax) => ax.id);
      const auditRecord: TrainingAssessmentAuditLog = {
        id: makeId('trnaud'),
        organisation_id: orgId,
        user_id: user.id,
        employee_code: target.empCode,
        employee_name: target.empName,
        training_id: target.id,
        training_no: target.trainingNo,
        sop_id: matchedSop?.id ?? target.sopId ?? 'UNLINKED',
        sop_number: matchedSop?.sopNumber ?? target.sopRef ?? '',
        sop_version: matchedSop?.version ?? target.sopVersion ?? '1.0',
        annexure_ids: annexureIds,
        actual_reading_duration_seconds: actualReadingDurationSeconds,
        attempt_number: attemptNumber,
        total_questions: totalQuestions,
        attempted_count: attemptedCount,
        correct_count: correctCount,
        incorrect_count: incorrectCount,
        score_percent: scorePercent,
        passing_score_percent: passingScorePercent,
        pass_fail_status: passFailStatus,
        missed_clauses: missedClauses,
        auto_submitted_by_timer: autoSubmittedByTimer,
        server_timestamp: serverTimestamp,
      };

      const escalationAlert: TrainingEscalationAlert | null = escalated
        ? {
            id: makeId('trnalt'),
            organisation_id: orgId,
            trainingId: target.id,
            trainingNo: target.trainingNo,
            empCode: target.empCode,
            empName: target.empName,
            department: target.department,
            sopNumber: matchedSop?.sopNumber ?? target.sopRef ?? target.trainingNo,
            attemptNumber,
            maxAllowedAttempts,
            scorePercent,
            recipients: ['Reporting Supervisor', 'QA Head'],
            status: 'OPEN',
            createdAt: serverTimestamp,
          }
        : null;

      return {
        db: {
          ...db,
          trainingRecords: (db.trainingRecords ?? []).map((t) =>
            t.id === target.id
              ? {
                  ...t,
                  assessmentScore: scorePercent,
                  quizScorePct: scorePercent,
                  passScorePct: passingScorePercent,
                  result: passFailStatus,
                  statusLabel:
                    passFailStatus === 'PASS' ? 'Completed & Certified' : t.statusLabel,
                  completionDate:
                    passFailStatus === 'PASS' ? completionDate : t.completionDate,
                  retrainingDueDate,
                  certificateDocRef:
                    passFailStatus === 'PASS'
                      ? t.certificateDocRef || `CERT-${target.trainingNo}`
                      : t.certificateDocRef,
                  loggedReadSeconds: actualReadingDurationSeconds,
                  sopScrolledCompleted: allDocumentsFullyViewed,
                  sopAcknowledgedAt: serverTimestamp,
                  digitalSignatureBy: payload.digitalSignatureBy
                    ? String(payload.digitalSignatureBy)
                    : user.name,
                  attemptCount: attemptNumber,
                  maxAllowedAttempts,
                  requiresMandatoryReRead: passFailStatus === 'FAIL',
                  retrainingLocked,
                  retrainingLockReason: retrainingLocked
                    ? `Max attempts (${attemptNumber}/${maxAllowedAttempts}) reached — escalated to Reporting Supervisor & QA Head.`
                    : undefined,
                  lastMissedClauses: missedClauses,
                  lastAttemptSummary: summary,
                  sopId: matchedSop?.id ?? t.sopId,
                  sopVersion: matchedSop?.version ?? t.sopVersion,
                }
              : t
          ),
          trainingAuditLogs: [auditRecord, ...(db.trainingAuditLogs ?? [])],
          trainingEscalationAlerts: escalationAlert
            ? [escalationAlert, ...(db.trainingEscalationAlerts ?? [])]
            : db.trainingEscalationAlerts ?? [],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training / Controlled Assessment',
            action: passFailStatus === 'PASS' ? 'APPROVE' : 'REJECT',
            recordRef: target.trainingNo,
            oldValue: `Attempt #${attemptNumber - 1} (${target.result})`,
            newValue: `${passFailStatus} · Score ${scorePercent}% (Pass ≥${passingScorePercent}%) · Attempt ${attemptNumber}/${maxAllowedAttempts} · Read ${actualReadingDurationSeconds}s${retrainingLocked ? ' · LOCKED & ESCALATED TO SUPERVISOR/QA HEAD' : ''}`,
          }),
        },
        message:
          passFailStatus === 'PASS'
            ? `Assessment PASSED (${scorePercent}%). Status updated to Completed & Certified!`
            : retrainingLocked
              ? `Assessment FAILED (${scorePercent}%). Max attempts (${maxAllowedAttempts}) reached — escalated to Reporting Supervisor & QA Head.`
              : `Assessment FAILED (${scorePercent}%). Mandatory SOP re-reading is required before retry.`,
        result: { summary, auditRecord },
      };
    }

    case 'unlockTrainingRetraining': {
      const canUnlock =
        isSuperSuperAdmin(user) ||
        user.isSuperAdmin ||
        checkUserPrivilege(user, 'qm', 'approve') ||
        checkUserPrivilege(user, 'training', 'approve') ||
        checkUserPrivilege(user, 'hcm', 'approve');
      if (!canUnlock) {
        throw new ForbiddenError('Only QA Head, HR Approver, or Admin can unlock retraining.');
      }
      const target = (db.trainingRecords ?? []).find(
        (t) => t.id === payload.trainingId && t.organisation_id === orgId
      );
      if (!target) throw new BadRequestError('Training record not found.');
      const nowIso = new Date().toISOString();
      return {
        db: {
          ...db,
          trainingRecords: (db.trainingRecords ?? []).map((t) =>
            t.id === target.id
              ? {
                  ...t,
                  retrainingLocked: false,
                  retrainingLockReason: undefined,
                  requiresMandatoryReRead: true,
                  attemptCount: 0,
                  result: 'PENDING',
                  remarks: `Retraining unlocked by ${user.name} on ${nowIso.slice(0, 10)}. Mandatory re-read enforced.`,
                }
              : t
          ),
          trainingEscalationAlerts: (db.trainingEscalationAlerts ?? []).map((a) =>
            a.trainingId === target.id && a.organisation_id === orgId && a.status === 'OPEN'
              ? { ...a, status: 'RESOLVED', resolvedBy: user.name, resolvedAt: nowIso }
              : a
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Training / Retraining Unlock',
            action: 'APPROVE',
            recordRef: target.trainingNo,
            oldValue: 'RETRAINING_LOCKED',
            newValue: `Unlocked by ${user.name}. Mandatory SOP re-reading reset.`,
          }),
        },
        message: `Retraining unlocked for ${target.empName} (${target.trainingNo}). Mandatory re-reading is enforced.`,
      };
    }

    case 'createHrLetter': {
      requirePriv(user, 'hcm', 'add');
      const allowedTypes: HrLetterType[] = [
        'OFFER_LETTER',
        'APPOINTMENT_LETTER',
        'CONFIRMATION_LETTER',
        'INCREMENT_APPRAISAL',
        'TRANSFER_PROMOTION',
        'WARNING_SHOW_CAUSE',
        'EXPERIENCE_CERTIFICATE',
        'RELIEVING_LETTER',
      ];
      const letterType: HrLetterType = allowedTypes.includes(payload.letterType)
        ? payload.letterType
        : 'OFFER_LETTER';
      const nowIso = new Date().toISOString();
      const letterNo = `HR-LTR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;

      const isExternal = Boolean(payload.isExternalCandidate) || payload.empId === '__NEW__';
      let empId = '';
      let empCode = '';
      let empName = '';
      let department = '';
      let designation = '';
      let candidateEmail: string | undefined;
      let candidateMobile: string | undefined;
      let candidateAddress: string | undefined;
      let proposedMonthlyGross: number | undefined;

      if (isExternal) {
        empName = String(payload.candidateName || '').trim();
        if (!empName) {
          throw new BadRequestError('Candidate full name is required for a new (unlisted) person.');
        }
        designation = String(payload.designation || '').trim();
        department = String(payload.department || '').trim();
        if (!designation || !department) {
          throw new BadRequestError('Designation and department are required for an offer letter.');
        }
        empCode = `CAND-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
        empId = `ext-${empCode.toLowerCase()}-${Math.floor(100 + Math.random() * 899)}`;
        candidateEmail = String(payload.candidateEmail || '').trim() || undefined;
        candidateMobile = String(payload.candidateMobile || '').trim() || undefined;
        candidateAddress = String(payload.candidateAddress || '').trim() || undefined;
        const parsedGross = Number(payload.proposedMonthlyGross);
        if (Number.isFinite(parsedGross) && parsedGross >= 0) {
          proposedMonthlyGross = parsedGross;
        }
      } else {
        const emp = db.employees.find((e) => e.id === payload.empId && e.organisation_id === orgId);
        if (!emp) throw new BadRequestError('Employee not found.');
        empId = emp.id;
        empCode = emp.empCode;
        empName = emp.name;
        department = emp.department;
        designation = emp.designation;
      }

      const record: HrLetterRecord = {
        id: makeId('hltr'),
        organisation_id: orgId,
        letterNo,
        letterType,
        empId,
        empCode,
        empName,
        department,
        designation,
        subject: String(payload.subject || `${letterType.replace(/_/g, ' ')} — ${empName}`),
        bodyText: String(payload.bodyText || ''),
        effectiveDate: String(payload.effectiveDate || nowIso.slice(0, 10)),
        ...(isExternal
          ? {
              isExternalCandidate: true,
              ...(candidateEmail ? { candidateEmail } : {}),
              ...(candidateMobile ? { candidateMobile } : {}),
              ...(candidateAddress ? { candidateAddress } : {}),
              ...(proposedMonthlyGross !== undefined ? { proposedMonthlyGross } : {}),
            }
          : {}),
        status: 'DRAFT',
        createdByUserId: user.id,
        createdByName: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          hrLetters: [record, ...(db.hrLetters ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM (Letters)',
            action: 'CREATE',
            recordRef: letterNo,
            oldValue: 'None',
            newValue: `${letterType} draft for ${empCode} (${empName})${isExternal ? ' [New/Unlisted Candidate]' : ''}`,
            createdByUserId: user.id,
            createdByName: user.name,
          }),
        },
        message: `HR Letter ${letterNo} saved as DRAFT${isExternal ? ` for candidate ${empName}` : ''}.`,
        result: record,
      };
    }

    case 'advanceHrLetterStatus': {
      const letter = (db.hrLetters ?? []).find((l) => l.id === payload.letterId && l.organisation_id === orgId);
      if (!letter) throw new BadRequestError('HR Letter not found.');
      const nextStatus = payload.nextStatus as HrLetterRecord['status'];
      const nowIso = new Date().toISOString();
      if (nextStatus === 'HR_VERIFIED') {
        requirePriv(user, 'hcm', 'edit');
      } else if (nextStatus === 'APPROVED') {
        requirePriv(user, 'hcm', 'approve');
        assertMakerChecker(user, { createdByUserId: letter.createdByUserId }, letter.letterNo);
      } else if (nextStatus === 'ISSUED') {
        requirePriv(user, 'hcm', 'approve');
      } else {
        throw new BadRequestError('Invalid status transition.');
      }
      const updated: HrLetterRecord = {
        ...letter,
        status: nextStatus,
        ...(nextStatus === 'HR_VERIFIED' ? { verifiedByName: user.name, verifiedAt: nowIso } : {}),
        ...(nextStatus === 'APPROVED' ? { approvedByName: user.name, approvedAt: nowIso } : {}),
        ...(nextStatus === 'ISSUED' ? { issuedAt: nowIso } : {}),
      };
      return {
        db: {
          ...db,
          hrLetters: (db.hrLetters ?? []).map((l) => (l.id === letter.id ? updated : l)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP HCM (Letters)',
            action: nextStatus === 'APPROVED' || nextStatus === 'ISSUED' ? 'APPROVE' : 'UPDATE',
            recordRef: letter.letterNo,
            oldValue: letter.status,
            newValue: `${nextStatus} by ${user.name} (${letter.empCode})`,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
          }),
        },
        message: `Letter ${letter.letterNo} moved to ${nextStatus}.`,
        result: updated,
      };
    }

    case 'createIndustryOpsRecord': {
      requirePriv(user, 'industry_ops', 'add');
      const codePrefix =
        payload.mode === 'PHARMA_STABILITY_PV' ? 'PV'
        : payload.mode === 'MFG_PM_CALIBRATION' ? 'CAL'
        : payload.mode === 'CONSTRUCTION_BOQ_SITE' ? 'BOQ'
        : payload.mode === 'LOGISTICS_FLEET_COLDCHAIN' ? 'FLT'
        : payload.mode === 'IT_SPRINT_SLA' ? 'SPR'
        : 'POS';
      const recordCode = `${codePrefix}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: IndustryOpsRecord = {
        id: makeId('iops'),
        organisation_id: orgId,
        recordCode,
        mode: payload.mode,
        title: String(payload.title || 'New Record'),
        category: String(payload.category || 'General'),
        refCode: String(payload.refCode || '—'),
        ownerName: String(payload.ownerName || user.name),
        metricLabel: String(payload.metricLabel || 'Metric'),
        metricValue: String(payload.metricValue || '—'),
        secondaryValue: payload.secondaryValue ? String(payload.secondaryValue) : undefined,
        targetDate: String(payload.targetDate || new Date().toISOString().slice(0, 10)),
        status: payload.status || 'ACTIVE',
        notes: payload.notes ? String(payload.notes) : undefined,
        createdAt: new Date().toISOString(),
      };
      return {
        db: {
          ...db,
          industryOpsRecords: [item, ...(db.industryOpsRecords ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Industry Ops',
            action: 'CREATE',
            recordRef: recordCode,
            oldValue: 'None',
            newValue: `${item.category} · ${item.title} (${item.metricValue})`,
          }),
        },
        message: `${recordCode} created in Industry Operations module.`,
      };
    }

    case 'updateIndustryOpsStatus': {
      requirePriv(user, 'industry_ops', 'edit');
      return {
        db: {
          ...db,
          industryOpsRecords: (db.industryOpsRecords ?? []).map((r) =>
            r.id === payload.recordId && r.organisation_id === orgId
              ? { ...r, status: payload.status, secondaryValue: payload.secondaryValue ?? r.secondaryValue }
              : r
          ),
        },
        message: 'Industry operation record status updated.',
      };
    }

    case 'updateEmployeeProfile': {
      requirePriv(user, 'hcm', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const target = db.employees.find(
        (e) => e.id === payload.empId && (unrestricted || e.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('Employee record not found.');
      if (unrestricted && target.organisation_id !== orgId) {
        recordOverrideBypass(`cross_org:${target.organisation_id}`);
      }
      const nextBasic =
        payload.basicSalary !== undefined ? round2(Number(payload.basicSalary) || 0) : target.basicSalary;
      const nextHra = payload.hra !== undefined ? round2(Number(payload.hra) || 0) : target.hra;
      const nextAllowances =
        payload.allowances !== undefined ? round2(Number(payload.allowances) || 0) : target.allowances;
      const ctcChanged =
        nextBasic !== target.basicSalary ||
        nextHra !== target.hra ||
        nextAllowances !== target.allowances;
      const existingHistory = target.ctcHistory ?? [
        {
          effectiveDate: target.joiningDate,
          basicSalary: target.basicSalary,
          hra: target.hra,
          allowances: target.allowances,
          annualCtc: round2((target.basicSalary + target.hra + target.allowances) * 12),
          reason: 'Joining Compensation Structure',
        },
      ];
      const nextHistory =
        ctcChanged
          ? [
              ...existingHistory,
              {
                effectiveDate: String(payload.effectiveDate || new Date().toISOString().slice(0, 10)),
                basicSalary: nextBasic,
                hra: nextHra,
                allowances: nextAllowances,
                annualCtc: round2((nextBasic + nextHra + nextAllowances) * 12),
                reason: String(payload.ctcReason || 'Revision / Increment').trim(),
              },
            ]
          : existingHistory;
      const updated: Employee = {
        ...target,
        phone: payload.phone !== undefined ? String(payload.phone).trim() : target.phone,
        personalEmail: payload.personalEmail !== undefined ? String(payload.personalEmail).trim() : target.personalEmail,
        address: payload.address !== undefined ? String(payload.address).trim() : target.address,
        photoDataUrl: payload.photoDataUrl !== undefined ? String(payload.photoDataUrl) : target.photoDataUrl,
        probationStatus: payload.probationStatus || target.probationStatus,
        confirmationDate: payload.confirmationDate !== undefined ? String(payload.confirmationDate).trim() : target.confirmationDate,
        uan: payload.uan !== undefined ? String(payload.uan).trim().toUpperCase() : target.uan,
        esicNo: payload.esicNo !== undefined ? String(payload.esicNo).trim().toUpperCase() : target.esicNo,
        pan: payload.pan !== undefined ? String(payload.pan).trim().toUpperCase() : target.pan,
        bankName: payload.bankName !== undefined ? String(payload.bankName).trim() : target.bankName,
        bankAccountNo: payload.bankAccountNo !== undefined ? String(payload.bankAccountNo).trim() : target.bankAccountNo,
        bankIfsc: payload.bankIfsc !== undefined ? String(payload.bankIfsc).trim().toUpperCase() : target.bankIfsc,
        basicSalary: nextBasic,
        hra: nextHra,
        allowances: nextAllowances,
        ctcHistory: nextHistory,
      };
      return {
        db: {
          ...db,
          employees: db.employees.map((e) => (e.id === target.id ? updated : e)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'HCM Employee 360°',
            action: 'UPDATE',
            recordRef: target.empCode,
            oldValue: `CTC: ${round2((target.basicSalary + target.hra + target.allowances) * 12)}`,
            newValue: `Updated profile${ctcChanged ? ` & CTC revision (${round2((nextBasic + nextHra + nextAllowances) * 12)}/yr)` : ''}`,
          }),
        },
        message: `Employee 360° profile updated for ${target.name}.`,
        result: updated,
      };
    }

    case 'createEmployeeLedgerEntry': {
      requirePriv(user, 'hcm', 'add');
      const unrestricted = isSuperSuperAdmin(user);
      const emp = db.employees.find(
        (e) =>
          (e.id === payload.empId || e.empCode === payload.empCode) &&
          (unrestricted || e.organisation_id === orgId)
      );
      if (!emp) throw new BadRequestError('Employee record not found for ledger entry.');
      const type = String(payload.type || 'ADVANCE').toUpperCase() as EmployeeLedgerEntry['type'];
      const amount = round2(Math.max(0, Number(payload.amount) || 0));
      if (amount <= 0) throw new BadRequestError('Ledger amount must be greater than zero.');
      const isDebit = type === 'ADVANCE' || type === 'LOAN' || type === 'DEDUCTION';
      const entryNo = `EL-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const entry: EmployeeLedgerEntry = {
        id: makeId('eled'),
        organisation_id: emp.organisation_id,
        entryNo,
        empId: emp.id,
        empCode: emp.empCode,
        empName: emp.name,
        date: String(payload.date || new Date().toISOString().slice(0, 10)),
        type,
        description: String(payload.description || type).trim(),
        debit: isDebit ? amount : 0,
        credit: isDebit ? 0 : amount,
        refNo: String(payload.refNo || '').trim() || undefined,
        recordedBy: user.name,
        createdAt: new Date().toISOString(),
      };
      const prevLedgers = db.employeeLedgers ?? [];
      return {
        db: {
          ...db,
          employeeLedgers: [entry, ...prevLedgers],
          auditLogs: appendServerAudit(db, user, emp.organisation_id, {
            module: 'HCM Employee Ledger',
            action: 'CREATE',
            recordRef: `${entryNo} (${emp.empCode})`,
            oldValue: '-',
            newValue: `${type}: ${isDebit ? `DR ${amount}` : `CR ${amount}`} · ${entry.description}`,
          }),
        },
        message: `Employee ledger entry ${entryNo} posted for ${emp.name}.`,
        result: entry,
      };
    }

    default:
      return null;
  }
}
