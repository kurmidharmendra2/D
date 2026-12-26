import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Layers,
  Pencil,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type {
  ApInvoice,
  ObycAccountRule,
  ObycTransactionKey,
  VendorPaymentRecord,
} from '../../types/erp';

const OBYC_TX_KEYS: ObycTransactionKey[] = [
  'BSX',
  'WRX',
  'VST',
  'VENDOR_RECON',
  'BANK_CLEARING',
  'PRD',
  'GBB',
  'FRE',
  'KON',
];

function nodeStatusClasses(status: string, linked: boolean): string {
  const s = status.toUpperCase();
  if (s.includes('BLOCKED') || s === 'REJECTED') {
    return 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300';
  }
  if (!linked || s === 'PENDING' || s === 'SKIPPED' || s === 'OPEN') {
    return 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400';
  }
  if (
    s === 'RELEASED' ||
    s === 'PAID' ||
    s === 'BANK_CLEARED' ||
    s === 'AT_GATE_VERIFIED' ||
    s === 'MATCHED' ||
    s === 'MATCHED_READY_TO_PAY' ||
    s === 'CONVERTED_TO_PO' ||
    s === 'GRN_POSTED' ||
    s === 'APPROVED' ||
    s === 'AWARDED' ||
    s.includes('MVTS')
  ) {
    return 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300';
  }
  return 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300';
}

