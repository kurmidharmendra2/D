import crypto from 'node:crypto';
import type {
  ErpDatabaseState,
  MaterialDocumentEntry,
  ObycAccountRule,
  ObycTransactionKey,
  P2pChainStage,
  P2pDocumentLink,
  PoHistoryEntry,
} from '../src/types/erp.ts';

function makeLinkId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Default configurable OBYC GL Account Determination rules per organisation.
 * Posting functions MUST resolve GL codes via `resolveObycAccount()` —
 * never hardcode GL account strings inside transaction posting logic.
 */
export function buildDefaultObycRules(orgId: string, updatedByName = 'System Seed'): ObycAccountRule[] {
  const nowIso = new Date().toISOString();
  const base = [
    {
      transactionKey: 'BSX' as ObycTransactionKey,
      movementType: '101',
      glAccountCode: '130100',
      glAccountName: 'Inventory — Raw/Packing Material (BSX)',
    },
    {
      transactionKey: 'BSX' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '130100',
      glAccountName: 'Inventory — General Valuation (BSX)',
    },
    {
      transactionKey: 'WRX' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '210100',
      glAccountName: 'GR/IR Clearing Account (WRX)',
    },
    {
      transactionKey: 'VST' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '140200',
      glAccountName: 'Input GST Receivable (VST)',
    },
    {
      transactionKey: 'VENDOR_RECON' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '210200',
      glAccountName: 'Vendor Reconciliation / AP Control',
    },
    {
      transactionKey: 'BANK_CLEARING' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '101100',
      glAccountName: 'Bank Outgoing Clearing Account',
    },
    {
      transactionKey: 'PRD' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '519100',
      glAccountName: 'Purchase Price Variance (PRD)',
    },
    {
      transactionKey: 'GBB' as ObycTransactionKey,
      movementType: '201',
      glAccountCode: '510500',
      glAccountName: 'Consumption — Cost Center (GBB)',
    },
    {
      transactionKey: 'FRE' as ObycTransactionKey,
      movementType: '*',
      glAccountCode: '510800',
      glAccountName: 'Freight / Delivery Clearing (FRE)',
    },
    {
      transactionKey: 'KON' as ObycTransactionKey,
      movementType: '411K',
      glAccountCode: '210500',
      glAccountName: 'Consignment Payables (KON)',
    },
  ];
  return base.map((b) => ({
    id: makeLinkId('obyc'),
    organisation_id: orgId,
    companyCode: '1000',
    valuationGroupCode: '0001',
    valuationClass: '3000',
    transactionKey: b.transactionKey,
    movementType: b.movementType,
    glAccountCode: b.glAccountCode,
    glAccountName: b.glAccountName,
    active: true,
    updatedByName,
    updatedAt: nowIso,
  }));
}

export function resolveObycAccount(
  db: ErpDatabaseState,
  orgId: string,
  transactionKey: ObycTransactionKey,
  movementType = '*',
  valuationClass = '3000'
): { accountCode: string; accountName: string; ruleId: string } {
  const rules = (db.obycAccountRules ?? []).filter(
    (r) => r.organisation_id === orgId && r.active && r.transactionKey === transactionKey
  );
  const pool = rules.length > 0 ? rules : buildDefaultObycRules(orgId).filter((r) => r.transactionKey === transactionKey);

  const exact =
    pool.find((r) => r.valuationClass === valuationClass && r.movementType === movementType) ||
    pool.find((r) => r.movementType === movementType) ||
    pool.find((r) => r.valuationClass === valuationClass && r.movementType === '*') ||
    pool.find((r) => r.movementType === '*') ||
    pool[0];

  if (!exact) {
    throw new Error(`OBYC account determination rule missing for transaction key ${transactionKey} (movement ${movementType}).`);
  }
  return {
    accountCode: exact.glAccountCode,
    accountName: exact.glAccountName,
    ruleId: exact.id,
  };
}

export function nextMatDocNumber(existing: MaterialDocumentEntry[], orgId: string): { matDocNumber: string; matDocYear: number } {
  const year = new Date().getFullYear();
  const count = existing.filter((m) => m.organisation_id === orgId && m.matDocYear === year).length + 1;
  return {
    matDocNumber: `MD-${year}-${String(count).padStart(5, '0')}`,
    matDocYear: year,
  };
}

