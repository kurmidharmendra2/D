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
} from '../src/types/erp.ts';
import {
  QUALIFICATION_STAGE_ORDER,
} from '../src/types/erp.ts';
import {
  buildDefaultBmrSteps,
  buildDefaultQualificationStages,
  calculateAdjustedDispensingQty,
  computeNextDueDate,
  inferDefaultStoreType,
} from '../src/utils/erpGovernance.ts';
import { getIndustryProfile } from '../src/utils/industryProfile.ts';
import {
  BALANCE_PARSER_PRESETS,
  evaluateWeightTolerance,
  subtractWeightDecimal,
  validateBalanceCalibration,
} from '../src/utils/weighingBalance.ts';
import {
  calcGstBreakdown,
  mul4,
  round2,
  round4,
  sub4,
  sum4,
} from '../src/utils/precisionCalc.ts';
import { appendServerAudit, checkUserPrivilege, isSuperAdminOrRoot, isSuperSuperAdmin, makeId } from './erpStore.ts';
import {
  assertMakerCheckerSeparation,
  buildCfrPart11AuditMeta,
  checkApprovalCapUSD,
  getRoleDefinition,
  USD_PER_INR_APPROX,
} from '../src/config/rbac.config.ts';
import { validateGstinFormat } from '../src/config/complianceStandards.config.ts';
import {
  appendP2pLink,
  appendPoHistory,
  nextMatDocNumber,
  resolveObycAccount,
} from './p2pBackbone.ts';
import { executeWmEwmMutation } from './wmMutations.ts';
import { executePpPiMutation } from './ppMutations.ts';
import { executeSdO2cMutation } from './sdMutations.ts';
import { calculateCustomerCreditExposure, calculateSdAtp, calculateSdPricing } from './sdEngine.ts';

export class ForbiddenError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class BadRequestError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

export class ConflictError extends Error {
  statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

let _activeOverrideReasons: string[] | null = null;

function recordOverrideBypass(reason: string) {
  if (_activeOverrideReasons) {
    _activeOverrideReasons.push(reason);
  }
}

function requirePriv(user: ErpUser, module: ModuleKey, action: ActionPrivilege) {
  if (isSuperAdminOrRoot(user)) {
    if (isSuperSuperAdmin(user)) {
      if (action === 'delete' || !user.privileges[module]?.[action]) {
        recordOverrideBypass(`privilege:${module}:${action}`);
      }
      return;
    }
    // Tenant Super Admin has unrestricted operational access inside their own organisation (except tenant purge)
    if (module === 'purge') {
      throw new ForbiddenError('Tenant purge is strictly restricted to the Root Developer.');
    }
    if (action === 'delete' || !user.privileges[module]?.[action]) {
      recordOverrideBypass(`privilege:${module}:${action}`);
    }
    return;
  }
  if (action === 'delete') {
    throw new ForbiddenError(
      'Lifetime Data Retention active: standard DELETE operations are permanently blocked.'
    );
  }
  if (!checkUserPrivilege(user, module, action)) {
    throw new ForbiddenError(
      `Access denied: "${action.toUpperCase()}" privilege on ${module.toUpperCase()} is required.`
    );
  }
}

/**
 * Strict Segregation-of-Duties (Maker-Checker) lock:
 * Prevents standard users (including Managers, HODs) from verifying or approving a record
 * they created or last modified. Super Admin and Super-Super Admin bypass this lock
 * immediately while silently recording an OVERRIDE_ACTION immutable audit entry.
 */
function assertMakerChecker(
  user: ErpUser,
  record: { createdByUserId?: string; lastModifiedByUserId?: string },
  docLabel: string,
) {
  const { conflict, isOverrideEligible } = assertMakerCheckerSeparation(user, [
    record.createdByUserId,
    record.lastModifiedByUserId,
  ]);
  if (conflict) {
    if (isOverrideEligible) {
      const roleDef = getRoleDefinition(user);
      recordOverrideBypass(`maker_checker:${docLabel}:${roleDef.id}`);
      return;
    }
    throw new ForbiddenError(
      `Maker-Checker lock: You cannot verify or approve ${docLabel} because you created or last modified it. A different authorised reviewer must complete this sign-off.`
    );
  }
}

/**
 * Centralized financial approval cap check sourced from rbac.config.ts.
 * Super Admin / Root Developer override is recorded in the immutable audit trail.
 */
function assertFinancialApprovalCap(user: ErpUser, amountInr: number, docLabel: string) {
  if (!Number.isFinite(amountInr) || amountInr <= 0) return;
  const amountUsd = amountInr * USD_PER_INR_APPROX;
  const check = checkApprovalCapUSD(user, amountUsd);
  if (!check.allowed) {
    if (isSuperAdminOrRoot(user)) {
      recordOverrideBypass(`approval_cap:${docLabel}:${check.roleLevelId}`);
      return;
    }
    const approxCapInr = Math.round((check.capUSD ?? 0) / USD_PER_INR_APPROX);
    throw new ForbiddenError(
      `Approval cap exceeded for ${docLabel}: your role tier (${check.roleTitle}, ${check.roleLevelId}) is limited to $${(check.capUSD ?? 0).toLocaleString('en-US')} (~₹${approxCapInr.toLocaleString('en-IN')}). Escalate to a higher approval tier.`
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function executeServerErpMutation(params: {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  payload: any;
}): { db: ErpDatabaseState; message: string; result?: unknown } {
  const { db, user, orgId, actionName, payload } = params;
  const overrides: string[] = [];
  _activeOverrideReasons = overrides;
  let outcome: { db: ErpDatabaseState; message: string; result?: unknown };
  try {
    outcome = runErpMutationSwitch({ db, user, orgId, actionName, payload });
  } finally {
    _activeOverrideReasons = null;
  }

  if (isSuperAdminOrRoot(user) && overrides.length > 0) {
    const tagSummary = Array.from(new Set(overrides)).join(', ');
    const isRoot = isSuperSuperAdmin(user);
    const overrideAction = isRoot ? 'SUPER_SUPER_ADMIN_OVERRIDE' : 'SUPER_ADMIN_OVERRIDE';
    const ts = new Date().toISOString();
    const recordRef = String(payload?.recordId || payload?.id || payload?.batchId || payload?.trainingId || payload?.logId || payload?.empId || actionName);
    if (outcome.db.auditLogs.length > db.auditLogs.length && outcome.db.auditLogs[0]) {
      const [latest, ...rest] = outcome.db.auditLogs;
      const nextNewValue = latest.newValue.includes(overrideAction)
        ? latest.newValue
        : `[${overrideAction}: ${tagSummary}] ${latest.newValue}`;
      outcome = {
        ...outcome,
        db: {
          ...outcome.db,
          auditLogs: [
            {
              ...latest,
              ...buildCfrPart11AuditMeta(user, {
                cfrPart11Meaning: `RBAC/SoD Override (${tagSummary})`,
                makerUserId: latest.createdByUserId,
                checkerUserId: user.id,
                timestampUtc: latest.timestamp || ts,
              }),
              action: overrideAction,
              newValue: nextNewValue,
              OVERRIDE_ACTION: true,
              User_ID: user.id,
              Role: user.roleTemplate,
              Module: latest.module || actionName,
              Record_ID: latest.recordRef || recordRef,
              Bypassed_Rule: tagSummary,
              Before_Value: latest.oldValue,
              After_Value: nextNewValue,
              Server_Timestamp: latest.timestamp || ts,
            },
            ...rest,
          ],
        },
      };
    } else {
      outcome = {
        ...outcome,
        db: {
          ...outcome.db,
          auditLogs: appendServerAudit(outcome.db, user, orgId, {
            module: actionName,
            action: overrideAction,
            recordRef,
            oldValue: 'Restricted workflow/privilege guard',
            newValue: `Override executed (${tagSummary}) · ${outcome.message}`,
            isOverride: true,
            bypassedRule: tagSummary,
          }),
        },
      };
    }
  }
  return outcome;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function runErpMutationSwitch(params: {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  payload: any;
}): { db: ErpDatabaseState; message: string; result?: unknown } {
  const { db, user, orgId, actionName, payload } = params;

  switch (actionName) {
    // ---------------- MM ----------------
    case 'createVendor': {
      requirePriv(user, 'mm', 'add');
      if (payload?.gstin && String(payload.gstin).trim()) {
        const g = validateGstinFormat(payload.gstin);
        if (!g.valid) throw new BadRequestError(`Invalid Vendor GSTIN: ${g.reason}`);
      }
      const item: Vendor = {
        ...payload,
        gstin: payload?.gstin ? String(payload.gstin).trim().toUpperCase() : payload?.gstin,
        id: makeId('vnd'),
        organisation_id: orgId,
      };
      return {
        db: {
          ...db,
          vendors: [item, ...db.vendors],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'CREATE',
            recordRef: item.code,
            oldValue: 'None',
            newValue: `${item.name} (${item.status})`,
          }),
        },
        message: `Vendor ${item.code} created.`,
      };
    }

    case 'createPr': {
      requirePriv(user, 'mm', 'add');
      const prNumber = `PR-${new Date().getFullYear()}-${Math.floor(310 + Math.random() * 680)}`;
      const pr: PurchaseRequisition = {
        id: makeId('pr'),
        organisation_id: orgId,
        prNumber,
        ...payload,
        qty: round4(payload.qty),
        estimatedUnitCost: round4(payload.estimatedUnitCost),
        sourceTrigger: 'MANUAL',
        status: 'PENDING_APPROVAL',
        workflowStage: 'SUBMITTED',
        pendingReviewerRole: 'Supervisor / Manager',
        createdByUserId: user.id,
        createdByName: user.name,
        lastModifiedByUserId: user.id,
        lastModifiedByName: user.name,
        createdAt: new Date().toISOString(),
      };
      return {
        db: {
          ...db,
          purchaseRequisitions: [pr, ...db.purchaseRequisitions],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'CREATE',
            recordRef: prNumber,
            oldValue: 'None',
            newValue: `${payload.materialName} · ${pr.qty} ${payload.uom} [SUBMITTED]`,
            createdByUserId: user.id,
            createdByName: user.name,
          }),
        },
        message: `Purchase Requisition ${prNumber} submitted for Supervisor review.`,
      };
    }

    case 'reviewPr': {
      requirePriv(user, 'mm', 'approve');
      const target = db.purchaseRequisitions.find((p) => p.id === payload.prId && p.organisation_id === orgId);
      if (!target) throw new BadRequestError('Purchase Requisition not found.');
      assertMakerChecker(user, target, target.prNumber);
      const nowIso = new Date().toISOString();
      return {
        db: {
          ...db,
          purchaseRequisitions: db.purchaseRequisitions.map((p) =>
            p.id === target.id
              ? {
                  ...p,
                  workflowStage: 'CHECKED_REVIEWED',
                  pendingReviewerRole: 'Department Manager / HOD',
                  checkedByUserId: user.id,
                  checkedByName: user.name,
                  checkedAt: nowIso,
                  lastModifiedByUserId: user.id,
                  lastModifiedByName: user.name,
                }
              : p
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'APPROVE',
            recordRef: target.prNumber,
            oldValue: target.workflowStage || 'SUBMITTED',
            newValue: 'CHECKED_REVIEWED',
            createdByUserId: target.createdByUserId,
            createdByName: target.createdByName,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
          }),
        },
        message: `PR ${target.prNumber} checked & verified. Awaiting Manager/HOD final approval.`,
      };
    }

    case 'approvePr': {
      requirePriv(user, 'mm', 'approve');
      const target = db.purchaseRequisitions.find((p) => p.id === payload.prId && p.organisation_id === orgId);
      if (!target) throw new BadRequestError('Purchase Requisition not found.');
      assertMakerChecker(user, target, target.prNumber);
      assertFinancialApprovalCap(user, Number(target.qty || 0) * Number(target.estimatedUnitCost || 0), target.prNumber);
      const nowIso = new Date().toISOString();
      return {
        db: {
          ...db,
          purchaseRequisitions: db.purchaseRequisitions.map((p) =>
            p.id === target.id
              ? {
                  ...p,
                  status: 'APPROVED',
                  workflowStage: 'APPROVED',
                  pendingReviewerRole: undefined,
                  approvedByUserId: user.id,
                  approvedByName: user.name,
                  approvedAt: nowIso,
                }
              : p
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'APPROVE',
            recordRef: target.prNumber,
            oldValue: target.status,
            newValue: 'APPROVED',
            createdByUserId: target.createdByUserId,
            createdByName: target.createdByName,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            makerUserId: target.createdByUserId,
            checkerUserId: target.checkedByUserId || user.id,
            cfrPart11Meaning: 'Purchase Requisition Approved',
          }),
        },
        message: `PR ${target.prNumber} approved.`,
      };
    }

