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

export const MM_DOMAIN_ACTIONS = new Set<string>([
  'createVendor',
  'createPr',
  'reviewPr',
  'approvePr',
  'createRfqFromPr',
  'createPo',
  'reviewPo',
  'approvePo',
  'postGrn',
  'dispenseMaterial',
  'postBomDispensing',
  'saveWeighingBalanceConfig',
  'deleteWeighingBalanceConfig',
  'addStockBatch',
  'createBom',
  'runMrpCheck',
  'createProductionOrder',
  'completeProductionOrder',
  'createCampaign',
  'createCustomer',
  'createQuotation',
  'createSalesOrder',
  'dispatchSalesOrder',
  'recordStockCount',
  'createTransportShipment',
  'advanceShipmentStatus',
  'createServiceTicket',
  'resolveServiceTicket',
  'transferStockStore',
  'updateBom',
  'executeBmrStep',
]);

/**
 * Domain mutation executor: MM / WM / PP / SD / SCM
 */
export function executeMmDomainMutation(ctx: DomainMutationContext): DomainMutationOutcome | null {
  const { db, user, orgId, actionName, payload, helpers } = ctx;
  const { recordOverrideBypass, requirePriv, assertMakerChecker, assertFinancialApprovalCap } = helpers;

  switch (actionName) {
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
      const VALID_STORES = new Set<string>([
        'RM_STORE',
        'PM_STORE',
        'QUARANTINE',
        'APPROVED_STORE',
        'REJECTED_STORE',
        'FG_STORE',
        'ENG_SPARES',
        'COLD_STORAGE',
        'SOLVENT_HAZ',
      ]);
      const toStore: StoreType = payload.toStore;
      if (!toStore || !VALID_STORES.has(String(toStore))) {
        throw new BadRequestError(`Invalid destination store: ${String(payload.toStore || '(empty)')}.`);
      }
      const toBin = String(payload.toBin || `${toStore.slice(0, 3)}-01`).trim();
      if (fromStore === toStore && String(batch.binLocation || '').trim() === toBin) {
        throw new BadRequestError(`Source and destination store/bin are identical (${fromStore} / ${toBin}).`);
      }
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

    default:
      return null;
  }
}
