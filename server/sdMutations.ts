import type {
  ActionPrivilege,
  ArInvoice,
  DispatchChallan,
  ErpDatabaseState,
  ErpUser,
  GlJournalEntry,
  MaterialDocumentEntry,
  ModuleKey,
  Quotation,
  SdContractRecord,
  SdCreditReleaseRecord,
  SdCustomerPaymentRecord,
  SdDeliveryRecord,
  SdEnterpriseArea,
  SdExportDocRecord,
  SdGstEinvoiceLogRecord,
  SdInquiryRecord,
  SdPricingCondition,
  SdReturnOrderRecord,
  WarehouseStockBatch,
} from '../src/types/erp.ts';
import {
  appendServerAudit,
  checkUserPrivilege,
  isSuperSuperAdmin,
  makeId,
} from './erpStore.ts';
import { appendP2pLink, nextMatDocNumber, resolveObycAccount } from './p2pBackbone.ts';
import { isBatchExpired } from './wmEngine.ts';
import { calculateCustomerCreditExposure, calculateSdAtp, calculateSdPricing } from './sdEngine.ts';

function requireSdPriv(user: ErpUser, module: ModuleKey, action: ActionPrivilege, errorCtor: new (m: string) => Error) {
  if (isSuperSuperAdmin(user)) return;
  if (!checkUserPrivilege(user, module, action)) {
    throw new errorCtor(`Access denied: missing '${action}' privilege on module '${module.toUpperCase()}'.`);
  }
}

export interface SdMutationResult {
  db: ErpDatabaseState;
  message: string;
  result?: unknown;
}

/**
 * Handles all SAP SD Enterprise Order-to-Cash (O2C) mutations atomically.
 * Returns null if actionName is not an SD O2C action.
 */
