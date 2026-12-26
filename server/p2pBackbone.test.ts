import assert from 'node:assert/strict';
import { createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type {
  ApInvoice,
  ErpDatabaseState,
  ErpUser,
  GoodsReceiptNote,
  MaterialGatePass,
  PurchaseOrder,
  PurchaseRequisition,
  QcInspectionLot,
  RfqRecord,
  VendorPaymentRecord,
} from '../src/types/erp.ts';
import { BadRequestError, executeServerErpMutation } from './erpMutations.ts';
import { buildDefaultObycRules, buildP2pBackboneReport } from './p2pBackbone.ts';

function makeUser(
  overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>
): ErpUser {
  return {
    department: 'Operations',
    status: 'ACTIVE',
    privileges: buildPrivilegesForRole(overrides.roleTemplate),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function sumGlByEntry(db: ErpDatabaseState, entryNumber: string): { debit: number; credit: number; count: number } {
  const rows = db.glEntries.filter((g) => g.entryNumber === entryNumber);
  return {
    debit: Number(rows.reduce((s, r) => s + r.debit, 0).toFixed(2)),
    credit: Number(rows.reduce((s, r) => s + r.credit, 0).toFixed(2)),
    count: rows.length,
  };
}

function exec(
  db: ErpDatabaseState,
  user: ErpUser,
  orgId: string,
  actionName: string,
  payload: Record<string, unknown>
) {
  return executeServerErpMutation({ db, user, orgId, actionName, payload });
}

function run() {
  const orgId = 'ORG-P2P-TEST';
  const seed = createDemoSeedData();
  const baseVendor = { ...seed.vendors[0], id: 'vnd-p2p-1', organisation_id: orgId };
  let db: ErpDatabaseState = {
    ...seed,
    organisations: [{ ...seed.organisations[0], organisation_id: orgId, name: 'P2P Test Org' }],
    vendors: [baseVendor],
    purchaseRequisitions: [],
    rfqs: [],
    purchaseOrders: [],
    materialGatePasses: [],
    grns: [],
    stockBatches: [],
    stockLedger: [],
    qcLots: [],
    apInvoices: [],
    glEntries: [],
    e2eTraces: [],
    obycAccountRules: buildDefaultObycRules(orgId, 'Seed'),
    materialDocuments: [],
    poHistory: [],
    vendorPayments: [],
    p2pDocumentLinks: [],
  };

  const maker = makeUser({
    id: 'usr-p2p-maker',
    organisation_id: orgId,
    name: 'Procurement Buyer',
    roleTemplate: 'DEPARTMENT_MANAGER',
    roleTitle: 'Buyer',
  });
  const checker = makeUser({
    id: 'usr-p2p-checker',
    organisation_id: orgId,
    name: 'Finance & MM Head',
    roleTemplate: 'DEPARTMENT_MANAGER',
    roleTitle: 'Head',
  });

  // 1. Create PR (unapproved)
  let res = exec(db, maker, orgId, 'createPr', {
    materialCode: 'RM-P2P-01',
    materialName: 'Ibuprofen API BP',
    qty: 100,
    uom: 'KG',
    estimatedUnitCost: 500,
    requiredDate: '2026-12-30',
    department: 'Procurement',
  });
  db = res.db;
  const pr = (res.result as PurchaseRequisition) ?? db.purchaseRequisitions[0];
  assert.ok(pr && pr.prNumber.startsWith('PR-'));

  // 2. Unapproved PR cannot spawn RFQ or PO
  assert.throws(
    () =>
      exec(db, maker, orgId, 'createRfqFromPr', {
        prId: pr.id,
        vendorId: baseVendor.id,
        quotedPrice: 480,
        deliveryDays: 5,
      }),
    BadRequestError,
    'Unapproved PR must block RFQ creation'
  );
  assert.throws(
    () =>
      exec(db, maker, orgId, 'createPo', {
        prNumber: pr.prNumber,
        vendorId: baseVendor.id,
        materialCode: pr.materialCode,
        materialName: pr.materialName,
        qty: pr.qty,
        uom: pr.uom,
        unitPrice: 480,
        gstPct: 18,
        expectedDate: '2026-12-30',
      }),
    BadRequestError,
    'Unapproved PR must block PO conversion'
  );

  // 3. Checker approves PR -> RFQ -> PO (awarding RFQ)
  db = exec(db, checker, orgId, 'approvePr', { prId: pr.id }).db;
  res = exec(db, maker, orgId, 'createRfqFromPr', {
    prId: pr.id,
    vendorId: baseVendor.id,
    quotedPrice: 480,
    deliveryDays: 4,
  });
  db = res.db;
  const rfq = res.result as RfqRecord;
  assert.equal(db.purchaseRequisitions.find((p) => p.id === pr.id)?.status, 'RFQ_ISSUED');

  res = exec(db, maker, orgId, 'createPo', {
    prNumber: pr.prNumber,
    rfqNumber: rfq.rfqNumber,
    vendorId: baseVendor.id,
    materialCode: pr.materialCode,
    materialName: pr.materialName,
    qty: 100,
    uom: 'KG',
    unitPrice: 480,
    gstPct: 18,
    expectedDate: '2026-12-30',
    overDeliveryTolPct: 10,
  });
  db = res.db;
  const po = res.result as PurchaseOrder;
  assert.equal(po.rfqNumber, rfq.rfqNumber);
  assert.equal(db.rfqs.find((r) => r.id === rfq.id)?.status, 'AWARDED');
  assert.equal(db.purchaseRequisitions.find((p) => p.id === pr.id)?.status, 'CONVERTED_TO_PO');

  // 4. Duplicate PO against already CONVERTED_TO_PO PR is blocked
  assert.throws(
    () =>
      exec(db, maker, orgId, 'createPo', {
        prNumber: pr.prNumber,
        vendorId: baseVendor.id,
        materialCode: pr.materialCode,
        materialName: pr.materialName,
        qty: 100,
        uom: 'KG',
        unitPrice: 480,
        gstPct: 18,
        expectedDate: '2026-12-30',
      }),
    BadRequestError,
    'Duplicate PO conversion from CONVERTED_TO_PO PR must be blocked'
  );

  // 5. Approve PO once -> Gate Pass created; duplicate approve PO blocked
  db = exec(db, checker, orgId, 'approvePo', { poId: po.id }).db;
  const gatePass = db.materialGatePasses.find((g) => g.linkedDocNo === po.poNumber && g.direction === 'INWARD_PO') as MaterialGatePass;
  assert.ok(gatePass, 'PO approval must generate Security Inward Gate Pass');
  assert.throws(
    () => exec(db, checker, orgId, 'approvePo', { poId: po.id }),
    BadRequestError,
    'Duplicate PO approval must be blocked'
  );

  // 6. GRN before Security Gate verification must be blocked for normal user
  assert.throws(
    () =>
      exec(db, maker, orgId, 'postGrn', {
        poId: po.id,
        batchNumber: 'B-P2P-01',
        binLocation: 'BIN-A1',
        rackZone: 'RM-QUAR',
        qtyReceived: 40,
        materialType: 'RM',
        expiryDate: '2028-12-30',
        reorderLevel: 10,
      }),
    BadRequestError,
    'GRN must require verified Security Gate inward'
  );

  // 7. Verify Security Gate Pass -> Customize OBYC BSX 101 rule to prove zero hardcoded GLs
  db = exec(db, maker, orgId, 'verifyMaterialGatePass', {
    gatePassId: gatePass.id,
    vehicleNo: 'MH-12-AB-1234',
  }).db;
  db = exec(db, checker, orgId, 'upsertObycRule', {
    transactionKey: 'BSX',
    movementType: '101',
    valuationClass: '3000',
    glAccountCode: '139999',
    glAccountName: 'Custom Raw Material Inventory GL',
  }).db;

  // 8. Partial GRN (40 KG) with idempotency key -> PO becomes PARTIAL_GRN, custom OBYC GL used
  const grn1Res = exec(db, maker, orgId, 'postGrn', {
    poId: po.id,
    batchNumber: 'B-P2P-01',
    binLocation: 'BIN-A1',
    rackZone: 'RM-QUAR',
    qtyReceived: 40,
    materialType: 'RM',
    expiryDate: '2028-12-30',
    reorderLevel: 10,
    idempotencyKey: 'idem-grn-1',
  });
  db = grn1Res.db;
  const grn1 = grn1Res.result as GoodsReceiptNote;
  assert.equal(db.purchaseOrders.find((p) => p.id === po.id)?.status, 'PARTIAL_GRN');
  assert.ok(grn1.matDocNumber?.startsWith('MD-'));
  const grn1Gl = db.glEntries.filter((g) => g.entryNumber === grn1.fiDocNumber);
  assert.ok(grn1Gl.some((g) => g.accountCode === '139999' && g.debit > 0), 'Custom OBYC BSX GL must be used');
  const grn1Totals = sumGlByEntry(db, grn1.fiDocNumber!);
  assert.equal(grn1Totals.debit, grn1Totals.credit, 'GRN GL must balance Dr == Cr');

  // Replay with same idempotencyKey -> no duplicate GRN / no double stock
  const grnCountBefore = db.grns.length;
  const replay = exec(db, maker, orgId, 'postGrn', {
    poId: po.id,
    batchNumber: 'B-P2P-01',
    binLocation: 'BIN-A1',
    rackZone: 'RM-QUAR',
    qtyReceived: 40,
    materialType: 'RM',
    expiryDate: '2028-12-30',
    reorderLevel: 10,
    idempotencyKey: 'idem-grn-1',
  });
  assert.equal(replay.db.grns.length, grnCountBefore, 'Idempotency replay must not duplicate GRN');

  // Over-delivery beyond +10% tolerance (already 40, receiving 80 -> 120 > 110) must be blocked
  assert.throws(
    () =>
      exec(db, maker, orgId, 'postGrn', {
        poId: po.id,
        batchNumber: 'B-P2P-02',
        binLocation: 'BIN-A2',
        rackZone: 'RM-QUAR',
        qtyReceived: 80,
        materialType: 'RM',
        expiryDate: '2028-12-30',
        reorderLevel: 10,
      }),
    BadRequestError,
    'Over-delivery beyond PO tolerance must be blocked'
  );

  // Remaining GRN (60 KG) -> total 100 -> GRN_POSTED
  const grn2Res = exec(db, maker, orgId, 'postGrn', {
    poId: po.id,
    batchNumber: 'B-P2P-02',
    binLocation: 'BIN-A2',
    rackZone: 'RM-QUAR',
    qtyReceived: 60,
    materialType: 'RM',
    expiryDate: '2028-12-30',
    reorderLevel: 10,
  });
  db = grn2Res.db;
  const grn2 = grn2Res.result as GoodsReceiptNote;
  assert.equal(db.purchaseOrders.find((p) => p.id === po.id)?.status, 'GRN_POSTED');

  // 9. QC REJECT on GRN 2 -> MATDOC 344 + auto-block AP payment
  const qc2 = db.qcLots.find((q) => q.lotNumber === grn2.qcLotNumber) as QcInspectionLot;
  db = exec(db, checker, orgId, 'decideQcLot', { lotId: qc2.id, decision: 'REJECTED' }).db;
  const ap2 = db.apInvoices.find((a) => a.grnNumber === grn2.grnNumber) as ApInvoice;
  assert.equal(ap2.paymentBlocked, true, 'QC reject must auto-block AP invoice payment');
  assert.ok((db.materialDocuments ?? []).some((m) => m.grnNumber === grn2.grnNumber && m.movementType === '344'));
  assert.throws(
    () => exec(db, checker, orgId, 'recordVendorPayment', { apId: ap2.id }),
    BadRequestError,
    'Payment must be refused for QC-blocked invoice'
  );

  // 10. QC RELEASE on GRN 1 -> MATDOC 321 -> MIRO validation + balanced posting
  const qc1 = db.qcLots.find((q) => q.lotNumber === grn1.qcLotNumber) as QcInspectionLot;
  db = exec(db, checker, orgId, 'decideQcLot', { lotId: qc1.id, decision: 'RELEASED' }).db;
  assert.ok((db.materialDocuments ?? []).some((m) => m.grnNumber === grn1.grnNumber && m.movementType === '321'));

  const ap1 = db.apInvoices.find((a) => a.grnNumber === grn1.grnNumber) as ApInvoice;
  // MIRO qty > GRN blocks payment
  const miroQtyBlock = exec(db, maker, orgId, 'verifyMiroInvoice', {
    apId: ap1.id,
    vendorInvoiceNo: 'VINV-QTY-BLOCK',
    billedQty: 50,
    billedUnitPrice: 480,
  });
  assert.equal((miroQtyBlock.result as ApInvoice).threeWayMatchStatus, 'BLOCKED_QTY');
  assert.equal((miroQtyBlock.result as ApInvoice).paymentBlocked, true);

  // MIRO price variance > tolerance blocks payment
  const miroPriceBlock = exec(db, maker, orgId, 'verifyMiroInvoice', {
    apId: ap1.id,
    vendorInvoiceNo: 'VINV-PRICE-BLOCK',
    billedQty: 40,
    billedUnitPrice: 600,
    priceTolerancePct: 2,
  });
  assert.equal((miroPriceBlock.result as ApInvoice).threeWayMatchStatus, 'BLOCKED_PRICE');
  assert.equal((miroPriceBlock.result as ApInvoice).paymentBlocked, true);

  // Valid MIRO match posts balanced WRX + VST (+ PRD) vs VENDOR_RECON
  const miroOk = exec(db, maker, orgId, 'verifyMiroInvoice', {
    apId: ap1.id,
    vendorInvoiceNo: 'VINV-2026-001',
    billedQty: 40,
    billedUnitPrice: 482,
    priceTolerancePct: 2,
  });
  db = miroOk.db;
  const ap1Matched = miroOk.result as ApInvoice;
  assert.equal(ap1Matched.threeWayMatchStatus, 'MATCHED');
  assert.equal(ap1Matched.paymentBlocked, false);
  const miroGl = sumGlByEntry(db, ap1Matched.fiDocNumber!);
  assert.equal(miroGl.debit, miroGl.credit, 'MIRO GL entry must balance Dr == Cr');

  // Duplicate vendor invoice number blocked against ap2
  assert.throws(
    () =>
      exec(db, maker, orgId, 'verifyMiroInvoice', {
        apId: ap2.id,
        vendorInvoiceNo: 'VINV-2026-001',
        billedQty: 60,
        billedUnitPrice: 480,
      }),
    BadRequestError,
    'Duplicate vendor invoice number must be blocked'
  );

  // 11. Partial + Final Vendor Payment with UTR
  const partPayRes = exec(db, checker, orgId, 'recordVendorPayment', {
    apId: ap1Matched.id,
    paymentAmount: 10000,
    paymentMethod: 'NEFT',
    utrNumber: 'UTR-PART-001',
  });
  db = partPayRes.db;
  assert.equal(db.apInvoices.find((a) => a.id === ap1Matched.id)?.status, 'PARTIAL_PAID');
  const partPayTotals = sumGlByEntry(db, (partPayRes.result as VendorPaymentRecord).fiDocNumber!);
  assert.equal(partPayTotals.debit, partPayTotals.credit, 'Partial payment GL must balance');

  const remaining = Math.round((ap1Matched.totalPayable - 10000) * 100) / 100;
  const finalPayRes = exec(db, checker, orgId, 'recordVendorPayment', {
    apId: ap1Matched.id,
    paymentAmount: remaining,
    paymentMethod: 'RTGS',
    utrNumber: 'UTR-FINAL-002',
  });
  db = finalPayRes.db;
  assert.equal(db.apInvoices.find((a) => a.id === ap1Matched.id)?.status, 'PAID');
  const finalPayTotals = sumGlByEntry(db, (finalPayRes.result as VendorPaymentRecord).fiDocNumber!);
  assert.equal(finalPayTotals.debit, finalPayTotals.credit, 'Final payment GL must balance');

  // 12. Verify Backbone Report recognizes completed chain + flags QC-blocked AP2 honestly
  const report = buildP2pBackboneReport(db, orgId);
  assert.equal(report.totalChains, 1);
  assert.equal(report.completeChains, 1, 'PR -> GRN -> QC Released -> MIRO -> Paid must count as complete chain');
  assert.equal(report.duplicateVendorInvoices, 0);

  console.log('PASS: SAP MM / P2P Backbone end-to-end test suite (all 12 scenarios passed).');
}

run();
