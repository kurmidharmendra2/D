import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FilePlus2,
  History,
  Printer,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  validateEwayBillFields,
  type EwayBillLineItem,
  type EwayBillRecord,
} from '../../config/enterprisePlatform.config';
import { QrCodeSvg } from './QrCodeSvg';
import { parseApiResponse } from '../../utils/safeFetchJson';

function BarcodeBarsSvg({ value, height = 42 }: { value: string; height?: number }) {
  const safe = value || 'UNVERIFIED-DRAFT';
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;
  for (let i = 0; i < Math.min(safe.length, 32); i++) {
    const code = safe.charCodeAt(i);
    const w1 = (code % 3) + 1;
    const gap = ((code >> 2) % 2) + 1;
    bars.push({ x: cursor, w: w1 });
    cursor += w1 + gap;
    bars.push({ x: cursor, w: ((code >> 3) % 2) + 1 });
    cursor += ((code >> 3) % 2) + 2;
  }
  const width = Math.max(160, cursor + 4);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-[260px] h-11 bg-white rounded border border-slate-200 px-1" aria-label={`Barcode ${safe}`}>
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={3} width={b.w} height={height - 6} fill="#0f172a" />
      ))}
    </svg>
  );
}

const formatInr = (val: number) =>
  Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function emptyLineItem(): EwayBillLineItem {
  return { description: '', hsnCode: '', qty: 1, uom: 'Nos', taxableValue: 0, cgstPct: 9, sgstPct: 9, igstPct: 0 };
}

