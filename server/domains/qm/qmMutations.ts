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

export const QM_DOMAIN_ACTIONS = new Set<string>([
  'recordQcResults',
  'decideQcLot',
  'createSop',
  'updateSopDraftContent',
  'attachSopDocx',
  'reviseSop',
  'transitionSopLifecycle',
  'toggleSopTraineeDownload',
  'advanceSopApproval',
  'createELogTemplate',
  'updateELogTemplate',
  'approveELogTemplate',
  'rejectELogTemplate',
  'createELogEntry',
  'checkELogEntry',
  'approveELogEntry',
  'rejectELogEntry',
  'createDeviation',
  'createCapa',
  'closeCapa',
  'createChangeControl',
  'approveChangeControl',
  'advanceChangeControl',
  'createCalibrationRecord',
  'checkCalibrationRecord',
  'qaVerifyCalibration',
  'loginLimsSample',
  'createMarketComplaint',
  'updateQmsRecord',
]);

/**
 * Domain mutation executor: QM / EDMS / eLog / Calibration / LIMS
 */
export function executeQmDomainMutation(ctx: DomainMutationContext): DomainMutationOutcome | null {
  const { db, user, orgId, actionName, payload, helpers } = ctx;
  const { recordOverrideBypass, requirePriv, assertMakerChecker, assertFinancialApprovalCap } = helpers;

  switch (actionName) {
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

    default:
      return null;
  }
}
