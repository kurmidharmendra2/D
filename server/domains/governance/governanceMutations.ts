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

export const GOVERNANCE_DOMAIN_ACTIONS = new Set<string>([
  'createEquipment',
  'updateEquipmentQualification',
  'logUtility',
  'createBreakdownTicket',
  'resolveBreakdownTicket',
  'createPlmFormula',
  'addPlmTrial',
  'addStabilityStudy',
  'promotePlmToBom',
  'createCapexProject',
  'createWbsTask',
  'recordCapexSpend',
  'createVisitorPass',
  'checkoutVisitor',
  'createVehicleLog',
  'updateVehicleWeighbridge',
  'exitVehicle',
  'verifyMaterialGatePass',
  'createMaterialGatePass',
  'returnMaterialGatePass',
  'deleteRecord',
  'updateEquipmentQualificationStage',
  'createPmSchedule',
  'completePmSchedule',
  'saveLabelTemplate',
  'resetLabelTemplate',
  'superAdminOverrideUpdate',
  'superAdminOverrideDelete',
]);

/**
 * Domain mutation executor: Governance / PM / PLM / PS / Gate / Overrides
 */
export function executeGovernanceDomainMutation(ctx: DomainMutationContext): DomainMutationOutcome | null {
  const { db, user, orgId, actionName, payload, helpers } = ctx;
  const { recordOverrideBypass, requirePriv, assertMakerChecker, assertFinancialApprovalCap } = helpers;

  switch (actionName) {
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

    default:
      return null;
  }
}