export const SapMmP2pChainPanel: React.FC<{ search: string }> = ({ search }) => {
  const {
    can,
    purchaseOrders,
    purchaseRequisitions,
    rfqs,
    materialGatePasses,
    grns,
    qcLots,
    materialDocuments,
    apInvoices,
    vendorPayments,
    verifyMiroInvoice,
    recordVendorPayment,
  } = useErp();

  const canEditFi = can('fi', 'edit');
  const canApproveFi = can('fi', 'approve');
  const q = search.trim().toLowerCase();

  const [miroTarget, setMiroTarget] = useState<ApInvoice | null>(null);
  const [miroForm, setMiroForm] = useState({
    vendorInvoiceNo: '',
    billedQty: 0,
    billedUnitPrice: 0,
    billedGst: 0,
    priceTolerancePct: 2,
  });

  const [payTarget, setPayTarget] = useState<ApInvoice | null>(null);
  const [payForm, setPayForm] = useState({
    paymentAmount: 0,
    paymentMethod: 'NEFT' as VendorPaymentRecord['paymentMethod'],
    utrNumber: '',
    bankReference: '',
    paymentDate: new Date().toISOString().slice(0, 10),
  });

  const summary = useMemo(() => {
    const exceptions: Array<{ severity: 'HIGH' | 'MEDIUM'; poNumber: string; message: string }> = [];
    let completeChains = 0;
    let pendingGate = 0;
    let pendingQc = 0;
    let blockedInvoices = 0;
    let dupInvCount = 0;

    const seenKeys = new Set<string>();
    for (const inv of apInvoices) {
      if (!inv.vendorInvoiceNo) continue;
      const key = `${inv.vendorName.toLowerCase()}::${inv.vendorInvoiceNo.toLowerCase()}`;
      if (seenKeys.has(key)) {
        dupInvCount += 1;
        exceptions.push({
          severity: 'HIGH',
          poNumber: inv.poNumber,
          message: `Duplicate vendor invoice ${inv.vendorInvoiceNo} detected for ${inv.vendorName}.`,
        });
      } else {
        seenKeys.add(key);
      }
    }

    const chains = purchaseOrders.map((po) => {
      const pr = po.prNumber ? purchaseRequisitions.find((p) => p.prNumber === po.prNumber) : undefined;
      const rfq = po.rfqNumber
        ? rfqs.find((r) => r.rfqNumber === po.rfqNumber)
        : po.prNumber
          ? rfqs.find((r) => r.prNumber === po.prNumber && r.vendorId === po.vendorId)
          : undefined;
      const gate = materialGatePasses.find((g) => g.linkedDocNo === po.poNumber && g.direction === 'INWARD_PO');
      const poGrns = grns.filter((g) => g.poNumber === po.poNumber);
      const primaryGrn = poGrns[0];
      const poQcs = poGrns
        .map((g) => qcLots.find((lot) => lot.lotNumber === g.qcLotNumber))
        .filter((q): q is NonNullable<typeof q> => Boolean(q));
      const qc = poQcs.find((q) => q.status === 'RELEASED') || poQcs[0];
      const poMatDocs = materialDocuments.filter((m) => m.poNumber === po.poNumber);
      const poInvoices = apInvoices.filter((inv) => inv.poNumber === po.poNumber);
      const primaryInv = poInvoices.find((i) => !i.paymentBlocked && i.status !== 'PAID') || poInvoices.find((i) => i.status === 'PAID') || poInvoices[0];
      const poPayments = vendorPayments.filter(
        (p) => p.poNumber === po.poNumber || poInvoices.some((inv) => p.billNumber === inv.billNumber)
      );
      const primaryPay = poPayments[0];

      if (gate && gate.status === 'EXPECTED') pendingGate += 1;
      for (const qItem of poQcs) {
        if (qItem.status !== 'RELEASED' && qItem.status !== 'REJECTED') pendingQc += 1;
      }
      for (const invItem of poInvoices) {
        if (invItem.paymentBlocked) {
          blockedInvoices += 1;
          exceptions.push({
            severity: 'HIGH',
            poNumber: po.poNumber,
            message: `AP Bill ${invItem.billNumber} blocked: ${invItem.blockReason || invItem.threeWayMatchStatus || 'MIRO hold'}.`,
          });
        }
      }

      if (primaryGrn && (!gate || gate.status === 'EXPECTED')) {
        exceptions.push({
          severity: 'MEDIUM',
          poNumber: po.poNumber,
          message: `GRN ${primaryGrn.grnNumber} posted before Security Gate inward was verified.`,
        });
      }
      for (const gItem of poGrns) {
        const gQc = qcLots.find((lot) => lot.lotNumber === gItem.qcLotNumber);
        const gInv = poInvoices.find((inv) => inv.grnNumber === gItem.grnNumber);
        if (gQc?.status === 'REJECTED' && gInv && gInv.status !== 'PAID' && !gInv.paymentBlocked) {
          exceptions.push({
            severity: 'HIGH',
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

      const nodes = [
        { label: 'PR', doc: pr?.prNumber || po.prNumber || 'Direct', status: pr?.status || (po.prNumber ? 'LINKED' : 'DIRECT_PO'), linked: Boolean(pr || po.prNumber) },
        { label: 'RFQ', doc: rfq?.rfqNumber || '—', status: rfq?.status || 'SKIPPED', linked: Boolean(rfq) },
        { label: 'PO', doc: po.poNumber, status: po.status, linked: true },
        { label: 'Gate', doc: gate?.gatePassNo || '—', status: gate?.status || 'PENDING', linked: Boolean(gate) },
        { label: 'GRN', doc: primaryGrn?.grnNumber || '—', status: primaryGrn?.status || 'PENDING', linked: Boolean(primaryGrn) },
        { label: 'QC', doc: qc?.lotNumber || '—', status: qc?.status || 'PENDING', linked: Boolean(qc) },
        { label: 'MATDOC', doc: poMatDocs[0]?.matDocNumber || primaryGrn?.matDocNumber || '—', status: poMatDocs.length > 0 ? `${poMatDocs.length} MVTs` : 'PENDING', linked: poMatDocs.length > 0 || Boolean(primaryGrn?.matDocNumber) },
        { label: 'MIRO/AP', doc: primaryInv?.billNumber || '—', status: primaryInv?.paymentBlocked ? `BLOCKED` : primaryInv?.threeWayMatchStatus || primaryInv?.status || 'PENDING', linked: Boolean(primaryInv) },
        { label: 'Payment', doc: primaryPay?.paymentDocNo || primaryInv?.utrNumber || '—', status: primaryPay?.status || (primaryInv?.status === 'PAID' ? 'PAID' : 'OPEN'), linked: Boolean(primaryPay || primaryInv?.status === 'PAID') },
      ];

      return { po, primaryGrn, primaryInv, qc, nodes };
    });

    const grIrOpenAmount = apInvoices
      .filter((i) => i.grnNumber && i.status !== 'PAID')
      .reduce((sum, i) => sum + Math.max(0, Number(i.totalPayable || i.amount || 0) - Number(i.paidAmount || 0)), 0);

    return {
      chains: chains.filter(
        (c) =>
          !q ||
          c.po.poNumber.toLowerCase().includes(q) ||
          (c.po.prNumber || '').toLowerCase().includes(q) ||
          c.po.vendorName.toLowerCase().includes(q) ||
          c.po.materialName.toLowerCase().includes(q) ||
          (c.primaryInv?.billNumber || '').toLowerCase().includes(q)
      ),
      completeChains,
      pendingGate,
      pendingQc,
      blockedInvoices,
      dupInvCount,
      grIrOpenAmount: Math.round(grIrOpenAmount * 100) / 100,
      exceptions,
    };
  }, [
    purchaseOrders,
    purchaseRequisitions,
    rfqs,
    materialGatePasses,
    grns,
    qcLots,
    materialDocuments,
    apInvoices,
    vendorPayments,
    q,
  ]);

  const openMiroModal = (inv: ApInvoice) => {
    const po = purchaseOrders.find((p) => p.poNumber === inv.poNumber);
    const grn = inv.grnNumber ? grns.find((g) => g.grnNumber === inv.grnNumber) : undefined;
    const qty = grn?.qtyReceived ?? po?.qty ?? 0;
    const unitPrice = po?.unitPrice ?? (qty > 0 ? Math.round((inv.amount / qty) * 100) / 100 : 0);
    const taxable = Math.round(qty * unitPrice * 100) / 100;
    const gst = po ? Math.round(((taxable * po.gstPct) / 100) * 100) / 100 : inv.gstAmount;
    setMiroForm({
      vendorInvoiceNo: inv.vendorInvoiceNo || '',
      billedQty: qty,
      billedUnitPrice: unitPrice,
      billedGst: gst,
      priceTolerancePct: 2,
    });
    setMiroTarget(inv);
  };

  const openPaymentModal = (inv: ApInvoice) => {
    const due = Math.max(0, Number(inv.totalPayable || inv.amount || 0) - Number(inv.paidAmount || 0));
    setPayForm({
      paymentAmount: Math.round(due * 100) / 100,
      paymentMethod: 'NEFT',
      utrNumber: '',
      bankReference: `BNK-${new Date().getFullYear()}`,
      paymentDate: new Date().toISOString().slice(0, 10),
    });
    setPayTarget(inv);
  };

  return (
    <div className="space-y-4">
      {/* Chain Integrity KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Complete Chains</div>
          <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-data mt-0.5">
            {summary.completeChains} / {purchaseOrders.length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pending Gate</div>
          <div className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-data mt-0.5">{summary.pendingGate}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pending QC</div>
          <div className="text-lg font-bold text-sky-600 dark:text-sky-400 tabular-data mt-0.5">{summary.pendingQc}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Blocked Invoices</div>
          <div className={`text-lg font-bold tabular-data mt-0.5 ${summary.blockedInvoices > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}`}>
            {summary.blockedInvoices}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">GR/IR Open Value</div>
          <div className="text-lg font-bold text-slate-900 dark:text-white tabular-data mt-0.5">
            ₹{summary.grIrOpenAmount.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Duplicate Inv Alerts</div>
          <div className={`text-lg font-bold tabular-data mt-0.5 ${summary.dupInvCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {summary.dupInvCount}
          </div>
        </div>
      </div>

      {/* Exception Banner */}
      {summary.exceptions.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5" />
            P2P Integrity Exceptions ({summary.exceptions.length})
          </div>
          <ul className="space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
            {summary.exceptions.slice(0, 6).map((ex, idx) => (
              <li key={`${ex.poNumber}-${idx}`} className="flex items-center gap-2">
                <span className={`font-mono font-bold ${ex.severity === 'HIGH' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  [{ex.severity}]
                </span>
                <span className="font-mono font-semibold">{ex.poNumber}</span>
                <span>{ex.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Horizontal Linked Document Chain per PO */}
      <div className="space-y-3">
        {summary.chains.map(({ po, primaryInv, nodes }) => {
          const remainingDue = primaryInv
            ? Math.max(0, Number(primaryInv.totalPayable || primaryInv.amount || 0) - Number(primaryInv.paidAmount || 0))
            : 0;
          return (
            <div
              key={po.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">{po.poNumber}</span>
                    <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">{po.vendorName}</span>
                    <span className="text-xs text-slate-500">· {po.materialName} ({po.qty} {po.uom})</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-data">
                    PO Value ₹{po.totalAmount.toLocaleString('en-IN')}
                    {po.receivedQty !== undefined ? ` · Received ${po.receivedQty} ${po.uom}` : ''}
                    {primaryInv?.vendorInvoiceNo ? ` · Vendor Inv: ${primaryInv.vendorInvoiceNo}` : ''}
                    {primaryInv && primaryInv.paidAmount ? ` · Paid ₹${primaryInv.paidAmount.toLocaleString('en-IN')}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {primaryInv && canEditFi && primaryInv.status !== 'PAID' && (
                    <button
                      type="button"
                      onClick={() => openMiroModal(primaryInv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 dark:border-sky-500 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap"
                    >
                      <FileCheck2 className="w-3 h-3" />
                      MIRO 3-Way Match
                    </button>
                  )}
                  {primaryInv && canApproveFi && primaryInv.status !== 'PAID' && !primaryInv.paymentBlocked && (
                    <button
                      type="button"
                      onClick={() => openPaymentModal(primaryInv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap"
                    >
                      <CreditCard className="w-3 h-3" />
                      Record Payment (₹{Math.round(remainingDue).toLocaleString('en-IN')})
                    </button>
                  )}
                  {primaryInv?.paymentBlocked && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded">
                      <ShieldAlert className="w-3 h-3" />
                      Payment Blocked
                    </span>
                  )}
                  {primaryInv?.status === 'PAID' && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Settled
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-stretch gap-1.5 overflow-x-auto pb-1">
                {nodes.map((node, idx) => (
                  <React.Fragment key={node.label}>
                    <div
                      className={`min-w-[104px] border rounded px-2 py-1.5 shrink-0 ${nodeStatusClasses(node.status, node.linked)}`}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">{node.label}</div>
                      <div className="text-[11px] font-mono font-semibold truncate mt-0.5">{node.doc}</div>
                      <div className="text-[10px] truncate opacity-90">{node.status.replace(/_/g, ' ')}</div>
                    </div>
                    {idx < nodes.length - 1 && (
                      <div className="flex items-center text-slate-400 shrink-0">
                        <ArrowRight className="w-3 h-3" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          );
        })}

        {summary.chains.length === 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md py-8 text-center text-xs text-slate-500">
            No procurement document chains match the active filter.
          </div>
        )}
      </div>

      {/* Modal: MIRO 3-Way Match */}
      {miroTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">MIRO 3-Way Invoice Verification</h3>
                <p className="text-[11px] text-slate-500 font-mono">{miroTarget.billNumber} · PO {miroTarget.poNumber}</p>
              </div>
              <button type="button" onClick={() => setMiroTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Vendor Invoice Number</label>
                <input
                  value={miroForm.vendorInvoiceNo}
                  onChange={(e) => setMiroForm({ ...miroForm, vendorInvoiceNo: e.target.value })}
                  placeholder="e.g., INV/2026-27/0482"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Billed Qty</label>
                <input
                  type="number"
                  value={miroForm.billedQty}
                  onChange={(e) => setMiroForm({ ...miroForm, billedQty: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Unit Price (₹)</label>
                <input
                  type="number"
                  value={miroForm.billedUnitPrice}
                  onChange={(e) => setMiroForm({ ...miroForm, billedUnitPrice: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">GST Amount (₹)</label>
                <input
                  type="number"
                  value={miroForm.billedGst}
                  onChange={(e) => setMiroForm({ ...miroForm, billedGst: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Price Tolerance (±%)</label>
                <input
                  type="number"
                  value={miroForm.priceTolerancePct}
                  onChange={(e) => setMiroForm({ ...miroForm, priceTolerancePct: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMiroTarget(null)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!miroForm.vendorInvoiceNo.trim()) return;
                  await verifyMiroInvoice({ apId: miroTarget.id, ...miroForm });
                  setMiroTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Verify & Post MIRO
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Record Vendor Payment */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Record Vendor Payment</h3>
                <p className="text-[11px] text-slate-500 font-mono">{payTarget.billNumber} · {payTarget.vendorName}</p>
              </div>
              <button type="button" onClick={() => setPayTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  value={payForm.paymentAmount}
                  onChange={(e) => setPayForm({ ...payForm, paymentAmount: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Payment Mode</label>
                <select
                  value={payForm.paymentMethod}
                  onChange={(e) =>
                    setPayForm({ ...payForm, paymentMethod: e.target.value as VendorPaymentRecord['paymentMethod'] })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="NEFT">NEFT</option>
                  <option value="RTGS">RTGS</option>
                  <option value="IMPS">IMPS</option>
                  <option value="BANK_TRANSFER">BANK TRANSFER</option>
                  <option value="CHEQUE">CHEQUE</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">UTR / Reference No.</label>
                <input
                  value={payForm.utrNumber}
                  onChange={(e) => setPayForm({ ...payForm, utrNumber: e.target.value })}
                  placeholder="Optional — auto-generated if blank"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Bank Ref</label>
                <input
                  value={payForm.bankReference}
                  onChange={(e) => setPayForm({ ...payForm, bankReference: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Payment Date</label>
                <input
                  type="date"
                  value={payForm.paymentDate}
                  onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayTarget(null)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await recordVendorPayment({
                    apId: payTarget.id,
                    paymentAmount: payForm.paymentAmount,
                    paymentMethod: payForm.paymentMethod,
                    utrNumber: payForm.utrNumber || undefined,
                    bankReference: payForm.bankReference || undefined,
                    paymentDate: payForm.paymentDate,
                  });
                  setPayTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
              >
                Post Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const SapMmLedgerObycPanel: React.FC<{ search: string }> = ({ search }) => {
  const { can, materialDocuments, poHistory, obycAccountRules, upsertObycRule } = useErp();
  const canApproveFi = can('fi', 'approve');
  const q = search.trim().toLowerCase();

  const [editingRule, setEditingRule] = useState<{
    transactionKey: ObycTransactionKey;
    movementType: string;
    valuationClass: string;
    companyCode: string;
    valuationGroupCode: string;
    glAccountCode: string;
    glAccountName: string;
    active: boolean;
  } | null>(null);

  const filteredMatDocs = materialDocuments.filter(
    (m) =>
      !q ||
      m.matDocNumber.toLowerCase().includes(q) ||
      (m.poNumber || '').toLowerCase().includes(q) ||
      m.materialName.toLowerCase().includes(q) ||
      m.movementType.toLowerCase().includes(q)
  );
  const filteredHistory = poHistory.filter(
    (h) =>
      !q ||
      h.poNumber.toLowerCase().includes(q) ||
      h.referenceDocNo.toLowerCase().includes(q) ||
      h.category.toLowerCase().includes(q)
  );
  const filteredObyc = obycAccountRules.filter(
    (r) =>
      !q ||
      r.transactionKey.toLowerCase().includes(q) ||
      r.glAccountCode.toLowerCase().includes(q) ||
      r.glAccountName.toLowerCase().includes(q) ||
      r.movementType.toLowerCase().includes(q)
  );

  const openEditRule = (r?: ObycAccountRule) => {
    setEditingRule({
      transactionKey: r?.transactionKey ?? 'BSX',
      movementType: r?.movementType ?? '*',
      valuationClass: r?.valuationClass ?? '3000',
      companyCode: r?.companyCode ?? '1000',
      valuationGroupCode: r?.valuationGroupCode ?? '0001',
      glAccountCode: r?.glAccountCode ?? '',
      glAccountName: r?.glAccountName ?? '',
      active: r?.active ?? true,
    });
  };

  return (
    <div className="space-y-6">
      {/* MATDOC S/4HANA Unified Movement Ledger */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#0A6ED1]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            MATDOC — Material Document Ledger ({filteredMatDocs.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">MATDOC No.</th>
                <th className="py-2 px-3">Mvt Type</th>
                <th className="py-2 px-3">PO / Ref</th>
                <th className="py-2 px-3">Material & Batch</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Value (INR)</th>
                <th className="py-2 px-3">FI Doc / Posting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredMatDocs.slice(0, 50).map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">{m.matDocNumber}</td>
                  <td className="py-2 px-3 font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">
                    {m.movementType} ({m.stockCategory})
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400">
                    {m.poNumber || '—'}
                    {m.grnNumber && <div className="text-[10px]">{m.grnNumber}</div>}
                  </td>
                  <td className="py-2 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{m.materialName}</div>
                    <div className="text-[10px] font-mono text-slate-500">{m.materialCode}{m.batchNumber ? ` · Batch ${m.batchNumber}` : ''}</div>
                  </td>
                  <td className="py-2 px-3 text-right tabular-data">{m.qtySigned.toLocaleString('en-IN')} {m.uom}</td>
                  <td className="py-2 px-3 text-right tabular-data font-medium">₹{m.amountLocal.toLocaleString('en-IN')}</td>
                  <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {m.fiDocNumber || 'Stock-only'} · {m.postingDate}
                  </td>
                </tr>
              ))}
              {filteredMatDocs.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-slate-500">
                    No material documents posted yet. Posting a GRN (101) or QC decision (321/344) creates entries here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EKBE PO History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            EKBE — Purchase Order History ({filteredHistory.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">PO No.</th>
                <th className="py-2 px-3">Event</th>
                <th className="py-2 px-3">Reference</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Amount (INR)</th>
                <th className="py-2 px-3">Date & Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredHistory.slice(0, 50).map((h) => (
                <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-semibold">{h.poNumber}</td>
                  <td className="py-2 px-3 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">{h.category}</td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400">
                    {h.referenceDocNo}
                    {h.note && <div className="text-[10px] font-sans text-slate-500">{h.note}</div>}
                  </td>
                  <td className="py-2 px-3 text-right tabular-data">{h.qty}</td>
                  <td className="py-2 px-3 text-right tabular-data font-medium">₹{h.amount.toLocaleString('en-IN')}</td>
                  <td className="py-2 px-3 text-[11px] text-slate-500">{h.postingDate} · {h.actorName}</td>
                </tr>
              ))}
              {filteredHistory.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                    No PO history events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Configurable OBYC Account Determination Rules */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              OBYC — Configurable GL Account Determination ({filteredObyc.length})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              All GRN, MIRO, and vendor payment postings resolve GL accounts dynamically from these rules.
            </p>
          </div>
          {canApproveFi && (
            <button
              type="button"
              onClick={() => openEditRule()}
              className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap"
            >
              Add / Update Rule
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">Tx Key</th>
                <th className="py-2 px-3">Mvt</th>
                <th className="py-2 px-3">Val. Class</th>
                <th className="py-2 px-3">GL Code</th>
                <th className="py-2 px-3">GL Account Name</th>
                <th className="py-2 px-3">Status</th>
                {canApproveFi && <th className="py-2 px-3 text-right">Edit</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredObyc.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{r.transactionKey}</td>
                  <td className="py-2 px-3 font-mono">{r.movementType}</td>
                  <td className="py-2 px-3 font-mono">{r.valuationClass}</td>
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">{r.glAccountCode}</td>
                  <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{r.glAccountName}</td>
                  <td className="py-2 px-3">
                    <span className={`font-semibold ${r.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                      {r.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  {canApproveFi && (
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditRule(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Edit OBYC Rule */}
      {editingRule && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Configure OBYC GL Mapping</h3>
              <button type="button" onClick={() => setEditingRule(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Transaction Key</label>
                <select
                  value={editingRule.transactionKey}
                  onChange={(e) =>
                    setEditingRule({ ...editingRule, transactionKey: e.target.value as ObycTransactionKey })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                >
                  {OBYC_TX_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Movement Type</label>
                <input
                  value={editingRule.movementType}
                  onChange={(e) => setEditingRule({ ...editingRule, movementType: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Valuation Class</label>
                <input
                  value={editingRule.valuationClass}
                  onChange={(e) => setEditingRule({ ...editingRule, valuationClass: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">GL Account Code</label>
                <input
                  value={editingRule.glAccountCode}
                  onChange={(e) => setEditingRule({ ...editingRule, glAccountCode: e.target.value })}
                  placeholder="e.g., 130150"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">GL Account Name</label>
                <input
                  value={editingRule.glAccountName}
                  onChange={(e) => setEditingRule({ ...editingRule, glAccountName: e.target.value })}
                  placeholder="e.g., Inventory — API Raw Material"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingRule(null)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!editingRule.glAccountCode.trim() || !editingRule.glAccountName.trim()) return;
                  await upsertObycRule(editingRule);
                  setEditingRule(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