export const EwayBillPrintView: React.FC = () => {
  const { authToken, activeOrgId, activeOrganisation, isGuestMode, can, arInvoices = [], materialGatePasses = [] } = useErp();
  const [bills, setBills] = useState<EwayBillRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewBills, setPreviewBills] = useState<EwayBillRecord[] | null>(null);
  const [historyBill, setHistoryBill] = useState<EwayBillRecord | null>(null);

  const canAdd = can('fi', 'add') || can('sd', 'add') || can('gate', 'add');
  const canPrint = can('fi', 'view') || can('sd', 'view') || can('gate', 'view');

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    ewayBillNo: '',
    validityDate: '',
    documentType: 'TAX_INVOICE' as EwayBillRecord['documentType'],
    documentNumber: '',
    documentDate: today,
    transactionType: 'REGULAR' as EwayBillRecord['transactionType'],
    supplyType: 'OUTWARD' as EwayBillRecord['supplyType'],
    subSupplyType: 'Supply',
    fromName: activeOrganisation?.name || '',
    fromGstin: activeOrganisation?.gstin || '',
    fromAddress: '',
    fromState: 'Madhya Pradesh',
    fromPincode: '',
    toName: '',
    toGstin: '',
    toAddress: '',
    toState: '',
    toPincode: '',
    transporterName: '',
    transporterId: '',
    transportMode: 'ROAD' as EwayBillRecord['transportMode'],
    vehicleNumber: '',
    distanceKm: 100,
    transportDocNo: '',
    transportDocDate: today,
    items: [emptyLineItem()],
  });

  const loadBills = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/erp/eway-bills?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ bills?: EwayBillRecord[] }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Unable to load E-Way Bills.');
      } else {
        setBills(Array.isArray(json.bills) ? json.bills : []);
      }
    } catch {
      setError('Network error while loading E-Way Bills.');
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId]);

  useEffect(() => {
    void loadBills();
  }, [loadBills]);

  const formTotals = useMemo(() => {
    let taxable = 0;
    let gst = 0;
    for (const it of form.items) {
      const t = Number(it.taxableValue || 0);
      taxable += t;
      gst += (t * (Number(it.cgstPct || 0) + Number(it.sgstPct || 0) + Number(it.igstPct || 0))) / 100;
    }
    return { taxable, gst, total: taxable + gst };
  }, [form.items]);

  const formValidationErrors = useMemo(() => validateEwayBillFields(form), [form]);

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (formValidationErrors.length > 0) {
      setError(formValidationErrors[0]);
      return;
    }
    try {
      const res = await fetch('/api/erp/eway-bills', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ ...form, orgId: activeOrgId }),
      });
      const json = await parseApiResponse<{ bill?: EwayBillRecord }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to save E-Way Bill record.');
        return;
      }
      setNotice(
        json.bill?.verificationStatus === 'PORTAL_VERIFIED'
          ? `Portal-verified E-Way Bill ${json.bill.ewayBillNo} saved.`
          : 'Unverified E-Way Bill draft saved (no fabricated EWB number assigned).'
      );
      setShowCreate(false);
      await loadBills();
    } catch {
      setError('Network error while saving E-Way Bill.');
    }
  };

  const logPrintAction = async (targetBills: EwayBillRecord[], mode: 'PRINT' | 'PDF_DOWNLOAD' | 'BATCH_PRINT') => {
    for (const b of targetBills) {
      try {
        await fetch(`/api/erp/eway-bills/${encodeURIComponent(b.id)}/print-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ mode, orgId: activeOrgId }),
        });
      } catch {
        // non-blocking print history ping
      }
    }
    await loadBills();
  };

  const handleBrowserPrint = async (targetBills: EwayBillRecord[], mode: 'PRINT' | 'BATCH_PRINT') => {
    setPreviewBills(targetBills);
    setTimeout(() => {
      window.print();
      void logPrintAction(targetBills, mode);
    }, 150);
  };

  const handleDownloadPdf = async (targetBills: EwayBillRecord[]) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    targetBills.forEach((bill, index) => {
      if (index > 0) doc.addPage();
      if (isGuestMode) {
        doc.setTextColor(220, 220, 220);
        doc.setFontSize(46);
        doc.text('DEMO DRAFT', 105, 160, { align: 'center', angle: 35 });
      }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text('E-WAY BILL — PRINT FORMAT (A4)', 14, 16);
      doc.setFontSize(9);
      doc.text(
        bill.verificationStatus === 'PORTAL_VERIFIED'
          ? `STATUS: PORTAL VERIFIED | EWB NO: ${bill.ewayBillNo}`
          : 'STATUS: UNVERIFIED DRAFT (NO GOVERNMENT EWB NUMBER ISSUED)',
        14,
        22
      );
      doc.text(`Organisation: ${activeOrganisation?.name || bill.fromName}  |  GSTIN: ${bill.fromGstin}`, 14, 28);
      doc.text(`Document: ${bill.documentType} ${bill.documentNumber} (${bill.documentDate})`, 14, 34);
      doc.text(`Generated: ${bill.generatedDate || '—'}  |  Valid Upto: ${bill.validityDate || '—'}`, 14, 40);
      doc.text(`Supply: ${bill.supplyType} / ${bill.subSupplyType}  |  Txn: ${bill.transactionType}`, 14, 46);

      autoTable(doc, {
        startY: 52,
        head: [['From (Consignor)', 'To (Consignee)']],
        body: [
          [
            `${bill.fromName}\nGSTIN: ${bill.fromGstin}\n${bill.fromAddress || ''}\n${bill.fromState || ''} ${bill.fromPincode || ''}`,
            `${bill.toName}\nGSTIN: ${bill.toGstin}\n${bill.toAddress || ''}\n${bill.toState || ''} ${bill.toPincode || ''}`,
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 8 },
      });

      const afterPartyY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 85;
      autoTable(doc, {
        startY: afterPartyY + 4,
        head: [['Description', 'HSN', 'Qty', 'UOM', 'Taxable (INR)', 'CGST%', 'SGST%', 'IGST%']],
        body: bill.items.map((it) => [
          it.description,
          it.hsnCode,
          String(it.qty),
          it.uom,
          formatInr(it.taxableValue),
          String(it.cgstPct),
          String(it.sgstPct),
          String(it.igstPct),
        ]),
        theme: 'grid',
        styles: { fontSize: 8 },
      });

      const afterItemsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;
      doc.setFontSize(9);
      doc.text(
        `Total Taxable: INR ${formatInr(bill.totalTaxableValue)}   |   Total GST: INR ${formatInr(bill.totalGstAmount)}   |   Total Value: INR ${formatInr(bill.totalInvoiceValue)}`,
        14,
        afterItemsY + 8
      );
      doc.text(
        `Transport: ${bill.transportMode}  |  Vehicle: ${bill.vehicleNumber || '—'}  |  Distance: ${bill.distanceKm} km`,
        14,
        afterItemsY + 15
      );
      doc.text(
        `Transporter: ${bill.transporterName || '—'} (${bill.transporterId || '—'})  |  LR/Doc: ${bill.transportDocNo || '—'} (${bill.transportDocDate || '—'})`,
        14,
        afterItemsY + 21
      );
    });
    doc.save(
      targetBills.length === 1
        ? `EWayBill-${targetBills[0].ewayBillNo || targetBills[0].documentNumber || targetBills[0].id}.pdf`
        : `EWayBill-Batch-${targetBills.length}.pdf`
    );
    await logPrintAction(targetBills, 'PDF_DOWNLOAD');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectedBills = bills.filter((b) => selectedIds.includes(b.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            E-Way Bill — Professional A4 Printing & Verification
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mandatory field validation, QR/barcode print layout, batch printing, PDF export, and print audit trail. Unverified drafts never carry fabricated government EWB numbers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadBills()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {selectedBills.length > 0 && canPrint && (
            <>
              <button
                type="button"
                onClick={() => void handleBrowserPrint(selectedBills, 'BATCH_PRINT')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 dark:bg-slate-700 text-white hover:bg-slate-700"
              >
                <Printer className="w-3.5 h-3.5" />
                Batch Print ({selectedBills.length})
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPdf(selectedBills)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Download className="w-3.5 h-3.5" />
                Batch PDF ({selectedBills.length})
              </button>
            </>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New E-Way Bill
            </button>
          )}
        </div>
      </div>

      {isGuestMode && (
        <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          Guest Sandbox active — all A4 prints and PDFs automatically include a DEMO watermark.
        </div>
      )}
      <div className="flex items-center justify-between gap-2 text-xs text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-lg px-3 py-2">
        <span>
          <strong>Centralized in Finance & Accounting (Finance &amp; GST):</strong> Connected to Sales & Distribution Outbound Deliveries, PGI Material Documents &amp; GST Invoices. Live NIC/IRP portal API credentials required for automatic IRN/EWB generation.
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-2.5 text-left w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all E-Way Bills"
                    checked={bills.length > 0 && selectedIds.length === bills.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? bills.map((b) => b.id) : [])}
                  />
                </th>
                <th className="p-2.5 text-left font-semibold">EWB No. / Status</th>
                <th className="p-2.5 text-left font-semibold">Document</th>
                <th className="p-2.5 text-left font-semibold">From → To GSTIN</th>
                <th className="p-2.5 text-left font-semibold">Transport / Vehicle</th>
                <th className="p-2.5 text-right font-semibold">Invoice Value</th>
                <th className="p-2.5 text-center font-semibold">Prints</th>
                <th className="p-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500 dark:text-slate-400">
                    No E-Way Bills recorded yet. Use <strong>New E-Way Bill</strong> to prepare an A4 print draft or record a NIC portal-verified bill.
                  </td>
                </tr>
              ) : (
                bills.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(b.id)}
                        onChange={() => toggleSelect(b.id)}
                        aria-label={`Select ${b.documentNumber}`}
                      />
                    </td>
                    <td className="p-2.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {b.ewayBillNo || 'DRAFT — NO EWB NO.'}
                      </div>
                      <span
                        className={`inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          b.verificationStatus === 'PORTAL_VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {b.verificationStatus === 'PORTAL_VERIFIED' ? 'PORTAL VERIFIED' : 'UNVERIFIED DRAFT'}
                      </span>
                    </td>
                    <td className="p-2.5 text-slate-700 dark:text-slate-300">
                      <div className="font-medium">{b.documentNumber}</div>
                      <div className="text-[11px] text-slate-500">{b.documentType} · {b.documentDate}</div>
                    </td>
                    <td className="p-2.5 text-slate-700 dark:text-slate-300">
                      <div className="font-mono text-[11px]">{b.fromGstin}</div>
                      <div className="font-mono text-[11px] text-slate-500">→ {b.toGstin}</div>
                    </td>
                    <td className="p-2.5 text-slate-700 dark:text-slate-300">
                      <div>{b.transportMode} · {b.vehicleNumber || '—'}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{b.distanceKm} km</div>
                    </td>
                    <td className="p-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      ₹ {formatInr(b.totalInvoiceValue)}
                    </td>
                    <td className="p-2.5 text-center tabular-nums text-slate-600 dark:text-slate-300">
                      {b.printHistory?.length || 0}
                    </td>
                    <td className="p-2.5 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => setPreviewBills([b])}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Preview A4
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadPdf([b])}
                        className="px-2 py-1 text-[11px] font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryBill(b)}
                        className="p-1 text-slate-500 hover:text-indigo-600"
                        title="Print History"
                      >
                        <History className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Prepare E-Way Bill (Verified Portal Entry or Draft)</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBill} className="p-5 space-y-4 text-xs">
              {arInvoices.length > 0 && (
                <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-lg p-3 space-y-1.5">
                  <div className="font-semibold text-indigo-900 dark:text-indigo-200 text-[11px]">
                    Auto-Fill from Finance & Accounting AR / GST Invoice (Zero Duplicate Entry)
                  </div>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const inv = arInvoices.find((a) => a.id === e.target.value);
                      if (!inv) return;
                      const gp = materialGatePasses.find(
                        (g) => g.direction === 'OUTWARD_DISPATCH' && (g.linkedDocNo === inv.challanNumber || g.linkedDocNo === inv.soNumber)
                      );
                      const gstPct = inv.taxableAmount > 0 ? Math.round((inv.gstAmount / inv.taxableAmount) * 100) : 18;
                      setForm((prev) => ({
                        ...prev,
                        documentType: 'TAX_INVOICE',
                        documentNumber: inv.invoiceNumber,
                        toName: inv.customerName,
                        toGstin: inv.customerGstin || prev.toGstin,
                        vehicleNumber: gp?.vehicleNumber || prev.vehicleNumber,
                        transporterName: gp?.transporterName || prev.transporterName,
                        transporterId: gp?.transporterGstin || prev.transporterId,
                        transportDocNo: gp?.lrDocketNo || inv.challanNumber || prev.transportDocNo,
                        items: [
                          {
                            description: `Goods against ${inv.soNumber || inv.invoiceNumber}`,
                            hsnCode: prev.items[0]?.hsnCode || '30049099',
                            qty: 1,
                            uom: 'Lot',
                            taxableValue: inv.taxableAmount,
                            cgstPct: Math.round(gstPct / 2),
                            sgstPct: gstPct - Math.round(gstPct / 2),
                            igstPct: 0,
                          },
                        ],
                      }));
                    }}
                    className="w-full rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                  >
                    <option value="">-- Select AR Invoice to auto-populate --</option>
                    {arInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} | {inv.customerName} | GSTIN: {inv.customerGstin || '—'} | ₹{formatInr(inv.totalReceivable)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Portal EWB No. (leave blank for Draft)</span>
                  <input
                    value={form.ewayBillNo}
                    onChange={(e) => setForm({ ...form, ewayBillNo: e.target.value })}
                    placeholder="12-digit NIC EWB No. (optional)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Document Number *</span>
                  <input
                    required
                    value={form.documentNumber}
                    onChange={(e) => setForm({ ...form, documentNumber: e.target.value })}
                    placeholder="INV-2026-001"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Document Date *</span>
                  <input
                    required
                    type="date"
                    value={form.documentDate}
                    onChange={(e) => setForm({ ...form, documentDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Document Type</span>
                  <select
                    value={form.documentType}
                    onChange={(e) => setForm({ ...form, documentType: e.target.value as EwayBillRecord['documentType'] })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                  >
                    <option value="TAX_INVOICE">Tax Invoice</option>
                    <option value="DELIVERY_CHALLAN">Delivery Challan</option>
                    <option value="BILL_OF_SUPPLY">Bill of Supply</option>
                    <option value="JOB_WORK">Job Work</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Supply Type</span>
                  <select
                    value={form.supplyType}
                    onChange={(e) => setForm({ ...form, supplyType: e.target.value as EwayBillRecord['supplyType'] })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                  >
                    <option value="OUTWARD">Outward</option>
                    <option value="INWARD">Inward</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Valid Upto (Portal Date)</span>
                  <input
                    type="date"
                    value={form.validityDate}
                    onChange={(e) => setForm({ ...form, validityDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Consignor (From)</div>
                  <input required placeholder="Legal Name *" value={form.fromName} onChange={(e) => setForm({ ...form, fromName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                  <input required placeholder="15-char GSTIN *" value={form.fromGstin} onChange={(e) => setForm({ ...form, fromGstin: e.target.value.toUpperCase() })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                  <input placeholder="Address" value={form.fromAddress} onChange={(e) => setForm({ ...form, fromAddress: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="State" value={form.fromState} onChange={(e) => setForm({ ...form, fromState: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                    <input placeholder="Pincode" value={form.fromPincode} onChange={(e) => setForm({ ...form, fromPincode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Consignee (To)</div>
                  <input required placeholder="Legal Name *" value={form.toName} onChange={(e) => setForm({ ...form, toName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                  <input required placeholder="15-char GSTIN *" value={form.toGstin} onChange={(e) => setForm({ ...form, toGstin: e.target.value.toUpperCase() })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                  <input placeholder="Address" value={form.toAddress} onChange={(e) => setForm({ ...form, toAddress: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="State" value={form.toState} onChange={(e) => setForm({ ...form, toState: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                    <input placeholder="Pincode" value={form.toPincode} onChange={(e) => setForm({ ...form, toPincode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <select value={form.transportMode} onChange={(e) => setForm({ ...form, transportMode: e.target.value as EwayBillRecord['transportMode'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="ROAD">Road</option>
                  <option value="RAIL">Rail</option>
                  <option value="AIR">Air</option>
                  <option value="SHIP">Ship</option>
                </select>
                <input placeholder="Vehicle No. (e.g. MP09AB1234)" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" min={1} placeholder="Distance km *" value={form.distanceKm} onChange={(e) => setForm({ ...form, distanceKm: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
                <input placeholder="LR / Transport Doc No." value={form.transportDocNo} onChange={(e) => setForm({ ...form, transportDocNo: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input placeholder="Transporter Name" value={form.transporterName} onChange={(e) => setForm({ ...form, transporterName: e.target.value })} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input placeholder="Transporter ID (GSTIN)" value={form.transporterId} onChange={(e) => setForm({ ...form, transporterId: e.target.value.toUpperCase() })} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Line Items (HSN & GST)</span>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, items: [...form.items, emptyLineItem()] })}
                    className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                  >
                    + Add Item
                  </button>
                </div>
                {form.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input placeholder="Description *" value={item.description} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, description: e.target.value }; setForm({ ...form, items: next }); }} className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
                    <input placeholder="HSN *" value={item.hsnCode} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, hsnCode: e.target.value }; setForm({ ...form, items: next }); }} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
                    <input type="number" min={0.01} step="0.01" placeholder="Qty" value={item.qty} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, qty: Number(e.target.value) }; setForm({ ...form, items: next }); }} className="col-span-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums" />
                    <input placeholder="UOM" value={item.uom} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, uom: e.target.value }; setForm({ ...form, items: next }); }} className="col-span-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
                    <input type="number" min={0} step="0.01" placeholder="Taxable" value={item.taxableValue} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, taxableValue: Number(e.target.value) }; setForm({ ...form, items: next }); }} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums" />
                    <input type="number" min={0} placeholder="C%" value={item.cgstPct} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, cgstPct: Number(e.target.value) }; setForm({ ...form, items: next }); }} className="col-span-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1 tabular-nums" title="CGST %" />
                    <input type="number" min={0} placeholder="S%" value={item.sgstPct} onChange={(e) => { const next = [...form.items]; next[idx] = { ...item, sgstPct: Number(e.target.value) }; setForm({ ...form, items: next }); }} className="col-span-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1 tabular-nums" title="SGST %" />
                    <button type="button" disabled={form.items.length === 1} onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })} className="col-span-1 text-rose-500 disabled:opacity-30 flex justify-center">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="text-right font-mono text-xs text-slate-700 dark:text-slate-300 pt-1 tabular-nums">
                  Taxable: ₹ {formatInr(formTotals.taxable)} · GST: ₹ {formatInr(formTotals.gst)} · <strong>Total: ₹ {formatInr(formTotals.total)}</strong>
                </div>
              </div>

              {formValidationErrors.length > 0 && (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5 text-[11px] text-amber-800 dark:text-amber-200">
                  <strong>Mandatory checks pending:</strong> {formValidationErrors.slice(0, 3).join(' · ')}
                  {formValidationErrors.length > 3 ? ` (+${formValidationErrors.length - 3} more)` : ''}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700">Save E-Way Bill</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* A4 Print Preview Modal */}
      {previewBills && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex flex-col">
          <div className="no-print flex items-center justify-between px-5 py-3 bg-slate-900 text-white border-b border-slate-700">
            <span className="text-sm font-semibold">A4 Print Preview ({previewBills.length} document{previewBills.length > 1 ? 's' : ''})</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  window.print();
                  void logPrintAction(previewBills, previewBills.length > 1 ? 'BATCH_PRINT' : 'PRINT');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-indigo-600 hover:bg-indigo-500"
              >
                <Printer className="w-3.5 h-3.5" /> Print A4
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPdf(previewBills)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-500"
              >
                <Download className="w-3.5 h-3.5" /> Download PDF
              </button>
              <button type="button" onClick={() => setPreviewBills(null)} className="p-1.5 rounded hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div id="printable-area" className="flex-1 overflow-y-auto p-6 bg-slate-200 dark:bg-slate-950 space-y-6">
            {previewBills.map((bill, idx) => (
              <div key={bill.id} className={`relative mx-auto bg-white text-slate-900 shadow-lg w-[210mm] min-h-[270mm] p-[12mm] text-[11px] leading-snug ${idx > 0 ? 'break-before-page' : ''}`}>
                {isGuestMode && (
                  <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-10">
                    <span className="text-7xl font-black tracking-widest -rotate-45 text-slate-900">DEMO</span>
                  </div>
                )}
                <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                  <div>
                    <div className="text-lg font-black tracking-tight">{activeOrganisation?.name || bill.fromName}</div>
                    <div className="text-[11px] font-mono">GSTIN: {bill.fromGstin}</div>
                    <div className="mt-1 inline-block text-[10px] font-bold uppercase px-2 py-0.5 border border-slate-900">
                      {bill.verificationStatus === 'PORTAL_VERIFIED' ? 'PORTAL VERIFIED E-WAY BILL' : 'UNVERIFIED DRAFT — NOT FOR STATUTORY TRANSIT'}
                    </div>
                  </div>
                  <div className="text-right">
                    <QrCodeSvg value={bill.qrPayload || `EWB|${bill.ewayBillNo || 'DRAFT'}|${bill.fromGstin}|${bill.documentNumber}|${bill.totalInvoiceValue}`} size={76} />
                    <div className="font-mono text-[10px] mt-1">{bill.ewayBillNo || 'NO EWB NUMBER'}</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 border-b border-slate-300 py-2.5">
                  <div><span className="text-slate-500">E-Way Bill No:</span> <strong className="font-mono">{bill.ewayBillNo || 'DRAFT'}</strong></div>
                  <div><span className="text-slate-500">Generated:</span> {bill.generatedDate || '—'}</div>
                  <div><span className="text-slate-500">Valid Upto:</span> {bill.validityDate || '—'}</div>
                  <div><span className="text-slate-500">Document:</span> <strong>{bill.documentNumber}</strong> ({bill.documentType})</div>
                  <div><span className="text-slate-500">Doc Date:</span> {bill.documentDate}</div>
                  <div><span className="text-slate-500">Supply:</span> {bill.supplyType} / {bill.subSupplyType}</div>
                </div>

                <div className="grid grid-cols-2 gap-4 py-3 border-b border-slate-300">
                  <div className="border border-slate-300 p-2.5">
                    <div className="font-bold uppercase text-[10px] text-slate-500">From (Consignor)</div>
                    <div className="font-bold">{bill.fromName}</div>
                    <div className="font-mono">GSTIN: {bill.fromGstin}</div>
                    <div>{bill.fromAddress}</div>
                    <div>{bill.fromState} {bill.fromPincode}</div>
                  </div>
                  <div className="border border-slate-300 p-2.5">
                    <div className="font-bold uppercase text-[10px] text-slate-500">To (Consignee)</div>
                    <div className="font-bold">{bill.toName}</div>
                    <div className="font-mono">GSTIN: {bill.toGstin}</div>
                    <div>{bill.toAddress}</div>
                    <div>{bill.toState} {bill.toPincode}</div>
                  </div>
                </div>

                <table className="w-full border-collapse border border-slate-400 mt-3 text-[10px]">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="border border-slate-400 p-1.5 text-left">Description</th>
                      <th className="border border-slate-400 p-1.5 text-left">HSN</th>
                      <th className="border border-slate-400 p-1.5 text-right">Qty</th>
                      <th className="border border-slate-400 p-1.5 text-left">UOM</th>
                      <th className="border border-slate-400 p-1.5 text-right">Taxable</th>
                      <th className="border border-slate-400 p-1.5 text-right">CGST%</th>
                      <th className="border border-slate-400 p-1.5 text-right">SGST%</th>
                      <th className="border border-slate-400 p-1.5 text-right">IGST%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.items.map((it, i) => (
                      <tr key={i}>
                        <td className="border border-slate-400 p-1.5">{it.description}</td>
                        <td className="border border-slate-400 p-1.5 font-mono">{it.hsnCode}</td>
                        <td className="border border-slate-400 p-1.5 text-right tabular-nums">{it.qty}</td>
                        <td className="border border-slate-400 p-1.5">{it.uom}</td>
                        <td className="border border-slate-400 p-1.5 text-right tabular-nums">{formatInr(it.taxableValue)}</td>
                        <td className="border border-slate-400 p-1.5 text-right tabular-nums">{it.cgstPct}</td>
                        <td className="border border-slate-400 p-1.5 text-right tabular-nums">{it.sgstPct}</td>
                        <td className="border border-slate-400 p-1.5 text-right tabular-nums">{it.igstPct}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end gap-6 mt-2 font-mono text-[11px] tabular-nums">
                  <span>Taxable: ₹ {formatInr(bill.totalTaxableValue)}</span>
                  <span>GST: ₹ {formatInr(bill.totalGstAmount)}</span>
                  <strong>Total: ₹ {formatInr(bill.totalInvoiceValue)}</strong>
                </div>

                <div className="mt-4 border border-slate-300 p-2.5 grid grid-cols-2 gap-2">
                  <div><span className="text-slate-500">Transport Mode:</span> <strong>{bill.transportMode}</strong></div>
                  <div><span className="text-slate-500">Approx Distance:</span> <strong>{bill.distanceKm} km</strong></div>
                  <div><span className="text-slate-500">Vehicle No:</span> <strong className="font-mono">{bill.vehicleNumber || '—'}</strong></div>
                  <div><span className="text-slate-500">LR / Doc No:</span> {bill.transportDocNo || '—'} ({bill.transportDocDate || '—'})</div>
                  <div className="col-span-2"><span className="text-slate-500">Transporter:</span> {bill.transporterName || '—'} ({bill.transporterId || '—'})</div>
                </div>

                <div className="mt-6 flex items-end justify-between">
                  <div>
                    <BarcodeBarsSvg value={bill.ewayBillNo || bill.documentNumber || bill.id} />
                    <div className="text-[9px] text-slate-500 mt-1">Ref: {bill.id} · Print count: {(bill.printHistory?.length || 0) + 1}</div>
                  </div>
                  <div className="text-right text-[10px]">
                    <div className="h-10" />
                    <div className="border-t border-slate-800 pt-1 px-4 font-semibold">Authorized Signatory</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Print History Modal */}
      {historyBill && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-lg w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Print Audit History — {historyBill.documentNumber}</h3>
              <button type="button" onClick={() => setHistoryBill(null)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            {(historyBill.printHistory || []).length === 0 ? (
              <p className="text-xs text-slate-500">No print or PDF downloads recorded yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
                {historyBill.printHistory.map((h, i) => (
                  <div key={i} className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                    <span><strong>{h.mode}</strong> · {h.printedByName}</span>
                    <span className="text-slate-500 tabular-nums">{new Date(h.printedAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