export function appendP2pLink(
  existing: P2pDocumentLink[] | undefined,
  orgId: string,
  input: {
    chainRootDoc: string;
    stage: P2pChainStage;
    docNumber: string;
    parentStage?: P2pChainStage;
    parentDocNumber?: string;
    status: string;
    amount?: number;
    qty?: number;
    actorName?: string;
  }
): P2pDocumentLink[] {
  const list = Array.isArray(existing) ? existing : [];
  const idx = list.findIndex(
    (l) => l.organisation_id === orgId && l.stage === input.stage && l.docNumber === input.docNumber
  );
  const nowIso = new Date().toISOString();
  if (idx >= 0) {
    const updated: P2pDocumentLink = {
      ...list[idx],
      status: input.status,
      amount: input.amount ?? list[idx].amount,
      qty: input.qty ?? list[idx].qty,
      actorName: input.actorName ?? list[idx].actorName,
    };
    return list.map((l, i) => (i === idx ? updated : l));
  }
  const entry: P2pDocumentLink = {
    id: makeLinkId('p2p'),
    organisation_id: orgId,
    chainRootDoc: input.chainRootDoc,
    stage: input.stage,
    docNumber: input.docNumber,
    parentStage: input.parentStage,
    parentDocNumber: input.parentDocNumber,
    status: input.status,
    amount: input.amount,
    qty: input.qty,
    actorName: input.actorName,
    createdAt: nowIso,
  };
  return [entry, ...list];
}

export function appendPoHistory(
  existing: PoHistoryEntry[] | undefined,
  orgId: string,
  input: Omit<PoHistoryEntry, 'id' | 'organisation_id' | 'createdAt'>
): PoHistoryEntry[] {
  const list = Array.isArray(existing) ? existing : [];
  const entry: PoHistoryEntry = {
    id: makeLinkId('ekbe'),
    organisation_id: orgId,
    ...input,
    createdAt: new Date().toISOString(),
  };
  return [entry, ...list];
}

export interface P2pChainNodeView {
  stage: P2pChainStage;
  label: string;
  docNumber: string;
  status: string;
  amount?: number;
  qty?: number;
  linked: boolean;
}

export interface P2pChainBackboneReport {
  organisationId: string;
  totalChains: number;
  completeChains: number;
  blockedInvoices: number;
  pendingQcLots: number;
  pendingGateVerifications: number;
  grIrOpenAmount: number;
  duplicateVendorInvoices: number;
  chains: Array<{
    poNumber: string;
    prNumber?: string;
    rfqNumber?: string;
    vendorName: string;
    materialName: string;
    poAmount: number;
    poStatus: string;
    nodes: P2pChainNodeView[];
  }>;
  exceptions: Array<{ severity: 'HIGH' | 'MEDIUM'; code: string; poNumber: string; message: string }>;
}

/**
 * Computes live end-to-end PR -> RFQ -> PO -> Security Inward -> GRN -> QC -> MATDOC -> Invoice -> Payment
 * chains directly from persisted tenant data with real GR/IR reconciliation & exception checks.
 */