    case 'createRfqFromPr': {
      requirePriv(user, 'mm', 'add');
      const pr = db.purchaseRequisitions.find((p) => p.id === payload.prId && p.organisation_id === orgId);
      const vnd = db.vendors.find((v) => v.id === payload.vendorId && v.organisation_id === orgId);
      if (!pr || !vnd) throw new BadRequestError('PR or Vendor not found.');
      if (pr.status !== 'APPROVED' && pr.status !== 'RFQ_ISSUED') {
        throw new BadRequestError(
          `Cannot issue RFQ for PR ${pr.prNumber}: PR status is ${pr.status}. PR must be APPROVED before sourcing.`
        );
      }
      const quotedUnitPrice = Number(payload.quotedPrice);
      const deliveryDays = Number(payload.deliveryDays);
      if (!Number.isFinite(quotedUnitPrice) || quotedUnitPrice <= 0) {
        throw new BadRequestError('Quoted unit price must be a positive number.');
      }
      const rfqNumber = `RFQ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const rfq: RfqRecord = {
        id: makeId('rfq'),
        organisation_id: orgId,
        rfqNumber,
        prNumber: pr.prNumber,
        materialCode: pr.materialCode,
        materialName: pr.materialName,
        qty: pr.qty,
        uom: pr.uom,
        vendorId: vnd.id,
        vendorName: vnd.name,
        quotedUnitPrice,
        deliveryDays: Number.isFinite(deliveryDays) && deliveryDays >= 0 ? deliveryDays : 7,
        status: 'QUOTED',
      };
      const withRfqLink = appendP2pLink(
        appendP2pLink(db.p2pDocumentLinks, orgId, {
          chainRootDoc: pr.prNumber,
          stage: 'PR',
          docNumber: pr.prNumber,
          status: pr.status,
          qty: pr.qty,
          actorName: pr.approvedByName || user.name,
        }),
        orgId,
        {
          chainRootDoc: pr.prNumber,
          stage: 'RFQ',
          docNumber: rfqNumber,
          parentStage: 'PR',
          parentDocNumber: pr.prNumber,
          status: 'QUOTED',
          amount: round2(quotedUnitPrice * pr.qty),
          qty: pr.qty,
          actorName: user.name,
        }
      );
      return {
        db: {
          ...db,
          rfqs: [rfq, ...db.rfqs],
          purchaseRequisitions: db.purchaseRequisitions.map((p) =>
            p.id === pr.id && p.status === 'APPROVED' ? { ...p, status: 'RFQ_ISSUED' } : p
          ),
          p2pDocumentLinks: withRfqLink,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'CREATE',
            recordRef: rfqNumber,
            oldValue: pr.prNumber,
            newValue: `${vnd.name} @ ₹${rfq.quotedUnitPrice}/${pr.uom}`,
          }),
        },
        message: `RFQ ${rfqNumber} issued to ${vnd.name}.`,
        result: rfq,
      };
    }

    case 'createPo': {
      requirePriv(user, 'mm', 'add');
      const vnd = db.vendors.find((v) => v.id === payload.vendorId && v.organisation_id === orgId);
      if (!vnd) throw new BadRequestError('Vendor not found.');
      const linkedPrNumber = String(payload.prNumber || '').trim() || undefined;
      if (linkedPrNumber) {
        const linkedPr = db.purchaseRequisitions.find(
          (p) => p.prNumber === linkedPrNumber && p.organisation_id === orgId
        );
        if (!linkedPr) {
          throw new BadRequestError(`Linked PR ${linkedPrNumber} not found in this organisation.`);
        }
        if (linkedPr.status === 'CONVERTED_TO_PO') {
          throw new BadRequestError(
            `Duplicate PO blocked: PR ${linkedPrNumber} has already been converted to a Purchase Order.`
          );
        }
        if (linkedPr.status !== 'APPROVED' && linkedPr.status !== 'RFQ_ISSUED') {
          throw new BadRequestError(
            `Cannot create PO from PR ${linkedPrNumber}: PR status is ${linkedPr.status}. Approve the PR first.`
          );
        }
      }
      const breakdown = calcGstBreakdown(payload.qty, payload.unitPrice, payload.gstPct, false);
      const totalAmount = round2(breakdown.totalAmount);
      const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(110 + Math.random() * 880)}`;
      const linkedRfqNumber = String(payload.rfqNumber || '').trim() || undefined;
      const po: PurchaseOrder = {
        id: makeId('po'),
        organisation_id: orgId,
        poNumber,
        prNumber: linkedPrNumber,
        rfqNumber: linkedRfqNumber,
        vendorId: vnd.id,
        vendorName: vnd.name,
        materialCode: payload.materialCode,
        materialName: payload.materialName,
        qty: round4(payload.qty),
        uom: payload.uom,
        unitPrice: round4(payload.unitPrice),
        gstPct: round4(payload.gstPct),
        totalAmount,
        expectedDate: payload.expectedDate,
        overDeliveryTolPct: Number.isFinite(Number(payload.overDeliveryTolPct)) ? Number(payload.overDeliveryTolPct) : 10,
        receivedQty: 0,
        invoicedQty: 0,
        documentType: payload.documentType || 'STANDARD',
        acctAssignmentCat: payload.acctAssignmentCat || undefined,
        status: 'PENDING_APPROVAL',
        workflowStage: 'SUBMITTED',
        pendingReviewerRole: 'Supervisor / Manager',
        createdByUserId: user.id,
        createdByName: user.name,
        lastModifiedByUserId: user.id,
        lastModifiedByName: user.name,
        createdAt: new Date().toISOString(),
      };
      const nextLinks = appendP2pLink(db.p2pDocumentLinks, orgId, {
        chainRootDoc: poNumber,
        stage: 'PO',
        docNumber: poNumber,
        parentStage: linkedRfqNumber ? 'RFQ' : linkedPrNumber ? 'PR' : undefined,
        parentDocNumber: linkedRfqNumber || linkedPrNumber,
        status: 'PENDING_APPROVAL',
        amount: totalAmount,
        qty: po.qty,
        actorName: user.name,
      });
      return {
        db: {
          ...db,
          purchaseOrders: [po, ...db.purchaseOrders],
          purchaseRequisitions: linkedPrNumber
            ? db.purchaseRequisitions.map((p) =>
                p.prNumber === linkedPrNumber && p.organisation_id === orgId
                  ? { ...p, status: 'CONVERTED_TO_PO' }
                  : p
              )
            : db.purchaseRequisitions,
          rfqs: linkedRfqNumber
            ? db.rfqs.map((r) =>
                r.rfqNumber === linkedRfqNumber && r.organisation_id === orgId
                  ? { ...r, status: 'AWARDED' }
                  : r
              )
            : db.rfqs,
          p2pDocumentLinks: nextLinks,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'CREATE',
            recordRef: poNumber,
            oldValue: linkedRfqNumber || linkedPrNumber || 'Direct PO',
            newValue: `${vnd.name} · ₹${totalAmount.toLocaleString('en-IN')} [SUBMITTED]`,
            createdByUserId: user.id,
            createdByName: user.name,
          }),
        },
        message: `Purchase Order ${poNumber} created for approval.`,
        result: po,
      };
    }

    case 'reviewPo': {
      requirePriv(user, 'mm', 'approve');
      const po = db.purchaseOrders.find((p) => p.id === payload.poId && p.organisation_id === orgId);
      if (!po) throw new BadRequestError('Purchase Order not found.');
      assertMakerChecker(user, po, po.poNumber);
      const nowIso = new Date().toISOString();
      return {
        db: {
          ...db,
          purchaseOrders: db.purchaseOrders.map((p) =>
            p.id === po.id
              ? {
                  ...p,
                  workflowStage: 'CHECKED_REVIEWED',
                  pendingReviewerRole: 'Department Manager / HOD',
                  checkedByUserId: user.id,
                  checkedByName: user.name,
                  checkedAt: nowIso,
                  lastModifiedByUserId: user.id,
                  lastModifiedByName: user.name,
                }
              : p
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM',
            action: 'APPROVE',
            recordRef: po.poNumber,
            oldValue: po.workflowStage || 'SUBMITTED',
            newValue: 'CHECKED_REVIEWED',
            createdByUserId: po.createdByUserId,
            createdByName: po.createdByName,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
          }),
        },
        message: `PO ${po.poNumber} verified at Supervisor tier. Awaiting final approval.`,
      };
    }

    case 'approvePo': {
      requirePriv(user, 'mm', 'approve');
      const po = db.purchaseOrders.find((p) => p.id === payload.poId && p.organisation_id === orgId);
      if (!po) throw new BadRequestError('Purchase Order not found.');
      if (po.status === 'GATE_NOTIFIED' || po.status === 'PARTIAL_GRN' || po.status === 'GRN_POSTED' || po.status === 'CLOSED') {
        throw new BadRequestError(`Duplicate approval blocked: PO ${po.poNumber} is already ${po.status}.`);
      }
      assertMakerChecker(user, po, po.poNumber);
      assertFinancialApprovalCap(user, Number(po.totalAmount || 0), po.poNumber);
      const nowIso = new Date().toISOString();
      const existingGate = db.materialGatePasses.find(
        (g) => g.linkedDocNo === po.poNumber && g.direction === 'INWARD_PO' && g.organisation_id === orgId
      );
      const gpNo = existingGate?.gatePassNo || `GP-IN-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const gatePass: MaterialGatePass | null = existingGate
        ? null
        : {
            id: makeId('mgp'),
            organisation_id: orgId,
            gatePassNo: gpNo,
            direction: 'INWARD_PO',
            linkedDocNo: po.poNumber,
            partyName: po.vendorName,
            materialSummary: po.materialName,
            qtyText: `${po.qty} ${po.uom}`,
            vehicleNumber: 'Expected',
            status: 'EXPECTED',
            timestamp: nowIso,
          };
      const newTrace: E2EFlowTrace = {
        id: makeId('e2e'),
        organisation_id: orgId,
        traceCode: po.poNumber,
        flowType: 'P2P',
        title: `${po.vendorName} — ${po.materialName} (${po.qty} ${po.uom})`,
        partyName: po.vendorName,
        productOrMaterial: `${po.materialName} (${po.qty} ${po.uom})`,
        stages: [
          { key: 'sales_order', label: 'Demand', module: 'sd', status: 'COMPLETED', docRef: po.prNumber || 'Direct', detail: 'Stock requirement raised', updatedAt: nowIso.slice(0, 10) },
          { key: 'mrp', label: 'MRP / PR', module: 'mm', status: 'COMPLETED', docRef: po.prNumber || 'Manual', detail: 'Requisition validated', updatedAt: nowIso.slice(0, 10) },
          { key: 'purchase', label: 'PO Approved', module: 'mm', status: 'COMPLETED', docRef: po.poNumber, detail: `Approved ₹${po.totalAmount.toLocaleString('en-IN')}`, updatedAt: nowIso.slice(0, 10) },
          { key: 'gate', label: 'Security Gate', module: 'gate', status: 'IN_PROGRESS', docRef: gpNo, detail: 'Expected inward notified', updatedAt: nowIso.slice(0, 10) },
          { key: 'grn', label: 'Warehouse GRN', module: 'wm', status: 'PENDING', docRef: 'Awaiting Gate', detail: 'Verify Security Gate before GRN', updatedAt: '—' },
          { key: 'qc', label: 'QC Testing', module: 'qm', status: 'PENDING', docRef: 'Pending GRN', detail: 'Sampling triggered on GRN', updatedAt: '—' },
          { key: 'bmr', label: 'Production BMR', module: 'pp', status: 'PENDING', docRef: '—', detail: 'Pending QC release', updatedAt: '—' },
          { key: 'bpr', label: 'Packing BPR', module: 'pp', status: 'PENDING', docRef: '—', detail: '—', updatedAt: '—' },
          { key: 'dispatch', label: 'Dispatch', module: 'sd', status: 'PENDING', docRef: '—', detail: '—', updatedAt: '—' },
          { key: 'finance', label: 'AP Payable', module: 'fi', status: 'PENDING', docRef: 'Awaiting GRN', detail: 'MIRO & payment follow GRN', updatedAt: '—' },
        ],
      };
      const linksWithGate = appendP2pLink(
        appendP2pLink(db.p2pDocumentLinks, orgId, {
          chainRootDoc: po.poNumber,
          stage: 'PO',
          docNumber: po.poNumber,
          status: 'GATE_NOTIFIED',
          amount: po.totalAmount,
          qty: po.qty,
          actorName: user.name,
        }),
        orgId,
        {
          chainRootDoc: po.poNumber,
          stage: 'SECURITY_INWARD',
          docNumber: gpNo,
          parentStage: 'PO',
          parentDocNumber: po.poNumber,
          status: existingGate?.status || 'EXPECTED',
          qty: po.qty,
          actorName: user.name,
        }
      );
      return {
        db: {
          ...db,
          purchaseOrders: db.purchaseOrders.map((p) =>
            p.id === po.id
              ? {
                  ...p,
                  status: 'GATE_NOTIFIED',
                  workflowStage: 'APPROVED',
                  pendingReviewerRole: undefined,
                  approvedByUserId: user.id,
                  approvedByName: user.name,
                  approvedAt: nowIso,
                }
              : p
          ),
          materialGatePasses: gatePass ? [gatePass, ...db.materialGatePasses] : db.materialGatePasses,
          p2pDocumentLinks: linksWithGate,
          e2eTraces: db.e2eTraces.some((t) => t.traceCode === po.poNumber && t.organisation_id === orgId)
            ? db.e2eTraces
            : [newTrace, ...db.e2eTraces],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM -> Gate/WM',
            action: 'AUTOMATION',
            recordRef: po.poNumber,
            oldValue: po.status,
            newValue: `GATE_NOTIFIED (Expected Inward ${gpNo} created)`,
            createdByUserId: po.createdByUserId,
            createdByName: po.createdByName,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            makerUserId: po.createdByUserId,
            checkerUserId: po.checkedByUserId || user.id,
            cfrPart11Meaning: 'Purchase Order Approved & Gate Notified',
          }),
        },
        message: `PO ${po.poNumber} approved! Security Gate (${gpNo}) & Warehouse automatically notified.`,
      };
    }

    // ---------------- WM ----------------
    case 'postGrn': {
      requirePriv(user, 'wm', 'add');
      const po = db.purchaseOrders.find((p) => p.id === payload.poId && p.organisation_id === orgId);
      if (!po) throw new BadRequestError('Purchase Order not found.');

      // Idempotency check: prevent duplicate GRN submissions with same key
      const idemKey = payload.idempotencyKey ? String(payload.idempotencyKey).trim() : '';
      if (idemKey) {
        const dupGrn = db.grns.find((g) => g.organisation_id === orgId && g.idempotencyKey === idemKey);
        if (dupGrn) {
          return {
            db,
            message: `Idempotent replay: GRN ${dupGrn.grnNumber} already posted.`,
            result: dupGrn,
          };
        }
      }

      // Enforce PO approval sequence before GRN
      if (po.status !== 'GATE_NOTIFIED' && po.status !== 'PARTIAL_GRN' && po.status !== 'APPROVED') {
        throw new BadRequestError(
          `Cannot post GRN for ${po.poNumber}: PO status is ${po.status}. PO must be APPROVED / GATE_NOTIFIED (duplicate full GRN blocked).`
        );
      }

      // Enforce Security Gate Inward verification before GRN
      const gatePass = db.materialGatePasses.find(
        (gp) => gp.linkedDocNo === po.poNumber && gp.direction === 'INWARD_PO' && gp.organisation_id === orgId
      );
      if (gatePass && gatePass.status === 'EXPECTED') {
        if (payload.overrideGateBypass && isSuperAdminOrRoot(user)) {
          recordOverrideBypass(`gate_inward_before_grn:${po.poNumber}`);
        } else {
          throw new BadRequestError(
            `Security Gate Inward ${gatePass.gatePassNo} must be verified at the gate BEFORE posting GRN for ${po.poNumber}.`
          );
        }
      }

      // Validate qty & over-delivery tolerance across partial GRNs
      const qtyReceived = round4(Number(payload.qtyReceived));
      if (!Number.isFinite(qtyReceived) || qtyReceived <= 0) {
        throw new BadRequestError('GRN quantity received must be strictly greater than zero.');
      }
      const alreadyReceived = db.grns
        .filter((g) => g.organisation_id === orgId && g.poNumber === po.poNumber)
        .reduce((sum, g) => sum + Number(g.qtyReceived || 0), 0);
      const tolPct = Number.isFinite(Number(po.overDeliveryTolPct)) ? Number(po.overDeliveryTolPct) : 10;
      const maxAllowedQty = round4(po.qty * (1 + tolPct / 100));
      if (alreadyReceived + qtyReceived > maxAllowedQty) {
        throw new BadRequestError(
          `Over-delivery blocked for ${po.poNumber}: cumulative GRN qty ${alreadyReceived + qtyReceived} exceeds max allowed ${maxAllowedQty} ${po.uom} (+${tolPct}% tolerance).`
        );
      }
      const newCumulativeQty = round4(alreadyReceived + qtyReceived);
      const nextPoStatus: PurchaseOrder['status'] = newCumulativeQty >= po.qty ? 'GRN_POSTED' : 'PARTIAL_GRN';

      const nowIso = new Date().toISOString();
      const grnNo = `GRN-${new Date().getFullYear()}-${Math.floor(510 + Math.random() * 480)}`;
      const qcLotNo = `QC-LOT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const apBillNo = `AP-${new Date().getFullYear()}-${Math.floor(410 + Math.random() * 580)}`;
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(1100 + Math.random() * 8800)}`;
      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);

      // Resolve GL accounts dynamically via configurable OBYC rules (zero hardcoded GL codes!)
      const bsxAcct = resolveObycAccount(db, orgId, 'BSX', '101');
      const wrxAcct = resolveObycAccount(db, orgId, 'WRX', '*');

      const grnStoreType: StoreType = (payload.storeType as StoreType) || 'QUARANTINE';
      const grnMfgDate = payload.mfgDate || nowIso.slice(0, 10);
      const grnArNumber = payload.arNumber || `AR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const grnContainerCount = Math.max(1, Math.min(200, Number(payload.containerCount || 5)));
      const taxable = round2(qtyReceived * po.unitPrice);
      const gstAmount = round2((taxable * po.gstPct) / 100);
      const totalPayable = round2(taxable + gstAmount);

      const newGrn: GoodsReceiptNote = {
        id: makeId('grn'),
        organisation_id: orgId,
        grnNumber: grnNo,
        poNumber: po.poNumber,
        vendorName: po.vendorName,
        materialCode: po.materialCode,
        materialName: po.materialName,
        materialType: payload.materialType,
        storeType: grnStoreType,
        batchNumber: payload.batchNumber,
        binLocation: payload.binLocation,
        qtyReceived,
        uom: po.uom,
        unitCost: po.unitPrice,
        mfgDate: grnMfgDate,
        expiryDate: payload.expiryDate,
        arNumber: grnArNumber,
        containerCount: grnContainerCount,
        qcLotNumber: qcLotNo,
        securityGatePassNo: gatePass?.gatePassNo,
        matDocNumber,
        movementType: '101',
        fiDocNumber: jvNo,
        idempotencyKey: idemKey || undefined,
        status: 'POSTED_QC_HOLD',
        postedAt: nowIso,
      };
      const newMatDoc: MaterialDocumentEntry = {
        id: makeId('mdoc'),
        organisation_id: orgId,
        matDocNumber,
        matDocYear,
        itemNo: 1,
        movementType: '101',
        stockCategory: 'QUALITY_INSPECTION',
        materialCode: po.materialCode,
        materialName: po.materialName,
        batchNumber: payload.batchNumber,
        poNumber: po.poNumber,
        grnNumber: grnNo,
        securityGatePassNo: gatePass?.gatePassNo,
        qcLotNumber: qcLotNo,
        fiDocNumber: jvNo,
        qtySigned: qtyReceived,
        uom: po.uom,
        unitCost: po.unitPrice,
        amountLocal: totalPayable,
        postingDate: nowIso.slice(0, 10),
        reasonText: `GR 101 against ${po.poNumber}`,
        actorUserId: user.id,
        actorName: user.name,
        createdAt: nowIso,
      };
      const newBatch: WarehouseStockBatch = {
        id: makeId('stk'),
        organisation_id: orgId,
        batchNumber: payload.batchNumber,
        materialCode: po.materialCode,
        materialName: po.materialName,
        materialType: payload.materialType,
        storeType: grnStoreType,
        binLocation: payload.binLocation,
        rackZone: payload.rackZone || 'QUARANTINE-BAY',
        qty: qtyReceived,
        uom: po.uom,
        reorderLevel: Number(payload.reorderLevel),
        unitCost: po.unitPrice,
        receivedDate: nowIso.slice(0, 10),
        mfgDate: grnMfgDate,
        expiryDate: payload.expiryDate,
        qcStatus: 'QUALITY_HOLD',
        poNumber: po.poNumber,
        arNumber: grnArNumber,
        containerCount: grnContainerCount,
      };
      const newQcLot: QcInspectionLot = {
        id: makeId('qc'),
        organisation_id: orgId,
        lotNumber: qcLotNo,
        sourceType: 'WM_GRN',
        sourceRef: grnNo,
        materialCode: po.materialCode,
        materialName: po.materialName,
        batchNumber: payload.batchNumber,
        sampleQty: `150 ${po.uom === 'KG' ? 'g' : 'units'} (Composite)`,
        status: 'PENDING_SAMPLING',
        parameters: [
          { name: 'Assay / Purity', specMin: 98.0, specMax: 102.0, unit: '%', observed: null, passed: null },
          { name: 'Moisture / LOD', specMin: 0.0, specMax: 0.5, unit: '%', observed: null, passed: null },
          { name: 'Identity & Appearance', specMin: 1, specMax: 1, unit: 'Pass=1', observed: null, passed: null },
        ],
      };
      const newAp: ApInvoice = {
        id: makeId('ap'),
        organisation_id: orgId,
        billNumber: apBillNo,
        poNumber: po.poNumber,
        grnNumber: grnNo,
        vendorName: po.vendorName,
        amount: taxable,
        gstAmount,
        totalPayable,
        dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        matDocNumber,
        fiDocNumber: jvNo,
        threeWayMatchStatus: 'PENDING_INVOICE',
        paymentBlocked: false,
        paidAmount: 0,
        status: 'OPEN',
      };
      const newGl: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: nowIso.slice(0, 10),
        accountCode: bsxAcct.accountCode,
        accountName: bsxAcct.accountName,
        costCenterCode: 'CC-MM-01',
        debit: totalPayable,
        credit: 0,
        narration: `${grnNo} / ${matDocNumber} (MVT 101) Dr Inventory for ${po.poNumber}`,
        sourceModule: 'WM',
      };
      const newGlOffset: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: nowIso.slice(0, 10),
        accountCode: wrxAcct.accountCode,
        accountName: wrxAcct.accountName,
        costCenterCode: 'CC-MM-01',
        debit: 0,
        credit: totalPayable,
        narration: `${grnNo} / ${matDocNumber} (WRX) GR/IR accrual for ${apBillNo}`,
        sourceModule: 'WM',
      };
      const nextPoHistory = appendPoHistory(db.poHistory, orgId, {
        poNumber: po.poNumber,
        category: 'E_GR',
        movementType: '101',
        referenceDocNo: grnNo,
        qty: qtyReceived,
        amount: totalPayable,
        debitCredit: 'S',
        postingDate: nowIso.slice(0, 10),
        note: `MATDOC ${matDocNumber} · QC ${qcLotNo}`,
        actorName: user.name,
      });
      let nextLinks = appendP2pLink(db.p2pDocumentLinks, orgId, {
        chainRootDoc: po.poNumber,
        stage: 'GRN',
        docNumber: grnNo,
        parentStage: gatePass ? 'SECURITY_INWARD' : 'PO',
        parentDocNumber: gatePass?.gatePassNo || po.poNumber,
        status: 'POSTED_QC_HOLD',
        qty: qtyReceived,
        amount: totalPayable,
        actorName: user.name,
      });
      nextLinks = appendP2pLink(nextLinks, orgId, {
        chainRootDoc: po.poNumber,
        stage: 'MATDOC',
        docNumber: matDocNumber,
        parentStage: 'GRN',
        parentDocNumber: grnNo,
        status: 'MVT_101',
        qty: qtyReceived,
        amount: totalPayable,
        actorName: user.name,
      });
      nextLinks = appendP2pLink(nextLinks, orgId, {
        chainRootDoc: po.poNumber,
        stage: 'QC_LOT',
        docNumber: qcLotNo,
        parentStage: 'GRN',
        parentDocNumber: grnNo,
        status: 'PENDING_SAMPLING',
        qty: qtyReceived,
        actorName: user.name,
      });
      nextLinks = appendP2pLink(nextLinks, orgId, {
        chainRootDoc: po.poNumber,
        stage: 'INVOICE',
        docNumber: apBillNo,
        parentStage: 'GRN',
        parentDocNumber: grnNo,
        status: 'PENDING_INVOICE',
        amount: totalPayable,
        actorName: user.name,
      });
      return {
        db: {
          ...db,
          grns: [newGrn, ...db.grns],
          materialDocuments: [newMatDoc, ...(db.materialDocuments ?? [])],
          poHistory: nextPoHistory,
          p2pDocumentLinks: nextLinks,
          stockBatches: [newBatch, ...db.stockBatches],
          qcLots: [newQcLot, ...db.qcLots],
          apInvoices: [newAp, ...db.apInvoices],
          glEntries: [newGl, newGlOffset, ...db.glEntries],
          purchaseOrders: db.purchaseOrders.map((p) =>
            p.id === po.id ? { ...p, receivedQty: newCumulativeQty, status: nextPoStatus } : p
          ),
          materialGatePasses: db.materialGatePasses.map((gp) =>
            gp.linkedDocNo === po.poNumber && gp.organisation_id === orgId
              ? { ...gp, status: 'RECEIVED_IN_WM' }
              : gp
          ),
          e2eTraces: db.e2eTraces.map((tr) =>
            tr.traceCode === po.poNumber && tr.organisation_id === orgId
              ? {
                  ...tr,
                  stages: tr.stages.map((st) => {
                    if (st.key === 'gate') return { ...st, status: 'COMPLETED', detail: 'Material arrived & unloaded' };
                    if (st.key === 'grn') return { ...st, status: 'COMPLETED', docRef: `${grnNo} (${matDocNumber})`, detail: `Stored at ${payload.binLocation} (QUALITY_HOLD)` };
                    if (st.key === 'qc') return { ...st, status: 'IN_PROGRESS', docRef: qcLotNo, detail: 'Sampling triggered automatically' };
                    if (st.key === 'finance') return { ...st, status: 'IN_PROGRESS', docRef: apBillNo, detail: `GR/IR accrued ₹${totalPayable.toLocaleString('en-IN')} · Awaiting MIRO` };
                    return st;
                  }),
                }
              : tr
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM -> QM/FI',
            action: 'AUTOMATION',
            recordRef: grnNo,
            oldValue: `${po.poNumber} ${po.status}`,
            newValue: `MATDOC ${matDocNumber} (101) · OBYC ${bsxAcct.accountCode}/${wrxAcct.accountCode} · Batch ${payload.batchNumber} in QUALITY_HOLD · ${qcLotNo} & ${apBillNo}`,
          }),
        },
        message: `GRN ${grnNo} (${matDocNumber}) posted! Batch ${payload.batchNumber} placed on QUALITY_HOLD, QC Lot ${qcLotNo} & GR/IR accrual ${apBillNo} created.`,
        result: newGrn,
      };
    }

    case 'dispenseMaterial': {
      requirePriv(user, 'wm', 'edit');
      const batch = db.stockBatches.find((b) => b.id === payload.batchId && b.organisation_id === orgId);
      if (!batch) throw new BadRequestError('Batch not found.');
      if (batch.qcStatus !== 'UNRESTRICTED_USE') {
        if (isSuperAdminOrRoot(user)) {
          recordOverrideBypass(`qc_status_gate:${batch.qcStatus}`);
        } else {
          throw new BadRequestError(`Cannot dispense ${batch.batchNumber}: status is ${batch.qcStatus}.`);
        }
      }

      const activeOrg = db.organisations.find((o) => o.organisation_id === orgId);
      const industryProf = getIndustryProfile(activeOrg?.industry);
      const balanceRequired = Boolean(
        activeOrg?.schemaConfig?.featureFlags?.requireWeighingBalance ?? industryProf.requireWeighingBalance
      );

      const qtyIssued = round4(Number(payload.qtyIssued));
      if (!Number.isFinite(qtyIssued) || qtyIssued <= 0) {
        throw new BadRequestError('Invalid dispense quantity.');
      }
      if (qtyIssued > batch.qty) {
        if (isSuperAdminOrRoot(user)) {
          recordOverrideBypass(`stock_out_negative_inventory:${batch.batchNumber}`);
        } else {
          throw new BadRequestError('Invalid dispense quantity.');
        }
      }

      const serverTimestamp = new Date().toISOString();
      const todayIso = serverTimestamp.slice(0, 10);
      const dspId = makeId('dsp');
      const dspNo = `DSP-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const fromLocationId = `${batch.rackZone} / ${batch.binLocation}`;
      const requestedCaptureMode = String(payload.captureMode || '').trim();
      const isManualAdminOverride = requestedCaptureMode === 'MANUAL_SUPER_ADMIN_OVERRIDE';

      if (isManualAdminOverride && !isSuperAdminOrRoot(user)) {
        throw new ForbiddenError(
          'Manual weight entry override is strictly restricted to Super Admin and Super-Super Admin roles.'
        );
      }

      let dispensingBalanceFields: Partial<MaterialDispensing> = {
        captureMode: 'MANUAL_NON_BALANCE',
        Capture_Mode: 'MANUAL_NON_BALANCE',
        fromLocationId,
        Server_Timestamp: serverTimestamp,
      };
      let newWeightAuditLog: DispensingWeightAuditLog | null = null;

      if (isManualAdminOverride) {
        const grossWeight = round4(Number(payload.grossWeight ?? qtyIssued));
        const tareWeight = round4(Number(payload.tareWeight ?? 0));
        const netWeight =
          Number.isFinite(Number(payload.netWeight)) && Number(payload.netWeight) > 0
            ? round4(Number(payload.netWeight))
            : subtractWeightDecimal(grossWeight, tareWeight);
        if (!Number.isFinite(netWeight) || netWeight <= 0) {
          throw new BadRequestError('Manual override Net Dispensed Weight must be greater than zero.');
        }
        const targetWeight = round4(Number(payload.targetWeight ?? qtyIssued));
        const toleranceValue = Number(payload.toleranceValue ?? 1);
        const tolResult = evaluateWeightTolerance({
          netWeight,
          targetWeight,
          toleranceMode: 'PERCENT',
          toleranceValue,
        });
        if (!tolResult.withinTolerance) {
          recordOverrideBypass(`weighing_tolerance:${netWeight}_vs_${targetWeight}`);
        }
        if (netWeight > batch.qty) {
          recordOverrideBypass(`stock_out_negative_inventory:${batch.batchNumber}`);
        }
        const balanceId = String(payload.balanceId || 'MANUAL-OVERRIDE').trim() || 'MANUAL-OVERRIDE';
        recordOverrideBypass(`manual_weight_entry_override:${batch.batchNumber}`);

        dispensingBalanceFields = {
          balanceId,
          calibrationDueDate: todayIso,
          rawBalanceReading: String(
            payload.rawBalanceReading || `MANUAL_OVERRIDE G=${grossWeight} T=${tareWeight} N=${netWeight} ${batch.uom}`
          ),
          rawBalanceUnit: String(payload.rawBalanceUnit || batch.uom),
          grossWeight,
          tareWeight,
          netWeight,
          targetWeight,
          toleranceStatus: tolResult.status,
          captureMode: 'MANUAL_SUPER_ADMIN_OVERRIDE',
          Capture_Mode: 'MANUAL_SUPER_ADMIN_OVERRIDE',
          Overridden_By_User_ID: user.id,
          Overridden_By_Role: user.roleTemplate,
          Server_Timestamp: serverTimestamp,
          fromLocationId,
        };

        newWeightAuditLog = {
          id: makeId('dsplog'),
          organisation_id: orgId,
          dispensing_id: dspId,
          dispenseNumber: dspNo,
          batchNumber: batch.batchNumber,
          materialCode: batch.materialCode,
          materialName: batch.materialName,
          materialType: batch.materialType,
          productionOrderNo: String(payload.productionOrderNo || ''),
          balance_id: balanceId,
          calibration_due_date: todayIso,
          daily_verification_status: 'OVERRIDE',
          operator_id: user.id,
          operator_name: user.name,
          raw_balance_reading: dispensingBalanceFields.rawBalanceReading!,
          raw_balance_unit: dispensingBalanceFields.rawBalanceUnit!,
          captured_gross_weight: grossWeight,
          captured_tare_weight: tareWeight,
          captured_net_weight: netWeight,
          unit: batch.uom,
          target_weight: targetWeight,
          tolerance_mode: 'PERCENT',
          tolerance_value: toleranceValue,
          tolerance_min: tolResult.minAllowed,
          tolerance_max: tolResult.maxAllowed,
          tolerance_status: tolResult.status,
          capture_mode: 'MANUAL_SUPER_ADMIN_OVERRIDE',
          Capture_Mode: 'MANUAL_SUPER_ADMIN_OVERRIDE',
          Overridden_By_User_ID: user.id,
          Overridden_By_Role: user.roleTemplate,
          Server_Timestamp: serverTimestamp,
          server_timestamp: serverTimestamp,
        };
      } else if (balanceRequired || payload.balanceId) {
        const balanceId = String(payload.balanceId || '').trim();
        if (!balanceId) {
          throw new BadRequestError(
            'Weighing balance selection and hardware weight capture are mandatory for this organisation.'
          );
        }

        const captureMode =
          payload.captureMode === 'SIMULATOR_DEMO' ? 'SIMULATOR_DEMO' : 'HARDWARE';
        if (captureMode === 'SIMULATOR_DEMO' && !user.isGuest && !isSuperSuperAdmin(user)) {
          throw new ForbiddenError(
            'Hardware Balance Simulator mode is strictly restricted to Guest Mode or Super-Super Admin.'
          );
        }

        const balanceConfig = (db.weighingBalances ?? []).find(
          (w) =>
            w.organisation_id === orgId &&
            (w.balanceCode === balanceId || w.id === balanceId || w.equipmentId === balanceId)
        );
        const equipmentAsset = db.equipment.find(
          (e) =>
            e.organisation_id === orgId &&
            (e.equipmentCode === balanceId ||
              e.id === balanceId ||
              (balanceConfig?.equipmentId && e.id === balanceConfig.equipmentId) ||
              (balanceConfig?.balanceCode && e.equipmentCode === balanceConfig.balanceCode))
        );

        const gate = validateBalanceCalibration(
          equipmentAsset,
          (db.calibrationRecords ?? []).filter((c) => c.organisation_id === orgId),
          todayIso
        );
        if (!gate.allowed) {
          if (isSuperAdminOrRoot(user)) {
            recordOverrideBypass(`calibration_gate:${balanceId}`);
          } else {
            throw new BadRequestError(`Weighing balance ${balanceId} blocked: ${gate.reasons.join(' ')}`);
          }
        }

        const rawReading = String(payload.rawBalanceReading || '').trim();
        if (!rawReading) {
          throw new BadRequestError('Raw balance reading frame is required for hardware-enforced dispensing.');
        }

        const grossWeight = round4(Number(payload.grossWeight ?? qtyIssued));
        const tareWeight = round4(Number(payload.tareWeight ?? 0));
        const netWeight = subtractWeightDecimal(grossWeight, tareWeight);
        const targetWeight = round4(Number(payload.targetWeight ?? qtyIssued));
        const toleranceMode = balanceConfig?.toleranceMode === 'ABSOLUTE' ? 'ABSOLUTE' : 'PERCENT';
        const toleranceValue = Number(payload.toleranceValue ?? balanceConfig?.toleranceValue ?? 1);

        const tolResult = evaluateWeightTolerance({
          netWeight,
          targetWeight,
          toleranceMode,
          toleranceValue,
        });

        if (!tolResult.withinTolerance) {
          if (isSuperAdminOrRoot(user)) {
            recordOverrideBypass(`weighing_tolerance:${netWeight}_vs_${targetWeight}`);
          } else {
            throw new BadRequestError(
              `Net dispensed weight (${netWeight} ${batch.uom}) is outside tolerance band [${tolResult.minAllowed} – ${tolResult.maxAllowed} ${batch.uom}]. Dispensing blocked.`
            );
          }
        }

        if (netWeight <= 0) {
          throw new BadRequestError('Captured Net Dispensed Weight must be greater than zero.');
        }
        if (netWeight > batch.qty) {
          if (isSuperAdminOrRoot(user)) {
            recordOverrideBypass(`stock_out_negative_inventory:${batch.batchNumber}`);
          } else {
            throw new BadRequestError('Captured Net Dispensed Weight exceeds available batch stock or is invalid.');
          }
        }

        dispensingBalanceFields = {
          balanceId: equipmentAsset?.equipmentCode || balanceConfig?.balanceCode || balanceId,
          calibrationDueDate: gate.calibrationDueDate,
          rawBalanceReading: rawReading,
          rawBalanceUnit: String(payload.rawBalanceUnit || balanceConfig?.defaultUnit || batch.uom),
          grossWeight,
          tareWeight,
          netWeight,
          targetWeight,
          toleranceStatus: tolResult.status,
          captureMode,
          Capture_Mode: captureMode,
          Server_Timestamp: serverTimestamp,
          fromLocationId,
        };

        newWeightAuditLog = {
          id: makeId('dsplog'),
          organisation_id: orgId,
          dispensing_id: dspId,
          dispenseNumber: dspNo,
          batchNumber: batch.batchNumber,
          materialCode: batch.materialCode,
          materialName: batch.materialName,
          materialType: batch.materialType,
          productionOrderNo: String(payload.productionOrderNo || ''),
          balance_id: dispensingBalanceFields.balanceId!,
          calibration_due_date: gate.calibrationDueDate,
          daily_verification_status:
            !gate.allowed && isSuperAdminOrRoot(user) ? 'OVERRIDE' : gate.dailyVerificationStatus,
          operator_id: user.id,
          operator_name: user.name,
          raw_balance_reading: rawReading,
          raw_balance_unit: dispensingBalanceFields.rawBalanceUnit!,
          captured_gross_weight: grossWeight,
          captured_tare_weight: tareWeight,
          captured_net_weight: netWeight,
          unit: batch.uom,
          target_weight: targetWeight,
          tolerance_mode: toleranceMode,
          tolerance_value: toleranceValue,
          tolerance_min: tolResult.minAllowed,
          tolerance_max: tolResult.maxAllowed,
          tolerance_status: tolResult.status,
          capture_mode: captureMode,
          Capture_Mode: captureMode,
          Server_Timestamp: serverTimestamp,
          server_timestamp: serverTimestamp,
        };
      }

      const effectiveQty = dispensingBalanceFields.netWeight ?? qtyIssued;
      const remainingBatchQty = round4(sub4(batch.qty, effectiveQty));
      const totalRemaining = db.stockBatches
        .filter((b) => b.organisation_id === orgId && b.materialCode === batch.materialCode && b.qcStatus === 'UNRESTRICTED_USE')
        .reduce((acc, b) => acc + (b.id === batch.id ? remainingBatchQty : b.qty), 0);
      const hasOpenPr = db.purchaseRequisitions.some(
        (p) => p.organisation_id === orgId && p.materialCode === batch.materialCode && (p.status === 'DRAFT' || p.status === 'PENDING_APPROVAL' || p.status === 'APPROVED')
      );
      let autoPr: PurchaseRequisition | null = null;
      if (totalRemaining < batch.reorderLevel && !hasOpenPr) {
        const prNo = `PR-${new Date().getFullYear()}-${Math.floor(400 + Math.random() * 590)}`;
        autoPr = {
          id: makeId('pr'),
          organisation_id: orgId,
          prNumber: prNo,
          materialCode: batch.materialCode,
          materialName: batch.materialName,
          qty: Math.max(batch.reorderLevel * 2, 500),
          uom: batch.uom,
          estimatedUnitCost: batch.unitCost,
          requiredDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          department: 'Warehouse & Logistics (WM)',
          sourceTrigger: 'WM_REORDER_AUTO',
          status: 'DRAFT',
          createdAt: serverTimestamp,
        };
      }
      const dispensing: MaterialDispensing = {
        id: dspId,
        organisation_id: orgId,
        dispenseNumber: dspNo,
        batchNumber: batch.batchNumber,
        materialCode: batch.materialCode,
        materialName: batch.materialName,
        qtyIssued: effectiveQty,
        uom: batch.uom,
        productionOrderNo: payload.productionOrderNo,
        issuedBy: user.name,
        issuedAt: serverTimestamp,
        ...dispensingBalanceFields,
      };
      const ledgerEntry: StockLedgerEntry = {
        id: makeId('stkl'),
        organisation_id: orgId,
        action: 'DISPENSING_ISSUE',
        Production_Batch_No: String(payload.productionOrderNo || ''),
        Dispensing_ID: dspId,
        dispenseNumber: dspNo,
        Material_Code: batch.materialCode,
        materialName: batch.materialName,
        Material_Batch_No: batch.batchNumber,
        From_Location_ID: fromLocationId,
        Deducted_Qty: effectiveQty,
        uom: batch.uom,
        Remaining_Batch_Balance: remainingBatchQty,
        Capture_Mode: dispensingBalanceFields.Capture_Mode,
        Overridden_By_User_ID: dispensingBalanceFields.Overridden_By_User_ID,
        Overridden_By_Role: dispensingBalanceFields.Overridden_By_Role,
        issuedBy: user.name,
        Server_Timestamp: serverTimestamp,
      };
      return {
        db: {
          ...db,
          stockBatches: db.stockBatches.map((b) => (b.id === batch.id ? { ...b, qty: remainingBatchQty } : b)),
          dispensings: [dispensing, ...db.dispensings],
          stockLedger: [ledgerEntry, ...(db.stockLedger ?? [])],
          dispensingAuditLogs: newWeightAuditLog
            ? [newWeightAuditLog, ...(db.dispensingAuditLogs ?? [])]
            : db.dispensingAuditLogs ?? [],
          purchaseRequisitions: autoPr ? [autoPr, ...db.purchaseRequisitions] : db.purchaseRequisitions,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: autoPr ? 'SAP WM -> MM' : 'SAP WM',
            action: autoPr ? 'AUTOMATION' : 'UPDATE',
            recordRef: dspNo,
            oldValue: `${batch.batchNumber} @ ${fromLocationId}: ${batch.qty} ${batch.uom}`,
            newValue: newWeightAuditLog
              ? `Balance ${newWeightAuditLog.balance_id} (${newWeightAuditLog.capture_mode}) · Net ${effectiveQty} ${batch.uom} [Gross ${newWeightAuditLog.captured_gross_weight} / Tare ${newWeightAuditLog.captured_tare_weight}] · ${newWeightAuditLog.tolerance_status} · ${payload.productionOrderNo}${autoPr ? ` · Draft ${autoPr.prNumber}` : ''}`
              : autoPr
              ? `Dispensed ${effectiveQty} -> Balance ${remainingBatchQty}. Low stock triggered Draft ${autoPr.prNumber}`
              : `Dispensed ${effectiveQty} ${batch.uom} to ${payload.productionOrderNo}`,
            isOverride: isManualAdminOverride,
            bypassedRule: isManualAdminOverride ? 'manual_weight_entry_override' : undefined,
          }),
        },
        message: autoPr
          ? `Dispensed ${effectiveQty} ${batch.uom}. Auto-generated Draft ${autoPr.prNumber} in SAP MM!`
          : `Dispensed ${effectiveQty} ${batch.uom} from ${batch.batchNumber} (${fromLocationId})${newWeightAuditLog ? ` via ${newWeightAuditLog.balance_id} (${newWeightAuditLog.capture_mode === 'MANUAL_SUPER_ADMIN_OVERRIDE' ? 'MANUAL_SUPER_ADMIN_OVERRIDE' : newWeightAuditLog.tolerance_status})` : ''}.`,
        result: dispensing,
      };
    }

    case 'postBomDispensing': {
      requirePriv(user, 'wm', 'edit');
      const productionOrderNo = String(payload.productionOrderNo || '').trim();
      if (!productionOrderNo) {
        throw new BadRequestError('Production Batch / Work Order number is required.');
      }
      const rawLines = Array.isArray(payload.lines) ? (payload.lines as Array<Record<string, unknown>>) : [];
      if (rawLines.length === 0) {
        throw new BadRequestError('At least one BOM dispensing allocation line is required.');
      }

      const activeOrg = db.organisations.find((o) => o.organisation_id === orgId);
      const industryProf = getIndustryProfile(activeOrg?.industry);
      const balanceRequired = Boolean(
        activeOrg?.schemaConfig?.featureFlags?.requireWeighingBalance ?? industryProf.requireWeighingBalance
      );

      const serverTimestamp = new Date().toISOString();
      const todayIso = serverTimestamp.slice(0, 10);

      // Phase 1: Validate every line atomically before mutating any stock record
      const requestedByBatchId = new Map<string, number>();
      const prepared: Array<{
        batch: WarehouseStockBatch;
        fromLocationId: string;
        effectiveQty: number;
        grossWeight: number;
        tareWeight: number;
        targetWeight: number;
        captureMode: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE' | 'MANUAL_NON_BALANCE';
        balanceId?: string;
        calibrationDueDate?: string;
        rawBalanceReading?: string;
        rawBalanceUnit?: string;
        toleranceMode: 'PERCENT' | 'ABSOLUTE';
        toleranceValue: number;
        toleranceMin: number;
        toleranceMax: number;
        toleranceStatus: 'WITHIN_TOLERANCE' | 'OUT_OF_TOLERANCE';
        dailyVerificationStatus: 'PASSED' | 'PENDING' | 'FAILED' | 'OVERRIDE';
        isOverride: boolean;
      }> = [];

      let anyOverride = false;

      for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i];
        const batchId = String(line.batchId || '').trim();
        const batch = db.stockBatches.find((b) => b.id === batchId && b.organisation_id === orgId);
        if (!batch) {
          throw new BadRequestError(`Line ${i + 1}: Selected batch/location not found.`);
        }
        const fromLocationId = `${batch.rackZone} / ${batch.binLocation}`;
        if (batch.qcStatus !== 'UNRESTRICTED_USE') {
          if (isSuperAdminOrRoot(user)) {
            recordOverrideBypass(`bom_qc_status_gate:${batch.batchNumber}:${batch.qcStatus}`);
            anyOverride = true;
          } else {
            throw new BadRequestError(
              `Line ${i + 1} (${batch.materialCode} / ${batch.batchNumber}): status is ${batch.qcStatus}. Only APPROVED/UNRESTRICTED_USE stock can be dispensed.`
            );
          }
        }

        const requestedMode = String(line.captureMode || '').trim();
        const isManualOverride = requestedMode === 'MANUAL_SUPER_ADMIN_OVERRIDE';
        if (isManualOverride && !isSuperAdminOrRoot(user)) {
          throw new ForbiddenError(
            `Line ${i + 1}: Manual weight entry override is strictly restricted to Super Admin and Super-Super Admin roles.`
          );
        }

        const fallbackQty = round4(Number(line.netWeight ?? line.qtyIssued ?? 0));
        const grossWeight = round4(Number(line.grossWeight ?? fallbackQty));
        const tareWeight = round4(Number(line.tareWeight ?? 0));
        const targetWeight = round4(Number(line.targetQty ?? line.targetWeight ?? fallbackQty));
        const tolVal = Number(line.toleranceValue ?? 1);

        let effectiveQty = fallbackQty;
        let captureMode: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE' | 'MANUAL_NON_BALANCE' =
          'MANUAL_NON_BALANCE';
        let balanceId: string | undefined;
        let calibrationDueDate: string | undefined;
        let rawBalanceReading: string | undefined;
        let rawBalanceUnit: string | undefined;
        let toleranceMode: 'PERCENT' | 'ABSOLUTE' = 'PERCENT';
        let toleranceValue = tolVal;
        let toleranceMin = targetWeight;
        let toleranceMax = targetWeight;
        let toleranceStatus: 'WITHIN_TOLERANCE' | 'OUT_OF_TOLERANCE' = 'WITHIN_TOLERANCE';
        let dailyVerificationStatus: 'PASSED' | 'PENDING' | 'FAILED' | 'OVERRIDE' = 'PASSED';

        if (isManualOverride) {
          effectiveQty =
            Number.isFinite(Number(line.netWeight)) && Number(line.netWeight) > 0
              ? round4(Number(line.netWeight))
              : subtractWeightDecimal(grossWeight, tareWeight);
          if (!Number.isFinite(effectiveQty) || effectiveQty <= 0) {
            throw new BadRequestError(`Line ${i + 1}: Manual override net weight must be greater than zero.`);
          }
          const tol = evaluateWeightTolerance({
            netWeight: effectiveQty,
            targetWeight: targetWeight > 0 ? targetWeight : effectiveQty,
            toleranceMode: 'PERCENT',
            toleranceValue: tolVal,
          });
          toleranceMin = tol.minAllowed;
          toleranceMax = tol.maxAllowed;
          toleranceStatus = tol.status;
          captureMode = 'MANUAL_SUPER_ADMIN_OVERRIDE';
          balanceId = String(line.balanceId || 'MANUAL-OVERRIDE').trim() || 'MANUAL-OVERRIDE';
          calibrationDueDate = todayIso;
          rawBalanceReading = String(
            line.rawBalanceReading || `MANUAL_OVERRIDE G=${grossWeight} T=${tareWeight} N=${effectiveQty} ${batch.uom}`
          );
          rawBalanceUnit = String(line.rawBalanceUnit || batch.uom);
          dailyVerificationStatus = 'OVERRIDE';
          anyOverride = true;
          recordOverrideBypass(`bom_manual_weight_override:${batch.batchNumber}`);
        } else if (balanceRequired || line.balanceId) {
          const bId = String(line.balanceId || '').trim();
          if (!bId) {
            throw new BadRequestError(
              `Line ${i + 1} (${batch.materialCode}): Weighing balance hardware capture is required.`
            );
          }
          const cm = requestedMode === 'SIMULATOR_DEMO' ? 'SIMULATOR_DEMO' : 'HARDWARE';
          if (cm === 'SIMULATOR_DEMO' && !user.isGuest && !isSuperSuperAdmin(user)) {
            throw new ForbiddenError('Balance Simulator mode is restricted to Guest Mode or Super-Super Admin.');
          }
          const balanceConfig = (db.weighingBalances ?? []).find(
            (w) => w.organisation_id === orgId && (w.balanceCode === bId || w.id === bId || w.equipmentId === bId)
          );
          const equipmentAsset = db.equipment.find(
            (e) =>
              e.organisation_id === orgId &&
              (e.equipmentCode === bId ||
                e.id === bId ||
                (balanceConfig?.equipmentId && e.id === balanceConfig.equipmentId) ||
                (balanceConfig?.balanceCode && e.equipmentCode === balanceConfig.balanceCode))
          );
          const gate = validateBalanceCalibration(
            equipmentAsset,
            (db.calibrationRecords ?? []).filter((c) => c.organisation_id === orgId),
            todayIso
          );
          if (!gate.allowed) {
            if (isSuperAdminOrRoot(user)) {
              recordOverrideBypass(`bom_calibration_gate:${bId}`);
              anyOverride = true;
            } else {
              throw new BadRequestError(`Line ${i + 1}: Weighing balance ${bId} blocked: ${gate.reasons.join(' ')}`);
            }
          }
          const rawFrame = String(line.rawBalanceReading || '').trim();
          if (!rawFrame) {
            throw new BadRequestError(`Line ${i + 1}: Raw balance reading frame is required.`);
          }
          effectiveQty = subtractWeightDecimal(grossWeight, tareWeight);
          if (!Number.isFinite(effectiveQty) || effectiveQty <= 0) {
            throw new BadRequestError(`Line ${i + 1}: Captured net weight must be greater than zero.`);
          }
          toleranceMode = balanceConfig?.toleranceMode === 'ABSOLUTE' ? 'ABSOLUTE' : 'PERCENT';
          toleranceValue = Number(line.toleranceValue ?? balanceConfig?.toleranceValue ?? 1);
          const tol = evaluateWeightTolerance({
            netWeight: effectiveQty,
            targetWeight: targetWeight > 0 ? targetWeight : effectiveQty,
            toleranceMode,
            toleranceValue,
          });
          if (!tol.withinTolerance) {
            if (isSuperAdminOrRoot(user)) {
              recordOverrideBypass(`bom_weighing_tolerance:${batch.batchNumber}`);
              anyOverride = true;
            } else {
              throw new BadRequestError(
                `Line ${i + 1} (${batch.materialCode}): Net weight ${effectiveQty} ${batch.uom} is outside tolerance [${tol.minAllowed} – ${tol.maxAllowed} ${batch.uom}].`
              );
            }
          }
          captureMode = cm;
          balanceId = equipmentAsset?.equipmentCode || balanceConfig?.balanceCode || bId;
          calibrationDueDate = gate.calibrationDueDate;
          rawBalanceReading = rawFrame;
          rawBalanceUnit = String(line.rawBalanceUnit || balanceConfig?.defaultUnit || batch.uom);
          toleranceMin = tol.minAllowed;
          toleranceMax = tol.maxAllowed;
          toleranceStatus = tol.status;
          dailyVerificationStatus =
            !gate.allowed && isSuperAdminOrRoot(user) ? 'OVERRIDE' : gate.dailyVerificationStatus;
        } else {
          if (!Number.isFinite(effectiveQty) || effectiveQty <= 0) {
            throw new BadRequestError(`Line ${i + 1} (${batch.materialCode}): Dispense quantity must be greater than zero.`);
          }
        }

        const totalForBatch = round4((requestedByBatchId.get(batch.id) ?? 0) + effectiveQty);
        requestedByBatchId.set(batch.id, totalForBatch);
        if (totalForBatch > batch.qty) {
          if (isSuperAdminOrRoot(user)) {
            recordOverrideBypass(`bom_stock_out:${batch.batchNumber}@${fromLocationId}`);
            anyOverride = true;
          } else {
            throw new BadRequestError(
              `Insufficient stock for ${batch.materialCode} Batch ${batch.batchNumber} @ ${fromLocationId}: requested ${totalForBatch} ${batch.uom}, available ${batch.qty} ${batch.uom}.`
            );
          }
        }

        prepared.push({
          batch,
          fromLocationId,
          effectiveQty,
          grossWeight,
          tareWeight,
          targetWeight: targetWeight > 0 ? targetWeight : effectiveQty,
          captureMode,
          balanceId,
          calibrationDueDate,
          rawBalanceReading,
          rawBalanceUnit,
          toleranceMode,
          toleranceValue,
          toleranceMin,
          toleranceMax,
          toleranceStatus,
          dailyVerificationStatus,
          isOverride: isManualOverride,
        });
      }

      // Phase 2: Atomic batch-wise & location-wise stock deduction + immutable ledger writes
      const workingStock = new Map<string, number>();
      for (const b of db.stockBatches) {
        if (b.organisation_id === orgId) workingStock.set(b.id, b.qty);
      }

      const newDispensings: MaterialDispensing[] = [];
      const newLedgerEntries: StockLedgerEntry[] = [];
      const newWeightLogs: DispensingWeightAuditLog[] = [];
      const touchedMaterialCodes = new Set<string>();
      const year = new Date().getFullYear();

      prepared.forEach((item, idx) => {
        const currentQty = workingStock.get(item.batch.id) ?? item.batch.qty;
        const remainingQty = round4(sub4(currentQty, item.effectiveQty));
        workingStock.set(item.batch.id, remainingQty);
        touchedMaterialCodes.add(item.batch.materialCode);

        const dspId = makeId('dsp');
        const dspNo = `DSP-${year}-${Math.floor(200 + Math.random() * 790)}-${idx + 1}`;
        const overrideMeta = item.isOverride
          ? {
              Overridden_By_User_ID: user.id,
              Overridden_By_Role: user.roleTemplate,
            }
          : {};

        newDispensings.push({
          id: dspId,
          organisation_id: orgId,
          dispenseNumber: dspNo,
          batchNumber: item.batch.batchNumber,
          materialCode: item.batch.materialCode,
          materialName: item.batch.materialName,
          qtyIssued: item.effectiveQty,
          uom: item.batch.uom,
          productionOrderNo,
          issuedBy: user.name,
          issuedAt: serverTimestamp,
          balanceId: item.balanceId,
          calibrationDueDate: item.calibrationDueDate,
          rawBalanceReading: item.rawBalanceReading,
          rawBalanceUnit: item.rawBalanceUnit,
          grossWeight: item.grossWeight,
          tareWeight: item.tareWeight,
          netWeight: item.effectiveQty,
          targetWeight: item.targetWeight,
          toleranceStatus: item.toleranceStatus,
          captureMode: item.captureMode,
          Capture_Mode: item.captureMode,
          Server_Timestamp: serverTimestamp,
          fromLocationId: item.fromLocationId,
          ...overrideMeta,
        });

        newLedgerEntries.push({
          id: makeId('stkl'),
          organisation_id: orgId,
          action: 'DISPENSING_ISSUE',
          Production_Batch_No: productionOrderNo,
          Dispensing_ID: dspId,
          dispenseNumber: dspNo,
          Material_Code: item.batch.materialCode,
          materialName: item.batch.materialName,
          Material_Batch_No: item.batch.batchNumber,
          From_Location_ID: item.fromLocationId,
          Deducted_Qty: item.effectiveQty,
          uom: item.batch.uom,
          Remaining_Batch_Balance: remainingQty,
          Capture_Mode: item.captureMode,
          issuedBy: user.name,
          Server_Timestamp: serverTimestamp,
          ...overrideMeta,
        });

        if (item.balanceId || item.isOverride) {
          newWeightLogs.push({
            id: makeId('dsplog'),
            organisation_id: orgId,
            dispensing_id: dspId,
            dispenseNumber: dspNo,
            batchNumber: item.batch.batchNumber,
            materialCode: item.batch.materialCode,
            materialName: item.batch.materialName,
            materialType: item.batch.materialType,
            productionOrderNo,
            balance_id: item.balanceId || 'MANUAL-OVERRIDE',
            calibration_due_date: item.calibrationDueDate || todayIso,
            daily_verification_status: item.dailyVerificationStatus,
            operator_id: user.id,
            operator_name: user.name,
            raw_balance_reading: item.rawBalanceReading || '',
            raw_balance_unit: item.rawBalanceUnit || item.batch.uom,
            captured_gross_weight: item.grossWeight,
            captured_tare_weight: item.tareWeight,
            captured_net_weight: item.effectiveQty,
            unit: item.batch.uom,
            target_weight: item.targetWeight,
            tolerance_mode: item.toleranceMode,
            tolerance_value: item.toleranceValue,
            tolerance_min: item.toleranceMin,
            tolerance_max: item.toleranceMax,
            tolerance_status: item.toleranceStatus,
            capture_mode:
              item.captureMode === 'MANUAL_NON_BALANCE' ? 'HARDWARE' : item.captureMode,
            Capture_Mode:
              item.captureMode === 'MANUAL_NON_BALANCE' ? 'HARDWARE' : item.captureMode,
            Server_Timestamp: serverTimestamp,
            server_timestamp: serverTimestamp,
            ...overrideMeta,
          });
        }
      });

      const updatedBatches = db.stockBatches.map((b) =>
        b.organisation_id === orgId && workingStock.has(b.id)
          ? { ...b, qty: workingStock.get(b.id)! }
          : b
      );

      // Deduplicated reorder check per materialCode
      const autoPrs: PurchaseRequisition[] = [];
      for (const matCode of touchedMaterialCodes) {
        const sampleBatch = updatedBatches.find(
          (b) => b.organisation_id === orgId && b.materialCode === matCode
        );
        if (!sampleBatch) continue;
        const totalRem = updatedBatches
          .filter(
            (b) =>
              b.organisation_id === orgId &&
              b.materialCode === matCode &&
              b.qcStatus === 'UNRESTRICTED_USE'
          )
          .reduce((acc, b) => acc + b.qty, 0);
        const hasOpenPr = db.purchaseRequisitions.some(
          (p) =>
            p.organisation_id === orgId &&
            p.materialCode === matCode &&
            (p.status === 'DRAFT' || p.status === 'PENDING_APPROVAL' || p.status === 'APPROVED')
        );
        if (totalRem < sampleBatch.reorderLevel && !hasOpenPr) {
          autoPrs.push({
            id: makeId('pr'),
            organisation_id: orgId,
            prNumber: `PR-${year}-${Math.floor(400 + Math.random() * 590)}`,
            materialCode: sampleBatch.materialCode,
            materialName: sampleBatch.materialName,
            qty: Math.max(sampleBatch.reorderLevel * 2, 500),
            uom: sampleBatch.uom,
            estimatedUnitCost: sampleBatch.unitCost,
            requiredDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
            department: 'Warehouse & Logistics (WM)',
            sourceTrigger: 'WM_REORDER_AUTO',
            status: 'DRAFT',
            createdAt: serverTimestamp,
          });
        }
      }

      return {
        db: {
          ...db,
          stockBatches: updatedBatches,
          dispensings: [...newDispensings, ...db.dispensings],
          stockLedger: [...newLedgerEntries, ...(db.stockLedger ?? [])],
          dispensingAuditLogs: [...newWeightLogs, ...(db.dispensingAuditLogs ?? [])],
          purchaseRequisitions: [...autoPrs, ...db.purchaseRequisitions],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: autoPrs.length > 0 ? 'SAP WM -> MM' : 'SAP WM',
            action: autoPrs.length > 0 ? 'AUTOMATION' : 'UPDATE',
            recordRef: productionOrderNo,
            oldValue: `${prepared.length} BOM batch-location line(s) reserved`,
            newValue: `BOM Dispensing Posted (${newDispensings.length} issue lines, ${newLedgerEntries.length} DISPENSING_ISSUE ledger entries)${anyOverride ? ' · MANUAL_SUPER_ADMIN_OVERRIDE' : ''}${autoPrs.length > 0 ? ` · Draft PRs: ${autoPrs.map((p) => p.prNumber).join(', ')}` : ''}`,
            isOverride: anyOverride,
            bypassedRule: anyOverride ? 'bom_dispensing_admin_override' : undefined,
          }),
        },
        message: `Posted ${newDispensings.length} BOM dispensing line(s) for ${productionOrderNo} with batch/location stock deduction & ledger entries.${autoPrs.length > 0 ? ` Auto-created ${autoPrs.length} Draft PR(s).` : ''}`,
        result: { dispensings: newDispensings, stockLedger: newLedgerEntries, autoPrs },
      };
    }

    case 'saveWeighingBalanceConfig': {
      if (!isSuperSuperAdmin(user)) {
        throw new ForbiddenError('Only the Super-Super Admin can configure weighing balance hardware settings.');
      }
      const balanceCode = String(payload.balanceCode || '').trim().toUpperCase();
      const name = String(payload.name || '').trim();
      if (!balanceCode || !name) {
        throw new BadRequestError('Balance Code and Name are required.');
      }
      const presetKey = (
        payload.presetKey && payload.presetKey in BALANCE_PARSER_PRESETS
          ? payload.presetKey
          : 'CUSTOM_GENERIC'
      ) as BalancePresetKey;
      const preset = BALANCE_PARSER_PRESETS[presetKey];
      const connectionType = String(payload.connectionType || preset.connectionTypes[0]) as BalanceConnectionType;
      const allowedConn = new Set<string>([
        'WEB_SERIAL_RS232',
        'TCP_IP_BRIDGE',
        'WEBSOCKET_BRIDGE',
        'USB_HID',
      ]);
      if (!allowedConn.has(connectionType)) {
        throw new BadRequestError('Invalid balance connection protocol.');
      }

      const existingList = db.weighingBalances ?? [];
      const existing = existingList.find(
        (w) =>
          w.organisation_id === orgId &&
          (w.id === payload.id || w.balanceCode.toUpperCase() === balanceCode)
      );

      const saved: WeighingBalanceConfig = {
        id: existing?.id ?? makeId('wbal'),
        organisation_id: orgId,
        balanceCode,
        equipmentId: payload.equipmentId ? String(payload.equipmentId) : existing?.equipmentId,
        name,
        presetKey,
        brand: String(payload.brand || preset.brand),
        connectionType,
        baudRate: Number(payload.baudRate ?? preset.serialConfig.baudRate),
        dataBits: Number(payload.dataBits) === 7 ? 7 : 8,
        parity:
          payload.parity === 'even' || payload.parity === 'odd' ? payload.parity : 'none',
        stopBits: Number(payload.stopBits) === 2 ? 2 : 1,
        lineEnding: String(payload.lineEnding ?? preset.serialConfig.lineEnding),
        pollCommand: String(payload.pollCommand ?? preset.pollCommand),
        sampleFrame: String(payload.sampleFrame ?? preset.sampleFrame),
        unstableIndicator: String(payload.unstableIndicator ?? preset.unstableIndicator),
        regexPattern: String(payload.regexPattern || preset.regexPattern),
        bridgeUrl: payload.bridgeUrl ? String(payload.bridgeUrl).trim() : undefined,
        defaultUnit:
          payload.defaultUnit === 'mg' || payload.defaultUnit === 'kg' ? payload.defaultUnit : 'g',
        toleranceMode: payload.toleranceMode === 'ABSOLUTE' ? 'ABSOLUTE' : 'PERCENT',
        toleranceValue: Math.max(0, Number(payload.toleranceValue ?? 1)),
        active: payload.active !== false,
        updatedAt: new Date().toISOString(),
        updatedBy: user.name,
      };

      const nextList = existing
        ? existingList.map((w) => (w.id === existing.id ? saved : w))
        : [saved, ...existingList];

      return {
        db: {
          ...db,
          weighingBalances: nextList,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SUPER ADMIN / BALANCE SETUP',
            action: 'SUPER_SUPER_ADMIN_OVERRIDE',
            recordRef: saved.balanceCode,
            oldValue: existing ? `${existing.presetKey} · ${existing.connectionType}` : 'None',
            newValue: `${saved.presetKey} · ${saved.connectionType} · Tol ±${saved.toleranceValue}${saved.toleranceMode === 'PERCENT' ? '%' : ` ${saved.defaultUnit}`}`,
            isOverride: true,
          }),
        },
        message: `Weighing balance ${saved.balanceCode} (${saved.brand}) saved.`,
        result: saved,
      };
    }

    case 'deleteWeighingBalanceConfig': {
      if (!isSuperSuperAdmin(user)) {
        throw new ForbiddenError('Only the Super-Super Admin can remove weighing balance hardware configurations.');
      }
      const id = String(payload.id || '');
      const existing = (db.weighingBalances ?? []).find((w) => w.id === id && w.organisation_id === orgId);
      if (!existing) throw new BadRequestError('Weighing balance configuration not found.');
      return {
        db: {
          ...db,
          weighingBalances: (db.weighingBalances ?? []).filter((w) => w.id !== id),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SUPER ADMIN / BALANCE SETUP',
            action: 'SUPER_SUPER_ADMIN_OVERRIDE',
            recordRef: existing.balanceCode,
            oldValue: `${existing.brand} (${existing.connectionType})`,
            newValue: 'Removed balance configuration',
            isOverride: true,
          }),
        },
        message: `Removed balance configuration ${existing.balanceCode}.`,
      };
    }

    case 'addStockBatch': {
      requirePriv(user, 'wm', 'add');
      const item: WarehouseStockBatch = { ...payload, id: makeId('stk'), organisation_id: orgId };
      return {
        db: {
          ...db,
          stockBatches: [item, ...db.stockBatches],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM',
            action: 'CREATE',
            recordRef: item.batchNumber,
            oldValue: 'None',
            newValue: `${item.materialName} · ${item.qty} ${item.uom}`,
          }),
        },
        message: `Batch ${item.batchNumber} added.`,
      };
    }

    // ---------------- PP ----------------
    case 'createBom': {
      requirePriv(user, 'pp', 'add');
      const item: BomFormula = { ...payload, id: makeId('bom'), organisation_id: orgId };
      return {
        db: {
          ...db,
          boms: [item, ...db.boms],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP',
            action: 'CREATE',
            recordRef: item.bomCode,
            oldValue: 'None',
            newValue: `${item.productName}`,
          }),
        },
        message: `BOM ${item.bomCode} created.`,
      };
    }

    case 'runMrpCheck': {
      requirePriv(user, 'pp', 'add');
      const bom = db.boms.find((b) => b.id === payload.bomId && b.organisation_id === orgId);
      if (!bom) throw new BadRequestError('BOM not found.');
      const targetBatches = Number(payload.targetBatches || 1);
      const createdPrs: string[] = [];
      const newPrObjects: PurchaseRequisition[] = [];
      for (const comp of bom.components) {
        const requiredQty = comp.qtyPerBatch * targetBatches;
        const available = db.stockBatches
          .filter((s) => s.organisation_id === orgId && s.materialCode === comp.materialCode && s.qcStatus === 'UNRESTRICTED_USE')
          .reduce((acc, s) => acc + s.qty, 0);
        if (available < requiredQty) {
          const shortfall = Math.ceil(requiredQty - available);
          const prNumber = `PR-${new Date().getFullYear()}-${Math.floor(500 + Math.random() * 480)}`;
          createdPrs.push(prNumber);
          newPrObjects.push({
            id: makeId('pr'),
            organisation_id: orgId,
            prNumber,
            materialCode: comp.materialCode,
            materialName: comp.materialName,
            qty: shortfall,
            uom: comp.uom,
            estimatedUnitCost: 450,
            requiredDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
            department: 'Production & Packing (PP)',
            sourceTrigger: 'PP_MRP_AUTO',
            status: 'DRAFT',
            createdAt: new Date().toISOString(),
          });
        }
      }
      if (newPrObjects.length === 0) {
        return { db, message: `MRP Check passed: 100% components available for ${targetBatches} batch(es).`, result: { shortages: 0, createdPrs: [] } };
      }
      return {
        db: {
          ...db,
          purchaseRequisitions: [...newPrObjects, ...db.purchaseRequisitions],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP -> MM',
            action: 'AUTOMATION',
            recordRef: bom.bomCode,
            oldValue: `${targetBatches} batch(es) MRP`,
            newValue: `Generated ${createdPrs.length} shortage PR(s): ${createdPrs.join(', ')}`,
          }),
        },
        message: `MRP detected ${createdPrs.length} shortage(s) and generated Draft PR(s): ${createdPrs.join(', ')}`,
        result: { shortages: createdPrs.length, createdPrs },
      };
    }

    case 'createProductionOrder': {
      requirePriv(user, 'pp', 'add');
      const bom = db.boms.find((b) => b.id === payload.bomId && b.organisation_id === orgId);
      const eqp = db.equipment.find((e) => e.id === payload.equipmentId && e.organisation_id === orgId);
      if (!bom || !eqp) throw new BadRequestError('BOM / MFR or Equipment not found.');
      if (eqp.operationalStatus === 'BREAKDOWN' || eqp.calibrationStatus === 'OVERDUE') {
        if (isSuperAdminOrRoot(user)) {
          recordOverrideBypass(`equipment_gate:${eqp.equipmentCode}:${eqp.operationalStatus}/${eqp.calibrationStatus}`);
        } else {
          throw new BadRequestError(
            `Blocked by SAP PM: ${eqp.equipmentCode} (${eqp.name}) has ${
              eqp.operationalStatus === 'BREAKDOWN' ? 'Active Breakdown' : 'Overdue Calibration'
            }.`
          );
        }
      }
      const orderNo = `PRO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const bmrNo = `BMR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const issueSlipNo = `MIS-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const plannedQty = Math.max(1, Number(payload.plannedQty || bom.batchSize));
      const scaleFactor = plannedQty / Math.max(1, bom.batchSize);

      const rawOverrides: Array<Partial<ProductionIngredientLine>> = Array.isArray(payload.ingredientOverrides)
        ? payload.ingredientOverrides
        : [];
      const ingredientDispensing: ProductionIngredientLine[] = bom.components.map((c) => {
        const ov = rawOverrides.find((o) => o.materialCode === c.materialCode);
        const isApi = Boolean(ov?.isApi ?? c.isApi);
        const stdQty = Number((ov?.standardQty ?? c.qtyPerBatch * scaleFactor).toFixed(4));
        const potencyPct = isApi ? Number(ov?.potencyPct ?? c.defaultPotencyPct ?? 100) : 100;
        const lodPct = isApi ? Number(ov?.lodPct ?? c.defaultLodPct ?? 0) : 0;
        const actualDispensedQty = isApi
          ? calculateAdjustedDispensingQty(stdQty, potencyPct, lodPct)
          : stdQty;
        const matchedBatch = db.stockBatches.find(
          (b) =>
            b.organisation_id === orgId &&
            b.materialCode === c.materialCode &&
            b.qcStatus === 'UNRESTRICTED_USE'
        );
        return {
          materialCode: c.materialCode,
          materialName: c.materialName,
          materialType: c.materialType,
          isApi,
          standardQty: stdQty,
          uom: c.uom,
          potencyPct,
          lodPct,
          actualDispensedQty,
          batchNumber: ov?.batchNumber || matchedBatch?.batchNumber,
          arNumber: ov?.arNumber || matchedBatch?.arNumber,
        };
      });

      const prodOrder: ProductionOrder = {
        id: makeId('pro'),
        organisation_id: orgId,
        orderNumber: orderNo,
        productCode: bom.productCode,
        productName: bom.productName,
        bomCode: bom.bomCode,
        mfrCode: payload.mfrCode || bom.mfrCode,
        issueSlipNo,
        plannedQty,
        uom: bom.uom,
        batchNumber: payload.batchNumber,
        equipmentId: eqp.id,
        equipmentName: eqp.name,
        linkedSalesOrderNo: payload.linkedSalesOrderNo || undefined,
        sourceTrigger: payload.linkedSalesOrderNo ? 'SD_SHORTAGE_AUTO' : 'MANUAL',
        status: 'IN_PRODUCTION',
        yieldPct: 0,
        scheduledDate: payload.scheduledDate,
        ingredientDispensing,
      };
      const bmr: BmrRecord = {
        id: makeId('bmr'),
        organisation_id: orgId,
        bmrNumber: bmrNo,
        productionOrderNo: orderNo,
        productName: bom.productName,
        batchNumber: payload.batchNumber,
        equipmentId: eqp.id,
        lineCleared: true,
        lineClearanceBy: user.name,
        theoreticalYield: plannedQty,
        actualYield: 0,
        yieldPct: 0,
        status: 'IN_PROGRESS',
      };
      return {
        db: {
          ...db,
          productionOrders: [prodOrder, ...db.productionOrders],
          bmrs: [bmr, ...db.bmrs],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP',
            action: 'CREATE',
            recordRef: orderNo,
            oldValue: 'None',
            newValue: `${bom.productName} Batch ${payload.batchNumber} · ${bom.mfrCode || bom.bomCode} · Slip ${issueSlipNo} (${ingredientDispensing.filter((i) => i.isApi).length} API potency-adjusted)`,
          }),
        },
        message: `Production Order ${orderNo}, BMR ${bmrNo} & Material Issue Slip ${issueSlipNo} released.`,
      };
    }

    case 'completeProductionOrder': {
      requirePriv(user, 'pp', 'edit');
      const prod = db.productionOrders.find((p) => p.id === payload.prodOrderId && p.organisation_id === orgId);
      if (!prod) throw new BadRequestError('Production Order not found.');
      const actualYield = Number(payload.actualYield);
      const yieldPct = Number(((actualYield / Math.max(1, prod.plannedQty)) * 100).toFixed(1));
      const bprNo = `BPR-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const fgQcLotNo = `QC-FG-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const mfgDate = new Date().toISOString().slice(0, 10);
      const expDate = new Date(Date.now() + 730 * 86400000).toISOString().slice(0, 10);

      const newBpr: BprRecord = {
        id: makeId('bpr'),
        organisation_id: orgId,
        bprNumber: bprNo,
        productionOrderNo: prod.orderNumber,
        productName: prod.productName,
        batchNumber: prod.batchNumber,
        packSize: payload.packSize,
        packedUnits: actualYield,
        qrPayload: `ORG=${orgId}|PROD=${prod.productCode}|BATCH=${prod.batchNumber}|EXP=${expDate}`,
        mfgDate,
        expDate,
        status: 'COMPLETED_FG_HOLD',
      };
      const newFgBatch: WarehouseStockBatch = {
        id: makeId('stk'),
        organisation_id: orgId,
        batchNumber: prod.batchNumber,
        materialCode: prod.productCode,
        materialName: prod.productName,
        materialType: 'FG',
        binLocation: 'BIN-FG-HOLD',
        rackZone: 'FG-QUARANTINE',
        qty: actualYield,
        uom: prod.uom,
        reorderLevel: 500,
        unitCost: 110,
        receivedDate: mfgDate,
        mfgDate,
        expiryDate: expDate,
        qcStatus: 'QUALITY_HOLD',
      };
      const newQcLot: QcInspectionLot = {
        id: makeId('qc'),
        organisation_id: orgId,
        lotNumber: fgQcLotNo,
        sourceType: 'PP_FG_BMR',
        sourceRef: prod.orderNumber,
        materialCode: prod.productCode,
        materialName: prod.productName,
        batchNumber: prod.batchNumber,
        sampleQty: `20 ${prod.uom} (Composite FG)`,
        status: 'IN_TESTING',
        parameters: [
          { name: 'Assay / Potency', specMin: 95.0, specMax: 105.0, unit: '%', observed: 99.4, passed: true },
          { name: 'Uniformity / Weight', specMin: 90.0, specMax: 110.0, unit: '%', observed: 98.9, passed: true },
          { name: 'Packaging & Seal Integrity', specMin: 1, specMax: 1, unit: 'Pass=1', observed: 1, passed: true },
        ],
      };
      return {
        db: {
          ...db,
          productionOrders: db.productionOrders.map((p) =>
            p.id === prod.id ? { ...p, status: 'COMPLETED_FG_HOLD', yieldPct } : p
          ),
          bmrs: db.bmrs.map((b) =>
            b.productionOrderNo === prod.orderNumber && b.organisation_id === orgId
              ? { ...b, actualYield, yieldPct, status: 'COMPLETED', completedAt: new Date().toISOString() }
              : b
          ),
          bprs: [newBpr, ...db.bprs],
          stockBatches: [newFgBatch, ...db.stockBatches],
          qcLots: [newQcLot, ...db.qcLots],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP -> WM/QM',
            action: 'AUTOMATION',
            recordRef: prod.orderNumber,
            oldValue: 'IN_PRODUCTION',
            newValue: `FG ${prod.batchNumber} (${actualYield} ${prod.uom}) moved to WM QUALITY_HOLD & created ${fgQcLotNo}`,
          }),
        },
        message: `Production ${prod.orderNumber} completed (${yieldPct}% yield)! FG Batch ${prod.batchNumber} placed on QUALITY_HOLD.`,
      };
    }

    // ---------------- SD ----------------
    case 'createCampaign': {
      requirePriv(user, 'sd', 'add');
      const item: MarketingCampaign = { ...payload, id: makeId('cmp'), organisation_id: orgId };
      return { db: { ...db, campaigns: [item, ...db.campaigns] }, message: `Campaign ${item.campaignCode} saved.` };
    }

    case 'createCustomer': {
      requirePriv(user, 'sd', 'add');
      if (payload?.gstin && String(payload.gstin).trim()) {
        const g = validateGstinFormat(payload.gstin);
        if (!g.valid) throw new BadRequestError(`Invalid Customer GSTIN: ${g.reason}`);
      }
      const item: Customer = {
        ...payload,
        gstin: payload?.gstin ? String(payload.gstin).trim().toUpperCase() : payload?.gstin,
        id: makeId('cust'),
        organisation_id: orgId,
      };
      return {
        db: {
          ...db,
          customers: [item, ...db.customers],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD',
            action: 'CREATE',
            recordRef: item.code,
            oldValue: 'None',
            newValue: `${item.name}`,
          }),
        },
        message: `Customer ${item.code} created.`,
      };
    }

    case 'createQuotation': {
      requirePriv(user, 'sd', 'add');
      const quoteNumber = `QT-${new Date().getFullYear()}-${Math.floor(110 + Math.random() * 880)}`;
      const item: Quotation = { ...payload, id: makeId('qt'), organisation_id: orgId, quoteNumber, status: 'OPEN' };
      return { db: { ...db, quotations: [item, ...db.quotations] }, message: `Quotation ${quoteNumber} issued.` };
    }

    case 'createSalesOrder': {
      requirePriv(user, 'sd', 'add');
      const cust = db.customers.find((c) => c.id === payload.customerId && c.organisation_id === orgId);
      if (!cust) throw new BadRequestError('Customer not found.');
      const custPoNo = payload.customerPoNumber ? String(payload.customerPoNumber).trim() : '';
      if (
        custPoNo &&
        db.salesOrders.some(
          (o) => o.organisation_id === orgId && o.customerId === cust.id && o.customerPoNumber === custPoNo
        )
      ) {
        throw new BadRequestError(`Duplicate Customer PO blocked: ${custPoNo} already exists for ${cust.name}.`);
      }
      const soNo = `SO-${new Date().getFullYear()}-${Math.floor(910 + Math.random() * 85)}`;
      const atp = calculateSdAtp(db, orgId, String(payload.productCode || ''), Number(payload.qty));
      const availFg = atp.unrestrictedValidQty;
      const qty = Number(payload.qty);
      const sufficient = availFg >= qty;
      const pricing = calculateSdPricing({
        conditions: (db.sdPricingConditions ?? []).filter((c) => c.organisation_id === orgId),
        customerId: cust.id,
        materialCode: String(payload.productCode || ''),
        qty,
        fallbackUnitPrice: Number(payload.unitPrice),
        manualDiscountPct: Number(payload.discountPct || 0),
        freightAmount: Number(payload.freightAmount || 0),
        gstRatePct: Number(payload.gstRatePct ?? 12),
        buyerStateCode: cust.stateCode || '27',
        customerType: cust.customerType || 'DOMESTIC',
      });
      const creditExp = calculateCustomerCreditExposure(db, orgId, cust.id);
      const creditExceeded =
        cust.status === 'CREDIT_HOLD' ||
        (creditExp !== null && cust.creditLimit > 0 && creditExp.totalExposure + pricing.taxableAmount > cust.creditLimit);
      let autoProd: ProductionOrder | null = null;
      let autoBmr: BmrRecord | null = null;
      if (!sufficient) {
        const bom = db.boms.find((b) => b.organisation_id === orgId && b.productCode === payload.productCode) ?? db.boms[0];
        const eqp = db.equipment.find((e) => e.organisation_id === orgId && e.operationalStatus === 'AVAILABLE' && e.calibrationStatus !== 'OVERDUE') ?? db.equipment[0];
        const prodNo = `PRO-${new Date().getFullYear()}-${Math.floor(300 + Math.random() * 690)}`;
        const bNo = `FG-B-${Math.floor(400 + Math.random() * 590)}`;
        autoProd = {
          id: makeId('pro'),
          organisation_id: orgId,
          orderNumber: prodNo,
          productCode: payload.productCode,
          productName: payload.productName,
          bomCode: bom?.bomCode || 'BOM-STD-01',
          plannedQty: Math.max(qty - availFg, 100),
          uom: payload.uom,
          batchNumber: bNo,
          equipmentId: eqp?.id || 'eqp-auto',
          equipmentName: eqp?.name || 'Primary Production Line',
          linkedSalesOrderNo: soNo,
          sourceTrigger: 'SD_SHORTAGE_AUTO',
          status: 'PLANNED',
          yieldPct: 0,
          scheduledDate: new Date().toISOString().slice(0, 10),
        };
        autoBmr = {
          id: makeId('bmr'),
          organisation_id: orgId,
          bmrNumber: `BMR-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`,
          productionOrderNo: prodNo,
          productName: payload.productName,
          batchNumber: bNo,
          equipmentId: eqp?.id || 'eqp-auto',
          lineCleared: false,
          lineClearanceBy: 'Pending QA',
          theoreticalYield: autoProd.plannedQty,
          actualYield: 0,
          yieldPct: 0,
          status: 'IN_PROGRESS',
        };
      }
      const so: SalesOrder = {
        id: makeId('so'),
        organisation_id: orgId,
        soNumber: soNo,
        customerId: cust.id,
        customerName: cust.name,
        productCode: payload.productCode,
        productName: payload.productName,
        qty,
        uom: payload.uom,
        unitPrice: round4(pricing.baseUnitPrice),
        totalAmount: round2(pricing.taxableAmount),
        stockCheckResult: sufficient ? 'SUFFICIENT_STOCK' : 'PRODUCTION_TRIGGERED',
        linkedProductionOrderNo: autoProd?.orderNumber,
        status: sufficient ? 'READY_TO_DISPATCH' : 'AWAITING_PRODUCTION',
        orderDate: new Date().toISOString().slice(0, 10),
        orderType: payload.orderType || 'STANDARD',
        customerPoNumber: custPoNo || undefined,
        requestedDeliveryDate: payload.requestedDeliveryDate || undefined,
        discountPct: Number(payload.discountPct || 0),
        gstRatePct: pricing.gstRatePct,
        gstType: pricing.gstType,
        cgstAmount: pricing.cgstAmount,
        sgstAmount: pricing.sgstAmount,
        igstAmount: pricing.igstAmount,
        freightAmount: Number(payload.freightAmount || 0),
        creditBlocked: creditExceeded,
        creditBlockReason: creditExceeded
          ? cust.status === 'CREDIT_HOLD'
            ? 'Customer is on CREDIT_HOLD'
            : `Exposure exceeds credit limit ₹${cust.creditLimit.toLocaleString('en-IN')}`
          : undefined,
        pricingBreakdown: pricing.breakdown,
      };
      return {
        db: {
          ...db,
          salesOrders: [so, ...db.salesOrders],
          quotations: payload.quotationId
            ? db.quotations.map((q) => (q.id === payload.quotationId ? { ...q, status: 'CONVERTED_TO_SO' } : q))
            : db.quotations,
          productionOrders: autoProd ? [autoProd, ...db.productionOrders] : db.productionOrders,
          bmrs: autoBmr ? [autoBmr, ...db.bmrs] : db.bmrs,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: sufficient ? 'SAP SD' : 'SAP SD -> PP',
            action: sufficient ? 'CREATE' : 'AUTOMATION',
            recordRef: soNo,
            oldValue: `FG Stock Check (${availFg} ${payload.uom})`,
            newValue: sufficient ? `READY_TO_DISPATCH` : `Shortfall triggered PP ${autoProd?.orderNumber}`,
          }),
        },
        message: sufficient
          ? `Sales Order ${soNo} confirmed! Sufficient FG stock ready for dispatch.`
          : `Sales Order ${soNo} created! FG shortfall auto-triggered PP Order ${autoProd?.orderNumber}.`,
      };
    }

    case 'dispatchSalesOrder': {
      requirePriv(user, 'sd', 'edit');
      const so = db.salesOrders.find((s) => s.id === payload.soId && s.organisation_id === orgId);
      const cust = so ? db.customers.find((c) => c.id === so.customerId && c.organisation_id === orgId) : null;
      if (!so) throw new BadRequestError('Sales Order not found.');
      if (so.status === 'DISPATCHED') {
        throw new BadRequestError(`Sales Order ${so.soNumber} has already been dispatched.`);
      }
      const fgBatch = db.stockBatches
        .filter((b) => b.organisation_id === orgId && b.materialCode === so.productCode && b.qcStatus === 'UNRESTRICTED_USE' && b.qty > 0)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
      const challanNo = `DC-${new Date().getFullYear()}-${Math.floor(780 + Math.random() * 210)}`;
      const gpOutNo = `GP-OUT-${new Date().getFullYear()}-${Math.floor(110 + Math.random() * 880)}`;
      const invNo = `INV-${new Date().getFullYear()}-${Math.floor(890 + Math.random() * 100)}`;
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(1500 + Math.random() * 8400)}`;
      const gstAmount = Math.round(so.totalAmount * 0.12);
      const totalReceivable = so.totalAmount + gstAmount;

      const challan: DispatchChallan = {
        id: makeId('dc'),
        organisation_id: orgId,
        challanNumber: challanNo,
        soNumber: so.soNumber,
        customerName: so.customerName,
        productName: so.productName,
        batchNumber: fgBatch?.batchNumber || 'FG-ALLOC-01',
        qtyDispatched: so.qty,
        uom: so.uom,
        vehicleNumber: payload.vehicleNumber,
        gatePassNo: gpOutNo,
        invoiceNumber: invNo,
        dispatchedAt: new Date().toISOString(),
      };
      const outGatePass: MaterialGatePass = {
        id: makeId('mgp'),
        organisation_id: orgId,
        gatePassNo: gpOutNo,
        direction: 'OUTWARD_DISPATCH',
        linkedDocNo: challanNo,
        partyName: so.customerName,
        materialSummary: so.productName,
        qtyText: `${so.qty} ${so.uom}`,
        vehicleNumber: payload.vehicleNumber,
        status: 'DISPATCHED_OUT',
        timestamp: new Date().toISOString(),
      };
      const arInv: ArInvoice = {
        id: makeId('ar'),
        organisation_id: orgId,
        invoiceNumber: invNo,
        soNumber: so.soNumber,
        challanNumber: challanNo,
        customerName: so.customerName,
        customerGstin: cust?.gstin || '27AAACC0000A1Z5',
        taxableAmount: so.totalAmount,
        gstAmount,
        totalReceivable,
        dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        status: 'UNPAID',
      };
      const glRev: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: new Date().toISOString().slice(0, 10),
        accountCode: '400100',
        accountName: 'Sales Revenue & Output GST',
        costCenterCode: 'CC-SD-01',
        debit: 0,
        credit: totalReceivable,
        narration: `${invNo} against ${so.soNumber} (${so.customerName})`,
        sourceModule: 'SD',
      };
      const glArDebit: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: new Date().toISOString().slice(0, 10),
        accountCode: '120100',
        accountName: 'Accounts Receivable — Trade',
        costCenterCode: 'CC-SD-01',
        debit: totalReceivable,
        credit: 0,
        narration: `${invNo} trade receivable for ${so.soNumber} (${so.customerName})`,
        sourceModule: 'SD',
      };
      return {
        db: {
          ...db,
          salesOrders: db.salesOrders.map((s) => (s.id === so.id ? { ...s, status: 'DISPATCHED' } : s)),
          stockBatches: fgBatch
            ? db.stockBatches.map((b) => (b.id === fgBatch.id ? { ...b, qty: Math.max(0, b.qty - so.qty) } : b))
            : db.stockBatches,
          dispatches: [challan, ...db.dispatches],
          materialGatePasses: [outGatePass, ...db.materialGatePasses],
          arInvoices: [arInv, ...db.arInvoices],
          glEntries: [glArDebit, glRev, ...db.glEntries],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> Gate/FI',
            action: 'AUTOMATION',
            recordRef: challanNo,
            oldValue: `${so.soNumber} ${so.status}`,
            newValue: `Dispatched · Gate ${gpOutNo} · AR ${invNo} (₹${totalReceivable.toLocaleString('en-IN')})`,
            cfrPart11Meaning: 'Dispatch & Double-Entry Revenue Recognition',
          }),
        },
        message: `Dispatched ${so.soNumber}! Created Outward Gate Pass ${gpOutNo} & GST Invoice ${invNo}.`,
      };
    }

    // ---------------- FI & CO ----------------
    case 'createGlEntry': {
      requirePriv(user, 'fi', 'add');
      const debit = round2(Number(payload?.debit ?? 0));
      const credit = round2(Number(payload?.credit ?? 0));
      const accountCode = String(payload?.accountCode || '').trim();
      const accountName = String(payload?.accountName || '').trim();
      const narration = String(payload?.narration || '').trim();
      if (!accountCode || !accountName) {
        throw new BadRequestError('Account Code and Account Name are required for a GL journal entry.');
      }
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
        throw new BadRequestError('Debit and Credit amounts must be valid non-negative numbers.');
      }
      if (debit === 0 && credit === 0) {
        throw new BadRequestError('GL Journal entry must have a non-zero Debit or Credit amount.');
      }
      if (debit > 0 && credit > 0 && debit !== credit) {
        throw new BadRequestError(
          `Double-entry check failed: Debit (₹${debit.toFixed(2)}) must equal Credit (₹${credit.toFixed(2)}) on a single combined journal line.`
        );
      }
      const entryNumber = String(payload?.entryNumber || `JV-${new Date().getFullYear()}-${Math.floor(2000 + Math.random() * 7900)}`).trim();
      const entry: GlJournalEntry = {
        ...payload,
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber,
        accountCode,
        accountName,
        narration: narration || `${accountCode} ${accountName}`,
        debit,
        credit,
      };
      return {
        db: {
          ...db,
          glEntries: [entry, ...db.glEntries],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI',
            action: 'CREATE',
            recordRef: entryNumber,
            oldValue: 'None',
            newValue: `${entry.accountCode} ${entry.accountName} (DR ${debit.toFixed(2)} / CR ${credit.toFixed(2)})`,
          }),
        },
        message: `GL Journal ${entryNumber} posted.`,
      };
    }

    case 'createCostCenter': {
      requirePriv(user, 'co', 'add');
      const cc: CostCenter = { ...payload, id: makeId('cc'), organisation_id: orgId };
      return { db: { ...db, costCenters: [cc, ...db.costCenters] }, message: `Cost Center ${cc.code} created.` };
    }

    case 'markApPaid':
    case 'recordVendorPayment': {
      requirePriv(user, 'fi', 'approve');
      const ap = db.apInvoices.find((a) => a.id === payload.apId && a.organisation_id === orgId);
      if (!ap) throw new BadRequestError('AP Bill not found.');
      if (ap.status === 'PAID') {
        throw new BadRequestError(`AP Bill ${ap.billNumber} is already marked PAID.`);
      }
      if (ap.paymentBlocked) {
        throw new BadRequestError(
          `Payment blocked for ${ap.billNumber}: ${ap.blockReason || ap.threeWayMatchStatus || 'Resolve MIRO/QC block first.'}`
        );
      }
      assertMakerChecker(user, ap, ap.billNumber);
      const totalDue = round2(Number(ap.totalPayable || ap.amount || 0));
      const alreadyPaid = round2(Number(ap.paidAmount || 0));
      const remainingDue = round2(Math.max(0, totalDue - alreadyPaid));
      const requestedPay = payload.paymentAmount !== undefined ? round2(Number(payload.paymentAmount)) : remainingDue;
      if (!Number.isFinite(requestedPay) || requestedPay <= 0 || requestedPay > remainingDue + 0.01) {
        throw new BadRequestError(
          `Invalid payment amount ₹${requestedPay}. Outstanding balance is ₹${remainingDue.toLocaleString('en-IN')}.`
        );
      }
      const settlementAmount = Math.min(requestedPay, remainingDue);
      assertFinancialApprovalCap(user, settlementAmount, ap.billNumber);
      const newPaidTotal = round2(alreadyPaid + settlementAmount);
      const nextStatus: ApInvoice['status'] = newPaidTotal >= totalDue - 0.01 ? 'PAID' : 'PARTIAL_PAID';
      const nowIso = new Date().toISOString();
      const paymentDate = String(payload.paymentDate || nowIso.slice(0, 10));
      const paymentMethod = (['NEFT', 'RTGS', 'IMPS', 'BANK_TRANSFER', 'CHEQUE'].includes(payload.paymentMethod)
        ? payload.paymentMethod
        : 'NEFT') as VendorPaymentRecord['paymentMethod'];
      const utrNumber = String(payload.utrNumber || `UTR-${Date.now().toString(36).toUpperCase()}`).trim();
      const bankReference = String(payload.bankReference || `BNK-${new Date().getFullYear()}`).trim();
      const paymentDocNo = `PAY-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const jvNo = `JV-PAY-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;

      // Resolve GL accounts dynamically via configurable OBYC rules
      const vendorReconAcct = resolveObycAccount(db, orgId, 'VENDOR_RECON', '*');
      const bankAcct = resolveObycAccount(db, orgId, 'BANK_CLEARING', '*');

      const paymentRec: VendorPaymentRecord = {
        id: makeId('vpay'),
        organisation_id: orgId,
        paymentDocNo,
        poNumber: ap.poNumber,
        billNumber: ap.billNumber,
        vendorName: ap.vendorName,
        paymentMethod,
        bankReference,
        utrNumber,
        paymentDate,
        amount: settlementAmount,
        fiDocNumber: jvNo,
        status: payload.bankCleared === false ? 'APPROVED' : 'BANK_CLEARED',
        approvedByUserId: user.id,
        approvedByName: user.name,
        createdAt: nowIso,
      };
      const glPayDr: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: paymentDate,
        accountCode: vendorReconAcct.accountCode,
        accountName: vendorReconAcct.accountName,
        costCenterCode: 'CC-FI-01',
        debit: settlementAmount,
        credit: 0,
        narration: `${paymentDocNo} (${paymentMethod} ${utrNumber}) settlement for ${ap.billNumber}`,
        sourceModule: 'FI',
      };
      const glPayCr: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: paymentDate,
        accountCode: bankAcct.accountCode,
        accountName: bankAcct.accountName,
        costCenterCode: 'CC-FI-01',
        debit: 0,
        credit: settlementAmount,
        narration: `Bank payout ${utrNumber} for ${ap.billNumber} (${ap.vendorName})`,
        sourceModule: 'FI',
      };
      const nextPoHistory = ap.poNumber
        ? appendPoHistory(db.poHistory, orgId, {
            poNumber: ap.poNumber,
            category: 'P_PAY',
            referenceDocNo: paymentDocNo,
            qty: 0,
            amount: settlementAmount,
            debitCredit: 'H',
            postingDate: paymentDate,
            note: `${paymentMethod} · UTR ${utrNumber}`,
            actorName: user.name,
          })
        : db.poHistory;
      const nextLinks = ap.poNumber
        ? appendP2pLink(db.p2pDocumentLinks, orgId, {
            chainRootDoc: ap.poNumber,
            stage: 'PAYMENT',
            docNumber: paymentDocNo,
            parentStage: 'INVOICE',
            parentDocNumber: ap.billNumber,
            status: paymentRec.status,
            amount: settlementAmount,
            actorName: user.name,
          })
        : db.p2pDocumentLinks;
      return {
        db: {
          ...db,
          apInvoices: db.apInvoices.map((a) =>
            a.id === ap.id
              ? {
                  ...a,
                  status: nextStatus,
                  paidAmount: newPaidTotal,
                  paymentMethod,
                  utrNumber,
                  bankReference,
                  paymentDate,
                  workflowStage: 'APPROVED',
                  approvedByUserId: user.id,
                  approvedByName: user.name,
                  approvedAt: nowIso,
                }
              : a
          ),
          vendorPayments: [paymentRec, ...(db.vendorPayments ?? [])],
          poHistory: nextPoHistory,
          p2pDocumentLinks: nextLinks,
          glEntries: [glPayDr, glPayCr, ...db.glEntries],
          e2eTraces: db.e2eTraces.map((tr) =>
            tr.traceCode === ap.poNumber && tr.organisation_id === orgId
              ? {
                  ...tr,
                  stages: tr.stages.map((st) =>
                    st.key === 'finance'
                      ? {
                          ...st,
                          status: nextStatus === 'PAID' ? 'COMPLETED' : 'IN_PROGRESS',
                          docRef: paymentDocNo,
                          detail: `${nextStatus} via ${paymentMethod} (${utrNumber})`,
                          updatedAt: paymentDate,
                        }
                      : st
                  ),
                }
              : tr
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI',
            action: 'APPROVE',
            recordRef: ap.billNumber,
            oldValue: ap.status,
            newValue: `${nextStatus} (${paymentDocNo} · ${paymentMethod} ${utrNumber} · ₹${settlementAmount.toLocaleString('en-IN')})`,
            createdByUserId: ap.createdByUserId,
            createdByName: ap.createdByName,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            makerUserId: ap.createdByUserId,
            checkerUserId: ap.checkedByUserId || user.id,
            cfrPart11Meaning: 'AP Invoice Payment Release Approved',
          }),
        },
        message: `Payment ${paymentDocNo} (${paymentMethod} ${utrNumber}) posted — ${ap.billNumber} is now ${nextStatus}.`,
        result: paymentRec,
      };
    }

    case 'verifyMiroInvoice': {
      requirePriv(user, 'fi', 'edit');
      const ap = db.apInvoices.find((a) => a.id === payload.apId && a.organisation_id === orgId);
      if (!ap) throw new BadRequestError('AP Invoice record not found.');
      const po = db.purchaseOrders.find((p) => p.poNumber === ap.poNumber && p.organisation_id === orgId);
      const grn = ap.grnNumber ? db.grns.find((g) => g.grnNumber === ap.grnNumber && g.organisation_id === orgId) : undefined;
      if (!po || !grn) {
        throw new BadRequestError('MIRO 3-way match requires linked PO and GRN records.');
      }
      const vendorInvoiceNo = String(payload.vendorInvoiceNo || '').trim();
      if (!vendorInvoiceNo) {
        throw new BadRequestError('Vendor Invoice Number is required for MIRO 3-way matching.');
      }
      // Duplicate vendor invoice check
      const dupInv = db.apInvoices.find(
        (other) =>
          other.id !== ap.id &&
          other.organisation_id === orgId &&
          other.vendorName.toLowerCase() === ap.vendorName.toLowerCase() &&
          other.vendorInvoiceNo?.toLowerCase() === vendorInvoiceNo.toLowerCase()
      );
      if (dupInv) {
        throw new BadRequestError(
          `Duplicate invoice blocked: ${vendorInvoiceNo} already booked under ${dupInv.billNumber}.`
        );
      }
      const billedQty = round4(Number(payload.billedQty ?? grn.qtyReceived));
      const billedUnitPrice = round4(Number(payload.billedUnitPrice ?? po.unitPrice));
      const priceTolPct = Number.isFinite(Number(payload.priceTolerancePct)) ? Number(payload.priceTolerancePct) : 2;
      const billedTaxable = round2(billedQty * billedUnitPrice);
      const billedGst = round2(Number(payload.billedGst ?? (billedTaxable * po.gstPct) / 100));
      const billedTotal = round2(billedTaxable + billedGst);
      const linkedQc = db.qcLots.find((q) => q.lotNumber === grn.qcLotNumber && q.organisation_id === orgId);

      let matchStatus: ApInvoice['threeWayMatchStatus'] = 'MATCHED';
      let paymentBlocked = false;
      let blockReason = '';
      if (linkedQc?.status === 'REJECTED') {
        matchStatus = 'BLOCKED_QC_REJECT';
        paymentBlocked = true;
        blockReason = `QC Lot ${linkedQc.lotNumber} rejected — hold payment pending RTV/credit memo.`;
      } else if (billedQty > grn.qtyReceived + 0.0001) {
        matchStatus = 'BLOCKED_QTY';
        paymentBlocked = true;
        blockReason = `Billed qty ${billedQty} exceeds GRN qty ${grn.qtyReceived}.`;
      } else if (po.unitPrice > 0 && (Math.abs(billedUnitPrice - po.unitPrice) / po.unitPrice) * 100 > priceTolPct) {
        matchStatus = 'BLOCKED_PRICE';
        paymentBlocked = true;
        blockReason = `Unit price ₹${billedUnitPrice} exceeds PO price ₹${po.unitPrice} tolerance (±${priceTolPct}%).`;
      }

      const nowIso = new Date().toISOString();
      const jvNo = `JV-MIRO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const wrxAcct = resolveObycAccount(db, orgId, 'WRX', '*');
      const vstAcct = resolveObycAccount(db, orgId, 'VST', '*');
      const vendorReconAcct = resolveObycAccount(db, orgId, 'VENDOR_RECON', '*');
      const prdAcct = resolveObycAccount(db, orgId, 'PRD', '*');
      const expectedTaxable = round2(billedQty * po.unitPrice);
      const priceDiff = round2(billedTaxable - expectedTaxable);

      const newEntries: GlJournalEntry[] = [];
      if (!paymentBlocked) {
        newEntries.push({
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: jvNo,
          postingDate: nowIso.slice(0, 10),
          accountCode: wrxAcct.accountCode,
          accountName: wrxAcct.accountName,
          costCenterCode: 'CC-FI-01',
          debit: expectedTaxable,
          credit: 0,
          narration: `MIRO ${vendorInvoiceNo} clearing GR/IR for ${grn.grnNumber}`,
          sourceModule: 'FI',
        });
        if (billedGst > 0) {
          newEntries.push({
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: jvNo,
            postingDate: nowIso.slice(0, 10),
            accountCode: vstAcct.accountCode,
            accountName: vstAcct.accountName,
            costCenterCode: 'CC-FI-01',
            debit: billedGst,
            credit: 0,
            narration: `MIRO ${vendorInvoiceNo} Input GST`,
            sourceModule: 'FI',
          });
        }
        if (Math.abs(priceDiff) >= 0.01) {
          newEntries.push({
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: jvNo,
            postingDate: nowIso.slice(0, 10),
            accountCode: prdAcct.accountCode,
            accountName: prdAcct.accountName,
            costCenterCode: 'CC-FI-01',
            debit: priceDiff > 0 ? priceDiff : 0,
            credit: priceDiff < 0 ? Math.abs(priceDiff) : 0,
            narration: `MIRO ${vendorInvoiceNo} price difference within tolerance`,
            sourceModule: 'FI',
          });
        }
        newEntries.push({
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: jvNo,
          postingDate: nowIso.slice(0, 10),
          accountCode: vendorReconAcct.accountCode,
          accountName: vendorReconAcct.accountName,
          costCenterCode: 'CC-FI-01',
          debit: 0,
          credit: billedTotal,
          narration: `MIRO ${vendorInvoiceNo} liability (${ap.vendorName})`,
          sourceModule: 'FI',
        });
      }

      const updatedAp: ApInvoice = {
        ...ap,
        vendorInvoiceNo,
        amount: billedTaxable,
        gstAmount: billedGst,
        totalPayable: billedTotal,
        fiDocNumber: paymentBlocked ? ap.fiDocNumber : jvNo,
        threeWayMatchStatus: matchStatus,
        paymentBlocked,
        blockReason: paymentBlocked ? blockReason : undefined,
        status: paymentBlocked ? 'OPEN' : 'APPROVED',
        createdByUserId: ap.createdByUserId || user.id,
        createdByName: ap.createdByName || user.name,
      };
      const nextPoHistory = appendPoHistory(db.poHistory, orgId, {
        poNumber: po.poNumber,
        category: 'Q_IR',
        referenceDocNo: vendorInvoiceNo,
        qty: billedQty,
        amount: billedTotal,
        debitCredit: 'S',
        postingDate: nowIso.slice(0, 10),
        note: paymentBlocked ? `BLOCKED: ${blockReason}` : `MIRO Matched (${jvNo})`,
        actorName: user.name,
      });
      const nextLinks = appendP2pLink(db.p2pDocumentLinks, orgId, {
        chainRootDoc: po.poNumber,
        stage: 'INVOICE',
        docNumber: ap.billNumber,
        parentStage: 'GRN',
        parentDocNumber: grn.grnNumber,
        status: paymentBlocked ? `BLOCKED_${matchStatus}` : 'MATCHED_READY_TO_PAY',
        amount: billedTotal,
        qty: billedQty,
        actorName: user.name,
      });
      return {
        db: {
          ...db,
          apInvoices: db.apInvoices.map((a) => (a.id === ap.id ? updatedAp : a)),
          purchaseOrders: db.purchaseOrders.map((p) =>
            p.id === po.id ? { ...p, invoicedQty: round4(Number(p.invoicedQty || 0) + billedQty) } : p
          ),
          glEntries: [...newEntries, ...db.glEntries],
          poHistory: nextPoHistory,
          p2pDocumentLinks: nextLinks,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM -> FI (MIRO)',
            action: paymentBlocked ? 'REJECT' : 'APPROVE',
            recordRef: ap.billNumber,
            oldValue: ap.threeWayMatchStatus || 'PENDING_INVOICE',
            newValue: paymentBlocked
              ? `${matchStatus} — ${blockReason}`
              : `MATCHED (${vendorInvoiceNo} · ${jvNo} · ₹${billedTotal.toLocaleString('en-IN')})`,
          }),
        },
        message: paymentBlocked
          ? `MIRO BLOCKED (${matchStatus}): ${blockReason}`
          : `MIRO 3-Way Match PASSED for ${vendorInvoiceNo}! Ready for payment.`,
        result: updatedAp,
      };
    }

    case 'upsertObycRule': {
      requirePriv(user, 'fi', 'approve');
      const txKey = String(payload.transactionKey || '').trim().toUpperCase() as ObycTransactionKey;
      const validKeys: ObycTransactionKey[] = ['BSX', 'WRX', 'GBB', 'PRD', 'FRE', 'KON', 'VST', 'VENDOR_RECON', 'BANK_CLEARING'];
      if (!validKeys.includes(txKey)) {
        throw new BadRequestError(`Unsupported OBYC transaction key: ${txKey}`);
      }
      const glAccountCode = String(payload.glAccountCode || '').trim();
      const glAccountName = String(payload.glAccountName || '').trim();
      if (!glAccountCode || !glAccountName) {
        throw new BadRequestError('GL Account Code and Name are required.');
      }
      const companyCode = String(payload.companyCode || '1000').trim();
      const valuationGroupCode = String(payload.valuationGroupCode || '0001').trim();
      const valuationClass = String(payload.valuationClass || '3000').trim();
      const movementType = String(payload.movementType || '*').trim();
      const nowIso = new Date().toISOString();
      const list = db.obycAccountRules ?? [];
      const existing = list.find(
        (r) =>
          r.organisation_id === orgId &&
          r.companyCode === companyCode &&
          r.valuationClass === valuationClass &&
          r.transactionKey === txKey &&
          r.movementType === movementType
      );
      const updatedRule: ObycAccountRule = existing
        ? { ...existing, glAccountCode, glAccountName, active: payload.active !== false, updatedByName: user.name, updatedAt: nowIso }
        : {
            id: makeId('obyc'),
            organisation_id: orgId,
            companyCode,
            valuationGroupCode,
            valuationClass,
            transactionKey: txKey,
            movementType,
            glAccountCode,
            glAccountName,
            active: payload.active !== false,
            updatedByName: user.name,
            updatedAt: nowIso,
          };
      const nextRules = existing ? list.map((r) => (r.id === existing.id ? updatedRule : r)) : [updatedRule, ...list];
      return {
        db: {
          ...db,
          obycAccountRules: nextRules,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP MM -> OBYC',
            action: 'UPDATE',
            recordRef: `${txKey}/${movementType}/${valuationClass}`,
            oldValue: existing ? `${existing.glAccountCode} ${existing.glAccountName}` : 'None',
            newValue: `${glAccountCode} ${glAccountName}`,
          }),
        },
        message: `OBYC rule ${txKey} (${movementType}) mapped to ${glAccountCode}.`,
        result: updatedRule,
      };
    }

    case 'markArCollected': {
      requirePriv(user, 'fi', 'approve');
      const ar = db.arInvoices.find((a) => a.id === payload.arId && a.organisation_id === orgId);
      if (!ar) throw new BadRequestError('AR Invoice not found.');
      if (ar.status === 'COLLECTED') {
        throw new BadRequestError(`AR Invoice ${ar.invoiceNumber} is already collected.`);
      }
      const nowIso = new Date().toISOString();
      const receiptAmount = round2(Number(ar.totalReceivable || ar.taxableAmount || 0));
      const jvNo = `JV-RCT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const glRctDr: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: nowIso.slice(0, 10),
        accountCode: '101100',
        accountName: 'Cash & Bank Receipts',
        costCenterCode: 'CC-FI-01',
        debit: receiptAmount,
        credit: 0,
        narration: `Customer receipt for ${ar.invoiceNumber} (${ar.customerName})`,
        sourceModule: 'FI',
      };
      const glRctCr: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: nowIso.slice(0, 10),
        accountCode: '120100',
        accountName: 'Accounts Receivable — Trade',
        costCenterCode: 'CC-FI-01',
        debit: 0,
        credit: receiptAmount,
        narration: `Receivable cleared for ${ar.invoiceNumber} (${ar.customerName})`,
        sourceModule: 'FI',
      };
      return {
        db: {
          ...db,
          arInvoices: db.arInvoices.map((a) => (a.id === ar.id ? { ...a, status: 'COLLECTED' } : a)),
          glEntries: [glRctDr, glRctCr, ...db.glEntries],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI',
            action: 'APPROVE',
            recordRef: ar.invoiceNumber,
            oldValue: ar.status,
            newValue: `COLLECTED (${jvNo} · ₹${receiptAmount.toLocaleString('en-IN')})`,
            cfrPart11Meaning: 'AR Customer Receipt Confirmed',
          }),
        },
        message: `AR Invoice ${ar.invoiceNumber} collected.`,
      };
    }

    // ---------------- QM ----------------
    case 'recordQcResults': {
      requirePriv(user, 'qm', 'edit');
      const evaluated = (payload.parameters as QcTestParameter[]).map((p) => ({
        ...p,
        passed: p.observed === null ? null : p.observed >= p.specMin && p.observed <= p.specMax,
      }));
      const arNumber = payload.arNumber ? String(payload.arNumber).trim() : undefined;
      const potencyPct =
        payload.potencyPct !== undefined && payload.potencyPct !== '' && Number.isFinite(Number(payload.potencyPct))
          ? Number(payload.potencyPct)
          : undefined;
      const lodPct =
        payload.lodPct !== undefined && payload.lodPct !== '' && Number.isFinite(Number(payload.lodPct))
          ? Number(payload.lodPct)
          : undefined;
      const targetLot = db.qcLots.find((l) => l.id === payload.lotId && l.organisation_id === orgId);
      if (!targetLot) throw new BadRequestError('QC Lot not found.');
      return {
        db: {
          ...db,
          qcLots: db.qcLots.map((l) =>
            l.id === payload.lotId && l.organisation_id === orgId
              ? {
                  ...l,
                  parameters: evaluated,
                  analystName: payload.analystName || user.name,
                  lastTestedByUserId: user.id,
                  arNumber: arNumber ?? l.arNumber,
                  potencyPct: potencyPct ?? l.potencyPct,
                  lodPct: lodPct ?? l.lodPct,
                  status: 'IN_TESTING',
                }
              : l
          ),
          stockBatches: targetLot
            ? db.stockBatches.map((b) =>
                b.batchNumber === targetLot.batchNumber && b.organisation_id === orgId
                  ? {
                      ...b,
                      arNumber: arNumber ?? b.arNumber,
                      potencyPct: potencyPct ?? b.potencyPct,
                      lodPct: lodPct ?? b.lodPct,
                    }
                  : b
              )
            : db.stockBatches,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP QM (LIMS)',
            action: 'UPDATE',
            recordRef: targetLot.lotNumber,
            oldValue: targetLot.status,
            newValue: `IN_TESTING${arNumber ? ` · AR ${arNumber}` : ''}`,
            makerUserId: user.id,
            cfrPart11Meaning: 'Analytical Test Observations Recorded',
          }),
        },
        message: 'QC test observations, Potency/LOD & AR No. saved.',
      };
    }

    case 'decideQcLot': {
      requirePriv(user, 'qm', 'approve');
      const lot = db.qcLots.find((l) => l.id === payload.lotId && l.organisation_id === orgId);
      if (!lot) throw new BadRequestError('QC Lot not found.');
      if (lot.status === 'RELEASED' || lot.status === 'REJECTED') {
        throw new BadRequestError(`QC Lot ${lot.lotNumber} is already finalized (${lot.status}).`);
      }
      assertMakerChecker(user, { createdByUserId: lot.lastTestedByUserId }, lot.lotNumber);
      const decision = payload.decision as 'RELEASED' | 'REJECTED';
      const coaNo = decision === 'RELEASED' ? `COA-${new Date().getFullYear()}-${Math.floor(110 + Math.random() * 880)}` : undefined;
      const newStockStatus = decision === 'RELEASED' ? 'UNRESTRICTED_USE' : 'REJECTED';
      const nowIso = new Date().toISOString();
      const linkedGrn = db.grns.find((g) => g.qcLotNumber === lot.lotNumber && g.organisation_id === orgId);
      const mvtType = decision === 'RELEASED' ? '321' : '344';
      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      const qcMatDoc: MaterialDocumentEntry | null = linkedGrn
        ? {
            id: makeId('mdoc'),
            organisation_id: orgId,
            matDocNumber,
            matDocYear,
            itemNo: 1,
            movementType: mvtType,
            stockCategory: decision === 'RELEASED' ? 'UNRESTRICTED' : 'REJECTED',
            materialCode: lot.materialCode,
            materialName: lot.materialName,
            batchNumber: lot.batchNumber,
            poNumber: linkedGrn.poNumber,
            grnNumber: linkedGrn.grnNumber,
            qcLotNumber: lot.lotNumber,
            qtySigned: linkedGrn.qtyReceived,
            uom: linkedGrn.uom,
            unitCost: linkedGrn.unitCost,
            amountLocal: round2(linkedGrn.qtyReceived * linkedGrn.unitCost),
            postingDate: nowIso.slice(0, 10),
            reasonText: `QA ${decision} (${mvtType})${coaNo ? ` · ${coaNo}` : ''}`,
            actorUserId: user.id,
            actorName: user.name,
            createdAt: nowIso,
          }
        : null;
      const nextPoHistory = linkedGrn
        ? appendPoHistory(db.poHistory, orgId, {
            poNumber: linkedGrn.poNumber,
            category: 'L_QC',
            movementType: mvtType,
            referenceDocNo: coaNo || lot.lotNumber,
            qty: linkedGrn.qtyReceived,
            amount: 0,
            debitCredit: 'S',
            postingDate: nowIso.slice(0, 10),
            note: `QA ${decision} -> ${newStockStatus} (${matDocNumber})`,
            actorName: user.name,
          })
        : db.poHistory;
      const nextLinks = linkedGrn
        ? appendP2pLink(db.p2pDocumentLinks, orgId, {
            chainRootDoc: linkedGrn.poNumber,
            stage: 'QC_LOT',
            docNumber: lot.lotNumber,
            parentStage: 'GRN',
            parentDocNumber: linkedGrn.grnNumber,
            status: decision,
            qty: linkedGrn.qtyReceived,
            actorName: user.name,
          })
        : db.p2pDocumentLinks;
      return {
        db: {
          ...db,
          qcLots: db.qcLots.map((l) =>
            l.id === lot.id
              ? { ...l, status: decision, coaNumber: coaNo, decidedAt: nowIso, analystName: l.analystName || user.name }
              : l
          ),
          stockBatches: db.stockBatches.map((b) =>
            b.batchNumber === lot.batchNumber && b.organisation_id === orgId ? { ...b, qcStatus: newStockStatus } : b
          ),
          grns: db.grns.map((g) =>
            g.qcLotNumber === lot.lotNumber && g.organisation_id === orgId
              ? { ...g, status: decision === 'RELEASED' ? 'QC_RELEASED' : 'QC_REJECTED' }
              : g
          ),
          // Automatically block vendor AP invoice if QA rejects the batch
          apInvoices:
            decision === 'REJECTED' && linkedGrn
              ? db.apInvoices.map((inv) =>
                  inv.grnNumber === linkedGrn.grnNumber && inv.organisation_id === orgId && inv.status !== 'PAID'
                    ? {
                        ...inv,
                        threeWayMatchStatus: 'BLOCKED_QC_REJECT',
                        paymentBlocked: true,
                        blockReason: `QA rejected batch ${lot.batchNumber} (${lot.lotNumber}). Hold payment until RTV/Credit Memo.`,
                      }
                    : inv
                )
              : db.apInvoices,
          materialDocuments: qcMatDoc ? [qcMatDoc, ...(db.materialDocuments ?? [])] : db.materialDocuments,
          poHistory: nextPoHistory,
          p2pDocumentLinks: nextLinks,
          productionOrders: db.productionOrders.map((p) =>
            p.batchNumber === lot.batchNumber && p.organisation_id === orgId && decision === 'RELEASED'
              ? { ...p, status: 'QC_RELEASED' }
              : p
          ),
          e2eTraces: db.e2eTraces.map((tr) =>
            tr.organisation_id === orgId && tr.stages.some((st) => st.key === 'qc' && st.docRef === lot.lotNumber)
              ? {
                  ...tr,
                  stages: tr.stages.map((st) =>
                    st.key === 'qc'
                      ? {
                          ...st,
                          status: decision === 'RELEASED' ? 'COMPLETED' : 'ON_HOLD',
                          docRef: coaNo || lot.lotNumber,
                          detail: `QA ${decision} -> ${newStockStatus} (MVT ${mvtType})`,
                          updatedAt: nowIso.slice(0, 10),
                        }
                      : st
                  ),
                }
              : tr
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP QM -> WM/FI',
            action: decision === 'RELEASED' ? 'APPROVE' : 'REJECT',
            recordRef: lot.lotNumber,
            oldValue: lot.status,
            newValue: `${newStockStatus} (MVT ${mvtType}${coaNo ? ` · ${coaNo}` : ''})${decision === 'REJECTED' ? ' · Linked AP payment-blocked' : ''}`,
            makerUserId: lot.lastTestedByUserId,
            checkerUserId: user.id,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            cfrPart11Meaning: `21 CFR Part 11 Batch Disposition (${decision})`,
          }),
        },
        message:
          decision === 'RELEASED'
            ? `Batch ${lot.batchNumber} RELEASED (${coaNo}, MVT 321)! Warehouse stock moved to UNRESTRICTED_USE.`
            : `Batch ${lot.batchNumber} REJECTED (MVT 344). Linked AP invoice auto-blocked from payment.`,
      };
    }

    case 'createSop': {
      requirePriv(user, 'qm', 'add');
      const nowIso = new Date().toISOString();
      const sopNumber = String(payload.sopNumber || `SOP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`).trim().toUpperCase();
      const version = String(payload.version || '1.0').trim();
      const title = String(payload.title || '').trim();
      if (!title) throw new BadRequestError('SOP title is required.');
      const dupVersion = db.sops.some(
        (s) => s.organisation_id === orgId && s.sopNumber.toUpperCase() === sopNumber && s.version === version
      );
      if (dupVersion) {
        throw new ConflictError(`SOP ${sopNumber} v${version} already exists in this organisation. Use Revise SOP for a new version.`);
      }
      const creationMode: 'AUTHORED' | 'UPLOADED' = payload.creationMode === 'UPLOADED' ? 'UPLOADED' : 'AUTHORED';
      const authoredContent = payload.authoredContent
        ? {
            purpose: String(payload.authoredContent.purpose || '').trim(),
            scope: String(payload.authoredContent.scope || '').trim(),
            responsibilities: String(payload.authoredContent.responsibilities || '').trim(),
            precautions: String(payload.authoredContent.precautions || '').trim(),
            materialsEquipment: String(payload.authoredContent.materialsEquipment || '').trim(),
            procedure: String(payload.authoredContent.procedure || '').trim(),
            references: String(payload.authoredContent.references || '').trim(),
            annexuresSummary: String(payload.authoredContent.annexuresSummary || '').trim(),
            revisionHistory: String(payload.authoredContent.revisionHistory || `v${version}: Initial draft`).trim(),
            lastEditedBy: user.name,
            lastEditedAt: nowIso,
          }
        : undefined;
      let linkedDocChecksum: string | undefined;
      if (payload.sopDocxId) {
        const doc = (db.documents ?? []).find(
          (d) => d.id === payload.sopDocxId && d.organisation_id === orgId && d.status === 'ACTIVE'
        );
        if (!doc) throw new BadRequestError('Linked SOP document file does not exist or is inactive in this organisation.');
        linkedDocChecksum = doc.sha256Checksum;
      }
      const annexures: SopAnnexureItem[] = Array.isArray(payload.annexures) ? payload.annexures : [];
      const item: SopDocument = {
        ...payload,
        id: makeId('sop'),
        organisation_id: orgId,
        sopNumber,
        version,
        title,
        creationMode,
        authoredContent,
        status: 'DRAFT',
        workflowStage: 'DRAFT',
        allowTraineeDownload: false,
        sopDocxId: payload.sopDocxId || undefined,
        sopDocxName: payload.sopDocxName || undefined,
        sopDocumentChecksum: linkedDocChecksum,
        annexures,
        preparedByUserId: user.id,
        preparedByName: user.name,
        preparedAt: nowIso,
        approvalTrail: [
          {
            stage: 'DRAFT',
            action: 'SUBMITTED',
            actorUserId: user.id,
            actorName: user.name,
            actorRole: user.roleTitle,
            timestamp: nowIso,
            remarks: String(
              payload.remarks ||
                (creationMode === 'UPLOADED'
                  ? 'Draft SOP initiated via controlled PDF/DOCX upload.'
                  : 'Draft SOP authored inside ERP structured editor.')
            ),
          },
        ],
      };
      return {
        db: {
          ...db,
          sops: [item, ...db.sops],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP QM (SOP EDMS)',
            action: 'CREATE',
            recordRef: `${sopNumber} v${version}`,
            oldValue: 'None',
            newValue: `DRAFT (${creationMode}) created by ${user.name} (awaiting sequential Dept → QA approval)`,
          }),
        },
        message: `SOP ${sopNumber} v${version} (${creationMode}) saved as DRAFT.`,
        result: item,
      };
    }

    case 'updateSopDraftContent': {
      requirePriv(user, 'qm', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const sop = db.sops.find((s) => s.id === payload.sopId && (unrestricted || s.organisation_id === orgId));
      if (!sop) throw new BadRequestError('SOP document not found.');
      if (sop.status !== 'DRAFT' && sop.status !== 'REJECTED') {
        throw new BadRequestError(
          `SOP ${sop.sopNumber} v${sop.version} is ${sop.status} and cannot be edited directly. Create a new revision instead.`
        );
      }
      const nowIso = new Date().toISOString();
      const c = payload.authoredContent || {};
      const nextContent = {
        purpose: String(c.purpose ?? sop.authoredContent?.purpose ?? '').trim(),
        scope: String(c.scope ?? sop.authoredContent?.scope ?? '').trim(),
        responsibilities: String(c.responsibilities ?? sop.authoredContent?.responsibilities ?? '').trim(),
        precautions: String(c.precautions ?? sop.authoredContent?.precautions ?? '').trim(),
        materialsEquipment: String(c.materialsEquipment ?? sop.authoredContent?.materialsEquipment ?? '').trim(),
        procedure: String(c.procedure ?? sop.authoredContent?.procedure ?? '').trim(),
        references: String(c.references ?? sop.authoredContent?.references ?? '').trim(),
        annexuresSummary: String(c.annexuresSummary ?? sop.authoredContent?.annexuresSummary ?? '').trim(),
        revisionHistory: String(c.revisionHistory ?? sop.authoredContent?.revisionHistory ?? '').trim(),
        lastEditedBy: user.name,
        lastEditedAt: nowIso,
      };
      const updatedSop: SopDocument = {
        ...sop,
        title: String(payload.title || sop.title).trim(),
        department: String(payload.department || sop.department).trim(),
        creationMode: sop.sopDocxId ? sop.creationMode : 'AUTHORED',
        authoredContent: nextContent,
        status: 'DRAFT',
        workflowStage: 'DRAFT',
      };
      return {
        db: {
          ...db,
          sops: db.sops.map((s) => (s.id === sop.id ? updatedSop : s)),
          auditLogs: appendServerAudit(db, user, sop.organisation_id, {
            module: 'SAP QM (SOP EDMS)',
            action: 'UPDATE',
            recordRef: `${sop.sopNumber} v${sop.version}`,
            oldValue: `${sop.status} content`,
            newValue: `Authored SOP draft updated by ${user.name}`,
          }),
        },
        message: `SOP ${sop.sopNumber} v${sop.version} draft content saved.`,
        result: updatedSop,
      };
    }

    case 'attachSopDocx': {
      requirePriv(user, 'qm', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const sop = db.sops.find((s) => s.id === payload.sopId && (unrestricted || s.organisation_id === orgId));
      if (!sop) throw new BadRequestError('SOP document not found.');
      const isAnnexure = Boolean(payload.isAnnexure);
      if (!isAnnexure && (sop.status === 'EFFECTIVE' || sop.status === 'SUPERSEDED' || sop.status === 'WITHDRAWN' || sop.status === 'OBSOLETE')) {
        throw new BadRequestError(
          `Cannot overwrite the main controlled file of ${sop.status} SOP ${sop.sopNumber} v${sop.version}. Use Revise SOP to issue a new revision.`
        );
      }
      const fileName = String(payload.fileName || '').trim();
      const lowerFile = fileName.toLowerCase();
      if (!lowerFile.endsWith('.docx') && !lowerFile.endsWith('.pdf')) {
        throw new BadRequestError('Strict format enforcement: only authorized PDF (.pdf) and Word (.docx) files are allowed for SOPs and Annexures.');
      }
      const docId = String(payload.docId || '').trim();
      const storedDoc = docId
        ? (db.documents ?? []).find((d) => d.id === docId && d.organisation_id === sop.organisation_id && d.status === 'ACTIVE')
        : undefined;
      if (!storedDoc) {
        throw new BadRequestError('Referenced uploaded document was not found or is inactive in this organisation.');
      }
      const nowIso = new Date().toISOString();
      const updatedSop: SopDocument = isAnnexure
        ? {
            ...sop,
            annexures: [
              ...(sop.annexures ?? []),
              {
                id: makeId('anx'),
                annexureNo: String(payload.annexureNo || `ANNEX-${(sop.annexures?.length ?? 0) + 1}`).trim(),
                title: String(payload.title || fileName).trim(),
                docId: storedDoc.id,
                fileName: storedDoc.fileName,
                checksum: storedDoc.sha256Checksum,
                uploadedAt: nowIso,
              },
            ],
          }
        : {
            ...sop,
            creationMode: 'UPLOADED',
            sopDocxId: storedDoc.id,
            sopDocxName: storedDoc.fileName,
            sopDocumentChecksum: storedDoc.sha256Checksum,
          };
      return {
        db: {
          ...db,
          sops: db.sops.map((s) => (s.id === sop.id ? updatedSop : s)),
          auditLogs: appendServerAudit(db, user, sop.organisation_id, {
            module: 'SAP QM (SOP EDMS)',
            action: 'UPDATE',
            recordRef: `${sop.sopNumber} v${sop.version}`,
            oldValue: isAnnexure ? 'Annexures list' : sop.sopDocxName || 'No file attached',
            newValue: `${isAnnexure ? 'Annexure' : 'SOP'} attached: ${storedDoc.fileName}${storedDoc.sha256Checksum ? ` (SHA256:${storedDoc.sha256Checksum.slice(0, 12)})` : ''}`,
          }),
        },
        message: `${isAnnexure ? 'Annexure' : 'SOP'} (${storedDoc.fileName}) linked to ${sop.sopNumber} v${sop.version}.`,
        result: updatedSop,
      };
    }

    case 'reviseSop': {
      requirePriv(user, 'qm', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const sourceSop = db.sops.find((s) => s.id === payload.sopId && (unrestricted || s.organisation_id === orgId));
      if (!sourceSop) throw new BadRequestError('Source SOP not found.');
      if (sourceSop.status !== 'EFFECTIVE' && sourceSop.status !== 'REVIEW_DUE') {
        throw new BadRequestError('Only EFFECTIVE or REVIEW_DUE SOPs can be revised into a new version.');
      }
      const nextVersion = String(payload.newVersion || '').trim() || `${(Number.parseFloat(sourceSop.version) + 1 || 2).toFixed(1)}`;
      const dup = db.sops.some(
        (s) => s.organisation_id === sourceSop.organisation_id && s.sopNumber === sourceSop.sopNumber && s.version === nextVersion
      );
      if (dup) throw new ConflictError(`Revision v${nextVersion} of ${sourceSop.sopNumber} already exists.`);
      const nowIso = new Date().toISOString();
      const linkedCcf = payload.changeControlId
        ? db.changeControls.find((c) => c.id === payload.changeControlId && c.organisation_id === sourceSop.organisation_id)
        : undefined;
      const newRevision: SopDocument = {
        ...sourceSop,
        id: makeId('sop'),
        version: nextVersion,
        status: 'DRAFT',
        workflowStage: 'DRAFT',
        supersedesSopId: sourceSop.id,
        supersededBySopId: undefined,
        linkedChangeControlId: linkedCcf?.id,
        linkedChangeControlNo: linkedCcf?.ccfNumber,
        retrainingImpactNote: String(payload.retrainingImpactNote || 'Revision retraining impact assessment required upon QA approval.').trim(),
        sopDocxId: payload.sopDocxId || undefined,
        sopDocxName: payload.sopDocxName || undefined,
        sopDocumentChecksum: undefined,
        authoredContent: sourceSop.authoredContent
          ? {
              ...sourceSop.authoredContent,
              revisionHistory: `${sourceSop.authoredContent.revisionHistory || ''}\nv${nextVersion}: Initiated revision (${String(payload.reason || 'Controlled revision').trim()})`.trim(),
              lastEditedBy: user.name,
              lastEditedAt: nowIso,
            }
          : undefined,
        preparedByUserId: user.id,
        preparedByName: user.name,
        preparedAt: nowIso,
        deptTechCheckedByUserId: undefined,
        deptTechCheckedByName: undefined,
        deptTechCheckedAt: undefined,
        deptHeadApprovedByUserId: undefined,
        deptHeadApprovedByName: undefined,
        deptHeadApprovedAt: undefined,
        qaReviewedByUserId: undefined,
        qaReviewedByName: undefined,
        qaReviewedAt: undefined,
        qaFinalApprovedByUserId: undefined,
        qaFinalApprovedByName: undefined,
        qaFinalApprovedAt: undefined,
        approvalTrail: [
          {
            stage: 'REVISION_INITIATED',
            action: 'SUBMITTED',
            actorUserId: user.id,
            actorName: user.name,
            actorRole: user.roleTitle,
            timestamp: nowIso,
            remarks: `Revised from v${sourceSop.version}: ${String(payload.reason || 'Periodic/Change Control revision').trim()}`,
          },
        ],
      };
      return {
        db: {
          ...db,
          sops: [newRevision, ...db.sops],
          auditLogs: appendServerAudit(db, user, sourceSop.organisation_id, {
            module: 'SAP QM (SOP EDMS)',
            action: 'CREATE',
            recordRef: `${newRevision.sopNumber} v${nextVersion}`,
            oldValue: `EFFECTIVE v${sourceSop.version}`,
            newValue: `DRAFT v${nextVersion} initiated (prior v${sourceSop.version} remains effective until QA release)${linkedCcf ? ` · ${linkedCcf.ccfNumber}` : ''}`,
          }),
        },
        message: `Revision ${newRevision.sopNumber} v${nextVersion} drafted. Existing v${sourceSop.version} remains EFFECTIVE until QA releases v${nextVersion}.`,
        result: newRevision,
      };
    }

    case 'transitionSopLifecycle': {
      requirePriv(user, 'qm', 'approve');
      const unrestricted = isSuperSuperAdmin(user);
      const sop = db.sops.find((s) => s.id === payload.sopId && (unrestricted || s.organisation_id === orgId));
      if (!sop) throw new BadRequestError('SOP document not found.');
      const targetStatus = String(payload.status || '').toUpperCase();
      const reason = String(payload.reason || '').trim();
      if (!reason) throw new BadRequestError('Mandatory reason is required for SOP lifecycle transitions.');
      if (targetStatus !== 'REVIEW_DUE' && targetStatus !== 'WITHDRAWN') {
        throw new BadRequestError('Supported lifecycle transitions: REVIEW_DUE, WITHDRAWN.');
      }
      if (targetStatus === 'REVIEW_DUE' && sop.status !== 'EFFECTIVE') {
        throw new BadRequestError('Only EFFECTIVE SOPs can be marked REVIEW_DUE.');
      }
      if (targetStatus === 'WITHDRAWN' && (sop.status === 'WITHDRAWN' || sop.status === 'SUPERSEDED')) {
        throw new BadRequestError(`SOP is already ${sop.status}.`);
      }
      const nowIso = new Date().toISOString();
      const updatedSop: SopDocument = {
        ...sop,
        status: targetStatus as SopDocument['status'],
        workflowStage: targetStatus as SopWorkflowStage,
        withdrawalReason: targetStatus === 'WITHDRAWN' ? reason : sop.withdrawalReason,
        approvalTrail: [
          ...(sop.approvalTrail ?? []),
          {
            stage: targetStatus as SopWorkflowStage,
            action: targetStatus as 'REVIEW_DUE' | 'WITHDRAWN',
            actorUserId: user.id,
            actorName: user.name,
            actorRole: user.roleTitle,
            timestamp: nowIso,
            remarks: reason,
          },
        ],
      };
      return {
        db: {
          ...db,
          sops: db.sops.map((s) => (s.id === sop.id ? updatedSop : s)),
          auditLogs: appendServerAudit(db, user, sop.organisation_id, {
            module: 'SAP QM (SOP EDMS)',
            action: 'UPDATE',
            recordRef: `${sop.sopNumber} v${sop.version}`,
            oldValue: sop.status,
            newValue: `${targetStatus}: ${reason}`,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
          }),
        },
        message: `SOP ${sop.sopNumber} v${sop.version} transitioned to ${targetStatus}.`,
        result: updatedSop,
      };
    }

    case 'toggleSopTraineeDownload': {
      const unrestricted = isSuperSuperAdmin(user);
      if (!unrestricted && !user.isSuperAdmin && !checkUserPrivilege(user, 'qm', 'approve') && !checkUserPrivilege(user, 'admin', 'approve')) {
        throw new ForbiddenError('Only Admin or QA Approver can change trainee SOP download rights.');
      }
      const sop = db.sops.find((s) => s.id === payload.sopId && (unrestricted || s.organisation_id === orgId));
      if (!sop) throw new BadRequestError('SOP document not found.');
      const nextVal = Boolean(payload.allowTraineeDownload);
      return {
        db: {
          ...db,
          sops: db.sops.map((s) => (s.id === sop.id ? { ...s, allowTraineeDownload: nextVal } : s)),
          auditLogs: appendServerAudit(db, user, sop.organisation_id, {
            module: 'SAP QM (SOP EDMS)',
            action: 'UPDATE',
            recordRef: sop.sopNumber,
            oldValue: `allowTraineeDownload: ${Boolean(sop.allowTraineeDownload)}`,
            newValue: `allowTraineeDownload: ${nextVal}`,
          }),
        },
        message: `Trainee download ${nextVal ? 'enabled' : 'disabled'} for ${sop.sopNumber}.`,
      };
    }

    case 'advanceSopApproval': {
      const unrestricted = isSuperSuperAdmin(user);
      const sop = db.sops.find((s) => s.id === payload.sopId && (unrestricted || s.organisation_id === orgId));
      if (!sop) throw new BadRequestError('SOP document not found.');
      const decision = String(payload.decision || 'APPROVE').toUpperCase() as 'APPROVE' | 'REJECT';
      const remarks = String(payload.remarks || '').trim() || (decision === 'REJECT' ? 'Returned for revision' : 'Reviewed & approved');
      const currentStage: SopWorkflowStage = sop.workflowStage || (sop.status === 'EFFECTIVE' ? 'FINAL_QA_APPROVED' : 'DRAFT');
      const nowIso = new Date().toISOString();

      if (
        sop.status === 'SUPERSEDED' ||
        sop.status === 'WITHDRAWN' ||
        sop.status === 'OBSOLETE'
      ) {
        throw new BadRequestError(`SOP ${sop.sopNumber} v${sop.version} is ${sop.status} and cannot be advanced.`);
      }
      if (currentStage === 'FINAL_QA_APPROVED' && !unrestricted) {
        throw new BadRequestError('SOP is already Final QA Approved and Effective.');
      }

      if (decision === 'REJECT') {
        if (!unrestricted && !checkUserPrivilege(user, 'qm', 'approve') && !checkUserPrivilege(user, 'qm', 'edit')) {
          throw new ForbiddenError('Approve or Edit privilege on QM required to return an SOP.');
        }
        const nextSop: SopDocument = {
          ...sop,
          status: 'REJECTED',
          workflowStage: 'REJECTED',
          approvalTrail: [
            ...(sop.approvalTrail ?? []),
            {
              stage: currentStage,
              action: 'REJECTED',
              actorUserId: user.id,
              actorName: user.name,
              actorRole: user.roleTitle,
              timestamp: nowIso,
              remarks,
            },
          ],
        };
        return {
          db: {
            ...db,
            sops: db.sops.map((s) => (s.id === sop.id ? nextSop : s)),
            auditLogs: appendServerAudit(db, user, sop.organisation_id, {
              module: 'SAP QM (SOP EDMS)',
              action: 'REJECT',
              recordRef: sop.sopNumber,
              oldValue: currentStage,
              newValue: `REJECTED: ${remarks}`,
            }),
          },
          message: `SOP ${sop.sopNumber} v${sop.version} rejected / returned for revision.`,
          result: nextSop,
        };
      }

      // Strict sequential 5-tier pipeline:
      // 1. DRAFT -> 2. DEPT_TECH_CHECK -> 3. DEPT_HEAD_APPROVAL -> 4. QA_REVIEW -> 5. FINAL_QA_APPROVED (EFFECTIVE)
      const stageOrder: SopWorkflowStage[] = [
        'DRAFT',
        'DEPT_TECH_CHECK',
        'DEPT_HEAD_APPROVAL',
        'QA_REVIEW',
        'FINAL_QA_APPROVED',
      ];
      const currentIdx = currentStage === 'REJECTED' ? 0 : stageOrder.indexOf(currentStage);
      if (currentIdx < 0 || currentIdx >= stageOrder.length - 1) {
        throw new BadRequestError('SOP cannot be advanced further.');
      }
      const nextStage = stageOrder[currentIdx + 1];

      // Check privileges per tier
      if (nextStage === 'DEPT_TECH_CHECK' || nextStage === 'DEPT_HEAD_APPROVAL') {
        if (!unrestricted && !checkUserPrivilege(user, 'qm', 'edit') && !checkUserPrivilege(user, 'qm', 'approve')) {
          throw new ForbiddenError('Department Technical Check / HOD approval requires QM Edit or Approve privilege.');
        }
      } else {
        requirePriv(user, 'qm', 'approve');
      }

      // Enforce Maker-Checker: preparer cannot self-verify or self-approve later tiers
      const makerCheckRef = { createdByUserId: sop.preparedByUserId };
      if (nextStage !== 'DRAFT') {
        assertMakerChecker(user, makerCheckRef, `${sop.sopNumber} (${nextStage})`);
      }

      // Prevent metadata-only SOPs from ever becoming EFFECTIVE
      if (nextStage === 'FINAL_QA_APPROVED') {
        const hasUploadedDoc = Boolean(
          sop.sopDocxId &&
            (db.documents ?? []).some(
              (d) => d.id === sop.sopDocxId && d.organisation_id === sop.organisation_id && d.status === 'ACTIVE'
            )
        );
        const ac = sop.authoredContent;
        const hasAuthoredBody = Boolean(ac?.purpose?.trim() && ac?.scope?.trim() && ac?.procedure?.trim());
        if (!hasUploadedDoc && !hasAuthoredBody) {
          throw new BadRequestError(
            `Cannot make ${sop.sopNumber} v${sop.version} EFFECTIVE: a metadata-only SOP is not valid. Upload an authorized PDF/DOCX file or complete Purpose, Scope, and Procedure in the SOP editor first.`
          );
        }
      }

      const patch: Partial<SopDocument> = {
        workflowStage: nextStage,
        status: nextStage === 'FINAL_QA_APPROVED' ? 'EFFECTIVE' : 'IN_REVIEW',
      };
      if (nextStage === 'DEPT_TECH_CHECK') {
        patch.deptTechCheckedByUserId = user.id;
        patch.deptTechCheckedByName = user.name;
        patch.deptTechCheckedAt = nowIso;
      } else if (nextStage === 'DEPT_HEAD_APPROVAL') {
        patch.deptHeadApprovedByUserId = user.id;
        patch.deptHeadApprovedByName = user.name;
        patch.deptHeadApprovedAt = nowIso;
      } else if (nextStage === 'QA_REVIEW') {
        patch.qaReviewedByUserId = user.id;
        patch.qaReviewedByName = user.name;
        patch.qaReviewedAt = nowIso;
      } else if (nextStage === 'FINAL_QA_APPROVED') {
        patch.qaFinalApprovedByUserId = user.id;
        patch.qaFinalApprovedByName = user.name;
        patch.qaFinalApprovedAt = nowIso;
        patch.effectiveDate = nowIso.slice(0, 10);
      }

      const updated: SopDocument = {
        ...sop,
        ...patch,
        approvalTrail: [
          ...(sop.approvalTrail ?? []),
          {
            stage: nextStage,
            action: 'APPROVED',
            actorUserId: user.id,
            actorName: user.name,
            actorRole: user.roleTitle,
            timestamp: nowIso,
            remarks,
          },
        ],
      };

      // Supersede prior EFFECTIVE revision of the same sopNumber and mark historical trainings
      let supersededIds = new Set<string>();
      const nextSops = db.sops.map((s) => {
        if (s.id === sop.id) return updated;
        if (
          nextStage === 'FINAL_QA_APPROVED' &&
          s.organisation_id === sop.organisation_id &&
          s.sopNumber === sop.sopNumber &&
          s.status === 'EFFECTIVE'
        ) {
          supersededIds.add(s.id);
          return {
            ...s,
            status: 'SUPERSEDED' as const,
            workflowStage: 'SUPERSEDED' as const,
            supersededBySopId: updated.id,
            approvalTrail: [
              ...(s.approvalTrail ?? []),
              {
                stage: 'SUPERSEDED' as const,
                action: 'SUPERSEDED' as const,
                actorUserId: user.id,
                actorName: user.name,
                actorRole: user.roleTitle,
                timestamp: nowIso,
                remarks: `Superseded by ${updated.sopNumber} v${updated.version}`,
              },
            ],
          };
        }
        return s;
      });

      const nextTrainingRecords =
        nextStage === 'FINAL_QA_APPROVED' && supersededIds.size > 0
          ? (db.trainingRecords ?? []).map((t) =>
              t.organisation_id === sop.organisation_id && t.sopId && supersededIds.has(t.sopId)
                ? { ...t, isHistoricalRevision: true }
                : t
            )
          : db.trainingRecords ?? [];

      return {
        db: {
          ...db,
          sops: nextSops,
          trainingRecords: nextTrainingRecords,
          auditLogs: appendServerAudit(db, user, sop.organisation_id, {
            module: 'SAP QM (SOP EDMS)',
            action: nextStage === 'FINAL_QA_APPROVED' ? 'APPROVE' : 'UPDATE',
            recordRef: `${sop.sopNumber} v${sop.version}`,
            oldValue: `${currentStage} (${sop.status})`,
            newValue: `${nextStage} (${updated.status}) · ${remarks}${supersededIds.size > 0 ? ' · Prior revision SUPERSEDED (historical training preserved)' : ''}`,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            makerUserId: sop.preparedByUserId,
            checkerUserId: sop.deptTechCheckedByUserId || user.id,
            cfrPart11Meaning: `21 CFR Part 11 SOP Electronic Sign-Off (${nextStage})`,
          }),
        },
        message:
          nextStage === 'FINAL_QA_APPROVED'
            ? `SOP ${sop.sopNumber} v${sop.version} received Final QA Approval and is now EFFECTIVE.${supersededIds.size > 0 ? ' Prior revision marked SUPERSEDED.' : ''}`
            : `SOP ${sop.sopNumber} v${sop.version} advanced to ${nextStage.replace(/_/g, ' ')}.`,
        result: updated,
      };
    }

    // ---------------- ELECTRONIC LOGBOOK (eLog) — QA APPROVAL FOR TEMPLATES ONLY ----------------
    case 'createELogTemplate': {
      requirePriv(user, 'elog', 'add');
      const nowIso = new Date().toISOString();
      const tplCode = String(
        payload.templateCode || `ELG-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`
      )
        .trim()
        .toUpperCase();
      const tpl: ELogTemplate = {
        id: makeId('elgt'),
        organisation_id: orgId,
        templateCode: tplCode,
        title: String(payload.title || 'Custom Logbook').trim(),
        category: payload.category || 'CUSTOM',
        department: String(payload.department || user.department).trim(),
        description: String(payload.description || '').trim() || undefined,
        fields: Array.isArray(payload.fields) && payload.fields.length > 0
          ? payload.fields
          : [{ key: 'observation', label: 'Observation / Activity', type: 'text', required: true }],
        active: false,
        version: '1.0',
        status: 'PENDING_QA_APPROVAL',
        createdByName: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          eLogTemplates: [tpl, ...(db.eLogTemplates ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Electronic Logbook (eLog)',
            action: 'CREATE',
            recordRef: tplCode,
            oldValue: 'None',
            newValue: `Template v1.0 created (Pending QA Approval): ${tpl.title} (${tpl.fields.length} fields)`,
          }),
        },
        message: `Template ${tplCode} saved as Pending QA Approval. It will be locked until QA approves and activates it.`,
        result: tpl,
      };
    }

    case 'updateELogTemplate': {
      requirePriv(user, 'elog', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const target = (db.eLogTemplates ?? []).find(
        (t) => t.id === payload.templateId && (unrestricted || t.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('eLog template not found.');
      const nowIso = new Date().toISOString();
      const prevVer = Number.parseFloat(target.version || '1.0');
      const nextVersion = Number.isNaN(prevVer) ? '1.1' : (prevVer + 0.1).toFixed(1);
      const updated: ELogTemplate = {
        ...target,
        title: String(payload.title || target.title).trim(),
        category: payload.category || target.category,
        department: String(payload.department || target.department).trim(),
        description: payload.description !== undefined ? String(payload.description || '').trim() || undefined : target.description,
        fields: Array.isArray(payload.fields) && payload.fields.length > 0 ? payload.fields : target.fields,
        version: nextVersion,
        active: false,
        status: 'PENDING_QA_APPROVAL',
        qaApprovedByUserId: undefined,
        qaApprovedByName: undefined,
        qaApprovedAt: undefined,
        qaRemarks: undefined,
        updatedByName: user.name,
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          eLogTemplates: (db.eLogTemplates ?? []).map((t) => (t.id === target.id ? updated : t)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Electronic Logbook (eLog)',
            action: 'UPDATE',
            recordRef: target.templateCode,
            oldValue: `v${target.version || '1.0'} (${target.status || (target.active ? 'ACTIVE' : 'PENDING_QA_APPROVAL')})`,
            newValue: `v${nextVersion} modified — reset to Pending QA Approval`,
          }),
        },
        message: `Template ${target.templateCode} updated to v${nextVersion} and locked for QA re-approval.`,
        result: updated,
      };
    }

    case 'approveELogTemplate': {
      const unrestricted = isSuperSuperAdmin(user);
      if (!unrestricted && !checkUserPrivilege(user, 'elog', 'approve') && !checkUserPrivilege(user, 'qm', 'approve')) {
        throw new ForbiddenError('QA Approve privilege (eLog or QM) is required to approve and activate templates.');
      }
      const target = (db.eLogTemplates ?? []).find(
        (t) => t.id === payload.templateId && (unrestricted || t.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('eLog template not found.');
      const nowIso = new Date().toISOString();
      const remarks = String(payload.remarks || 'Template structure verified and approved by QA.').trim();
      const updated: ELogTemplate = {
        ...target,
        active: true,
        status: 'ACTIVE',
        qaApprovedByUserId: user.id,
        qaApprovedByName: user.name,
        qaApprovedAt: nowIso,
        qaRemarks: remarks,
      };
      return {
        db: {
          ...db,
          eLogTemplates: (db.eLogTemplates ?? []).map((t) => (t.id === target.id ? updated : t)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Electronic Logbook (eLog)',
            action: 'APPROVE',
            recordRef: target.templateCode,
            oldValue: target.status || 'PENDING_QA_APPROVAL',
            newValue: `ACTIVE (QA Approved v${target.version || '1.0'}) by ${user.name} · ${remarks}`,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
          }),
        },
        message: `Template ${target.templateCode} v${target.version || '1.0'} QA-approved and activated for daily entries.`,
        result: updated,
      };
    }

    case 'rejectELogTemplate': {
      const unrestricted = isSuperSuperAdmin(user);
      if (!unrestricted && !checkUserPrivilege(user, 'elog', 'approve') && !checkUserPrivilege(user, 'qm', 'approve')) {
        throw new ForbiddenError('QA Approve privilege (eLog or QM) is required to reject templates.');
      }
      const target = (db.eLogTemplates ?? []).find(
        (t) => t.id === payload.templateId && (unrestricted || t.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('eLog template not found.');
      const nowIso = new Date().toISOString();
      const remarks = String(payload.remarks || 'Rejected by QA review.').trim();
      const updated: ELogTemplate = {
        ...target,
        active: false,
        status: 'REJECTED',
        qaRemarks: remarks,
      };
      return {
        db: {
          ...db,
          eLogTemplates: (db.eLogTemplates ?? []).map((t) => (t.id === target.id ? updated : t)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Electronic Logbook (eLog)',
            action: 'REJECT',
            recordRef: target.templateCode,
            oldValue: target.status || 'PENDING_QA_APPROVAL',
            newValue: `REJECTED by ${user.name} · ${remarks}`,
          }),
        },
        message: `Template ${target.templateCode} rejected and remains locked.`,
        result: updated,
      };
    }

    case 'createELogEntry': {
      requirePriv(user, 'elog', 'add');
      const unrestricted = isSuperSuperAdmin(user);
      const tpl = (db.eLogTemplates ?? []).find(
        (t) => t.id === payload.templateId && (unrestricted || t.organisation_id === orgId)
      );
      if (!tpl) throw new BadRequestError('Selected eLog template not found.');
      const tplApproved = tpl.status === 'ACTIVE' || (tpl.status === undefined && tpl.active !== false);
      if (!tplApproved) {
        if (!unrestricted) {
          throw new BadRequestError(
            `Template ${tpl.templateCode} is ${tpl.status || 'Pending QA Approval'} and locked from daily operational use until QA approves it.`
          );
        }
        recordOverrideBypass(`elog_unapproved_template:${tpl.templateCode}`);
      }
      const nowIso = new Date().toISOString();
      const entryNo = `EL-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const entry: ELogEntry = {
        id: makeId('elg'),
        organisation_id: orgId,
        entryNo,
        templateId: tpl.id,
        templateCode: tpl.templateCode,
        templateTitle: tpl.title,
        category: tpl.category,
        department: String(payload.department || tpl.department).trim(),
        equipmentOrAreaRef: String(payload.equipmentOrAreaRef || '').trim() || 'General',
        activityDate: String(payload.activityDate || nowIso.slice(0, 10)),
        values: (payload.values && typeof payload.values === 'object' ? payload.values : {}) as Record<string, string | number | boolean>,
        status: 'SUBMITTED',
        initiatedByUserId: user.id,
        initiatedByName: user.name,
        initiatedByRole: user.roleTitle,
        initiatedAt: nowIso,
        initiatorRemarks: String(payload.remarks || '').trim() || undefined,
        auditTrail: [
          {
            stage: 'INITIATED',
            userId: user.id,
            userName: user.name,
            userRole: user.roleTitle,
            timestamp: nowIso,
            remarks: String(payload.remarks || 'Daily entry submitted & completed directly (QA approval not required for daily entries).'),
          },
        ],
      };
      return {
        db: {
          ...db,
          eLogEntries: [entry, ...(db.eLogEntries ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Electronic Logbook (eLog)',
            action: 'CREATE',
            recordRef: entryNo,
            oldValue: 'None',
            newValue: `SUBMITTED / COMPLETED: ${tpl.title} (${entry.equipmentOrAreaRef})`,
            createdByUserId: user.id,
            createdByName: user.name,
          }),
        },
        message: `Daily entry ${entryNo} submitted and completed immediately (no QA approval needed).`,
        result: entry,
      };
    }

    case 'checkELogEntry': {
      requirePriv(user, 'elog', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const target = (db.eLogEntries ?? []).find(
        (e) => e.id === payload.entryId && (unrestricted || e.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('eLog entry not found.');
      if (target.status !== 'SUBMITTED' && !unrestricted) {
        throw new BadRequestError(`Only SUBMITTED entries can be checked (current status: ${target.status}).`);
      }
      assertMakerChecker(user, { createdByUserId: target.initiatedByUserId }, target.entryNo);
      const nowIso = new Date().toISOString();
      const remarks = String(payload.remarks || 'Verified by Department Superior.').trim();
      const updated: ELogEntry = {
        ...target,
        status: 'CHECKED',
        checkedByUserId: user.id,
        checkedByName: user.name,
        checkedByRole: user.roleTitle,
        checkedAt: nowIso,
        checkerRemarks: remarks,
        auditTrail: [
          ...target.auditTrail,
          {
            stage: 'CHECKED',
            userId: user.id,
            userName: user.name,
            userRole: user.roleTitle,
            timestamp: nowIso,
            remarks,
          },
        ],
      };
      return {
        db: {
          ...db,
          eLogEntries: (db.eLogEntries ?? []).map((e) => (e.id === target.id ? updated : e)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Electronic Logbook (eLog)',
            action: 'UPDATE',
            recordRef: target.entryNo,
            oldValue: target.status,
            newValue: `CHECKED by ${user.name} · ${remarks}`,
          }),
        },
        message: `eLog entry ${target.entryNo} marked CHECKED. Ready for QA Approval.`,
        result: updated,
      };
    }

    case 'approveELogEntry': {
      requirePriv(user, 'elog', 'approve');
      const unrestricted = isSuperSuperAdmin(user);
      const target = (db.eLogEntries ?? []).find(
        (e) => e.id === payload.entryId && (unrestricted || e.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('eLog entry not found.');
      if (target.status !== 'CHECKED' && !unrestricted) {
        throw new BadRequestError(`Sequential lock: entry must be CHECKED by Superior before QA Approval (current: ${target.status}).`);
      }
      // Strict Maker-Checker: neither initiator nor checker may perform final QA approval
      const sep = assertMakerCheckerSeparation(user, [target.initiatedByUserId, target.checkedByUserId]);
      if (sep.conflict) {
        if (!sep.isOverrideEligible) {
          throw new ForbiddenError(
            `Maker-Checker lock: The same user cannot initiate, check, and QA-approve ${target.entryNo}.`
          );
        }
        recordOverrideBypass(`elog_maker_checker:${target.entryNo}`);
      }
      const nowIso = new Date().toISOString();
      const remarks = String(payload.remarks || 'QA compliance verified and approved.').trim();
      const updated: ELogEntry = {
        ...target,
        status: 'QA_APPROVED',
        qaApprovedByUserId: user.id,
        qaApprovedByName: user.name,
        qaApprovedByRole: user.roleTitle,
        qaApprovedAt: nowIso,
        qaRemarks: remarks,
        auditTrail: [
          ...target.auditTrail,
          {
            stage: 'QA_APPROVED',
            userId: user.id,
            userName: user.name,
            userRole: user.roleTitle,
            timestamp: nowIso,
            remarks,
          },
        ],
      };
      return {
        db: {
          ...db,
          eLogEntries: (db.eLogEntries ?? []).map((e) => (e.id === target.id ? updated : e)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Electronic Logbook (eLog)',
            action: 'APPROVE',
            recordRef: target.entryNo,
            oldValue: target.status,
            newValue: `QA_APPROVED by ${user.name} · ${remarks}`,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            makerUserId: target.initiatedByUserId,
            checkerUserId: target.checkedByUserId,
            cfrPart11Meaning: '21 CFR Part 11 QA Electronic Logbook Approval',
          }),
        },
        message: `eLog entry ${target.entryNo} QA Approved and locked permanently.`,
        result: updated,
      };
    }

    case 'rejectELogEntry': {
      const unrestricted = isSuperSuperAdmin(user);
      if (!unrestricted && !checkUserPrivilege(user, 'elog', 'edit') && !checkUserPrivilege(user, 'elog', 'approve')) {
        throw new ForbiddenError('Edit or Approve privilege on eLog required to reject an entry.');
      }
      const target = (db.eLogEntries ?? []).find(
        (e) => e.id === payload.entryId && (unrestricted || e.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('eLog entry not found.');
      const nowIso = new Date().toISOString();
      const remarks = String(payload.remarks || 'Rejected during review').trim();
      const updated: ELogEntry = {
        ...target,
        status: 'REJECTED',
        rejectedByName: user.name,
        rejectedAt: nowIso,
        rejectedRemarks: remarks,
        auditTrail: [
          ...target.auditTrail,
          {
            stage: 'REJECTED',
            userId: user.id,
            userName: user.name,
            userRole: user.roleTitle,
            timestamp: nowIso,
            remarks,
          },
        ],
      };
      return {
        db: {
          ...db,
          eLogEntries: (db.eLogEntries ?? []).map((e) => (e.id === target.id ? updated : e)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Electronic Logbook (eLog)',
            action: 'REJECT',
            recordRef: target.entryNo,
            oldValue: target.status,
            newValue: `REJECTED by ${user.name} · ${remarks}`,
          }),
        },
        message: `eLog entry ${target.entryNo} marked REJECTED.`,
        result: updated,
      };
    }

    case 'createDeviation': {
      requirePriv(user, 'qm', 'add');
      const devNumber = `DEV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: DeviationRecord = {
        ...payload,
        id: makeId('dev'),
        organisation_id: orgId,
        devNumber,
        createdByUserId: user.id,
        createdByName: user.name,
      };
      return {
        db: {
          ...db,
          deviations: [item, ...db.deviations],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'QMS (Deviations)',
            action: 'CREATE',
            recordRef: devNumber,
            oldValue: 'None',
            newValue: `${item.severity} · ${item.department}`,
            makerUserId: user.id,
          }),
        },
        message: `Deviation ${devNumber} logged.`,
      };
    }

    case 'createCapa': {
      requirePriv(user, 'qm', 'add');
      const capaNumber = `CAPA-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: CapaRecord = {
        ...payload,
        id: makeId('capa'),
        organisation_id: orgId,
        capaNumber,
        createdByUserId: user.id,
        createdByName: user.name,
      };
      return {
        db: {
          ...db,
          capas: [item, ...db.capas],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'QMS (CAPA)',
            action: 'CREATE',
            recordRef: capaNumber,
            oldValue: 'None',
            newValue: `Linked ${item.linkedDeviationNo || 'Standalone'} · Owner ${item.ownerName}`,
            makerUserId: user.id,
          }),
        },
        message: `CAPA ${capaNumber} created.`,
      };
    }

    case 'closeCapa': {
      requirePriv(user, 'qm', 'approve');
      const target = db.capas.find((c) => c.id === payload.capaId && c.organisation_id === orgId);
      if (!target) throw new BadRequestError('CAPA record not found.');
      if (target.status === 'VERIFIED_CLOSED') {
        throw new BadRequestError(`CAPA ${target.capaNumber} is already verified & closed.`);
      }
      assertMakerChecker(user, { createdByUserId: target.createdByUserId }, target.capaNumber);
      const nowIso = new Date().toISOString();
      return {
        db: {
          ...db,
          capas: db.capas.map((c) =>
            c.id === target.id
              ? { ...c, status: 'VERIFIED_CLOSED', qaClosedBy: user.name, qaClosedAt: nowIso }
              : c
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'QMS (CAPA)',
            action: 'APPROVE',
            recordRef: target.capaNumber,
            oldValue: target.status,
            newValue: 'VERIFIED_CLOSED',
            makerUserId: target.createdByUserId,
            checkerUserId: user.id,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            cfrPart11Meaning: '21 CFR Part 11 CAPA Closure Verification',
          }),
        },
        message: 'CAPA verified & closed.',
      };
    }

    case 'createChangeControl': {
      requirePriv(user, 'qm', 'add');
      const ccfNumber = `CCF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: ChangeControlRecord = {
        ...payload,
        id: makeId('ccf'),
        organisation_id: orgId,
        ccfNumber,
        status: 'PROPOSED',
        createdByUserId: user.id,
        createdByName: user.name,
      };
      return {
        db: {
          ...db,
          changeControls: [item, ...db.changeControls],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'QMS (Change Control)',
            action: 'CREATE',
            recordRef: ccfNumber,
            oldValue: 'None',
            newValue: `PROPOSED · ${item.category} · ${item.title}`,
            makerUserId: user.id,
          }),
        },
        message: `Change Control ${ccfNumber} proposed.`,
      };
    }

    case 'approveChangeControl': {
      requirePriv(user, 'qm', 'approve');
      const target = db.changeControls.find((c) => c.id === payload.ccfId && c.organisation_id === orgId);
      if (!target) throw new BadRequestError('Change Control record not found.');
      if (target.status === 'QA_APPROVED' || target.status === 'CLOSED') {
        throw new BadRequestError(`Change Control ${target.ccfNumber} is already ${target.status}.`);
      }
      assertMakerChecker(user, { createdByUserId: target.createdByUserId }, target.ccfNumber);
      const nowIso = new Date().toISOString();
      return {
        db: {
          ...db,
          changeControls: db.changeControls.map((c) =>
            c.id === target.id
              ? { ...c, status: 'QA_APPROVED', qaApprovedBy: user.name, qaApprovedAt: nowIso }
              : c
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'QMS (Change Control)',
            action: 'APPROVE',
            recordRef: target.ccfNumber,
            oldValue: target.status,
            newValue: 'QA_APPROVED',
            makerUserId: target.createdByUserId,
            checkerUserId: user.id,
            approvedByUserId: user.id,
            approvedByName: user.name,
            approvedAt: nowIso,
            cfrPart11Meaning: '21 CFR Part 11 Change Control QA Approval',
          }),
        },
        message: 'Change Control approved by QA.',
      };
    }

    case 'advanceChangeControl': {
      const target = db.changeControls.find((c) => c.id === payload.ccfId && c.organisation_id === orgId);
      if (!target) throw new BadRequestError('Change Control record not found.');
      const nextStatus = String(payload.nextStatus || '').toUpperCase();
      const nowIso = new Date().toISOString();
      let patch: Partial<ChangeControlRecord> = { status: nextStatus as ChangeControlRecord['status'] };

      if (nextStatus === 'CFT_ASSIGNED') {
        requirePriv(user, 'qm', 'edit');
        const members = Array.isArray(payload.cftMembers) ? payload.cftMembers : [];
        if (members.length === 0) throw new BadRequestError('Assign at least one Cross-Functional Team (CFT) member.');
        patch = {
          status: 'CFT_ASSIGNED',
          cftMembers: members.map((m: Record<string, unknown>) => ({
            employeeId: m.employeeId ? String(m.employeeId) : undefined,
            empCode: m.empCode ? String(m.empCode) : undefined,
            name: String(m.name || '').trim(),
            department: String(m.department || '').trim(),
            role: String(m.role || 'CFT Reviewer').trim(),
            comment: m.comment ? String(m.comment) : undefined,
            reviewedAt: nowIso,
          })),
        };
      } else if (nextStatus === 'IMPACT_ASSESSED') {
        requirePriv(user, 'qm', 'edit');
        const impactAssessment = String(payload.impactAssessment || '').trim();
        if (!impactAssessment) throw new BadRequestError('Documented impact assessment is required.');
        patch = { status: 'IMPACT_ASSESSED', impactAssessment, impactAssessedBy: user.name, impactAssessedAt: nowIso };
      } else if (nextStatus === 'QA_APPROVED') {
        requirePriv(user, 'qm', 'approve');
        assertMakerChecker(user, { createdByUserId: target.createdByUserId }, target.ccfNumber);
        patch = { status: 'QA_APPROVED', qaApprovedBy: user.name, qaApprovedAt: nowIso };
      } else if (nextStatus === 'IMPLEMENTED') {
        requirePriv(user, 'qm', 'edit');
        const impl = String(payload.implementationSummary || '').trim();
        if (!impl) throw new BadRequestError('Implementation summary is required.');
        const linkedSop = payload.linkedSopId
          ? db.sops.find((s) => s.id === payload.linkedSopId && s.organisation_id === orgId)
          : undefined;
        patch = {
          status: 'IMPLEMENTED',
          implementationSummary: impl,
          implementedBy: user.name,
          implementedAt: nowIso,
          linkedSopId: linkedSop?.id ?? target.linkedSopId,
          linkedSopNumber: linkedSop?.sopNumber ?? target.linkedSopNumber,
          linkedTrainingNos: Array.isArray(payload.linkedTrainingNos)
            ? payload.linkedTrainingNos.map(String)
            : target.linkedTrainingNos,
        };
      } else if (nextStatus === 'EFFECTIVENESS_VERIFIED') {
        requirePriv(user, 'qm', 'approve');
        const ev = String(payload.effectivenessVerification || '').trim();
        if (!ev) throw new BadRequestError('Effectiveness verification summary is required.');
        patch = {
          status: 'EFFECTIVENESS_VERIFIED',
          effectivenessVerification: ev,
          effectivenessVerifiedBy: user.name,
          effectivenessVerifiedAt: nowIso,
        };
      } else if (nextStatus === 'CLOSED') {
        requirePriv(user, 'qm', 'approve');
        if (target.status !== 'EFFECTIVENESS_VERIFIED' && target.status !== 'IMPLEMENTED') {
          throw new BadRequestError('Change Control must be IMPLEMENTED / EFFECTIVENESS_VERIFIED before closure.');
        }
        patch = { status: 'CLOSED', closedBy: user.name, closedAt: nowIso };
      } else if (nextStatus === 'REJECTED') {
        requirePriv(user, 'qm', 'approve');
        patch = { status: 'REJECTED' };
      } else {
        throw new BadRequestError(`Unsupported Change Control stage: ${nextStatus}`);
      }

      const updated = { ...target, ...patch };
      return {
        db: {
          ...db,
          changeControls: db.changeControls.map((c) => (c.id === target.id ? updated : c)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'QMS (Change Control)',
            action: nextStatus === 'QA_APPROVED' || nextStatus === 'CLOSED' ? 'APPROVE' : nextStatus === 'REJECTED' ? 'REJECT' : 'UPDATE',
            recordRef: target.ccfNumber,
            oldValue: target.status,
            newValue: nextStatus,
            makerUserId: target.createdByUserId,
            checkerUserId: user.id,
          }),
        },
        message: `Change Control ${target.ccfNumber} transitioned to ${nextStatus.replace(/_/g, ' ')}.`,
        result: updated,
      };
    }

    // ---------------- PM ----------------
    case 'createEquipment': {
      requirePriv(user, 'pm', 'add');
      const item: EquipmentAsset = { ...payload, id: makeId('eqp'), organisation_id: orgId };
      return { db: { ...db, equipment: [item, ...db.equipment] }, message: `Equipment ${item.equipmentCode} registered.` };
    }

    case 'updateEquipmentQualification': {
      requirePriv(user, 'pm', 'edit');
      return {
        db: {
          ...db,
          equipment: db.equipment.map((e) => (e.id === payload.eqpId && e.organisation_id === orgId ? { ...e, ...payload.patch } : e)),
        },
        message: 'Equipment qualification / calibration updated.',
      };
    }

    case 'logUtility': {
      requirePriv(user, 'pm', 'add');
      const item: UtilityLog = { ...payload, id: makeId('utl'), organisation_id: orgId, timestamp: new Date().toISOString() };
      return { db: { ...db, utilityLogs: [item, ...db.utilityLogs] }, message: `Utility log recorded for ${item.areaName}.` };
    }

    case 'createBreakdownTicket': {
      requirePriv(user, 'pm', 'add');
      const eqp = db.equipment.find((e) => e.id === payload.equipmentId && e.organisation_id === orgId);
      if (!eqp) throw new BadRequestError('Equipment not found.');
      const ticketNo = `BD-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const ticket: BreakdownTicket = {
        id: makeId('bd'),
        organisation_id: orgId,
        ticketNumber: ticketNo,
        equipmentId: eqp.id,
        equipmentCode: eqp.equipmentCode,
        equipmentName: eqp.name,
        issueSummary: payload.issueSummary,
        priority: payload.priority,
        reportedBy: user.name,
        reportedAt: new Date().toISOString(),
        status: 'OPEN',
      };
      return {
        db: {
          ...db,
          breakdownTickets: [ticket, ...db.breakdownTickets],
          equipment: db.equipment.map((e) => (e.id === eqp.id ? { ...e, operationalStatus: 'BREAKDOWN' } : e)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM -> PP',
            action: 'AUTOMATION',
            recordRef: ticketNo,
            oldValue: `${eqp.equipmentCode} AVAILABLE`,
            newValue: `BREAKDOWN locked in SAP PP`,
          }),
        },
        message: `Breakdown ${ticketNo} raised! ${eqp.equipmentCode} is now locked in Production (PP).`,
      };
    }

    case 'resolveBreakdownTicket': {
      requirePriv(user, 'pm', 'approve');
      const ticket = db.breakdownTickets.find((t) => t.id === payload.ticketId && t.organisation_id === orgId);
      if (!ticket) throw new BadRequestError('Ticket not found.');
      return {
        db: {
          ...db,
          breakdownTickets: db.breakdownTickets.map((t) =>
            t.id === ticket.id ? { ...t, status: 'RESOLVED', resolutionNote: payload.resolutionNote } : t
          ),
          equipment: db.equipment.map((e) =>
            e.id === ticket.equipmentId && e.organisation_id === orgId ? { ...e, operationalStatus: 'AVAILABLE' } : e
          ),
        },
        message: `Breakdown ${ticket.ticketNumber} resolved & machine unlocked for PP.`,
      };
    }

    // ---------------- PLM & PS ----------------
    case 'createPlmFormula': {
      requirePriv(user, 'plm', 'add');
      const item: PlmFormula = { ...payload, id: makeId('plm'), organisation_id: orgId };
      return { db: { ...db, plmFormulas: [item, ...db.plmFormulas] }, message: `R&D Formula ${item.formulaCode} saved.` };
    }

    case 'addPlmTrial': {
      requirePriv(user, 'plm', 'add');
      const trialCode = `TRL-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: PlmTrialBatch = { ...payload, id: makeId('trl'), organisation_id: orgId, trialCode };
      return { db: { ...db, plmTrials: [item, ...db.plmTrials] }, message: `Trial ${trialCode} logged.` };
    }

    case 'addStabilityStudy': {
      requirePriv(user, 'plm', 'add');
      const studyCode = `STB-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`;
      const item: StabilityStudy = { ...payload, id: makeId('stb'), organisation_id: orgId, studyCode };
      return { db: { ...db, stabilityStudies: [item, ...db.stabilityStudies] }, message: `Stability Study ${studyCode} added.` };
    }

    case 'promotePlmToBom': {
      requirePriv(user, 'plm', 'approve');
      const frm = db.plmFormulas.find((f) => f.id === payload.plmId && f.organisation_id === orgId);
      if (!frm) throw new BadRequestError('Formula not found.');
      const bomCode = `BOM-${frm.formulaCode.replace(/[^A-Z0-9]/g, '')}`;
      const prodCode = `FG-${Math.floor(500 + Math.random() * 480)}`;
      const newBom: BomFormula = {
        id: makeId('bom'),
        organisation_id: orgId,
        bomCode,
        productCode: prodCode,
        productName: frm.productName,
        batchSize: frm.batchSize,
        uom: frm.uom,
        version: frm.version,
        origin: 'PLM_PROMOTED',
        components: frm.components,
      };
      return {
        db: {
          ...db,
          boms: [newBom, ...db.boms],
          plmFormulas: db.plmFormulas.map((f) =>
            f.id === frm.id ? { ...f, status: 'PROMOTED_TO_BOM', promotedBomCode: bomCode } : f
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PLM -> PP',
            action: 'AUTOMATION',
            recordRef: frm.formulaCode,
            oldValue: frm.status,
            newValue: `Promoted to Production BOM ${bomCode}`,
          }),
        },
        message: `Formula ${frm.formulaCode} promoted to SAP PP Production BOM (${bomCode})!`,
      };
    }

    case 'createCapexProject': {
      requirePriv(user, 'ps', 'add');
      const item: CapexProject = { ...payload, id: makeId('prj'), organisation_id: orgId };
      return { db: { ...db, capexProjects: [item, ...db.capexProjects] }, message: `CapEx Project ${item.projectCode} created.` };
    }

    case 'createWbsTask': {
      requirePriv(user, 'ps', 'add');
      const item: WbsTask = { ...payload, id: makeId('wbs'), organisation_id: orgId };
      return { db: { ...db, wbsTasks: [item, ...db.wbsTasks] }, message: `WBS Task ${item.wbsCode} added.` };
    }

    case 'recordCapexSpend': {
      requirePriv(user, 'ps', 'edit');
      const wbs = db.wbsTasks.find((w) => w.id === payload.wbsId && w.organisation_id === orgId);
      if (!wbs) throw new BadRequestError('WBS task not found.');
      const proj = db.capexProjects.find((p) => p.projectCode === wbs.projectCode && p.organisation_id === orgId);
      const spendAmount = Number(payload.spendAmount);
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(4000 + Math.random() * 5900)}`;
      const glCapex: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: new Date().toISOString().slice(0, 10),
        accountCode: '160200',
        accountName: 'Capital Work in Progress (CapEx)',
        costCenterCode: proj?.costCenterCode || 'CC-PS-01',
        debit: spendAmount,
        credit: 0,
        narration: `${wbs.wbsCode}: ${payload.narration}`,
        sourceModule: 'PS',
      };
      return {
        db: {
          ...db,
          wbsTasks: db.wbsTasks.map((w) =>
            w.id === wbs.id ? { ...w, actualCost: w.actualCost + spendAmount, status: 'IN_PROGRESS' } : w
          ),
          capexProjects: db.capexProjects.map((p) =>
            p.projectCode === wbs.projectCode && p.organisation_id === orgId
              ? { ...p, spentAmount: p.spentAmount + spendAmount }
              : p
          ),
          costCenters: db.costCenters.map((c) =>
            c.code === (proj?.costCenterCode || 'CC-PS-01') && c.organisation_id === orgId
              ? { ...c, actualSpend: c.actualSpend + spendAmount }
              : c
          ),
          glEntries: [glCapex, ...db.glEntries],
        },
        message: `CapEx spend ₹${spendAmount.toLocaleString('en-IN')} recorded & synced to SAP FI (${jvNo}) & CO.`,
      };
    }

    // ---------------- GATE ----------------
    case 'createVisitorPass': {
      requirePriv(user, 'gate', 'add');
      const passNo = `VIS-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const photoRaw = typeof payload.photoDataUrl === 'string' ? payload.photoDataUrl : undefined;
      const safePhoto =
        photoRaw && photoRaw.startsWith('data:image/') && photoRaw.length < 750_000 ? photoRaw : undefined;
      const item: VisitorPass = {
        ...payload,
        photoDataUrl: safePhoto,
        securityOfficer: user.name,
        id: makeId('vis'),
        organisation_id: orgId,
        passNo,
        checkInTime: new Date().toISOString(),
        status: 'INSIDE_PREMISES',
      };
      return {
        db: {
          ...db,
          visitorPasses: [item, ...db.visitorPasses],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Security Gate',
            action: 'CREATE',
            recordRef: passNo,
            oldValue: 'None',
            newValue: `Visitor ${item.visitorName} (${item.company}) -> Host: ${item.hostEmployee}`,
          }),
        },
        message: `Visitor Pass ${passNo} issued.`,
        result: item,
      };
    }

    case 'checkoutVisitor': {
      requirePriv(user, 'gate', 'edit');
      const hostSignOffBy = typeof payload.hostSignOffBy === 'string' && payload.hostSignOffBy.trim()
        ? payload.hostSignOffBy.trim()
        : undefined;
      return {
        db: {
          ...db,
          visitorPasses: db.visitorPasses.map((v) =>
            v.id === payload.passId && v.organisation_id === orgId
              ? {
                  ...v,
                  status: 'CHECKED_OUT',
                  checkOutTime: new Date().toISOString(),
                  hostSignOffBy: hostSignOffBy || v.hostSignOffBy || user.name,
                }
              : v
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Security Gate',
            action: 'UPDATE',
            recordRef: String(payload.passId),
            oldValue: 'INSIDE_PREMISES',
            newValue: `CHECKED_OUT (Host sign-off: ${hostSignOffBy || user.name})`,
          }),
        },
        message: 'Visitor checked out.',
      };
    }

    case 'createVehicleLog': {
      requirePriv(user, 'gate', 'add');
      const year = new Date().getFullYear();
      const rand = Math.floor(200 + Math.random() * 790);
      const logNo = `VEH-${year}-${rand}`;
      const slipNo = String(payload.slipNo || `WB-${year}-${Math.floor(1000 + Math.random() * 8999)}`).trim();
      const grossWeightKg = round4(Math.max(0, Number(payload.grossWeightKg) || 0));
      const hasTare =
        payload.tareWeightKg !== undefined &&
        payload.tareWeightKg !== null &&
        payload.tareWeightKg !== '';
      const tareWeightKg = hasTare ? round4(Math.max(0, Number(payload.tareWeightKg) || 0)) : undefined;
      const netWeightKg =
        tareWeightKg !== undefined ? Math.max(0, sub4(grossWeightKg, tareWeightKg)) : undefined;
      const nowIso = new Date().toISOString();
      const item: VehicleLog = {
        ...payload,
        id: makeId('veh'),
        organisation_id: orgId,
        logNo,
        slipNo,
        vehicleNumber: String(payload.vehicleNumber || '').trim().toUpperCase(),
        transporterName: String(payload.transporterName || '').trim() || undefined,
        driverName: String(payload.driverName || '').trim(),
        driverLicenseNo: String(payload.driverLicenseNo || '').trim() || undefined,
        driverMobile: String(payload.driverMobile || '').trim() || undefined,
        gatePassRef: String(payload.gatePassRef || payload.linkedRefNo || '').trim() || undefined,
        poInvoiceEwayNo: String(payload.poInvoiceEwayNo || payload.linkedRefNo || '').trim() || undefined,
        materialDescription: String(payload.materialDescription || '').trim() || undefined,
        grossWeightKg,
        tareWeightKg,
        netWeightKg,
        weighbridgeOperator: String(payload.weighbridgeOperator || user.name).trim(),
        securitySignOffBy: String(payload.securitySignOffBy || user.name).trim(),
        qaSignOffStatus: payload.qaSignOffStatus || 'PENDING',
        qaSignOffBy: payload.qaSignOffBy || undefined,
        entryTime: nowIso,
        weighOutTime: hasTare ? nowIso : undefined,
        status: 'INSIDE',
      };
      return {
        db: {
          ...db,
          vehicleLogs: [item, ...db.vehicleLogs],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Security Gate & Weighbridge',
            action: 'CREATE',
            recordRef: `${slipNo} / ${item.vehicleNumber}`,
            oldValue: 'New vehicle entry',
            newValue: `${item.movementType} Gross: ${grossWeightKg} kg${tareWeightKg !== undefined ? `, Tare: ${tareWeightKg} kg, Net: ${netWeightKg} kg` : ''}`,
          }),
        },
        message: `Weighbridge Slip ${slipNo} (${logNo}) recorded.`,
        result: item,
      };
    }

    case 'updateVehicleWeighbridge': {
      requirePriv(user, 'gate', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const target = db.vehicleLogs.find(
        (v) => v.id === payload.logId && (unrestricted || v.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('Vehicle weighbridge log not found.');
      if (unrestricted && target.organisation_id !== orgId) {
        recordOverrideBypass(`cross_org:${target.organisation_id}`);
      }
      const nextGross =
        payload.grossWeightKg !== undefined && payload.grossWeightKg !== ''
          ? round4(Math.max(0, Number(payload.grossWeightKg) || 0))
          : target.grossWeightKg;
      const nextTare =
        payload.tareWeightKg !== undefined && payload.tareWeightKg !== ''
          ? round4(Math.max(0, Number(payload.tareWeightKg) || 0))
          : target.tareWeightKg;
      const nextNet =
        nextTare !== undefined ? Math.max(0, sub4(nextGross, nextTare)) : target.netWeightKg;
      const nowIso = new Date().toISOString();
      const updated: VehicleLog = {
        ...target,
        slipNo: target.slipNo || `WB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
        transporterName: payload.transporterName !== undefined ? String(payload.transporterName).trim() || undefined : target.transporterName,
        driverLicenseNo: payload.driverLicenseNo !== undefined ? String(payload.driverLicenseNo).trim() || undefined : target.driverLicenseNo,
        driverMobile: payload.driverMobile !== undefined ? String(payload.driverMobile).trim() || undefined : target.driverMobile,
        gatePassRef: payload.gatePassRef !== undefined ? String(payload.gatePassRef).trim() || undefined : target.gatePassRef,
        poInvoiceEwayNo: payload.poInvoiceEwayNo !== undefined ? String(payload.poInvoiceEwayNo).trim() || undefined : target.poInvoiceEwayNo,
        materialDescription: payload.materialDescription !== undefined ? String(payload.materialDescription).trim() || undefined : target.materialDescription,
        grossWeightKg: nextGross,
        tareWeightKg: nextTare,
        netWeightKg: nextNet,
        weighbridgeOperator: payload.weighbridgeOperator ? String(payload.weighbridgeOperator).trim() : target.weighbridgeOperator || user.name,
        securitySignOffBy: payload.securitySignOffBy ? String(payload.securitySignOffBy).trim() : target.securitySignOffBy || user.name,
        qaSignOffStatus: payload.qaSignOffStatus || target.qaSignOffStatus || 'PENDING',
        qaSignOffBy:
          payload.qaSignOffStatus === 'APPROVED' || payload.qaSignOffStatus === 'REJECTED'
            ? String(payload.qaSignOffBy || user.name).trim()
            : target.qaSignOffBy,
        weighOutTime: nextTare !== undefined ? target.weighOutTime || nowIso : target.weighOutTime,
      };
      return {
        db: {
          ...db,
          vehicleLogs: db.vehicleLogs.map((v) => (v.id === target.id ? updated : v)),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Security Gate & Weighbridge',
            action: 'UPDATE',
            recordRef: updated.slipNo || updated.logNo,
            oldValue: `Gross: ${target.grossWeightKg} kg, Tare: ${target.tareWeightKg ?? '-'} kg, Net: ${target.netWeightKg ?? '-'} kg`,
            newValue: `Gross: ${nextGross} kg, Tare: ${nextTare ?? '-'} kg, Net: ${nextNet ?? '-'} kg, QA: ${updated.qaSignOffStatus}`,
          }),
        },
        message: `Weighbridge Slip ${updated.slipNo} updated (Net: ${nextNet ?? 0} kg).`,
        result: updated,
      };
    }

    case 'exitVehicle': {
      requirePriv(user, 'gate', 'edit');
      const unrestricted = isSuperSuperAdmin(user);
      const target = db.vehicleLogs.find(
        (v) => v.id === payload.logId && (unrestricted || v.organisation_id === orgId)
      );
      if (!target) throw new BadRequestError('Vehicle log not found.');
      const nowIso = new Date().toISOString();
      const nextTare =
        payload.tareWeightKg !== undefined && payload.tareWeightKg !== ''
          ? round4(Math.max(0, Number(payload.tareWeightKg) || 0))
          : target.tareWeightKg;
      const nextNet =
        nextTare !== undefined ? Math.max(0, sub4(target.grossWeightKg, nextTare)) : target.netWeightKg;
      return {
        db: {
          ...db,
          vehicleLogs: db.vehicleLogs.map((v) =>
            v.id === target.id
              ? {
                  ...v,
                  status: 'EXITED',
                  exitTime: nowIso,
                  tareWeightKg: nextTare,
                  netWeightKg: nextNet,
                  weighOutTime: nextTare !== undefined ? v.weighOutTime || nowIso : v.weighOutTime,
                  securitySignOffBy: v.securitySignOffBy || user.name,
                }
              : v
          ),
          auditLogs: appendServerAudit(db, user, target.organisation_id, {
            module: 'Security Gate & Weighbridge',
            action: 'UPDATE',
            recordRef: target.slipNo || target.logNo,
            oldValue: target.status,
            newValue: `EXITED (Net Wt: ${nextNet ?? '-'} kg)`,
          }),
        },
        message: 'Vehicle gate exit logged.',
      };
    }

    case 'verifyMaterialGatePass': {
      requirePriv(user, 'gate', 'edit');
      const nowIso = new Date().toISOString();
      const targetGp = db.materialGatePasses.find(
        (g) => g.id === payload.gatePassId && g.organisation_id === orgId
      );
      if (!targetGp) throw new BadRequestError('Material Gate Pass not found.');
      const nextLinks =
        targetGp.direction === 'INWARD_PO' && targetGp.linkedDocNo
          ? appendP2pLink(db.p2pDocumentLinks, orgId, {
              chainRootDoc: targetGp.linkedDocNo,
              stage: 'SECURITY_INWARD',
              docNumber: targetGp.gatePassNo,
              parentStage: 'PO',
              parentDocNumber: targetGp.linkedDocNo,
              status: 'AT_GATE_VERIFIED',
              actorName: user.name,
            })
          : db.p2pDocumentLinks;
      return {
        db: {
          ...db,
          materialGatePasses: db.materialGatePasses.map((g) =>
            g.id === targetGp.id
              ? {
                  ...g,
                  status: 'AT_GATE_VERIFIED',
                  vehicleNumber: payload.vehicleNumber ? String(payload.vehicleNumber).trim().toUpperCase() : g.vehicleNumber,
                  securityCheckOutAt: g.direction === 'OUTWARD_DISPATCH' ? nowIso : g.securityCheckOutAt,
                }
              : g
          ),
          p2pDocumentLinks: nextLinks,
          e2eTraces: db.e2eTraces.map((tr) =>
            tr.traceCode === targetGp.linkedDocNo && tr.organisation_id === orgId
              ? {
                  ...tr,
                  stages: tr.stages.map((st) =>
                    st.key === 'gate'
                      ? { ...st, status: 'COMPLETED', docRef: targetGp.gatePassNo, detail: `Verified at gate (${user.name})`, updatedAt: nowIso.slice(0, 10) }
                      : st
                  ),
                }
              : tr
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Security Gate -> WM',
            action: 'UPDATE',
            recordRef: targetGp.gatePassNo,
            oldValue: targetGp.status,
            newValue: `AT_GATE_VERIFIED (linked ${targetGp.linkedDocNo})`,
          }),
        },
        message: `Material Gate Pass ${targetGp.gatePassNo} verified at security gate. Ready for GRN.`,
      };
    }

    case 'createMaterialGatePass': {
      requirePriv(user, 'gate', 'add');
      const passType = (payload.passType || 'NRGP') as MaterialGatePass['passType'];
      const direction = (payload.direction || 'OUTWARD_DISPATCH') as MaterialGatePass['direction'];
      const prefix = passType === 'RGP' ? 'RGP' : passType === 'SCRAP' ? 'SCR' : passType === 'JOB_WORK' ? 'JW' : 'NRGP';
      const gpNo = `GP-${prefix}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const newGp: MaterialGatePass = {
        id: makeId('mgp'),
        organisation_id: orgId,
        gatePassNo: gpNo,
        passType,
        direction,
        linkedDocNo: String(payload.linkedDocNo || 'MANUAL').trim(),
        partyName: String(payload.partyName || '').trim() || 'External Party',
        materialSummary: String(payload.materialSummary || '').trim() || 'Material Movement',
        qtyText: String(payload.qtyText || '1 Lot').trim(),
        vehicleNumber: String(payload.vehicleNumber || '').trim().toUpperCase() || 'TBD',
        ewayBillNo: payload.ewayBillNo ? String(payload.ewayBillNo).trim() : undefined,
        ewayBillValidUntil: payload.ewayBillValidUntil ? String(payload.ewayBillValidUntil).trim() : undefined,
        transporterName: payload.transporterName ? String(payload.transporterName).trim() : undefined,
        transporterGstin: payload.transporterGstin ? String(payload.transporterGstin).trim().toUpperCase() : undefined,
        lrDocketNo: payload.lrDocketNo ? String(payload.lrDocketNo).trim() : undefined,
        driverName: payload.driverName ? String(payload.driverName).trim() : undefined,
        driverMobile: payload.driverMobile ? String(payload.driverMobile).trim() : undefined,
        sealNumber: payload.sealNumber ? String(payload.sealNumber).trim() : undefined,
        returnDueDate: payload.returnDueDate ? String(payload.returnDueDate).trim() : undefined,
        approvedBy: user.name,
        lineItems: Array.isArray(payload.lineItems) && payload.lineItems.length > 0
          ? payload.lineItems
          : [{ description: String(payload.materialSummary || 'Material'), qty: String(payload.qtyText || '1'), uom: 'LOT' }],
        securityCheckOutAt: direction === 'OUTWARD_DISPATCH' ? new Date().toISOString() : undefined,
        status: 'EXPECTED',
        timestamp: new Date().toISOString(),
      };
      return {
        db: {
          ...db,
          materialGatePasses: [newGp, ...db.materialGatePasses],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Security Gate',
            action: 'CREATE',
            recordRef: gpNo,
            oldValue: 'None',
            newValue: `${passType} (${direction}) · E-Way: ${newGp.ewayBillNo || 'N/A'} · Vehicle ${newGp.vehicleNumber}`,
          }),
        },
        message: `Gate Pass ${gpNo} (${passType}) created and ready to print with QR code.`,
      };
    }

    case 'returnMaterialGatePass': {
      requirePriv(user, 'gate', 'edit');
      return {
        db: {
          ...db,
          materialGatePasses: db.materialGatePasses.map((g) =>
            g.id === payload.gatePassId && g.organisation_id === orgId
              ? { ...g, status: 'RETURNED_CLOSED', securityReturnAt: new Date().toISOString() }
              : g
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'Security Gate',
            action: 'UPDATE',
            recordRef: String(payload.gatePassId),
            oldValue: 'OUT / VERIFIED',
            newValue: 'RETURNED_CLOSED (RGP Security Check-In logged)',
          }),
        },
        message: 'Returnable Gate Pass (RGP) check-in timestamp logged & closed.',
      };
    }

    // ---------------- HCM, PAYROLL & EXIT ----------------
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

    // ---------------- HR EMPLOYEE EXIT & F&F SETTLEMENT ----------------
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

    // ---------------- EXTENDED FI/CO (AA, TAXATION, TREASURY, PROFIT CENTERS, IO) ----------------
    case 'createFixedAsset': {
      requirePriv(user, 'fi', 'add');
      const acqCost = Math.max(0, Number(payload.acquisitionCost || 0));
      const asset: FixedAsset = {
        id: makeId('fa'),
        organisation_id: orgId,
        assetCode: String(payload.assetCode || `AST-${Math.floor(100 + Math.random() * 890)}`),
        name: String(payload.name || 'Capital Equipment'),
        assetClass: payload.assetClass || 'Plant & Machinery',
        location: String(payload.location || 'Main Plant'),
        purchaseDate: String(payload.purchaseDate || new Date().toISOString().slice(0, 10)),
        acquisitionCost: acqCost,
        depreciationRatePct: Math.max(1, Number(payload.depreciationRatePct || 15)),
        accumulatedDepreciation: 0,
        netBookValue: acqCost,
        usefulLifeYears: Math.max(1, Number(payload.usefulLifeYears || 10)),
        status: 'ACTIVE',
      };
      return {
        db: {
          ...db,
          fixedAssets: [asset, ...(db.fixedAssets ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI-AA',
            action: 'CREATE',
            recordRef: asset.assetCode,
            oldValue: 'None',
            newValue: `${asset.name} · Cost ₹${acqCost.toLocaleString('en-IN')}`,
          }),
        },
        message: `Fixed Asset ${asset.assetCode} capitalized.`,
      };
    }

    case 'runDepreciation': {
      requirePriv(user, 'fi', 'approve');
      const activeAssets = (db.fixedAssets ?? []).filter((a) => a.organisation_id === orgId && a.status === 'ACTIVE' && a.netBookValue > 0);
      if (activeAssets.length === 0) throw new BadRequestError('No active depreciable assets found.');
      let totalDep = 0;
      const updatedAssets = (db.fixedAssets ?? []).map((a) => {
        if (a.organisation_id !== orgId || a.status !== 'ACTIVE' || a.netBookValue <= 0) return a;
        const monthlyDep = Math.min(a.netBookValue, Math.round((a.acquisitionCost * (a.depreciationRatePct / 100)) / 12));
        totalDep += monthlyDep;
        const nextAccum = a.accumulatedDepreciation + monthlyDep;
        const nextNbv = Math.max(0, a.acquisitionCost - nextAccum);
        return {
          ...a,
          accumulatedDepreciation: nextAccum,
          netBookValue: nextNbv,
          status: nextNbv === 0 ? ('FULLY_DEPRECIATED' as const) : ('ACTIVE' as const),
        };
      });
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(4100 + Math.random() * 1800)}`;
      const glDep: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: new Date().toISOString().slice(0, 10),
        accountCode: '520400',
        accountName: 'Monthly Fixed Asset Depreciation Expense (AFAB)',
        costCenterCode: 'CC-PP-01',
        debit: totalDep,
        credit: 0,
        narration: `Depreciation run across ${activeAssets.length} active assets`,
        sourceModule: 'FI',
      };
      return {
        db: {
          ...db,
          fixedAssets: updatedAssets,
          glEntries: [glDep, ...db.glEntries],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI-AA',
            action: 'AUTOMATION',
            recordRef: jvNo,
            oldValue: `${activeAssets.length} Active Assets`,
            newValue: `Monthly Depreciation ₹${totalDep.toLocaleString('en-IN')} posted to GL`,
          }),
        },
        message: `Depreciation Run completed (₹${totalDep.toLocaleString('en-IN')}) & posted to GL (${jvNo}).`,
      };
    }

    case 'createTaxEntry': {
      requirePriv(user, 'fi', 'add');
      const taxable = Math.max(0, round4(payload.taxableAmount || 0));
      const rate = Math.max(0, round4(payload.taxRatePct || 18));
      const taxBreakdown = calcGstBreakdown(taxable, 1, rate, false);
      const taxAmount = round2(taxBreakdown.taxAmount);
      const rawPartyTaxId = String(payload.partyTaxId || '27AAACN1001A1Z5').trim().toUpperCase();
      if (rawPartyTaxId) {
        const g = validateGstinFormat(rawPartyTaxId);
        if (!g.valid) throw new BadRequestError(`Invalid GSTIN / Tax ID: ${g.reason}`);
      }
      const entry: TaxComplianceEntry = {
        id: makeId('tax'),
        organisation_id: orgId,
        taxRefNo: `TAX-${String(payload.taxType || 'GST').slice(0, 3)}-${Math.floor(100 + Math.random() * 890)}`,
        taxType: payload.taxType || 'GST_OUTPUT',
        linkedDocNo: String(payload.linkedDocNo || 'MANUAL-DOC'),
        partyName: String(payload.partyName || 'Counterparty'),
        partyTaxId: rawPartyTaxId,
        taxableAmount: taxable,
        taxRatePct: rate,
        taxAmount,
        filingPeriod: String(payload.filingPeriod || 'Dec 2026'),
        status: 'LOGGED',
      };
      return {
        db: {
          ...db,
          taxEntries: [entry, ...(db.taxEntries ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI Tax',
            action: 'CREATE',
            recordRef: entry.taxRefNo,
            oldValue: 'None',
            newValue: `${entry.taxType} ₹${taxAmount.toLocaleString('en-IN')} (${entry.partyName})`,
          }),
        },
        message: `Tax Entry ${entry.taxRefNo} logged (₹${taxAmount.toLocaleString('en-IN')}).`,
      };
    }

    case 'generateEwayEinvoice': {
      requirePriv(user, 'fi', 'edit');
      const target = (db.taxEntries ?? []).find((t) => t.id === payload.taxId && t.organisation_id === orgId);
      if (!target) throw new BadRequestError('Tax entry not found.');
      const ewayBillNo = `EWB-${Math.floor(400000000000 + Math.random() * 500000000000)}`;
      const irnNumber = `IRN-${makeId('einv').replace(/[^a-z0-9]/gi, '').slice(0, 18)}`;
      return {
        db: {
          ...db,
          taxEntries: (db.taxEntries ?? []).map((t) =>
            t.id === target.id ? { ...t, ewayBillNo, irnNumber, status: 'EWAY_GENERATED' as const } : t
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP FI Tax',
            action: 'UPDATE',
            recordRef: target.taxRefNo,
            oldValue: target.status,
            newValue: `E-Way ${ewayBillNo} + IRN ${irnNumber} generated`,
          }),
        },
        message: `E-Way Bill ${ewayBillNo} & E-Invoice IRN generated.`,
      };
    }

    case 'createBankAccount': {
      requirePriv(user, 'fi', 'add');
      const bal = Number(payload.bookBalance || 0);
      const acct: BankAccountRecord = {
        id: makeId('bnk'),
        organisation_id: orgId,
        accountCode: String(payload.accountCode || `BNK-${Math.floor(100 + Math.random() * 890)}`),
        bankName: String(payload.bankName || 'Corporate Bank'),
        accountNumberMasked: String(payload.accountNumberMasked || 'XXXXXX0001'),
        ifscCode: String(payload.ifscCode || 'HDFC0000100'),
        accountType: payload.accountType || 'CURRENT',
        bookBalance: bal,
        bankStatementBalance: Number(payload.bankStatementBalance ?? bal),
        lastReconciledDate: new Date().toISOString().slice(0, 10),
      };
      return {
        db: {
          ...db,
          bankAccounts: [acct, ...(db.bankAccounts ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP TR Treasury',
            action: 'CREATE',
            recordRef: acct.accountCode,
            oldValue: 'None',
            newValue: `${acct.bankName} · Book ₹${bal.toLocaleString('en-IN')}`,
          }),
        },
        message: `Bank Account ${acct.accountCode} registered.`,
      };
    }

    case 'reconcileBankAccount': {
      requirePriv(user, 'fi', 'edit');
      const target = (db.bankAccounts ?? []).find((b) => b.id === payload.bankId && b.organisation_id === orgId);
      if (!target) throw new BadRequestError('Bank account not found.');
      const today = new Date().toISOString().slice(0, 10);
      return {
        db: {
          ...db,
          bankAccounts: (db.bankAccounts ?? []).map((b) =>
            b.id === target.id ? { ...b, bookBalance: b.bankStatementBalance, lastReconciledDate: today } : b
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP TR Treasury',
            action: 'UPDATE',
            recordRef: target.accountCode,
            oldValue: `Book ₹${target.bookBalance.toLocaleString('en-IN')} vs Stmt ₹${target.bankStatementBalance.toLocaleString('en-IN')}`,
            newValue: `Reconciled @ ₹${target.bankStatementBalance.toLocaleString('en-IN')}`,
          }),
        },
        message: `Bank Account ${target.accountCode} reconciled with statement balance.`,
      };
    }

    case 'executeTreasuryTransfer': {
      requirePriv(user, 'fi', 'approve');
      const amount = Math.max(1, Number(payload.amount || 0));
      const fromAcc = (db.bankAccounts ?? []).find((b) => b.accountCode === payload.fromAccountCode && b.organisation_id === orgId);
      const toAcc = (db.bankAccounts ?? []).find((b) => b.accountCode === payload.toAccountCode && b.organisation_id === orgId);
      if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) {
        throw new BadRequestError('Select two distinct valid bank accounts.');
      }
      if (fromAcc.bookBalance < amount) {
        throw new BadRequestError(`Insufficient book balance in ${fromAcc.accountCode}.`);
      }
      const transferNo = `TRF-${new Date().getFullYear()}-${Math.floor(310 + Math.random() * 680)}`;
      const jvNo = `JV-${new Date().getFullYear()}-${Math.floor(5100 + Math.random() * 1800)}`;
      const transfer: TreasuryTransferRecord = {
        id: makeId('trf'),
        organisation_id: orgId,
        transferNo,
        fromAccountCode: fromAcc.accountCode,
        toAccountCode: toAcc.accountCode,
        amount,
        purpose: String(payload.purpose || 'Inter-bank liquidity sweep'),
        executedBy: user.name,
        executedAt: new Date().toISOString(),
        fiJournalEntryNo: jvNo,
      };
      const glTrf: GlJournalEntry = {
        id: makeId('gl'),
        organisation_id: orgId,
        entryNumber: jvNo,
        postingDate: new Date().toISOString().slice(0, 10),
        accountCode: '110200',
        accountName: `Treasury Fund Transfer (${fromAcc.accountCode} -> ${toAcc.accountCode})`,
        costCenterCode: 'CC-MM-01',
        debit: amount,
        credit: amount,
        narration: `${transferNo}: ${transfer.purpose}`,
        sourceModule: 'FI',
      };
      return {
        db: {
          ...db,
          bankAccounts: (db.bankAccounts ?? []).map((b) =>
            b.id === fromAcc.id
              ? { ...b, bookBalance: b.bookBalance - amount, bankStatementBalance: b.bankStatementBalance - amount }
              : b.id === toAcc.id
                ? { ...b, bookBalance: b.bookBalance + amount, bankStatementBalance: b.bankStatementBalance + amount }
                : b
          ),
          treasuryTransfers: [transfer, ...(db.treasuryTransfers ?? [])],
          glEntries: [glTrf, ...db.glEntries],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP TR Treasury',
            action: 'CREATE',
            recordRef: transferNo,
            oldValue: `${fromAcc.accountCode} -> ${toAcc.accountCode}`,
            newValue: `Transferred ₹${amount.toLocaleString('en-IN')} (${jvNo})`,
          }),
        },
        message: `Treasury transfer ${transferNo} executed (₹${amount.toLocaleString('en-IN')}) & posted to GL (${jvNo}).`,
      };
    }

    case 'createProfitCenter': {
      requirePriv(user, 'co', 'add');
      const pc: ProfitCenter = { ...payload, id: makeId('pc'), organisation_id: orgId };
      return {
        db: {
          ...db,
          profitCenters: [pc, ...(db.profitCenters ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP CO',
            action: 'CREATE',
            recordRef: pc.code,
            oldValue: 'None',
            newValue: `${pc.name} (${pc.segment})`,
          }),
        },
        message: `Profit Center ${pc.code} created.`,
      };
    }

    case 'createInternalOrder': {
      requirePriv(user, 'co', 'add');
      const io: InternalOrder = { ...payload, id: makeId('io'), organisation_id: orgId, status: 'RELEASED' };
      return {
        db: {
          ...db,
          internalOrders: [io, ...(db.internalOrders ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP CO',
            action: 'CREATE',
            recordRef: io.orderCode,
            oldValue: 'None',
            newValue: `${io.title} · Budget ₹${Number(io.budgetAmount).toLocaleString('en-IN')}`,
          }),
        },
        message: `Internal Order ${io.orderCode} released.`,
      };
    }

    // ---------------- SCM EXTENSIONS (CYCLE COUNT, TM, CRM) ----------------
    case 'recordStockCount': {
      requirePriv(user, 'wm', 'edit');
      const batch = db.stockBatches.find((b) => b.id === payload.batchId && b.organisation_id === orgId);
      if (!batch) throw new BadRequestError('Stock batch not found.');
      const countedQty = Math.max(0, Number(payload.countedQty));
      const varianceQty = countedQty - batch.qty;
      const countNo = `PHY-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const record: StockCountRecord = {
        id: makeId('cnt'),
        organisation_id: orgId,
        countNo,
        batchNumber: batch.batchNumber,
        materialName: batch.materialName,
        binLocation: batch.binLocation,
        bookQty: batch.qty,
        countedQty,
        varianceQty,
        uom: batch.uom,
        countedBy: user.name,
        countedAt: new Date().toISOString().slice(0, 10),
        status: varianceQty === 0 ? 'MATCHED' : 'VARIANCE_ADJUSTED',
      };
      return {
        db: {
          ...db,
          stockBatches: db.stockBatches.map((b) => (b.id === batch.id ? { ...b, qty: countedQty } : b)),
          stockCounts: [record, ...(db.stockCounts ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM/IM',
            action: 'UPDATE',
            recordRef: `${countNo} · ${batch.batchNumber}`,
            oldValue: `Book ${batch.qty} ${batch.uom}`,
            newValue: `Counted ${countedQty} ${batch.uom} (Variance ${varianceQty >= 0 ? '+' : ''}${varianceQty})`,
          }),
        },
        message:
          varianceQty === 0
            ? `Physical count ${countNo} matched book quantity (${countedQty} ${batch.uom}).`
            : `Physical count ${countNo} adjusted stock variance (${varianceQty >= 0 ? '+' : ''}${varianceQty} ${batch.uom}).`,
      };
    }

    case 'createTransportShipment': {
      requirePriv(user, 'sd', 'add');
      const shipmentNo = `SHP-${new Date().getFullYear()}-${Math.floor(610 + Math.random() * 380)}`;
      const shipment: TransportShipment = {
        ...payload,
        id: makeId('tm'),
        organisation_id: orgId,
        shipmentNo,
        freightCost: Math.max(0, Number(payload.freightCost || 0)),
        status: 'ASSIGNED',
      };
      return {
        db: {
          ...db,
          transportShipments: [shipment, ...(db.transportShipments ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP TM',
            action: 'CREATE',
            recordRef: shipmentNo,
            oldValue: 'None',
            newValue: `${shipment.carrierName} -> ${shipment.routeDestination} (₹${shipment.freightCost})`,
          }),
        },
        message: `Shipment ${shipmentNo} assigned to ${shipment.carrierName}.`,
      };
    }

    case 'advanceShipmentStatus': {
      requirePriv(user, 'sd', 'edit');
      const target = (db.transportShipments ?? []).find((s) => s.id === payload.shipmentId && s.organisation_id === orgId);
      if (!target) throw new BadRequestError('Shipment not found.');
      const nextStatus: TransportShipment['status'] =
        target.status === 'ASSIGNED' ? 'IN_TRANSIT' : 'DELIVERED';
      return {
        db: {
          ...db,
          transportShipments: (db.transportShipments ?? []).map((s) =>
            s.id === target.id ? { ...s, status: nextStatus } : s
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP TM',
            action: 'UPDATE',
            recordRef: target.shipmentNo,
            oldValue: target.status,
            newValue: nextStatus,
          }),
        },
        message: `Shipment ${target.shipmentNo} updated to ${nextStatus}.`,
      };
    }

    case 'createServiceTicket': {
      requirePriv(user, 'sd', 'add');
      const ticketNo = `CRM-${new Date().getFullYear()}-${Math.floor(210 + Math.random() * 780)}`;
      const ticket: ServiceTicket = {
        ...payload,
        id: makeId('crm'),
        organisation_id: orgId,
        ticketNo,
        status: 'OPEN',
        createdAt: new Date().toISOString().slice(0, 10),
      };
      return {
        db: {
          ...db,
          serviceTickets: [ticket, ...(db.serviceTickets ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD CRM',
            action: 'CREATE',
            recordRef: ticketNo,
            oldValue: 'None',
            newValue: `${ticket.customerName} · ${ticket.priority}`,
          }),
        },
        message: `Customer Service Ticket ${ticketNo} opened.`,
      };
    }

    case 'resolveServiceTicket': {
      requirePriv(user, 'sd', 'edit');
      const target = (db.serviceTickets ?? []).find((t) => t.id === payload.ticketId && t.organisation_id === orgId);
      if (!target) throw new BadRequestError('Service ticket not found.');
      return {
        db: {
          ...db,
          serviceTickets: (db.serviceTickets ?? []).map((t) =>
            t.id === target.id ? { ...t, status: 'RESOLVED' as const } : t
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD CRM',
            action: 'UPDATE',
            recordRef: target.ticketNo,
            oldValue: target.status,
            newValue: 'RESOLVED',
          }),
        },
        message: `Ticket ${target.ticketNo} marked RESOLVED.`,
      };
    }

    // ---------------- TALENT RECRUITMENT & LMS ----------------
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

    // ---------------- DEDICATED EMPLOYEE TRAINING (GMP / PHARMA) — ZERO FALLBACKS ----------------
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

    // ---------------- HR ISSUED LETTERS & CERTIFICATES ----------------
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

    // ---------------- DYNAMIC INDUSTRY-SPECIFIC OPS MODULE ----------------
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

    // ---------------- EMPLOYEE 360° PROFILE & FINANCIAL LEDGER ----------------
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

    // ---------------- OPTIONAL PRIVILEGE-GATED RECORD DELETE ----------------
    case 'deleteRecord': {
      const mod = payload.module as ModuleKey;
      const unrestricted = isSuperSuperAdmin(user);
      if (!unrestricted && (!mod || mod === 'purge' || mod === 'admin')) {
        throw new ForbiddenError('Delete not permitted on governance or purge records.');
      }
      requirePriv(user, mod || 'admin', 'delete');
      const recordId = String(payload.recordId || '');
      const collection = String(payload.collection || '') as keyof ErpDatabaseState;
      const allowedCollections: Record<string, keyof ErpDatabaseState> = {
        trainingRecords: 'trainingRecords',
        industryOpsRecords: 'industryOpsRecords',
        serviceTickets: 'serviceTickets',
        jobRequisitions: 'jobRequisitions',
      };
      const key = unrestricted ? collection : allowedCollections[String(collection)];
      if (!key) throw new BadRequestError('This record collection is protected under Lifetime Retention.');
      const rawArr = db[key];
      if (!Array.isArray(rawArr)) throw new BadRequestError('Invalid record collection.');
      const currentArr = rawArr as Array<{ id: string; organisation_id: string }>;
      const target = currentArr.find((r) => r.id === recordId && (unrestricted || r.organisation_id === orgId));
      if (!target) throw new BadRequestError('Record not found in this organisation.');
      if (unrestricted) {
        recordOverrideBypass(`delete:${String(collection)}:${recordId}`);
      }
      return {
        db: {
          ...db,
          [key]: currentArr.filter((r) => r.id !== recordId || (!unrestricted && r.organisation_id !== orgId)),
          auditLogs: appendServerAudit(db, user, target.organisation_id || orgId, {
            module: String(mod || 'SYSTEM').toUpperCase(),
            action: unrestricted ? 'SUPER_SUPER_ADMIN_OVERRIDE' : 'DELETE',
            recordRef: recordId,
            oldValue: `Collection ${String(collection)}`,
            newValue: unrestricted
              ? `Removed via SUPER_SUPER_ADMIN_OVERRIDE (${String(collection)})`
              : 'Removed via explicit Delete privilege',
            isOverride: unrestricted,
          }),
        },
        message: 'Record removed and logged in Audit Trail.',
      };
    }

    // ---------------- MULTI-STORE TRANSFER ----------------
    case 'transferStockStore': {
      requirePriv(user, 'wm', 'edit');
      const batch = db.stockBatches.find((b) => b.id === payload.batchId && b.organisation_id === orgId);
      if (!batch) throw new BadRequestError('Source stock batch not found.');
      const qty = Number(payload.qty);
      if (!Number.isFinite(qty) || qty <= 0 || qty > batch.qty) {
        throw new BadRequestError(`Transfer quantity must be between 1 and ${batch.qty} ${batch.uom}.`);
      }
      const fromStore: StoreType =
        batch.storeType || inferDefaultStoreType(batch.materialType, batch.qcStatus, batch.rackZone);
      const toStore: StoreType = payload.toStore;
      const toBin = String(payload.toBin || `${toStore.slice(0, 3)}-01`).trim();
      const transferNo = `STF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const isPartial = qty < batch.qty;
      let nextBatches = db.stockBatches.map((b) => {
        if (b.id !== batch.id) return b;
        if (isPartial) {
          return { ...b, qty: Number((b.qty - qty).toFixed(4)) };
        }
        return {
          ...b,
          storeType: toStore,
          binLocation: toBin,
          rackZone: toStore.replace(/_/g, '-'),
          qcStatus:
            toStore === 'REJECTED_STORE'
              ? 'REJECTED'
              : toStore === 'QUARANTINE'
                ? 'QUALITY_HOLD'
                : toStore === 'APPROVED_STORE' || toStore === 'FG_STORE'
                  ? 'UNRESTRICTED_USE'
                  : b.qcStatus,
        };
      });
      if (isPartial) {
        const splitBatch: WarehouseStockBatch = {
          ...batch,
          id: makeId('stk'),
          storeType: toStore,
          binLocation: toBin,
          rackZone: toStore.replace(/_/g, '-'),
          qty,
          qcStatus:
            toStore === 'REJECTED_STORE'
              ? 'REJECTED'
              : toStore === 'QUARANTINE'
                ? 'QUALITY_HOLD'
                : toStore === 'APPROVED_STORE' || toStore === 'FG_STORE'
                  ? 'UNRESTRICTED_USE'
                  : batch.qcStatus,
        };
        nextBatches = [splitBatch, ...nextBatches];
      }
      const transfer: StoreTransferRecord = {
        id: makeId('stf'),
        organisation_id: orgId,
        transferNo,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        materialCode: batch.materialCode,
        materialName: batch.materialName,
        fromStore,
        toStore,
        fromBin: batch.binLocation,
        toBin,
        qty,
        uom: batch.uom,
        reason: String(payload.reason || 'Store-to-store internal transfer'),
        transferredBy: user.name,
        transferredAt: new Date().toISOString(),
      };
      return {
        db: {
          ...db,
          stockBatches: nextBatches,
          storeTransfers: [transfer, ...(db.storeTransfers ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM (Store Transfer)',
            action: 'UPDATE',
            recordRef: transferNo,
            oldValue: `${batch.batchNumber} @ ${fromStore} (${batch.binLocation})`,
            newValue: `Moved ${qty} ${batch.uom} → ${toStore} (${toBin}) · ${transfer.reason}`,
          }),
        },
        message: `Store transfer ${transferNo}: moved ${qty} ${batch.uom} from ${fromStore} to ${toStore}.`,
        result: transfer,
      };
    }

    // ---------------- EDITABLE MFR & BOM ----------------
    case 'updateBom': {
      requirePriv(user, 'pp', 'edit');
      const existing = db.boms.find((b) => b.id === payload.bomId && b.organisation_id === orgId);
      if (!existing) throw new BadRequestError('MFR / BOM record not found.');
      const nextVersion = String(payload.version || `${(Number(existing.version) + 0.1).toFixed(1)}`);
      const reason = String(payload.reason || 'Formula revision updated');
      const revEntry = {
        version: nextVersion,
        changedBy: user.name,
        changedAt: new Date().toISOString(),
        reason,
      };
      const updated: BomFormula = {
        ...existing,
        mfrCode: payload.mfrCode ?? existing.mfrCode,
        productName: payload.productName ?? existing.productName,
        batchSize: Number(payload.batchSize ?? existing.batchSize),
        uom: payload.uom ?? existing.uom,
        version: nextVersion,
        effectiveDate: payload.effectiveDate || new Date().toISOString().slice(0, 10),
        status: payload.status || 'EFFECTIVE',
        components: Array.isArray(payload.components) ? payload.components : existing.components,
        revisionHistory: [revEntry, ...(existing.revisionHistory ?? [])],
      };
      return {
        db: {
          ...db,
          boms: db.boms.map((b) => (b.id === existing.id ? updated : b)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP (MFR / BOM)',
            action: 'UPDATE',
            recordRef: `${existing.bomCode} v${nextVersion}`,
            oldValue: `v${existing.version} (${existing.components.length} ingredients)`,
            newValue: `v${nextVersion} (${updated.components.length} ingredients) · ${reason}`,
          }),
        },
        message: `MFR / BOM ${existing.bomCode} updated to v${nextVersion}.`,
        result: updated,
      };
    }

    // ---------------- SEQUENTIAL eBMR EXECUTION ----------------
    case 'executeBmrStep': {
      requirePriv(user, 'pp', 'edit');
      const bmr = db.bmrs.find((r) => r.id === payload.bmrId && r.organisation_id === orgId);
      if (!bmr) throw new BadRequestError('BMR record not found.');
      const currentSteps: BmrStep[] =
        bmr.steps && bmr.steps.length > 0
          ? bmr.steps
          : buildDefaultBmrSteps(bmr.theoreticalYield, bmr.lineCleared, bmr.lineClearanceBy);
      const stepNo = Number(payload.stepNo);
      const idx = currentSteps.findIndex((s) => s.stepNo === stepNo);
      if (idx === -1) throw new BadRequestError('eBMR step not found.');

      const isSuperDev = isSuperSuperAdmin(user);
      if (idx > 0 && currentSteps[idx - 1].status !== 'COMPLETED') {
        if (!isSuperDev) {
          throw new BadRequestError(
            `Sequential enforcement: complete Step ${currentSteps[idx - 1].stepNo} (${currentSteps[idx - 1].title}) first.`
          );
        }
        recordOverrideBypass(`bmr_sequence:${bmr.bmrNumber}:step_${stepNo}`);
      }
      const enteredValue = String(payload.enteredValue || '').trim();
      if (!enteredValue) {
        throw new BadRequestError('Mandatory parameter entry is required before completing this step.');
      }
      const nowIso = new Date().toISOString();
      const targetStep = currentSteps[idx];
      const signRole = String(payload.signRole || 'OPERATOR').toUpperCase();
      const updatedStep: BmrStep = {
        ...targetStep,
        enteredValue,
        remarks: String(payload.remarks || targetStep.remarks || ''),
        operatorBy: targetStep.operatorBy || user.name,
        operatorAt: targetStep.operatorAt || nowIso,
        supervisorBy:
          signRole === 'SUPERVISOR' || signRole === 'QA' ? user.name : targetStep.supervisorBy || user.name,
        supervisorAt:
          signRole === 'SUPERVISOR' || signRole === 'QA' ? nowIso : targetStep.supervisorAt || nowIso,
        qaVerifiedBy:
          targetStep.stage === 'QA_RELEASE' || signRole === 'QA' ? user.name : targetStep.qaVerifiedBy,
        qaVerifiedAt:
          targetStep.stage === 'QA_RELEASE' || signRole === 'QA' ? nowIso : targetStep.qaVerifiedAt,
        status: 'COMPLETED',
      };
      const nextSteps = currentSteps.map((s, i) => (i === idx ? updatedStep : s));
      const allDone = nextSteps.every((s) => s.status === 'COMPLETED');
      const nextBmr: BmrRecord = {
        ...bmr,
        steps: nextSteps,
        lineCleared: nextSteps[0].status === 'COMPLETED',
        lineClearanceBy: nextSteps[0].operatorBy || bmr.lineClearanceBy,
        status: allDone ? 'COMPLETED' : bmr.status,
        completedAt: allDone ? nowIso : bmr.completedAt,
      };
      return {
        db: {
          ...db,
          bmrs: db.bmrs.map((r) => (r.id === bmr.id ? nextBmr : r)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'eBMR (Sequential)',
            action: 'UPDATE',
            recordRef: `${bmr.bmrNumber} Step ${stepNo}`,
            oldValue: targetStep.status,
            newValue: `COMPLETED: ${enteredValue} · Signed by ${user.name}`,
          }),
        },
        message: `eBMR ${bmr.bmrNumber} Step ${stepNo} completed & signed off.`,
        result: nextBmr,
      };
    }

    // ---------------- EQUIPMENT QUALIFICATION (URS -> PQ) ----------------
    case 'updateEquipmentQualificationStage': {
      requirePriv(user, 'pm', 'edit');
      const eq = db.equipment.find((e) => e.id === payload.eqpId && e.organisation_id === orgId);
      if (!eq) throw new BadRequestError('Equipment asset not found.');
      const stage = payload.stage as QualificationStageKey;
      const stageIdx = QUALIFICATION_STAGE_ORDER.indexOf(stage);
      if (stageIdx === -1) throw new BadRequestError('Invalid qualification stage.');

      const stages: QualificationStageRecord[] =
        eq.qualificationStages && eq.qualificationStages.length === QUALIFICATION_STAGE_ORDER.length
          ? eq.qualificationStages
          : buildDefaultQualificationStages(eq);

      const isSuperDev = isSuperSuperAdmin(user);
      if (stageIdx > 0 && stages[stageIdx - 1].status !== 'PASSED' && payload.status === 'PASSED') {
        if (!isSuperDev) {
          throw new BadRequestError(
            `Sequential Qualification Gate: ${QUALIFICATION_STAGE_ORDER[stageIdx - 1]} must be PASSED before approving ${stage}.`
          );
        }
        recordOverrideBypass(`qual_sequence:${eq.equipmentCode}:${stage}`);
      }

      const nowIso = new Date().toISOString();
      const nextStatus: 'PENDING' | 'PASSED' | 'FAILED' = payload.status || 'PASSED';
      const nextStages = stages.map((s) =>
        s.stage === stage
          ? {
              ...s,
              status: nextStatus,
              protocolNo: String(payload.protocolNo || s.protocolNo || `${stage}-${eq.equipmentCode}-001`),
              executionDate: String(payload.executionDate || nowIso.slice(0, 10)),
              executedBy: String(payload.executedBy || s.executedBy || user.name),
              qaApprovedBy: payload.qaApprove ? user.name : s.qaApprovedBy,
              qaApprovedAt: payload.qaApprove ? nowIso : s.qaApprovedAt,
              documentRef: payload.documentRef ? String(payload.documentRef) : s.documentRef,
              remarks: payload.remarks ? String(payload.remarks) : s.remarks,
            }
          : s
      );
      const getFlag = (k: QualificationStageKey) =>
        nextStages.find((x) => x.stage === k)?.status === 'PASSED' ? 'PASSED' : 'PENDING';
      const updatedEq: EquipmentAsset = {
        ...eq,
        qualificationStages: nextStages,
        ursStatus: getFlag('URS'),
        dqStatus: getFlag('DQ'),
        fatStatus: getFlag('FAT'),
        satStatus: getFlag('SAT'),
        iqStatus: getFlag('IQ'),
        oqStatus: getFlag('OQ'),
        pqStatus: getFlag('PQ'),
      };
      return {
        db: {
          ...db,
          equipment: db.equipment.map((e) => (e.id === eq.id ? updatedEq : e)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM (Qualification)',
            action: payload.qaApprove ? 'APPROVE' : 'UPDATE',
            recordRef: `${eq.equipmentCode} · ${stage}`,
            oldValue: stages[stageIdx].status,
            newValue: `${nextStatus} (${payload.protocolNo || stages[stageIdx].protocolNo || ''})`,
          }),
        },
        message: `${eq.equipmentCode} ${stage} updated to ${nextStatus}.`,
        result: updatedEq,
      };
    }

    // ---------------- PREVENTIVE MAINTENANCE SCHEDULER ----------------
    case 'createPmSchedule': {
      requirePriv(user, 'pm', 'add');
      const eq = db.equipment.find((e) => e.id === payload.equipmentId && e.organisation_id === orgId);
      if (!eq) throw new BadRequestError('Equipment not found.');
      const scheduleCode = `PM-SCH-${Math.floor(100 + Math.random() * 899)}`;
      const freq = (payload.frequency || 'MONTHLY') as PmMaintenanceSchedule['frequency'];
      const checklistRaw: string[] = Array.isArray(payload.checklistLabels)
        ? payload.checklistLabels
        : ['Inspect mechanical wear & lubrication', 'Check safety interlocks & sensors', 'Verify cleanliness & log reading'];
      const item: PmMaintenanceSchedule = {
        id: makeId('pms'),
        organisation_id: orgId,
        scheduleCode,
        equipmentId: eq.id,
        equipmentCode: eq.equipmentCode,
        equipmentName: eq.name,
        frequency: freq,
        checklistItems: checklistRaw.filter(Boolean).map((label) => ({ label: String(label), done: false })),
        nextDueDate: String(payload.nextDueDate || computeNextDueDate(new Date().toISOString().slice(0, 10), freq)),
        status: 'DUE',
        remarks: payload.remarks ? String(payload.remarks) : undefined,
      };
      return {
        db: {
          ...db,
          pmSchedules: [item, ...(db.pmSchedules ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM (Scheduler)',
            action: 'CREATE',
            recordRef: scheduleCode,
            oldValue: 'None',
            newValue: `${eq.equipmentCode} · ${freq} · Due ${item.nextDueDate}`,
          }),
        },
        message: `PM schedule ${scheduleCode} created for ${eq.equipmentCode}.`,
        result: item,
      };
    }

    case 'completePmSchedule': {
      requirePriv(user, 'pm', 'edit');
      const sch = (db.pmSchedules ?? []).find((s) => s.id === payload.scheduleId && s.organisation_id === orgId);
      if (!sch) throw new BadRequestError('PM schedule not found.');
      const doneDate = String(payload.lastDoneDate || new Date().toISOString().slice(0, 10));
      const nextDueDate = computeNextDueDate(doneDate, sch.frequency);
      const nextItems = Array.isArray(payload.checklistItems)
        ? payload.checklistItems
        : sch.checklistItems.map((c) => ({ ...c, done: true }));
      const updatedSch: PmMaintenanceSchedule = {
        ...sch,
        checklistItems: nextItems,
        lastDoneDate: doneDate,
        nextDueDate,
        doneBy: String(payload.doneBy || user.name),
        status: 'COMPLETED',
        remarks: payload.remarks ? String(payload.remarks) : sch.remarks,
      };
      return {
        db: {
          ...db,
          pmSchedules: (db.pmSchedules ?? []).map((s) => (s.id === sch.id ? updatedSch : s)),
          equipment: db.equipment.map((e) =>
            e.id === sch.equipmentId
              ? { ...e, lastPmDate: doneDate, lastPmDoneBy: updatedSch.doneBy, nextPmDate: nextDueDate }
              : e
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM (Execution)',
            action: 'UPDATE',
            recordRef: sch.scheduleCode,
            oldValue: sch.status,
            newValue: `COMPLETED on ${doneDate} · Next due ${nextDueDate} by ${updatedSch.doneBy}`,
          }),
        },
        message: `PM ${sch.scheduleCode} completed! Next due ${nextDueDate}.`,
        result: updatedSch,
      };
    }

    // ---------------- CALIBRATION & DAILY VERIFICATION (USP/WHO/FDA 21 CFR Part 11) ----------------
    case 'createCalibrationRecord': {
      requirePriv(user, 'pm', 'add');
      const eq = db.equipment.find((e) => e.id === payload.equipmentId && e.organisation_id === orgId);
      if (!eq) throw new BadRequestError('Equipment / instrument not found.');
      const rawPoints: Array<{
        parameter: string;
        standardWeightOrRef: string;
        nominalValue: number;
        toleranceMin: number;
        toleranceMax: number;
        actualReading: number;
        unit: string;
      }> = Array.isArray(payload.testPoints) ? payload.testPoints : [];
      const testPoints: CalibrationTestPoint[] = rawPoints.map((tp) => {
        const min = Number(tp.toleranceMin);
        const max = Number(tp.toleranceMax);
        const actual = Number(tp.actualReading);
        return {
          parameter: String(tp.parameter || 'Check'),
          standardWeightOrRef: String(tp.standardWeightOrRef || 'Std Ref'),
          nominalValue: Number(tp.nominalValue),
          toleranceMin: min,
          toleranceMax: max,
          actualReading: actual,
          unit: String(tp.unit || 'g'),
          passed: Number.isFinite(actual) && actual >= min && actual <= max,
        };
      });
      const overallResult: 'PASS' | 'FAIL' = testPoints.length > 0 && testPoints.every((t) => t.passed) ? 'PASS' : 'FAIL';
      const prefix = payload.recordType === 'DAILY_VERIFICATION' ? 'VER' : 'CAL';
      const calNo = `${prefix}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const calDate = String(payload.calibrationDate || new Date().toISOString().slice(0, 10));
      const nextDueDate = String(
        payload.nextDueDate ||
          new Date(Date.now() + (payload.recordType === 'DAILY_VERIFICATION' ? 1 : 180) * 86400000)
            .toISOString()
            .slice(0, 10)
      );
      const nowIso = new Date().toISOString();
      const autoLocked = overallResult === 'FAIL';
      const category: CalibrationRecord['category'] =
        payload.category === 'MACHINE_EQUIPMENT' || payload.category === 'MATERIAL_PRODUCT'
          ? payload.category
          : 'WEIGHING_BALANCE';
      const standardTag: CalibrationRecord['standardTag'] =
        payload.standardTag === 'WHO_GMP' || payload.standardTag === 'FDA_21_CFR_PART_11'
          ? payload.standardTag
          : 'USP_41_1251';
      const repeatabilitySd =
        payload.repeatabilitySd !== undefined && payload.repeatabilitySd !== '' && Number.isFinite(Number(payload.repeatabilitySd))
          ? round4(Number(payload.repeatabilitySd))
          : undefined;
      const minWeightUsp41 =
        repeatabilitySd !== undefined
          ? round4(repeatabilitySd * 2000)
          : payload.minWeightUsp41 !== undefined && Number.isFinite(Number(payload.minWeightUsp41))
          ? round4(Number(payload.minWeightUsp41))
          : undefined;
      const initialTrail: CalibrationAuditEntry[] = [
        {
          timestamp: nowIso,
          userId: user.id,
          userName: user.name,
          field: 'overallResult',
          oldValue: 'UNRECORDED',
          newValue: `${overallResult}${autoLocked ? ' (AUTO_LOCKED)' : ''}`,
          reason: String(payload.reasonForEntry || payload.remarks || 'Initial 21 CFR Part 11 e-signature entry'),
        },
      ];
      const record: CalibrationRecord = {
        id: makeId('cal'),
        organisation_id: orgId,
        calibrationNo: calNo,
        equipmentId: eq.id,
        equipmentCode: eq.equipmentCode,
        equipmentName: eq.name,
        category,
        standardTag,
        recordType: payload.recordType === 'DAILY_VERIFICATION' ? 'DAILY_VERIFICATION' : 'CALIBRATION',
        calibrationDate: calDate,
        nextDueDate,
        testPoints,
        overallResult,
        autoLocked,
        iqOqPqStatus: payload.iqOqPqStatus ? String(payload.iqOqPqStatus) : undefined,
        repeatabilitySd,
        minWeightUsp41,
        certificateRef: payload.certificateRef ? String(payload.certificateRef) : undefined,
        calibratedBy: String(payload.calibratedBy || user.name),
        remarks: payload.remarks ? String(payload.remarks) : undefined,
        part11AuditTrail: initialTrail,
      };
      return {
        db: {
          ...db,
          calibrationRecords: [record, ...(db.calibrationRecords ?? [])],
          equipment: db.equipment.map((e) =>
            e.id === eq.id
              ? {
                  ...e,
                  calibrationStatus: overallResult === 'PASS' ? 'VALID' : 'OVERDUE',
                  calibrationDue: overallResult === 'PASS' ? nextDueDate : e.calibrationDue,
                }
              : e
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM (Calibration)',
            action: 'CREATE',
            recordRef: calNo,
            oldValue: eq.calibrationStatus,
            newValue: `${record.recordType} [${category}] ${overallResult}${autoLocked ? ' · EQUIPMENT AUTO-LOCKED' : ''} · ${eq.equipmentCode} · Next due ${nextDueDate}`,
          }),
        },
        message: `${record.recordType === 'DAILY_VERIFICATION' ? 'Verification' : 'Calibration'} ${calNo}: ${overallResult}${autoLocked ? ' — Equipment auto-locked from Production/Dispensing!' : '.'}`,
        result: record,
      };
    }

    case 'checkCalibrationRecord': {
      requirePriv(user, 'pm', 'edit');
      const rec = (db.calibrationRecords ?? []).find(
        (c) => c.id === payload.calibrationId && c.organisation_id === orgId
      );
      if (!rec) throw new BadRequestError('Calibration record not found.');
      const nowIso = new Date().toISOString();
      const entry: CalibrationAuditEntry = {
        timestamp: nowIso,
        userId: user.id,
        userName: user.name,
        field: 'checkedBy',
        oldValue: rec.checkedBy || 'Pending Checker',
        newValue: user.name,
        reason: String(payload.reason || '21 CFR Part 11 secondary reviewer e-signature'),
      };
      const updated: CalibrationRecord = {
        ...rec,
        checkedBy: user.name,
        checkedAt: nowIso,
        part11AuditTrail: [...(rec.part11AuditTrail ?? []), entry],
      };
      return {
        db: {
          ...db,
          calibrationRecords: (db.calibrationRecords ?? []).map((c) => (c.id === rec.id ? updated : c)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM (Calibration Check)',
            action: 'UPDATE',
            recordRef: rec.calibrationNo,
            oldValue: rec.checkedBy || 'Pending Checker',
            newValue: `Checked By ${user.name}`,
          }),
        },
        message: `Calibration ${rec.calibrationNo} checked & e-signed by ${user.name}.`,
        result: updated,
      };
    }

    case 'qaVerifyCalibration': {
      requirePriv(user, 'pm', 'approve');
      const rec = (db.calibrationRecords ?? []).find(
        (c) => c.id === payload.calibrationId && c.organisation_id === orgId
      );
      if (!rec) throw new BadRequestError('Calibration record not found.');
      const nowIso = new Date().toISOString();
      const entry: CalibrationAuditEntry = {
        timestamp: nowIso,
        userId: user.id,
        userName: user.name,
        field: 'qaVerifiedBy',
        oldValue: rec.qaVerifiedBy || 'Pending QA',
        newValue: user.name,
        reason: String(payload.reason || '21 CFR Part 11 QA approval e-signature'),
      };
      const updated: CalibrationRecord = {
        ...rec,
        qaVerifiedBy: user.name,
        qaVerifiedAt: nowIso,
        part11AuditTrail: [...(rec.part11AuditTrail ?? []), entry],
      };
      return {
        db: {
          ...db,
          calibrationRecords: (db.calibrationRecords ?? []).map((c) => (c.id === rec.id ? updated : c)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PM (Calibration QA)',
            action: 'APPROVE',
            recordRef: rec.calibrationNo,
            oldValue: 'Pending QA',
            newValue: `QA Verified by ${user.name}`,
          }),
        },
        message: `Calibration ${rec.calibrationNo} QA verified.`,
        result: updated,
      };
    }

    // ---------------- LIMS SAMPLE LOGIN ----------------
    case 'loginLimsSample': {
      requirePriv(user, 'qm', 'add');
      const lotNumber = `QC-LOT-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 790)}`;
      const arNumber = `AR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const lot: QcInspectionLot = {
        id: makeId('qc'),
        organisation_id: orgId,
        lotNumber,
        sourceType: payload.sourceType === 'PP_FG_BMR' ? 'PP_FG_BMR' : 'WM_GRN',
        sourceRef: String(payload.sourceRef || 'IN-PROCESS'),
        materialCode: String(payload.materialCode || 'SM-001'),
        materialName: String(payload.materialName || 'Analytical Sample'),
        batchNumber: String(payload.batchNumber || 'BATCH-01'),
        sampleQty: String(payload.sampleQty || '100 g'),
        status: 'PENDING_SAMPLING',
        arNumber,
        parameters: Array.isArray(payload.parameters) && payload.parameters.length > 0
          ? payload.parameters
          : [
              { name: 'Assay / Purity', specMin: 98.0, specMax: 102.0, unit: '%', observed: null, passed: null },
              { name: 'Moisture / LOD', specMin: 0.0, specMax: 0.5, unit: '%', observed: null, passed: null },
            ],
      };
      return {
        db: {
          ...db,
          qcLots: [lot, ...db.qcLots],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'LIMS',
            action: 'CREATE',
            recordRef: `${lotNumber} / ${arNumber}`,
            oldValue: 'None',
            newValue: `${lot.materialName} (${lot.batchNumber}) logged from ${lot.sourceRef}`,
          }),
        },
        message: `LIMS sample ${lotNumber} logged with ${arNumber}.`,
        result: lot,
      };
    }

    // ---------------- TRACKWISE QMS: MARKET COMPLAINTS & RCA CLOSURE ----------------
    case 'createMarketComplaint': {
      requirePriv(user, 'qm', 'add');
      const complaintNo = `MC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const item: MarketComplaintRecord = {
        id: makeId('cmp'),
        organisation_id: orgId,
        complaintNo,
        customerName: String(payload.customerName || 'Customer'),
        productName: String(payload.productName || 'Product'),
        batchNumber: String(payload.batchNumber || 'N/A'),
        category: payload.category || 'Quality',
        severity: payload.severity || 'MINOR',
        description: String(payload.description || ''),
        rootCause: payload.rootCause ? String(payload.rootCause) : undefined,
        linkedCapaNo: payload.linkedCapaNo ? String(payload.linkedCapaNo) : undefined,
        reportedDate: String(payload.reportedDate || new Date().toISOString().slice(0, 10)),
        status: 'OPEN',
      };
      return {
        db: {
          ...db,
          marketComplaints: [item, ...(db.marketComplaints ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'TrackWise QMS',
            action: 'CREATE',
            recordRef: complaintNo,
            oldValue: 'None',
            newValue: `${item.severity} · ${item.productName} (${item.batchNumber})`,
          }),
        },
        message: `Market Complaint ${complaintNo} logged.`,
        result: item,
      };
    }

    case 'updateQmsRecord': {
      const entity = String(payload.entity || '');
      const needsApprove = payload.status === 'CLOSED' || payload.status === 'VERIFIED_CLOSED' || payload.status === 'QA_APPROVED';
      requirePriv(user, 'qm', needsApprove ? 'approve' : 'edit');
      const nowIso = new Date().toISOString();
      if (entity === 'deviation') {
        return {
          db: {
            ...db,
            deviations: db.deviations.map((d) =>
              d.id === payload.recordId && d.organisation_id === orgId
                ? {
                    ...d,
                    rootCause: payload.rootCause ?? d.rootCause,
                    status: payload.status ?? d.status,
                    qaClosedBy: payload.status === 'CLOSED' ? user.name : d.qaClosedBy,
                    qaClosedAt: payload.status === 'CLOSED' ? nowIso : d.qaClosedAt,
                  }
                : d
            ),
            auditLogs: appendServerAudit(db, user, orgId, {
              module: 'TrackWise QMS',
              action: needsApprove ? 'APPROVE' : 'UPDATE',
              recordRef: String(payload.recordId),
              oldValue: 'Deviation updated',
              newValue: `Status=${payload.status || 'unchanged'} · RCA=${payload.rootCause || '—'}`,
            }),
          },
          message: 'Deviation RCA / status updated.',
        };
      }
      if (entity === 'complaint') {
        return {
          db: {
            ...db,
            marketComplaints: (db.marketComplaints ?? []).map((c) =>
              c.id === payload.recordId && c.organisation_id === orgId
                ? {
                    ...c,
                    rootCause: payload.rootCause ?? c.rootCause,
                    linkedCapaNo: payload.linkedCapaNo ?? c.linkedCapaNo,
                    status: payload.status ?? c.status,
                    qaClosedBy: payload.status === 'CLOSED' ? user.name : c.qaClosedBy,
                    qaClosedAt: payload.status === 'CLOSED' ? nowIso : c.qaClosedAt,
                  }
                : c
            ),
            auditLogs: appendServerAudit(db, user, orgId, {
              module: 'TrackWise QMS',
              action: needsApprove ? 'APPROVE' : 'UPDATE',
              recordRef: String(payload.recordId),
              oldValue: 'Complaint updated',
              newValue: `Status=${payload.status || 'unchanged'} · RCA=${payload.rootCause || '—'}`,
            }),
          },
          message: 'Market complaint updated.',
        };
      }
      throw new BadRequestError('Unsupported QMS entity.');
    }

    // ---------------- SUPER-SUPER ADMIN MASTER OVERRIDE ----------------
    case 'saveLabelTemplate': {
      if (!isSuperAdminOrRoot(user)) {
        throw new ForbiddenError('Label Template Designer is restricted to Super Admin and Super-Super Admin roles.');
      }
      const sizeKey = String(payload.sizeKey || '') as LabelTemplateConfig['sizeKey'];
      const category = String(payload.category || 'MATERIAL_STATUS') as LabelTemplateConfig['category'];
      if (!['LABEL_50x25', 'LABEL_75x50', 'LABEL_100x50', 'LABEL_100x150'].includes(sizeKey)) {
        throw new BadRequestError('Invalid label template size preset.');
      }
      const existingList = db.labelTemplates ?? [];
      const tplId = `lbltpl_${orgId}_${sizeKey}_${category}`;
      const previous = existingList.find((t) => t.id === tplId || (t.organisation_id === orgId && t.sizeKey === sizeKey && t.category === category));
      const saved: LabelTemplateConfig = {
        id: tplId,
        organisation_id: orgId,
        sizeKey,
        category,
        name: String(payload.name || `${sizeKey} (${category})`),
        dpi: Number(payload.dpi) === 300 ? 300 : 203,
        fontSize:
          payload.fontSize === 'SMALL' || payload.fontSize === 'LARGE' ? payload.fontSize : 'MEDIUM',
        qrMagnification: Math.max(1, Math.min(10, Math.round(Number(payload.qrMagnification ?? 4)))),
        barcodeHeightMm: Math.max(4, Math.min(40, Number(payload.barcodeHeightMm ?? 9))),
        showBorder: Boolean(payload.showBorder),
        orderedFields: Array.isArray(payload.orderedFields) ? payload.orderedFields : [],
        enabledFields: Array.isArray(payload.enabledFields) ? payload.enabledFields : [],
        customZplOverride: typeof payload.customZplOverride === 'string' ? payload.customZplOverride : undefined,
        updatedByUserId: user.id,
        updatedByName: user.name,
        updatedAt: new Date().toISOString(),
      };
      const nextList = [
        saved,
        ...existingList.filter((t) => !(t.organisation_id === orgId && t.sizeKey === sizeKey && t.category === category)),
      ];
      return {
        db: {
          ...db,
          labelTemplates: nextList,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'LABEL_TEMPLATES',
            action: previous ? 'UPDATE' : 'CREATE',
            recordRef: saved.id,
            oldValue: previous ? `${previous.dpi}dpi / ${previous.enabledFields.length} fields` : 'Default ZPL template',
            newValue: `${saved.sizeKey} (${saved.category}) · ${saved.dpi} DPI · ${saved.enabledFields.length} active fields`,
          }),
        },
        message: `Saved ${saved.sizeKey} thermal label template for ${orgId}.`,
        result: saved,
      };
    }

    case 'resetLabelTemplate': {
      if (!isSuperAdminOrRoot(user)) {
        throw new ForbiddenError('Label Template Designer is restricted to Super Admin and Super-Super Admin roles.');
      }
      const sizeKey = String(payload.sizeKey || '');
      const category = String(payload.category || 'MATERIAL_STATUS');
      const existingList = db.labelTemplates ?? [];
      const nextList = existingList.filter(
        (t) => !(t.organisation_id === orgId && t.sizeKey === sizeKey && t.category === category)
      );
      return {
        db: {
          ...db,
          labelTemplates: nextList,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'LABEL_TEMPLATES',
            action: 'UPDATE',
            recordRef: `lbltpl_${orgId}_${sizeKey}_${category}`,
            oldValue: 'Custom label template',
            newValue: `Reset ${sizeKey} (${category}) to DEFAULT_ZPL_TEMPLATES`,
          }),
        },
        message: `Reset ${sizeKey} label template to system default.`,
      };
    }

    case 'superAdminOverrideUpdate': {
      if (!isSuperAdminOrRoot(user)) {
        throw new ForbiddenError('Master Override is strictly restricted to Super Admin and Super-Super Admin roles.');
      }
      const collection = String(payload.collection || '') as keyof ErpDatabaseState;
      const recordId = String(payload.recordId || '');
      const patch = payload.patch;
      const reason = String(payload.reason || 'Master Override executed').trim();
      if (collection === 'auditLogs' && !isSuperSuperAdmin(user)) {
        throw new ForbiddenError('Audit logs are immutable and cannot be altered.');
      }
      if (!patch || typeof patch !== 'object') {
        throw new BadRequestError('Valid JSON patch object is required.');
      }
      const arr = db[collection];
      if (!Array.isArray(arr)) {
        throw new BadRequestError(`Collection "${collection}" does not support record override.`);
      }
      const typedArr = arr as unknown as Array<Record<string, unknown>>;
      const existing = isSuperSuperAdmin(user)
        ? typedArr.find((r) => r.id === recordId && r.organisation_id === orgId) ||
          typedArr.find((r) => r.id === recordId)
        : typedArr.find((r) => r.id === recordId && r.organisation_id === orgId);
      if (!existing) {
        throw new BadRequestError('Record not found in this organisation.');
      }
      const targetOrg = String(existing.organisation_id || orgId);
      const merged = { ...existing, ...patch, id: existing.id, organisation_id: existing.organisation_id };
      const overrideAction = isSuperSuperAdmin(user) ? 'SUPER_SUPER_ADMIN_OVERRIDE' : 'SUPER_ADMIN_OVERRIDE';
      recordOverrideBypass(`override_update:${String(collection)}:${recordId}`);
      return {
        db: {
          ...db,
          [collection]: typedArr.map((r) => (r.id === recordId ? merged : r)),
          auditLogs: appendServerAudit(db, user, targetOrg, {
            module: `OVERRIDE (${collection})`,
            action: overrideAction,
            recordRef: recordId,
            oldValue: JSON.stringify(existing).slice(0, 220),
            newValue: `${reason} | ${JSON.stringify(patch).slice(0, 220)}`,
            isOverride: true,
            bypassedRule: `record_state_lock:${String(collection)}`,
          }),
        },
        message: `Override applied on ${collection}/${recordId} and logged.`,
        result: merged,
      };
    }

    case 'superAdminOverrideDelete': {
      if (!isSuperAdminOrRoot(user)) {
        throw new ForbiddenError('Master Override Delete is strictly restricted to Super Admin and Super-Super Admin roles.');
      }
      const collection = String(payload.collection || '') as keyof ErpDatabaseState;
      const recordId = String(payload.recordId || '');
      const reason = String(payload.reason || 'Confirmed Master Override delete').trim();
      if (
        collection === 'auditLogs' ||
        collection === 'electronicSignatures' ||
        collection === 'materialDocuments' ||
        collection === 'batchRecalls' ||
        collection === 'ppPhaseConfirmations' ||
        collection === 'ppFgHandovers' ||
        collection === 'ppOrderCostings' ||
        collection === 'sdCustomerPayments' ||
        collection === 'sdCreditReleases' ||
        collection === 'sdGstEinvoiceLogs' ||
        collection === 'foundationApprovals' ||
        collection === 'integrationOutbox' ||
        collection === 'rootSecurityEvents'
      ) {
        throw new ForbiddenError(`GMP compliance lock: '${String(collection)}' is append-only and cannot be deleted.`);
      }
      const arr = db[collection];
      if (!Array.isArray(arr)) {
        throw new BadRequestError(`Collection "${collection}" does not support record delete.`);
      }
      const typedArr = arr as unknown as Array<Record<string, unknown>>;
      const existing = isSuperSuperAdmin(user)
        ? typedArr.find((r) => r.id === recordId && r.organisation_id === orgId) ||
          typedArr.find((r) => r.id === recordId)
        : typedArr.find((r) => r.id === recordId && r.organisation_id === orgId);
      if (!existing) {
        throw new BadRequestError('Record not found in this organisation.');
      }
      const targetOrg = String(existing.organisation_id || orgId);
      const overrideAction = isSuperSuperAdmin(user) ? 'SUPER_SUPER_ADMIN_OVERRIDE' : 'SUPER_ADMIN_OVERRIDE';
      recordOverrideBypass(`override_delete:${String(collection)}:${recordId}`);
      return {
        db: {
          ...db,
          [collection]: typedArr.filter((r) => r.id !== recordId),
          auditLogs: appendServerAudit(db, user, targetOrg, {
            module: `OVERRIDE (${collection})`,
            action: overrideAction,
            recordRef: recordId,
            oldValue: JSON.stringify(existing).slice(0, 240),
            newValue: `DELETED via ${overrideAction} · ${reason}`,
            isOverride: true,
            bypassedRule: `retention_lock:${String(collection)}`,
          }),
        },
        message: `Record ${recordId} deleted from ${collection} via Override.`,
      };
    }

    default: {
      const wmOutcome = executeWmEwmMutation({
        db,
        user,
        orgId,
        actionName,
        payload,
        BadRequestError,
        ForbiddenError,
      });
      if (wmOutcome) return wmOutcome;
      const ppOutcome = executePpPiMutation({
        db,
        user,
        orgId,
        actionName,
        payload,
        BadRequestError,
        ForbiddenError,
      });
      if (ppOutcome) return ppOutcome;
      const sdOutcome = executeSdO2cMutation({
        db,
        user,
        orgId,
        actionName,
        payload,
        BadRequestError,
        ForbiddenError,
      });
      if (sdOutcome) return sdOutcome;
      throw new BadRequestError(`Unknown ERP mutation action: ${actionName}`);
    }
  }
}