export function executeSdO2cMutation(params: {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
  BadRequestError: new (m: string) => Error;
  ForbiddenError: new (m: string) => Error;
}): SdMutationResult | null {
  const { db, user, orgId, actionName, payload, BadRequestError, ForbiddenError } = params;
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const year = new Date().getFullYear();

  switch (actionName) {
    // 1. Enterprise Structure Area
    case 'upsertSdEnterpriseArea': {
      requireSdPriv(user, 'sd', 'edit', ForbiddenError);
      const salesOrg = String(payload.salesOrg || '').trim().toUpperCase();
      const distributionChannel = String(payload.distributionChannel || '10').trim().toUpperCase();
      const division = String(payload.division || 'PH').trim().toUpperCase();
      if (!salesOrg) throw new BadRequestError('Sales Organization code is required.');
      const list = db.sdEnterpriseAreas ?? [];
      const existing = list.find(
        (e) =>
          e.organisation_id === orgId &&
          e.salesOrg === salesOrg &&
          e.distributionChannel === distributionChannel &&
          e.division === division
      );
      const next: SdEnterpriseArea = {
        id: existing?.id ?? makeId('sdea'),
        organisation_id: orgId,
        companyCode: String(payload.companyCode || existing?.companyCode || '1000'),
        salesOrg,
        distributionChannel,
        division,
        salesOffice: payload.salesOffice || existing?.salesOffice,
        salesGroup: payload.salesGroup || existing?.salesGroup,
        plantCode: String(payload.plantCode || existing?.plantCode || 'P100'),
        shippingPoint: String(payload.shippingPoint || existing?.shippingPoint || 'SHP1'),
        loadingPoint: String(payload.loadingPoint || existing?.loadingPoint || 'LP01'),
        storageLocation: String(payload.storageLocation || existing?.storageLocation || 'FG01'),
        creditControlArea: String(payload.creditControlArea || existing?.creditControlArea || 'CCA1'),
        transportPlanPoint: String(payload.transportPlanPoint || existing?.transportPlanPoint || 'TPP1'),
        status: (payload.status || 'ACTIVE') as SdEnterpriseArea['status'],
        createdAt: existing?.createdAt ?? nowIso,
      };
      return {
        db: {
          ...db,
          sdEnterpriseAreas: existing ? list.map((e) => (e.id === existing.id ? next : e)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Enterprise Area)',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: `${salesOrg}/${distributionChannel}/${division}`,
            oldValue: existing ? existing.status : 'None',
            newValue: `${next.plantCode} · ${next.shippingPoint}`,
          }),
        },
        message: `Sales Area ${salesOrg}/${distributionChannel}/${division} saved.`,
        result: next,
      };
    }

    // 2. Customer Block / Unblock / Credit Limit Update
    case 'updateCustomerStatusOrCredit': {
      requireSdPriv(user, 'sd', 'approve', ForbiddenError);
      const cust = db.customers.find((c) => c.id === payload.customerId && c.organisation_id === orgId);
      if (!cust) throw new BadRequestError('Customer not found.');
      const nextStatus = (payload.status || cust.status) as 'ACTIVE' | 'CREDIT_HOLD';
      const nextLimit = Number.isFinite(Number(payload.creditLimit)) ? Math.max(0, Number(payload.creditLimit)) : cust.creditLimit;
      const updated = {
        ...cust,
        status: nextStatus,
        creditLimit: nextLimit,
        riskCategory: (payload.riskCategory || cust.riskCategory || 'LOW') as 'LOW' | 'MEDIUM' | 'HIGH',
        blockedReason: nextStatus === 'CREDIT_HOLD' ? String(payload.reason || 'Credit / Risk Block') : undefined,
        approvedBy: user.name,
      };
      return {
        db: {
          ...db,
          customers: db.customers.map((c) => (c.id === cust.id ? updated : c)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Customer Master)',
            action: 'UPDATE',
            recordRef: cust.code,
            oldValue: `${cust.status} · Limit ₹${cust.creditLimit}`,
            newValue: `${nextStatus} · Limit ₹${nextLimit}`,
          }),
        },
        message: `Customer ${cust.code} updated (${nextStatus}, Limit ₹${nextLimit.toLocaleString('en-IN')}).`,
        result: updated,
      };
    }

    // 3. Pricing Condition Technique Record
    case 'upsertSdPricingCondition': {
      requireSdPriv(user, 'sd', 'edit', ForbiddenError);
      const conditionType = String(payload.conditionType || 'PR00').toUpperCase() as SdPricingCondition['conditionType'];
      const description = String(payload.description || `${conditionType} Condition`).trim();
      const value = Number(payload.value);
      if (!Number.isFinite(value) || value < 0) throw new BadRequestError('Valid non-negative condition value is required.');
      const list = db.sdPricingConditions ?? [];
      const existing = payload.id ? list.find((c) => c.id === payload.id && c.organisation_id === orgId) : undefined;
      const next: SdPricingCondition = {
        id: existing?.id ?? makeId('sdp'),
        organisation_id: orgId,
        conditionType,
        description,
        customerId: payload.customerId || undefined,
        materialCode: payload.materialCode || undefined,
        minQty: Math.max(1, Number(payload.minQty ?? 1)),
        valueType: (payload.valueType || (conditionType === 'PR00' ? 'FIXED_PRICE' : 'PERCENT_DISCOUNT')) as SdPricingCondition['valueType'],
        value,
        currency: String(payload.currency || 'INR'),
        minSellingPrice: payload.minSellingPrice ? Number(payload.minSellingPrice) : undefined,
        maxDiscountPct: payload.maxDiscountPct ? Number(payload.maxDiscountPct) : undefined,
        validFrom: String(payload.validFrom || today),
        validTo: payload.validTo || undefined,
        status: (payload.status || 'ACTIVE') as SdPricingCondition['status'],
        createdAt: existing?.createdAt ?? nowIso,
      };
      return {
        db: {
          ...db,
          sdPricingConditions: existing ? list.map((c) => (c.id === existing.id ? next : c)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Pricing)',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: `${conditionType}:${next.materialCode || 'ALL'}`,
            oldValue: existing ? String(existing.value) : 'None',
            newValue: `${next.valueType} ${next.value} (${next.status})`,
          }),
        },
        message: `Pricing condition ${conditionType} saved.`,
        result: next,
      };
    }

    // 4. Customer Inquiry -> Quotation Conversion
    case 'createSdInquiry': {
      requireSdPriv(user, 'sd', 'add', ForbiddenError);
      const cust = db.customers.find((c) => c.id === payload.customerId && c.organisation_id === orgId);
      if (!cust) throw new BadRequestError('Customer not found.');
      const list = db.sdInquiries ?? [];
      const inquiryNo = `INQ-${year}-${String(list.filter((i) => i.organisation_id === orgId).length + 1).padStart(4, '0')}`;
      const next: SdInquiryRecord = {
        id: makeId('inq'),
        organisation_id: orgId,
        inquiryNo,
        customerId: cust.id,
        customerName: cust.name,
        customerRef: payload.customerRef || undefined,
        materialCode: String(payload.materialCode || 'FG-301'),
        materialName: String(payload.materialName || payload.materialCode || 'Product'),
        requestedQty: Math.max(1, Number(payload.requestedQty || 100)),
        uom: String(payload.uom || 'Boxes'),
        targetDeliveryDate: String(payload.targetDeliveryDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)),
        salesEmployee: payload.salesEmployee || user.name,
        followUpDate: payload.followUpDate || undefined,
        status: 'OPEN',
        createdBy: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdInquiries: [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Inquiry)',
            action: 'CREATE',
            recordRef: inquiryNo,
            oldValue: 'None',
            newValue: `${cust.name} · ${next.materialCode} x ${next.requestedQty}`,
          }),
        },
        message: `Customer Inquiry ${inquiryNo} registered.`,
        result: next,
      };
    }

    case 'convertInquiryToQuotation': {
      requireSdPriv(user, 'sd', 'add', ForbiddenError);
      const list = db.sdInquiries ?? [];
      const inq = list.find((i) => i.id === payload.inquiryId && i.organisation_id === orgId);
      if (!inq) throw new BadRequestError('Inquiry not found.');
      if (inq.status === 'CONVERTED') throw new BadRequestError(`Inquiry ${inq.inquiryNo} already converted to ${inq.convertedQuoteNo}.`);
      const quoteNumber = `QT-${year}-${Math.floor(110 + Math.random() * 880)}`;
      const pricing = calculateSdPricing({
        conditions: (db.sdPricingConditions ?? []).filter((c) => c.organisation_id === orgId),
        customerId: inq.customerId,
        materialCode: inq.materialCode,
        qty: inq.requestedQty,
        fallbackUnitPrice: Number(payload.unitPrice || 145),
      });
      const qt: Quotation = {
        id: makeId('qt'),
        organisation_id: orgId,
        quoteNumber,
        customerId: inq.customerId,
        customerName: inq.customerName,
        productCode: inq.materialCode,
        productName: inq.materialName,
        qty: inq.requestedQty,
        uom: inq.uom,
        unitPrice: pricing.baseUnitPrice,
        validUntil: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        status: 'OPEN',
      };
      return {
        db: {
          ...db,
          quotations: [qt, ...db.quotations],
          sdInquiries: list.map((i) => (i.id === inq.id ? { ...i, status: 'CONVERTED', convertedQuoteNo: quoteNumber } : i)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Inquiry -> QT)',
            action: 'AUTOMATION',
            recordRef: quoteNumber,
            oldValue: inq.inquiryNo,
            newValue: `Converted to Quotation ${quoteNumber} @ ₹${pricing.baseUnitPrice}`,
          }),
        },
        message: `Inquiry ${inq.inquiryNo} converted to Quotation ${quoteNumber}.`,
        result: qt,
      };
    }

    // 5. Sales Contract & Rebate Agreement
    case 'createSdSalesContract': {
      requireSdPriv(user, 'sd', 'add', ForbiddenError);
      const cust = db.customers.find((c) => c.id === payload.customerId && c.organisation_id === orgId);
      if (!cust) throw new BadRequestError('Customer not found.');
      const list = db.sdContracts ?? [];
      const contractNo = `CON-${year}-${String(list.filter((c) => c.organisation_id === orgId).length + 1).padStart(4, '0')}`;
      const targetQty = Math.max(1, Number(payload.targetQty || 1000));
      const contractRate = Math.max(0, Number(payload.contractRate || 140));
      const next: SdContractRecord = {
        id: makeId('con'),
        organisation_id: orgId,
        contractNo,
        customerId: cust.id,
        customerName: cust.name,
        materialCode: String(payload.materialCode || 'FG-301'),
        materialName: String(payload.materialName || payload.materialCode || 'Product'),
        targetQty,
        releasedQty: 0,
        contractRate,
        targetValue: Number((targetQty * contractRate).toFixed(2)),
        rebatePct: Math.max(0, Number(payload.rebatePct ?? 2)),
        rebateAccrued: 0,
        validFrom: String(payload.validFrom || today),
        validTo: String(payload.validTo || new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)),
        status: 'ACTIVE',
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdContracts: [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Contract)',
            action: 'CREATE',
            recordRef: contractNo,
            oldValue: 'None',
            newValue: `${cust.name} · Target ₹${next.targetValue} · Rebate ${next.rebatePct}%`,
          }),
        },
        message: `Sales Contract ${contractNo} created.`,
        result: next,
      };
    }

    // 6. Credit Release Override Approval (Audited)
    case 'approveSdCreditRelease': {
      requireSdPriv(user, 'fi', 'approve', ForbiddenError);
      const so = db.salesOrders.find((o) => o.id === payload.soId && o.organisation_id === orgId);
      if (!so) throw new BadRequestError('Sales Order not found.');
      const exp = calculateCustomerCreditExposure(db, orgId, so.customerId);
      const list = db.sdCreditReleases ?? [];
      const releaseNo = `CR-${year}-${String(list.length + 1).padStart(4, '0')}`;
      const rec: SdCreditReleaseRecord = {
        id: makeId('cr'),
        organisation_id: orgId,
        releaseNo,
        soNumber: so.soNumber,
        customerId: so.customerId,
        customerName: so.customerName,
        exposureAmount: exp?.totalExposure ?? so.totalAmount,
        creditLimit: exp?.creditLimit ?? 0,
        overrideReason: String(payload.overrideReason || 'Approved executive credit override').trim(),
        approvedBy: user.name,
        approvedAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdCreditReleases: [rec, ...list],
          salesOrders: db.salesOrders.map((o) =>
            o.id === so.id ? { ...o, creditBlocked: false, creditBlockReason: undefined, creditReleasedBy: user.name } : o
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> FI (Credit Release)',
            action: 'APPROVE',
            recordRef: releaseNo,
            oldValue: `${so.soNumber} CREDIT_BLOCKED`,
            newValue: `Released by ${user.name} · ${rec.overrideReason}`,
          }),
        },
        message: `Credit block released on ${so.soNumber} (${releaseNo}).`,
        result: rec,
      };
    }

    // 7. Outbound Delivery Creation (Partial / Complete, ATP & Credit Gate)
    case 'createSdDelivery': {
      requireSdPriv(user, 'sd', 'add', ForbiddenError);
      const so = db.salesOrders.find((o) => o.id === payload.soId && o.organisation_id === orgId);
      if (!so) throw new BadRequestError('Sales Order not found.');
      if (so.creditBlocked) {
        throw new BadRequestError(`Delivery blocked: Sales Order ${so.soNumber} is under Credit Hold (${so.creditBlockReason || 'Credit limit exceeded'}).`);
      }
      const cust = db.customers.find((c) => c.id === so.customerId && c.organisation_id === orgId);
      if (cust?.status === 'CREDIT_HOLD' && !so.creditReleasedBy) {
        throw new BadRequestError(`Delivery blocked: Customer ${cust.name} is on CREDIT_HOLD.`);
      }
      const remainingQty = Math.max(0, so.qty - (so.deliveredQty ?? 0));
      const delQty = Number(payload.deliveryQty || remainingQty);
      if (delQty <= 0 || delQty > remainingQty) {
        throw new BadRequestError(`Invalid delivery qty ${delQty}. Remaining deliverable qty on ${so.soNumber} is ${remainingQty}.`);
      }
      const atp = calculateSdAtp(db, orgId, so.productCode);
      if (atp.unrestrictedValidQty < delQty) {
        throw new BadRequestError(
          `ATP interlock: Only ${atp.unrestrictedValidQty} ${so.uom} of valid non-expired unrestricted stock available for ${so.productCode}.`
        );
      }
      const fefoBatch = atp.eligibleBatchesFefo[0];
      const list = db.sdDeliveries ?? [];
      const deliveryNo = `DLV-${year}-${String(list.filter((d) => d.organisation_id === orgId).length + 1).padStart(4, '0')}`;
      const del: SdDeliveryRecord = {
        id: makeId('dlv'),
        organisation_id: orgId,
        deliveryNo,
        soId: so.id,
        soNumber: so.soNumber,
        customerId: so.customerId,
        customerName: so.customerName,
        materialCode: so.productCode,
        materialName: so.productName,
        batchNumber: fefoBatch?.batchNumber,
        expiryDate: fefoBatch?.expiryDate,
        deliveryQty: delQty,
        pickedQty: 0,
        uom: so.uom,
        plantCode: String(payload.plantCode || 'P100'),
        shippingPoint: String(payload.shippingPoint || 'SHP1'),
        storageLocation: String(payload.storageLocation || 'FG01'),
        pickingStatus: 'OPEN',
        packingStatus: 'OPEN',
        pgiStatus: 'PENDING',
        billingStatus: 'PENDING',
        podStatus: 'PENDING',
        promisedDate: String(payload.promisedDate || so.requestedDeliveryDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)),
        deliveryBlock: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdDeliveries: [del, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Delivery)',
            action: 'CREATE',
            recordRef: deliveryNo,
            oldValue: so.soNumber,
            newValue: `Qty ${delQty} ${so.uom} · FEFO Batch ${fefoBatch?.batchNumber || 'TBD'}`,
          }),
        },
        message: `Outbound Delivery ${deliveryNo} created (${delQty} ${so.uom}).`,
        result: del,
      };
    }

    // 8. WM Picking & Packing Completion (FEFO + Handling Unit)
    case 'completeSdPickingAndPacking': {
      requireSdPriv(user, 'wm', 'edit', ForbiddenError);
      const list = db.sdDeliveries ?? [];
      const del = list.find((d) => d.id === payload.deliveryId && d.organisation_id === orgId);
      if (!del) throw new BadRequestError('Outbound Delivery not found.');
      if (del.pgiStatus === 'POSTED') throw new BadRequestError('Cannot re-pick/pack after PGI is posted.');
      const pickedQty = Number(payload.pickedQty ?? del.deliveryQty);
      if (pickedQty <= 0 || pickedQty > del.deliveryQty) {
        throw new BadRequestError(`Picked qty (${pickedQty}) must be between 0 and delivery qty (${del.deliveryQty}).`);
      }
      const batch = db.stockBatches.find(
        (b) =>
          b.organisation_id === orgId &&
          b.materialCode === del.materialCode &&
          (payload.batchNumber ? b.batchNumber === payload.batchNumber : b.batchNumber === del.batchNumber)
      );
      if (batch) {
        if (isBatchExpired(batch)) {
          throw new BadRequestError(`Picking blocked: Batch ${batch.batchNumber} expired on ${batch.expiryDate}.`);
        }
        if (batch.qcStatus !== 'UNRESTRICTED_USE') {
          throw new BadRequestError(`Picking blocked: Batch ${batch.batchNumber} status is ${batch.qcStatus}.`);
        }
        if (batch.qty < pickedQty) {
          throw new BadRequestError(`Picking blocked: Batch ${batch.batchNumber} only has ${batch.qty}, requested ${pickedQty}.`);
        }
      }
      const huId = String(payload.handlingUnitId || `HU-${year}-${Math.floor(1000 + Math.random() * 8999)}`);
      const updated: SdDeliveryRecord = {
        ...del,
        batchNumber: batch?.batchNumber || del.batchNumber,
        expiryDate: batch?.expiryDate || del.expiryDate,
        pickedQty,
        handlingUnitId: huId,
        grossWeightKg: Number(payload.grossWeightKg ?? Math.max(1, pickedQty * 0.52)),
        netWeightKg: Number(payload.netWeightKg ?? Math.max(1, pickedQty * 0.45)),
        pickingStatus: pickedQty === del.deliveryQty ? 'PICKED' : 'SHORT_PICK',
        packingStatus: 'PACKED',
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdDeliveries: list.map((d) => (d.id === del.id ? updated : d)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> WM (Pick/Pack)',
            action: 'UPDATE',
            recordRef: del.deliveryNo,
            oldValue: `${del.pickingStatus}/${del.packingStatus}`,
            newValue: `PICKED ${pickedQty} · PACKED ${huId}`,
          }),
        },
        message: `Delivery ${del.deliveryNo} picked (${pickedQty} ${del.uom}) & packed (${huId}).`,
        result: updated,
      };
    }

    // 9. Controlled Post Goods Issue (Mvt 601) + GST Billing + Balanced FI GL Entries
    case 'postSdPgiAndBilling': {
      requireSdPriv(user, 'sd', 'edit', ForbiddenError);
      const list = db.sdDeliveries ?? [];
      const del = list.find((d) => d.id === payload.deliveryId && d.organisation_id === orgId);
      if (!del) throw new BadRequestError('Outbound Delivery not found.');
      if (del.pgiStatus === 'POSTED') {
        throw new BadRequestError(`Duplicate PGI blocked: Delivery ${del.deliveryNo} already posted (${del.pgiMatDocNo}).`);
      }
      if (payload.idempotencyKey && list.some((d) => d.organisation_id === orgId && d.idempotencyKey === payload.idempotencyKey && d.pgiStatus === 'POSTED')) {
        throw new BadRequestError('Duplicate PGI/Billing blocked by idempotency key.');
      }
      if (del.pickingStatus === 'OPEN' || del.packingStatus !== 'PACKED') {
        throw new BadRequestError(`PGI blocked: Complete picking and packing for ${del.deliveryNo} before Post Goods Issue.`);
      }
      const so = db.salesOrders.find((o) => o.id === del.soId && o.organisation_id === orgId);
      const cust = db.customers.find((c) => c.id === del.customerId && c.organisation_id === orgId);
      if (!so || !cust) throw new BadRequestError('Linked Sales Order or Customer not found.');

      const batchIdx = db.stockBatches.findIndex(
        (b) => b.organisation_id === orgId && b.materialCode === del.materialCode && b.batchNumber === del.batchNumber
      );
      if (batchIdx === -1) throw new BadRequestError(`Batch ${del.batchNumber} not found in stock.`);
      const batch = db.stockBatches[batchIdx];
      if (isBatchExpired(batch)) {
        throw new BadRequestError(`PGI blocked: Batch ${batch.batchNumber} is expired (${batch.expiryDate}).`);
      }
      if (batch.qcStatus !== 'UNRESTRICTED_USE') {
        throw new BadRequestError(`PGI blocked: Batch ${batch.batchNumber} is ${batch.qcStatus} (QA release required).`);
      }
      if (batch.qty < del.pickedQty) {
        throw new BadRequestError(`PGI blocked: Insufficient stock (${batch.qty} < ${del.pickedQty}).`);
      }

      const nextStock = db.stockBatches.map((b, i) =>
        i === batchIdx ? { ...b, qty: Number((b.qty - del.pickedQty).toFixed(4)) } : b
      );
      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      const pricing = calculateSdPricing({
        conditions: (db.sdPricingConditions ?? []).filter((c) => c.organisation_id === orgId),
        customerId: cust.id,
        materialCode: del.materialCode,
        qty: del.pickedQty,
        fallbackUnitPrice: so.unitPrice,
        manualDiscountPct: so.discountPct,
        freightAmount: payload.freightAmount ?? so.freightAmount ?? 0,
        gstRatePct: so.gstRatePct ?? 12,
        sellerStateCode: String(payload.sellerStateCode || '27'),
        buyerStateCode: cust.stateCode || '27',
        customerType: cust.customerType || 'DOMESTIC',
      });

      const invNo = `INV-${year}-${String(db.arInvoices.length + 101).padStart(4, '0')}`;
      const challanNo = `DC-${year}-${String(db.dispatches.length + 101).padStart(4, '0')}`;
      const jvNo = `JV-SD-${Date.now().toString().slice(-6)}`;
      const cogsVal = Number((del.pickedQty * (batch.unitCost || 0)).toFixed(2));
      const bsx = resolveObycAccount(db, orgId, 'BSX', '101');
      const gbb = resolveObycAccount(db, orgId, 'GBB', '201');

      const matDoc: MaterialDocumentEntry = {
        id: makeId('md'),
        organisation_id: orgId,
        matDocNumber,
        matDocYear,
        itemNo: 1,
        movementType: '601',
        stockCategory: 'UNRESTRICTED',
        materialCode: del.materialCode,
        materialName: del.materialName,
        batchNumber: del.batchNumber,
        poNumber: del.soNumber,
        qtySigned: -del.pickedQty,
        uom: del.uom,
        unitCost: batch.unitCost || 0,
        amountLocal: cogsVal,
        postingDate: today,
        reasonText: `PGI Mvt 601 for ${del.deliveryNo} / ${invNo}`,
        actorUserId: user.id,
        actorName: user.name,
        createdAt: nowIso,
      };

      const inv: ArInvoice = {
        id: makeId('ar'),
        organisation_id: orgId,
        invoiceNumber: invNo,
        soNumber: del.soNumber,
        challanNumber: challanNo,
        customerName: cust.name,
        customerGstin: cust.gstin,
        taxableAmount: pricing.taxableAmount,
        gstAmount: pricing.totalGstAmount,
        totalReceivable: pricing.netInvoiceTotal,
        dueDate: new Date(Date.now() + (cust.paymentTermsDays ?? 30) * 86400000).toISOString().slice(0, 10),
        status: 'UNPAID',
      };

      const challan: DispatchChallan = {
        id: makeId('dc'),
        organisation_id: orgId,
        challanNumber: challanNo,
        soNumber: del.soNumber,
        customerName: cust.name,
        productName: del.materialName,
        batchNumber: del.batchNumber || 'NA',
        qtyDispatched: del.pickedQty,
        uom: del.uom,
        vehicleNumber: String(payload.vehicleNumber || del.vehicleNumber || 'PENDING'),
        gatePassNo: `GP-OUT-${year}-${Math.floor(100 + Math.random() * 890)}`,
        invoiceNumber: invNo,
        dispatchedAt: nowIso,
      };

      const glRows: GlJournalEntry[] = [
        {
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: jvNo,
          postingDate: today,
          accountCode: '120100',
          accountName: 'Accounts Receivable — Trade',
          costCenterCode: 'CC-SD-01',
          debit: pricing.netInvoiceTotal,
          credit: 0,
          narration: `${invNo} Trade Receivable (${cust.name})`,
          sourceModule: 'SD',
        },
        {
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: jvNo,
          postingDate: today,
          accountCode: '400100',
          accountName: 'Sales Revenue',
          costCenterCode: 'CC-SD-01',
          debit: 0,
          credit: pricing.taxableAmount,
          narration: `${invNo} Sales Revenue (${pricing.gstType})`,
          sourceModule: 'SD',
        },
      ];
      if (pricing.totalGstAmount > 0) {
        glRows.push({
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: jvNo,
          postingDate: today,
          accountCode: '220100',
          accountName: `Output GST Payable (${pricing.gstType})`,
          costCenterCode: 'CC-SD-01',
          debit: 0,
          credit: pricing.totalGstAmount,
          narration: `${invNo} CGST ${pricing.cgstAmount} / SGST ${pricing.sgstAmount} / IGST ${pricing.igstAmount}`,
          sourceModule: 'SD',
        });
      }
      if (cogsVal > 0) {
        glRows.push(
          {
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: `${jvNo}-COGS`,
            postingDate: today,
            accountCode: gbb.accountCode,
            accountName: gbb.accountName,
            costCenterCode: 'CC-SD-01',
            debit: cogsVal,
            credit: 0,
            narration: `PGI COGS Mvt 601 (${del.deliveryNo})`,
            sourceModule: 'SD',
          },
          {
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: `${jvNo}-COGS`,
            postingDate: today,
            accountCode: bsx.accountCode,
            accountName: bsx.accountName,
            costCenterCode: 'CC-SD-01',
            debit: 0,
            credit: cogsVal,
            narration: `PGI Inventory Reduction (${del.materialCode}/${del.batchNumber})`,
            sourceModule: 'SD',
          }
        );
      }

      // Honest GST E-Invoice status record (never fakes live government IRP response)
      const einvLog: SdGstEinvoiceLogRecord = {
        id: makeId('einv'),
        organisation_id: orgId,
        invoiceNumber: invNo,
        integrationMode: 'NOT_CONFIGURED',
        status: 'PENDING_EXTERNAL_API',
        idempotencyKey: `einv-${invNo}`,
        payloadJson: {
          sellerGstin: db.organisations.find((o) => o.organisation_id === orgId)?.gstin || '',
          buyerGstin: cust.gstin,
          invoiceNumber: invNo,
          gstType: pricing.gstType,
          taxableAmount: pricing.taxableAmount,
          cgst: pricing.cgstAmount,
          sgst: pricing.sgstAmount,
          igst: pricing.igstAmount,
          total: pricing.netInvoiceTotal,
        },
        createdAt: nowIso,
      };

      const totalDelivered = (so.deliveredQty ?? 0) + del.pickedQty;
      const updatedDel: SdDeliveryRecord = {
        ...del,
        pgiStatus: 'POSTED',
        pgiMatDocNo: matDocNumber,
        billingStatus: 'BILLED',
        invoiceNumber: invNo,
        vehicleNumber: challan.vehicleNumber,
        transporterName: payload.transporterName || del.transporterName,
        lrNumber: payload.lrNumber || del.lrNumber,
        podStatus: 'IN_TRANSIT',
        idempotencyKey: payload.idempotencyKey || undefined,
        updatedAt: nowIso,
      };

      const links = appendP2pLink(db.p2pDocumentLinks, orgId, {
        chainRootDoc: del.soNumber,
        stage: 'INVOICE',
        docNumber: invNo,
        parentStage: 'MATDOC',
        parentDocNumber: matDocNumber,
        status: 'BILLED',
        qty: del.pickedQty,
        amount: pricing.netInvoiceTotal,
        actorName: user.name,
      });

      return {
        db: {
          ...db,
          stockBatches: nextStock,
          materialDocuments: [matDoc, ...(db.materialDocuments ?? [])],
          dispatches: [challan, ...db.dispatches],
          arInvoices: [inv, ...db.arInvoices],
          glEntries: [...glRows, ...db.glEntries],
          sdDeliveries: list.map((d) => (d.id === del.id ? updatedDel : d)),
          sdGstEinvoiceLogs: [einvLog, ...(db.sdGstEinvoiceLogs ?? [])],
          p2pDocumentLinks: links,
          salesOrders: db.salesOrders.map((o) =>
            o.id === so.id
              ? {
                  ...o,
                  deliveredQty: totalDelivered,
                  billedQty: (o.billedQty ?? 0) + del.pickedQty,
                  status: totalDelivered >= o.qty ? 'DISPATCHED' : 'READY_TO_DISPATCH',
                }
              : o
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> WM/FI (PGI 601)',
            action: 'AUTOMATION',
            recordRef: del.deliveryNo,
            oldValue: 'PACKED',
            newValue: `PGI ${matDocNumber} · Invoice ${invNo} (₹${pricing.netInvoiceTotal}) · E-Invoice pending external IRP`,
          }),
        },
        message: `PGI posted (${matDocNumber}) & GST Invoice ${invNo} created (₹${pricing.netInvoiceTotal.toLocaleString('en-IN')}). E-Way Bill print available in SAP FI.`,
        result: { delivery: updatedDel, invoice: inv, matDocNumber, pricing },
      };
    }

    // 10. Authorized PGI Reversal (Mvt 602)
    case 'reverseSdPgi': {
      requireSdPriv(user, 'sd', 'approve', ForbiddenError);
      const list = db.sdDeliveries ?? [];
      const del = list.find((d) => d.id === payload.deliveryId && d.organisation_id === orgId);
      if (!del) throw new BadRequestError('Outbound Delivery not found.');
      if (del.pgiStatus !== 'POSTED') throw new BadRequestError('Only POSTED PGI deliveries can be reversed.');
      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      const nextStock = db.stockBatches.map((b) =>
        b.organisation_id === orgId && b.materialCode === del.materialCode && b.batchNumber === del.batchNumber
          ? { ...b, qty: Number((b.qty + del.pickedQty).toFixed(4)) }
          : b
      );
      const revDoc: MaterialDocumentEntry = {
        id: makeId('md'),
        organisation_id: orgId,
        matDocNumber,
        matDocYear,
        itemNo: 1,
        movementType: '602',
        stockCategory: 'UNRESTRICTED',
        materialCode: del.materialCode,
        materialName: del.materialName,
        batchNumber: del.batchNumber,
        poNumber: del.soNumber,
        qtySigned: del.pickedQty,
        uom: del.uom,
        unitCost: 0,
        amountLocal: 0,
        postingDate: today,
        reasonText: `PGI Reversal Mvt 602 of ${del.pgiMatDocNo}`,
        actorUserId: user.id,
        actorName: user.name,
        createdAt: nowIso,
      };
      const updated: SdDeliveryRecord = {
        ...del,
        pgiStatus: 'REVERSED',
        pgiReversalDocNo: matDocNumber,
        billingStatus: 'CANCELLED',
        podStatus: 'PENDING',
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          stockBatches: nextStock,
          materialDocuments: [revDoc, ...(db.materialDocuments ?? [])],
          sdDeliveries: list.map((d) => (d.id === del.id ? updated : d)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> WM (PGI 602 Rev)',
            action: 'REJECT',
            recordRef: del.deliveryNo,
            oldValue: `POSTED ${del.pgiMatDocNo}`,
            newValue: `REVERSED ${matDocNumber} by ${user.name}`,
          }),
        },
        message: `PGI reversed on ${del.deliveryNo} (${matDocNumber}). Stock restored.`,
        result: updated,
      };
    }

    // 11. Shipment / POD Tracking Update
    case 'updateSdShipmentPod': {
      requireSdPriv(user, 'sd', 'edit', ForbiddenError);
      const list = db.sdDeliveries ?? [];
      const del = list.find((d) => d.id === payload.deliveryId && d.organisation_id === orgId);
      if (!del) throw new BadRequestError('Delivery not found.');
      const podStatus = (payload.podStatus || 'DELIVERED') as SdDeliveryRecord['podStatus'];
      const updated: SdDeliveryRecord = {
        ...del,
        transporterName: payload.transporterName || del.transporterName,
        vehicleNumber: payload.vehicleNumber || del.vehicleNumber,
        lrNumber: payload.lrNumber || del.lrNumber,
        podStatus,
        podSignedBy: podStatus === 'DELIVERED' ? String(payload.podSignedBy || 'Customer Receiving') : del.podSignedBy,
        podDate: podStatus === 'DELIVERED' ? nowIso : del.podDate,
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdDeliveries: list.map((d) => (d.id === del.id ? updated : d)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Control Tower POD)',
            action: 'UPDATE',
            recordRef: del.deliveryNo,
            oldValue: del.podStatus,
            newValue: `${podStatus}${updated.podSignedBy ? ` · Signed ${updated.podSignedBy}` : ''}`,
          }),
        },
        message: `Delivery ${del.deliveryNo} POD status updated to ${podStatus}.`,
        result: updated,
      };
    }

    // 12. Customer Payment Receipt (Partial / Full) with Balanced FI GL
    case 'recordSdCustomerPayment': {
      requireSdPriv(user, 'fi', 'edit', ForbiddenError);
      const inv = db.arInvoices.find(
        (a) => a.organisation_id === orgId && a.invoiceNumber === payload.invoiceNumber
      );
      if (!inv) throw new BadRequestError('AR Invoice not found.');
      const amount = Number(payload.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestError('Payment amount must be positive.');
      const existingPayments = (db.sdCustomerPayments ?? []).filter(
        (p) => p.organisation_id === orgId && p.invoiceNumber === inv.invoiceNumber
      );
      const paidSoFar = existingPayments.reduce((s, p) => s + p.amount, 0);
      if (paidSoFar + amount > inv.totalReceivable + 0.01) {
        throw new BadRequestError(`Overpayment blocked: Remaining balance on ${inv.invoiceNumber} is ₹${(inv.totalReceivable - paidSoFar).toFixed(2)}.`);
      }
      const glDocNo = `RCP-${year}-${String((db.sdCustomerPayments ?? []).length + 1).padStart(4, '0')}`;
      const pay: SdCustomerPaymentRecord = {
        id: makeId('rcp'),
        organisation_id: orgId,
        paymentNo: glDocNo,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerName,
        amount,
        paymentMode: (payload.paymentMode || 'NEFT') as SdCustomerPaymentRecord['paymentMode'],
        bankRef: payload.bankRef || undefined,
        glDocNo,
        paymentDate: today,
        recordedBy: user.name,
        createdAt: nowIso,
      };
      const glRows: GlJournalEntry[] = [
        {
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: glDocNo,
          postingDate: today,
          accountCode: '101100',
          accountName: 'Bank Account — Receipts',
          costCenterCode: 'CC-FI-01',
          debit: amount,
          credit: 0,
          narration: `Customer receipt ${glDocNo} against ${inv.invoiceNumber} (${inv.customerName})`,
          sourceModule: 'FI',
        },
        {
          id: makeId('gl'),
          organisation_id: orgId,
          entryNumber: glDocNo,
          postingDate: today,
          accountCode: '120100',
          accountName: 'Accounts Receivable — Trade',
          costCenterCode: 'CC-FI-01',
          debit: 0,
          credit: amount,
          narration: `AR settlement ${glDocNo} for ${inv.invoiceNumber}`,
          sourceModule: 'FI',
        },
      ];
      const fullyPaid = paidSoFar + amount >= inv.totalReceivable - 0.01;
      const links = appendP2pLink(db.p2pDocumentLinks, orgId, {
        chainRootDoc: inv.soNumber,
        stage: 'PAYMENT',
        docNumber: glDocNo,
        parentStage: 'INVOICE',
        parentDocNumber: inv.invoiceNumber,
        status: fullyPaid ? 'PAID' : 'PARTIAL',
        amount,
        actorName: user.name,
      });
      return {
        db: {
          ...db,
          sdCustomerPayments: [pay, ...(db.sdCustomerPayments ?? [])],
          arInvoices: db.arInvoices.map((a) =>
            a.id === inv.id ? { ...a, status: fullyPaid ? 'COLLECTED' : a.status } : a
          ),
          glEntries: [...glRows, ...db.glEntries],
          p2pDocumentLinks: links,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> FI (Receipt)',
            action: 'CREATE',
            recordRef: glDocNo,
            oldValue: inv.invoiceNumber,
            newValue: `₹${amount} received (${fullyPaid ? 'COLLECTED' : 'PARTIAL'})`,
          }),
        },
        message: `Receipt ${glDocNo} recorded (₹${amount.toLocaleString('en-IN')}). Invoice ${inv.invoiceNumber}: ${fullyPaid ? 'COLLECTED' : 'Partial balance remaining'}.`,
        result: pay,
      };
    }

    // 13. Sales Return Order & Pharma Mandatory QA Disposition + Credit Note
    case 'createSdReturnOrder': {
      requireSdPriv(user, 'sd', 'add', ForbiddenError);
      const cust = db.customers.find((c) => c.id === payload.customerId && c.organisation_id === orgId);
      if (!cust) throw new BadRequestError('Customer not found.');
      const list = db.sdReturnOrders ?? [];
      const returnNo = `RET-${year}-${String(list.length + 1).padStart(4, '0')}`;
      const rec: SdReturnOrderRecord = {
        id: makeId('ret'),
        organisation_id: orgId,
        returnNo,
        invoiceNumber: String(payload.invoiceNumber || ''),
        soNumber: payload.soNumber || undefined,
        customerId: cust.id,
        customerName: cust.name,
        materialCode: String(payload.materialCode || ''),
        materialName: String(payload.materialName || payload.materialCode || ''),
        batchNumber: String(payload.batchNumber || ''),
        returnQty: Math.max(1, Number(payload.returnQty || 1)),
        uom: String(payload.uom || 'Boxes'),
        reason: String(payload.reason || 'Customer return'),
        complaintRef: payload.complaintRef || undefined,
        disposition: 'QUALITY_INSPECTION',
        creditNoteAmount: Number(payload.creditNoteAmount || 0),
        status: 'RECEIVED_QI',
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdReturnOrders: [rec, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Returns)',
            action: 'CREATE',
            recordRef: returnNo,
            oldValue: 'None',
            newValue: `Received into QUALITY_INSPECTION · ${rec.materialCode}/${rec.batchNumber} x ${rec.returnQty}`,
          }),
        },
        message: `Return Order ${returnNo} logged in QUALITY_INSPECTION (QA disposition required before restocking).`,
        result: rec,
      };
    }

    case 'processSdReturnDisposition': {
      requireSdPriv(user, 'qm', 'approve', ForbiddenError);
      const list = db.sdReturnOrders ?? [];
      const ret = list.find((r) => r.id === payload.returnId && r.organisation_id === orgId);
      if (!ret) throw new BadRequestError('Return Order not found.');
      const disposition = (payload.disposition || 'UNRESTRICTED') as SdReturnOrderRecord['disposition'];
      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      const cnNo = `CN-${year}-${String(list.length + 101).padStart(4, '0')}`;
      const cnAmt = Number(payload.creditNoteAmount ?? ret.creditNoteAmount ?? 0);

      let nextStock = [...db.stockBatches];
      if (disposition === 'UNRESTRICTED' || disposition === 'BLOCKED') {
        const idx = nextStock.findIndex(
          (b) => b.organisation_id === orgId && b.materialCode === ret.materialCode && b.batchNumber === ret.batchNumber
        );
        if (idx >= 0) {
          nextStock[idx] = { ...nextStock[idx], qty: Number((nextStock[idx].qty + ret.returnQty).toFixed(4)) };
        } else {
          const newBatch: WarehouseStockBatch = {
            id: makeId('stk'),
            organisation_id: orgId,
            batchNumber: ret.batchNumber,
            materialCode: ret.materialCode,
            materialName: ret.materialName,
            materialType: 'FG',
            binLocation: disposition === 'UNRESTRICTED' ? 'BIN-FG-01' : 'BIN-BLK-01',
            rackZone: disposition === 'UNRESTRICTED' ? 'FG-APPROVED' : 'REJECTED',
            qty: ret.returnQty,
            uom: ret.uom,
            reorderLevel: 50,
            unitCost: 110,
            receivedDate: today,
            mfgDate: today,
            expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
            qcStatus: disposition === 'UNRESTRICTED' ? 'UNRESTRICTED_USE' : 'BLOCKED',
          };
          nextStock = [newBatch, ...nextStock];
        }
      }

      const retMd: MaterialDocumentEntry = {
        id: makeId('md'),
        organisation_id: orgId,
        matDocNumber,
        matDocYear,
        itemNo: 1,
        movementType: '653',
        stockCategory: disposition === 'UNRESTRICTED' ? 'UNRESTRICTED' : 'BLOCKED',
        materialCode: ret.materialCode,
        materialName: ret.materialName,
        batchNumber: ret.batchNumber,
        poNumber: ret.returnNo,
        qtySigned: ret.returnQty,
        uom: ret.uom,
        unitCost: 0,
        amountLocal: cnAmt,
        postingDate: today,
        reasonText: `QA Return Disposition: ${disposition}`,
        actorUserId: user.id,
        actorName: user.name,
        createdAt: nowIso,
      };

      const glRows: GlJournalEntry[] =
        cnAmt > 0
          ? [
              {
                id: makeId('gl'),
                organisation_id: orgId,
                entryNumber: cnNo,
                postingDate: today,
                accountCode: '400190',
                accountName: 'Sales Returns & Allowances',
                costCenterCode: 'CC-SD-01',
                debit: cnAmt,
                credit: 0,
                narration: `Credit Note ${cnNo} for Return ${ret.returnNo}`,
                sourceModule: 'SD',
              },
              {
                id: makeId('gl'),
                organisation_id: orgId,
                entryNumber: cnNo,
                postingDate: today,
                accountCode: '120100',
                accountName: 'Accounts Receivable — Trade',
                costCenterCode: 'CC-SD-01',
                debit: 0,
                credit: cnAmt,
                narration: `Credit Note ${cnNo} AR reduction (${ret.customerName})`,
                sourceModule: 'SD',
              },
            ]
          : [];

      const updated: SdReturnOrderRecord = {
        ...ret,
        disposition,
        qaApprovedBy: user.name,
        qaApprovedAt: nowIso,
        creditNoteNo: cnNo,
        creditNoteAmount: cnAmt,
        matDocNo: matDocNumber,
        status: 'CREDITED',
      };
      return {
        db: {
          ...db,
          stockBatches: nextStock,
          materialDocuments: [retMd, ...(db.materialDocuments ?? [])],
          glEntries: [...glRows, ...db.glEntries],
          sdReturnOrders: list.map((r) => (r.id === ret.id ? updated : r)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD -> QM/FI (Return)',
            action: 'APPROVE',
            recordRef: ret.returnNo,
            oldValue: 'QUALITY_INSPECTION',
            newValue: `${disposition} · ${cnNo} (₹${cnAmt}) · ${matDocNumber}`,
          }),
        },
        message: `Return ${ret.returnNo} QA disposed (${disposition}) & Credit Note ${cnNo} issued.`,
        result: updated,
      };
    }

    // 14. Export Documentation (Currency, LC, LUT/Bond, Shipping Bill, BOL)
    case 'createSdExportDoc': {
      requireSdPriv(user, 'sd', 'add', ForbiddenError);
      const list = db.sdExportDocs ?? [];
      const exportDocNo = `EXP-${year}-${String(list.length + 1).padStart(4, '0')}`;
      const exchangeRate = Math.max(0.01, Number(payload.exchangeRate || 83.5));
      const foreignAmount = Math.max(0, Number(payload.foreignAmount || 0));
      const rec: SdExportDocRecord = {
        id: makeId('exp'),
        organisation_id: orgId,
        exportDocNo,
        soNumber: String(payload.soNumber || ''),
        invoiceNumber: payload.invoiceNumber || undefined,
        customerName: String(payload.customerName || 'Overseas Buyer'),
        currency: String(payload.currency || 'USD').toUpperCase(),
        exchangeRate,
        foreignAmount,
        inrAmount: Number((foreignAmount * exchangeRate).toFixed(2)),
        incoterms: String(payload.incoterms || 'CIF'),
        lcNumber: payload.lcNumber || undefined,
        lutBondRef: payload.lutBondRef || undefined,
        shippingBillNo: payload.shippingBillNo || undefined,
        billOfLadingNo: payload.billOfLadingNo || undefined,
        countryOfOrigin: String(payload.countryOfOrigin || 'IN'),
        destinationCountry: String(payload.destinationCountry || 'US'),
        gstTreatment: (payload.gstTreatment || 'ZERO_RATED_LUT') as SdExportDocRecord['gstTreatment'],
        forexRealizedAmount: 0,
        status: 'CUSTOMS_FILED',
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          sdExportDocs: [rec, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP SD (Export)',
            action: 'CREATE',
            recordRef: exportDocNo,
            oldValue: 'None',
            newValue: `${rec.currency} ${rec.foreignAmount} (₹${rec.inrAmount}) · ${rec.gstTreatment}`,
          }),
        },
        message: `Export Document ${exportDocNo} created (${rec.currency} ${rec.foreignAmount}).`,
        result: rec,
      };
    }

    default:
      return null;
  }
}