export function buildP2pBackboneReport(db: ErpDatabaseState, orgId: string): P2pChainBackboneReport {
  const pos = (db.purchaseOrders ?? []).filter((p) => p.organisation_id === orgId);
  const prs = (db.purchaseRequisitions ?? []).filter((p) => p.organisation_id === orgId);
  const rfqs = (db.rfqs ?? []).filter((r) => r.organisation_id === orgId);
  const gates = (db.materialGatePasses ?? []).filter((g) => g.organisation_id === orgId);
  const grns = (db.grns ?? []).filter((g) => g.organisation_id === orgId);
  const qcs = (db.qcLots ?? []).filter((q) => q.organisation_id === orgId);
  const matDocs = (db.materialDocuments ?? []).filter((m) => m.organisation_id === orgId);
  const invoices = (db.apInvoices ?? []).filter((a) => a.organisation_id === orgId);
  const payments = (db.vendorPayments ?? []).filter((p) => p.organisation_id === orgId);

  const exceptions: P2pChainBackboneReport['exceptions'] = [];
  let completeChains = 0;
  let pendingGateVerifications = 0;
  let pendingQcLots = 0;
  let blockedInvoices = 0;

  // Duplicate vendor invoice check
  const seenInvKeys = new Set<string>();
  let duplicateVendorInvoices = 0;
  for (const inv of invoices) {
    if (!inv.vendorInvoiceNo) continue;
    const key = `${inv.vendorName.toLowerCase()}::${inv.vendorInvoiceNo.toLowerCase()}`;
    if (seenInvKeys.has(key)) {
      duplicateVendorInvoices += 1;
      exceptions.push({
        severity: 'HIGH',
        code: 'DUPLICATE_VENDOR_INVOICE',
        poNumber: inv.poNumber,
        message: `Duplicate vendor invoice ${inv.vendorInvoiceNo} detected for ${inv.vendorName}.`,
      });
    } else {
      seenInvKeys.add(key);
    }
  }

  const chains = pos.map((po) => {
    const pr = po.prNumber ? prs.find((p) => p.prNumber === po.prNumber) : undefined;
    const rfq = po.rfqNumber
      ? rfqs.find((r) => r.rfqNumber === po.rfqNumber)
      : po.prNumber
        ? rfqs.find((r) => r.prNumber === po.prNumber && r.vendorId === po.vendorId)
        : undefined;
    const gate = gates.find((g) => g.linkedDocNo === po.poNumber && g.direction === 'INWARD_PO');
    const poGrns = grns.filter((g) => g.poNumber === po.poNumber);
    const primaryGrn = poGrns[0];
    const poQcs = poGrns
      .map((g) => qcs.find((q) => q.lotNumber === g.qcLotNumber))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
    const qc = poQcs.find((q) => q.status === 'RELEASED') || poQcs[0];
    const poMatDocs = matDocs.filter((m) => m.poNumber === po.poNumber);
    const poInvoices = invoices.filter((i) => i.poNumber === po.poNumber);
    const primaryInv = poInvoices.find((i) => i.status === 'PAID') || poInvoices.find((i) => !i.paymentBlocked) || poInvoices[0];
    const poPayments = payments.filter((p) => p.poNumber === po.poNumber || poInvoices.some((inv) => p.billNumber === inv.billNumber));
    const primaryPay = poPayments[0];

    if (gate && gate.status === 'EXPECTED') pendingGateVerifications += 1;
    for (const qItem of poQcs) {
      if (qItem.status !== 'RELEASED' && qItem.status !== 'REJECTED') pendingQcLots += 1;
    }
    for (const invItem of poInvoices) {
      if (invItem.paymentBlocked) {
        blockedInvoices += 1;
        exceptions.push({
          severity: 'HIGH',
          code: 'INVOICE_PAYMENT_BLOCKED',
          poNumber: po.poNumber,
          message: `AP Bill ${invItem.billNumber} blocked: ${invItem.blockReason || invItem.threeWayMatchStatus || 'MIRO block'}.`,
        });
      }
    }

    if (primaryGrn && (!gate || gate.status === 'EXPECTED')) {
      exceptions.push({
        severity: 'MEDIUM',
        code: 'GRN_WITHOUT_VERIFIED_GATE',
        poNumber: po.poNumber,
        message: `GRN ${primaryGrn.grnNumber} posted before Security Gate inward was verified.`,
      });
    }
    for (const gItem of poGrns) {
      const gQc = qcs.find((q) => q.lotNumber === gItem.qcLotNumber);
      const gInv = poInvoices.find((inv) => inv.grnNumber === gItem.grnNumber);
      if (gQc?.status === 'REJECTED' && gInv && gInv.status !== 'PAID' && !gInv.paymentBlocked) {
        exceptions.push({
          severity: 'HIGH',
          code: 'QC_REJECT_UNBLOCKED_AP',
          poNumber: po.poNumber,
          message: `QC Lot ${gQc.lotNumber} rejected, but AP Bill ${gInv.billNumber} is not payment-blocked.`,
        });
      }
    }

    const hasReleasedQc = poQcs.some((q) => q.status === 'RELEASED');
    const isPaid = poInvoices.some((i) => i.status === 'PAID') || poPayments.length > 0;
    if (pr && primaryGrn && hasReleasedQc && primaryInv && isPaid) {
      completeChains += 1;
    }

    const nodes: P2pChainNodeView[] = [
      {
        stage: 'PR',
        label: 'PR (EBAN)',
        docNumber: pr?.prNumber || po.prNumber || 'Direct',
        status: pr?.status || (po.prNumber ? 'LINKED' : 'DIRECT_PO'),
        qty: pr?.qty,
        linked: Boolean(pr || po.prNumber),
      },
      {
        stage: 'RFQ',
        label: 'RFQ / Quote',
        docNumber: rfq?.rfqNumber || '—',
        status: rfq?.status || 'SKIPPED',
        amount: rfq ? rfq.quotedUnitPrice * rfq.qty : undefined,
        linked: Boolean(rfq),
      },
      {
        stage: 'PO',
        label: 'PO (EKKO)',
        docNumber: po.poNumber,
        status: po.status,
        amount: po.totalAmount,
        qty: po.qty,
        linked: true,
      },
      {
        stage: 'SECURITY_INWARD',
        label: 'Gate Inward',
        docNumber: gate?.gatePassNo || '—',
        status: gate?.status || 'PENDING',
        linked: Boolean(gate),
      },
      {
        stage: 'GRN',
        label: 'GRN',
        docNumber: primaryGrn?.grnNumber || '—',
        status: primaryGrn?.status || 'PENDING',
        qty: poGrns.reduce((s, g) => s + Number(g.qtyReceived || 0), 0) || undefined,
        linked: Boolean(primaryGrn),
      },
      {
        stage: 'QC_LOT',
        label: 'QC Lot',
        docNumber: qc?.lotNumber || '—',
        status: qc?.status || 'PENDING',
        linked: Boolean(qc),
      },
      {
        stage: 'MATDOC',
        label: 'MATDOC',
        docNumber: poMatDocs[0]?.matDocNumber || primaryGrn?.matDocNumber || '—',
        status: poMatDocs.length > 0 ? `${poMatDocs.length} MVTs` : 'PENDING',
        linked: poMatDocs.length > 0 || Boolean(primaryGrn?.matDocNumber),
      },
      {
        stage: 'INVOICE',
        label: 'MIRO / AP',
        docNumber: primaryInv?.billNumber || '—',
        status: primaryInv?.paymentBlocked
          ? `BLOCKED (${primaryInv.threeWayMatchStatus || 'HOLD'})`
          : primaryInv?.threeWayMatchStatus || primaryInv?.status || 'PENDING',
        amount: primaryInv?.totalPayable,
        linked: Boolean(primaryInv),
      },
      {
        stage: 'PAYMENT',
        label: 'Payment',
        docNumber: primaryPay?.paymentDocNo || primaryInv?.utrNumber || '—',
        status: primaryPay?.status || (primaryInv?.status === 'PAID' ? 'PAID' : 'OPEN'),
        amount: primaryPay?.amount ?? primaryInv?.paidAmount,
        linked: Boolean(primaryPay || primaryInv?.status === 'PAID'),
      },
    ];

    return {
      poNumber: po.poNumber,
      prNumber: po.prNumber,
      rfqNumber: po.rfqNumber || rfq?.rfqNumber,
      vendorName: po.vendorName,
      materialName: po.materialName,
      poAmount: po.totalAmount,
      poStatus: po.status,
      nodes,
    };
  });

  // GR/IR clearing open value: unpaid AP bills linked to GRNs
  const grIrOpenAmount = invoices
    .filter((i) => i.grnNumber && i.status !== 'PAID')
    .reduce((sum, i) => sum + Math.max(0, Number(i.totalPayable || i.amount || 0) - Number(i.paidAmount || 0)), 0);

  return {
    organisationId: orgId,
    totalChains: chains.length,
    completeChains,
    blockedInvoices,
    pendingQcLots,
    pendingGateVerifications,
    grIrOpenAmount: Math.round(grIrOpenAmount * 100) / 100,
    duplicateVendorInvoices,
    chains,
    exceptions,
  };
}
