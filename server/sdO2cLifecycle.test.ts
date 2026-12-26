import assert from 'node:assert/strict';
import { createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type {
  ArInvoice,
  ErpDatabaseState,
  ErpUser,
  SalesOrder,
  SdDeliveryRecord,
  SdExportDocRecord,
  SdInquiryRecord,
  SdReturnOrderRecord,
} from '../src/types/erp.ts';
import { BadRequestError, ForbiddenError, executeServerErpMutation } from './erpMutations.ts';
import {
  buildCustomer360Report,
  buildDefaultSdEnterpriseAreas,
  buildDispatchControlTower,
  buildRevenueAssuranceReport,
  buildSdExecutiveCockpit,
  calculateSdAtp,
  calculateSdPricing,
  answerSdAiQuery,
} from './sdEngine.ts';

function makeUser(
  overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>
): ErpUser {
  return {
    department: 'Sales & Distribution',
    status: 'ACTIVE',
    privileges: buildPrivilegesForRole(overrides.roleTemplate),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function exec(db: ErpDatabaseState, user: ErpUser, orgId: string, actionName: string, payload: Record<string, unknown>) {
  return executeServerErpMutation({ db, user, orgId, actionName, payload });
}

function run() {
  const orgId = 'ORG-SD-TEST';
  const seed = createDemoSeedData();

  let db: ErpDatabaseState = {
    ...seed,
    organisations: [{ ...seed.organisations[0], organisation_id: orgId, name: 'SD O2C Test Pharma Pvt Ltd', gstin: '27AAACT1234F1Z5' }],
    customers: [
      {
        id: 'cust-dom-1',
        organisation_id: orgId,
        code: 'C-DOM-01',
        name: 'Apollo Health Distributors',
        gstin: '27AABCA1234B1Z2',
        stateCode: '27',
        customerType: 'DOMESTIC',
        city: 'Mumbai',
        email: 'orders@apollohealth.example',
        creditLimit: 50000,
        paymentTermsDays: 30,
        status: 'ACTIVE',
      },
      {
        id: 'cust-exp-1',
        organisation_id: orgId,
        code: 'C-EXP-01',
        name: 'GlobalMed Imports LLC',
        gstin: 'URP-EXPORT',
        stateCode: '99',
        customerType: 'EXPORT',
        city: 'Dubai',
        email: 'trade@globalmed.example',
        creditLimit: 500000,
        paymentTermsDays: 60,
        status: 'ACTIVE',
      },
    ],
    stockBatches: [
      {
        id: 'stk-fg-fefo',
        organisation_id: orgId,
        batchNumber: 'FG-FEFO-2027',
        materialCode: 'FG-PCM-500',
        materialName: 'Paracetamol 500mg Tablets',
        materialType: 'FG',
        binLocation: 'BIN-FG-01',
        rackZone: 'FG-APPROVED',
        qty: 500,
        uom: 'Boxes',
        reorderLevel: 50,
        unitCost: 85,
        receivedDate: '2026-01-10',
        mfgDate: '2026-01-01',
        expiryDate: '2028-06-30',
        qcStatus: 'UNRESTRICTED_USE',
      },
      {
        id: 'stk-fg-exp',
        organisation_id: orgId,
        batchNumber: 'FG-EXP-2024',
        materialCode: 'FG-PCM-500',
        materialName: 'Paracetamol 500mg Tablets',
        materialType: 'FG',
        binLocation: 'BIN-FG-02',
        rackZone: 'FG-APPROVED',
        qty: 200,
        uom: 'Boxes',
        reorderLevel: 50,
        unitCost: 80,
        receivedDate: '2023-01-10',
        mfgDate: '2023-01-01',
        expiryDate: '2024-01-01',
        qcStatus: 'UNRESTRICTED_USE',
      },
      {
        id: 'stk-fg-qh',
        organisation_id: orgId,
        batchNumber: 'FG-QH-2028',
        materialCode: 'FG-PCM-500',
        materialName: 'Paracetamol 500mg Tablets',
        materialType: 'FG',
        binLocation: 'BIN-FG-QH',
        rackZone: 'QUARANTINE',
        qty: 300,
        uom: 'Boxes',
        reorderLevel: 50,
        unitCost: 82,
        receivedDate: '2026-02-01',
        mfgDate: '2026-02-01',
        expiryDate: '2029-02-01',
        qcStatus: 'QUALITY_HOLD',
      },
    ],
    salesOrders: [],
    quotations: [],
    dispatches: [],
    arInvoices: [],
    glEntries: [],
    materialDocuments: [],
    p2pDocumentLinks: [],
    serviceTickets: [],
    transportShipments: [],
    sdEnterpriseAreas: buildDefaultSdEnterpriseAreas(orgId),
    sdPricingConditions: [],
    sdInquiries: [],
    sdContracts: [],
    sdDeliveries: [],
    sdCustomerPayments: [],
    sdReturnOrders: [],
    sdExportDocs: [],
    sdGstEinvoiceLogs: [],
    sdCreditReleases: [],
  };

  const superAdmin = makeUser({
    id: 'u-sd-root',
    organisation_id: orgId,
    name: 'Root Admin',
    roleTemplate: 'SUPER_SUPER_DEVELOPER',
    roleTitle: 'Super-Super Admin',
    isSuperDeveloper: true,
  });

  // 1. Default Enterprise Areas & Pricing Condition Technique (PR00 + K004 + KF00)
  assert.equal((db.sdEnterpriseAreas ?? []).length, 2);
  db = exec(db, superAdmin, orgId, 'upsertSdPricingCondition', {
    conditionType: 'PR00',
    description: 'Standard FG Base Price',
    materialCode: 'FG-PCM-500',
    valueType: 'FIXED_PRICE',
    value: 200,
  }).db;
  db = exec(db, superAdmin, orgId, 'upsertSdPricingCondition', {
    conditionType: 'K004',
    description: 'Material Promo 5%',
    materialCode: 'FG-PCM-500',
    valueType: 'PERCENT_DISCOUNT',
    value: 5,
  }).db;
  db = exec(db, superAdmin, orgId, 'upsertSdPricingCondition', {
    conditionType: 'KF00',
    description: 'Cold-chain Freight',
    valueType: 'FIXED_AMOUNT',
    value: 1000,
  }).db;

  const intra = calculateSdPricing({
    conditions: db.sdPricingConditions ?? [],
    customerId: 'cust-dom-1',
    materialCode: 'FG-PCM-500',
    qty: 100,
    fallbackUnitPrice: 150,
    gstRatePct: 12,
    sellerStateCode: '27',
    buyerStateCode: '27',
    customerType: 'DOMESTIC',
  });
  assert.equal(intra.gstType, 'INTRA_STATE');
  assert.equal(intra.baseUnitPrice, 200);
  assert.equal(intra.grossAmount, 20000);
  assert.equal(intra.discountAmount, 1000);
  assert.equal(intra.surchargeFreightAmount, 1000);
  assert.equal(intra.taxableAmount, 20000);
  assert.equal(intra.cgstAmount, 1200);
  assert.equal(intra.sgstAmount, 1200);
  assert.equal(intra.igstAmount, 0);

  const inter = calculateSdPricing({
    conditions: db.sdPricingConditions ?? [],
    customerId: 'cust-dom-1',
    materialCode: 'FG-PCM-500',
    qty: 100,
    fallbackUnitPrice: 150,
    gstRatePct: 12,
    sellerStateCode: '27',
    buyerStateCode: '24',
    customerType: 'DOMESTIC',
  });
  assert.equal(inter.gstType, 'INTER_STATE');
  assert.equal(inter.igstAmount, 2400);
  assert.equal(inter.cgstAmount, 0);

  const expPrice = calculateSdPricing({
    conditions: db.sdPricingConditions ?? [],
    customerId: 'cust-exp-1',
    materialCode: 'FG-PCM-500',
    qty: 100,
    fallbackUnitPrice: 150,
    gstRatePct: 12,
    customerType: 'EXPORT',
  });
  assert.equal(expPrice.gstType, 'EXPORT_LUT');
  assert.equal(expPrice.totalGstAmount, 0);
  console.log('PASS 1: Enterprise areas, condition pricing & GST split (CGST/SGST/IGST/EXPORT_LUT)');

  // 2. Advanced ATP excludes expired & QUALITY_HOLD batches
  const atp0 = calculateSdAtp(db, orgId, 'FG-PCM-500', 400);
  assert.equal(atp0.unrestrictedValidQty, 500);
  assert.equal(atp0.expiredQty, 200);
  assert.equal(atp0.quarantineQty, 300);
  assert.equal(atp0.atpQty, 500);
  assert.equal(atp0.eligibleBatchesFefo[0].batchNumber, 'FG-FEFO-2027');
  console.log('PASS 2: Expiry-aware & QA-aware ATP with FEFO ranking');

  // 3. Inquiry -> Quotation -> Sales Order (duplicate PO blocked, credit limit hold triggered)
  const rInq = exec(db, superAdmin, orgId, 'createSdInquiry', {
    customerId: 'cust-dom-1',
    materialCode: 'FG-PCM-500',
    materialName: 'Paracetamol 500mg Tablets',
    requestedQty: 300,
    uom: 'Boxes',
  });
  db = rInq.db;
  const inq = rInq.result as SdInquiryRecord;
  const rQt = exec(db, superAdmin, orgId, 'convertInquiryToQuotation', {
    inquiryId: inq.id,
    unitPrice: 200,
  });
  db = rQt.db;
  assert.equal(db.quotations.length, 1);

  const rSo = exec(db, superAdmin, orgId, 'createSalesOrder', {
    customerId: 'cust-dom-1',
    customerPoNumber: 'PO-APOLLO-991',
    productCode: 'FG-PCM-500',
    productName: 'Paracetamol 500mg Tablets',
    qty: 300,
    uom: 'Boxes',
    unitPrice: 200,
    gstRatePct: 12,
  });
  db = rSo.db;
  const so = db.salesOrders[0] as SalesOrder;
  assert.equal(so.creditBlocked, true, 'Order taxable ₹58,000 exceeds credit limit ₹50,000');

  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'createSalesOrder', {
        customerId: 'cust-dom-1',
        customerPoNumber: 'PO-APOLLO-991',
        productCode: 'FG-PCM-500',
        productName: 'Paracetamol 500mg Tablets',
        qty: 50,
        uom: 'Boxes',
        unitPrice: 200,
      }),
    BadRequestError,
    'Duplicate customer PO must be blocked'
  );
  const atpAfterSo = calculateSdAtp(db, orgId, 'FG-PCM-500', 100);
  assert.equal(atpAfterSo.reservedByOpenSo, 300);
  assert.equal(atpAfterSo.atpQty, 200);
  console.log('PASS 3: Inquiry -> Quotation -> Sales Order, duplicate PO block, credit hold & ATP reservation');

  // 4. Delivery blocked under credit hold -> Credit Release Override -> Partial Delivery
  assert.throws(
    () => exec(db, superAdmin, orgId, 'createSdDelivery', { soId: so.id, deliveryQty: 150 }),
    BadRequestError,
    'Delivery must be blocked while SO is credit-blocked'
  );
  db = exec(db, superAdmin, orgId, 'approveSdCreditRelease', {
    soId: so.id,
    overrideReason: 'PDC cheque received by Treasury',
  }).db;
  assert.equal(db.salesOrders[0].creditBlocked, false);
  const rDel = exec(db, superAdmin, orgId, 'createSdDelivery', { soId: so.id, deliveryQty: 150 });
  db = rDel.db;
  const del = rDel.result as SdDeliveryRecord;
  assert.equal(del.batchNumber, 'FG-FEFO-2027');
  console.log('PASS 4: Credit release override & partial outbound delivery');

  // 5. PGI blocked before Pick/Pack -> Expired batch blocked -> Pick/Pack -> PGI (601) + GST Inv + Balanced GL + Idempotency
  assert.throws(
    () => exec(db, superAdmin, orgId, 'postSdPgiAndBilling', { deliveryId: del.id }),
    BadRequestError,
    'PGI must be blocked before pick/pack'
  );
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'completeSdPickingAndPacking', {
        deliveryId: del.id,
        pickedQty: 150,
        batchNumber: 'FG-EXP-2024',
      }),
    BadRequestError,
    'Expired batch pick must be blocked'
  );
  db = exec(db, superAdmin, orgId, 'completeSdPickingAndPacking', {
    deliveryId: del.id,
    pickedQty: 150,
    batchNumber: 'FG-FEFO-2027',
    handlingUnitId: 'HU-TEST-01',
  }).db;

  const rPgi = exec(db, superAdmin, orgId, 'postSdPgiAndBilling', {
    deliveryId: del.id,
    idempotencyKey: 'pgi-key-001',
    vehicleNumber: 'MH-12-TR-4455',
    transporterName: 'BlueDart Pharma',
  });
  db = rPgi.db;
  const pgiRes = rPgi.result as { delivery: SdDeliveryRecord; invoice: ArInvoice; matDocNumber: string };
  assert.ok(pgiRes.matDocNumber.startsWith('MD-'));
  assert.equal(db.stockBatches.find((b) => b.batchNumber === 'FG-FEFO-2027')?.qty, 350);
  const einvLog = (db.sdGstEinvoiceLogs ?? [])[0];
  assert.equal(einvLog.status, 'PENDING_EXTERNAL_API');
  assert.equal(einvLog.integrationMode, 'NOT_CONFIGURED');

  // Balanced GL check across all entries posted by this PGI
  const glDr = Number(db.glEntries.reduce((s, g) => s + g.debit, 0).toFixed(2));
  const glCr = Number(db.glEntries.reduce((s, g) => s + g.credit, 0).toFixed(2));
  assert.equal(glDr, glCr, 'GL Debits must equal Credits after PGI & Billing');

  assert.throws(
    () => exec(db, superAdmin, orgId, 'postSdPgiAndBilling', { deliveryId: del.id, idempotencyKey: 'pgi-key-001' }),
    BadRequestError,
    'Duplicate PGI must be blocked'
  );
  console.log('PASS 5: Pick/Pack FEFO, PGI 601, GST invoice, balanced GL, honest PENDING_EXTERNAL_API e-invoice & idempotency');

  // 6. PGI Reversal (602) on a second partial delivery restores stock
  const rDel2 = exec(db, superAdmin, orgId, 'createSdDelivery', { soId: so.id, deliveryQty: 50 });
  db = rDel2.db;
  const del2 = rDel2.result as SdDeliveryRecord;
  db = exec(db, superAdmin, orgId, 'completeSdPickingAndPacking', {
    deliveryId: del2.id,
    pickedQty: 50,
    batchNumber: 'FG-FEFO-2027',
  }).db;
  db = exec(db, superAdmin, orgId, 'postSdPgiAndBilling', { deliveryId: del2.id, idempotencyKey: 'pgi-key-002' }).db;
  assert.equal(db.stockBatches.find((b) => b.batchNumber === 'FG-FEFO-2027')?.qty, 300);
  db = exec(db, superAdmin, orgId, 'reverseSdPgi', { deliveryId: del2.id }).db;
  assert.equal(db.stockBatches.find((b) => b.batchNumber === 'FG-FEFO-2027')?.qty, 350);
  assert.equal(db.sdDeliveries?.find((d) => d.id === del2.id)?.pgiStatus, 'REVERSED');
  console.log('PASS 6: Authorized PGI reversal (Mvt 602) restores stock');

  // 7. Shipment / POD tracking update
  db = exec(db, superAdmin, orgId, 'updateSdShipmentPod', {
    deliveryId: del.id,
    podStatus: 'DELIVERED',
    podSignedBy: 'R. Mehta (Stores)',
  }).db;
  assert.equal(db.sdDeliveries?.find((d) => d.id === del.id)?.podStatus, 'DELIVERED');
  console.log('PASS 7: Dispatch Control Tower POD update');

  // 8. Customer Payment Receipt (partial then full; overpayment blocked; balanced GL)
  const invAmt = pgiRes.invoice.totalReceivable;
  db = exec(db, superAdmin, orgId, 'recordSdCustomerPayment', {
    invoiceNumber: pgiRes.invoice.invoiceNumber,
    amount: 10000,
    paymentMode: 'NEFT',
    bankRef: 'UTR-001',
  }).db;
  assert.equal(db.arInvoices.find((i) => i.invoiceNumber === pgiRes.invoice.invoiceNumber)?.status, 'UNPAID');
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'recordSdCustomerPayment', {
        invoiceNumber: pgiRes.invoice.invoiceNumber,
        amount: invAmt,
      }),
    BadRequestError,
    'Overpayment must be blocked'
  );
  db = exec(db, superAdmin, orgId, 'recordSdCustomerPayment', {
    invoiceNumber: pgiRes.invoice.invoiceNumber,
    amount: Number((invAmt - 10000).toFixed(2)),
    paymentMode: 'RTGS',
    bankRef: 'UTR-002',
  }).db;
  assert.equal(db.arInvoices.find((i) => i.invoiceNumber === pgiRes.invoice.invoiceNumber)?.status, 'COLLECTED');
  const glDr2 = Number(db.glEntries.reduce((s, g) => s + g.debit, 0).toFixed(2));
  const glCr2 = Number(db.glEntries.reduce((s, g) => s + g.credit, 0).toFixed(2));
  assert.equal(glDr2, glCr2, 'GL must remain balanced after customer receipts');
  console.log('PASS 8: Partial/full customer payment receipts with overpayment lock & balanced GL');

  // 9. Returns & Reverse Logistics (653 mandatory QI gate + Credit Note GL)
  const rRet = exec(db, superAdmin, orgId, 'createSdReturnOrder', {
    customerId: 'cust-dom-1',
    invoiceNumber: pgiRes.invoice.invoiceNumber,
    soNumber: so.soNumber,
    materialCode: 'FG-PCM-500',
    materialName: 'Paracetamol 500mg Tablets',
    batchNumber: 'FG-FEFO-2027',
    returnQty: 10,
    reason: 'Transit carton crush',
    creditNoteAmount: 2000,
  });
  db = rRet.db;
  const ret = rRet.result as SdReturnOrderRecord;
  assert.equal(ret.disposition, 'QUALITY_INSPECTION');
  db = exec(db, superAdmin, orgId, 'processSdReturnDisposition', {
    returnId: ret.id,
    disposition: 'UNRESTRICTED',
    creditNoteAmount: 2000,
  }).db;
  assert.equal(db.stockBatches.find((b) => b.batchNumber === 'FG-FEFO-2027')?.qty, 360);
  const glDr3 = Number(db.glEntries.reduce((s, g) => s + g.debit, 0).toFixed(2));
  const glCr3 = Number(db.glEntries.reduce((s, g) => s + g.credit, 0).toFixed(2));
  assert.equal(glDr3, glCr3, 'GL must remain balanced after Credit Note posting');
  console.log('PASS 9: Returns Mvt 653 mandatory QI gate, restock & balanced Credit Note GL');

  // 10. Export Documentation
  const rExp = exec(db, superAdmin, orgId, 'createSdExportDoc', {
    soNumber: so.soNumber,
    invoiceNumber: pgiRes.invoice.invoiceNumber,
    customerName: 'GlobalMed Imports LLC',
    currency: 'USD',
    exchangeRate: 84.0,
    foreignAmount: 5000,
    incoterms: 'CIF',
    lutBondRef: 'LUT-2026-MH-01',
    shippingBillNo: 'SB-99281',
    billOfLadingNo: 'BOL-DXB-441',
    destinationCountry: 'AE',
    gstTreatment: 'ZERO_RATED_LUT',
  });
  db = rExp.db;
  const expDoc = rExp.result as SdExportDocRecord;
  assert.equal(expDoc.inrAmount, 420000);
  assert.equal(expDoc.gstTreatment, 'ZERO_RATED_LUT');
  console.log('PASS 10: Export documentation with FX, LUT & customs refs');

  // 11. Append-only lock on financial/compliance SD records
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'superAdminOverrideDelete', {
        collection: 'sdCustomerPayments',
        recordId: (db.sdCustomerPayments ?? [])[0].id,
      }),
    ForbiddenError
  );
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'superAdminOverrideDelete', {
        collection: 'sdCreditReleases',
        recordId: (db.sdCreditReleases ?? [])[0].id,
      }),
    ForbiddenError
  );
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'superAdminOverrideDelete', {
        collection: 'sdGstEinvoiceLogs',
        recordId: (db.sdGstEinvoiceLogs ?? [])[0].id,
      }),
    ForbiddenError
  );
  console.log('PASS 11: Append-only SD payment, credit release & GST logs locked');

  // 12. Intelligence Engines & Advisory-only AI query
  const c360 = buildCustomer360Report(db, orgId, 'cust-dom-1');
  assert.ok(c360 && c360.summary.totalOrders === 1 && c360.summary.totalReturns === 1);
  const tower = buildDispatchControlTower(db, orgId);
  assert.equal(tower.deliveredPodCount, 1);
  const rev = buildRevenueAssuranceReport(db, orgId);
  assert.ok(typeof rev.revenueAtRisk === 'number');
  const cockpit = buildSdExecutiveCockpit(db, orgId);
  assert.equal(cockpit.advisoryOnly, true);
  const ai = answerSdAiQuery(db, orgId, 'Show overdue customer payments and credit risk');
  assert.equal(ai.advisoryOnly, true);
  assert.ok(ai.answer.length > 10);
  console.log('PASS 12: Customer 360, Dispatch Control Tower, Revenue Assurance, Cockpit & Advisory AI');

  console.log('ALL_SAP_SD_O2C_LIFECYCLE_TESTS_PASSED');
}

run();
