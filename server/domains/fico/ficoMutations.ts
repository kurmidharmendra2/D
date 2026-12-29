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

export const FICO_DOMAIN_ACTIONS = new Set<string>([
  'createGlEntry',
  'createCostCenter',
  'markApPaid',
  'recordVendorPayment',
  'verifyMiroInvoice',
  'upsertObycRule',
  'markArCollected',
  'createFixedAsset',
  'runDepreciation',
  'createTaxEntry',
  'generateEwayEinvoice',
  'createBankAccount',
  'reconcileBankAccount',
  'executeTreasuryTransfer',
  'createProfitCenter',
  'createInternalOrder',
]);

/**
 * Domain mutation executor: FI / CO / Treasury / Tax
 */
export function executeFicoDomainMutation(ctx: DomainMutationContext): DomainMutationOutcome | null {
  const { db, user, orgId, actionName, payload, helpers } = ctx;
  const { recordOverrideBypass, requirePriv, assertMakerChecker, assertFinancialApprovalCap } = helpers;

  switch (actionName) {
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
      if (payload?.entryNumber) {
        const dupGl = db.glEntries.find(
          (g) =>
            g.organisation_id === orgId &&
            g.entryNumber.toLowerCase() === entryNumber.toLowerCase() &&
            g.accountCode.toLowerCase() === accountCode.toLowerCase() &&
            round2(Number(g.debit)) === debit &&
            round2(Number(g.credit)) === credit
        );
        if (dupGl) {
          throw new ConflictError(
            `Duplicate GL posting blocked: ${entryNumber} for account ${accountCode} (DR ${debit.toFixed(2)} / CR ${credit.toFixed(2)}) is already posted.`
          );
        }
      }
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

    default:
      return null;
  }
}
