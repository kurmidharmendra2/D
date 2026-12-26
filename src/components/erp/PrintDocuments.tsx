import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, QrCode, ShieldCheck, X } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  GoodsReceiptNote,
  LabelTemplateSizeKey,
  Organisation,
  PrintPaperPresetKey,
  PurchaseOrder,
  Vendor,
} from '../../types/erp';
import { QrCodeSvg } from './QrCodeSvg';
import { useErp } from '../../context/ErpContext';
import { stampDemoWatermark } from '../../utils/erpPdfExcel';
import {
  downloadRawPrinterFile,
  generateEscPosSlip,
  generateZplLabel,
  PRINT_PAPER_PRESETS,
  transmitThermalPayload,
  type LabelPlaceholderValues,
} from '../../utils/thermalPrintEngine';

/**
 * Dynamically injects an exact @page { size: ...; margin: ...; } stylesheet for the selected print preset.
 */
export function usePrintPagePreset(presetKey: PrintPaperPresetKey) {
  useEffect(() => {
    const preset = PRINT_PAPER_PRESETS[presetKey];
    const styleId = 'erp-dynamic-page-preset';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = `@media print { ${preset.pageCss} #printable-area { width: ${preset.widthCss} !important; ${preset.heightCss ? `height: ${preset.heightCss} !important;` : ''} } }`;
    return () => {
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
    };
  }, [presetKey]);
}

interface PrintModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  onDownloadPdf?: () => void;
  extraControls?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
  defaultPreset?: PrintPaperPresetKey;
  allowMultiPage?: boolean;
  thermalPayloadBuilder?: (presetKey: PrintPaperPresetKey, dpi: 203 | 300) => {
    payload: string | Uint8Array;
    fileName: string;
  } | null;
}

const PrintModalShell: React.FC<PrintModalShellProps> = ({
  title,
  subtitle,
  onClose,
  onDownloadPdf,
  extraControls,
  children,
  maxWidthClass = 'max-w-4xl',
  defaultPreset = 'A4_PORTRAIT',
  allowMultiPage = false,
  thermalPayloadBuilder,
}) => {
  const { isGuestMode } = useErp();
  const [presetKey, setPresetKey] = useState<PrintPaperPresetKey>(defaultPreset);
  const [dpi, setDpi] = useState<203 | 300>(203);
  const [thermalMsg, setThermalMsg] = useState<string>('');
  const preset = PRINT_PAPER_PRESETS[presetKey];

  usePrintPagePreset(presetKey);

  const handleDownload = () => {
    if (!onDownloadPdf) return;
    onDownloadPdf();
  };

  const handleDirectThermal = async () => {
    if (!thermalPayloadBuilder) return;
    const built = thermalPayloadBuilder(presetKey, dpi);
    if (!built) {
      setThermalMsg('Select a thermal label (50×25..100×150mm) or 80mm roll preset for raw thermal output.');
      return;
    }
    const res = await transmitThermalPayload({
      payload: built.payload,
      fallbackFileName: built.fileName,
    });
    setThermalMsg(res.message);
  };

  const handleDownloadRaw = () => {
    if (!thermalPayloadBuilder) return;
    const built = thermalPayloadBuilder(presetKey, dpi);
    if (!built) {
      setThermalMsg('Select a thermal label (50×25..100×150mm) or 80mm roll preset to download raw commands.');
      return;
    }
    downloadRawPrinterFile(built.payload, built.fileName);
    setThermalMsg(`Downloaded ${built.fileName}.`);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
      <div
        className={`relative w-full ${maxWidthClass} rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-6 print:my-0 print:border-0 print:shadow-none print:max-w-none`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#354A5F] px-4 py-3 text-white print:hidden no-print">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">{title}</h3>
            {subtitle && <p className="text-[11px] text-slate-200">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {extraControls}
            <select
              value={presetKey}
              onChange={(e) => {
                setPresetKey(e.target.value as PrintPaperPresetKey);
                setThermalMsg('');
              }}
              aria-label="Paper or label size preset"
              className="rounded bg-white px-2 py-1 text-[11px] font-semibold text-slate-900"
            >
              {Object.values(PRINT_PAPER_PRESETS).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.shortLabel}
                </option>
              ))}
            </select>
            {preset.isThermalLabel && (
              <select
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value) === 300 ? 300 : 203)}
                aria-label="Printer DPI"
                className="rounded bg-white px-1.5 py-1 text-[11px] font-semibold text-slate-900"
              >
                <option value={203}>203 DPI</option>
                <option value={300}>300 DPI</option>
              </select>
            )}
            {thermalPayloadBuilder && (preset.isThermalLabel || preset.isEscPosRoll) && (
              <>
                <button
                  type="button"
                  onClick={() => void handleDirectThermal()}
                  className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                >
                  <Printer className="h-3.5 w-3.5" /> Direct Thermal Print ({preset.isEscPosRoll ? 'ESC/POS' : 'ZPL'})
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRaw}
                  className="inline-flex items-center gap-1 rounded bg-slate-700 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-600"
                >
                  <Download className="h-3 w-3" /> {preset.isEscPosRoll ? '.prn' : '.zpl'}
                </button>
              </>
            )}
            {onDownloadPdf && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" /> Export PDF
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded bg-[#0A6ED1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#085CAF]"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className="rounded p-1.5 text-slate-200 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {thermalMsg && (
          <div className="bg-sky-50 border-b border-sky-200 px-4 py-1.5 text-[11px] font-medium text-sky-900 print:hidden no-print">
            {thermalMsg}
          </div>
        )}
        <div className="relative p-6 print:p-0">
          <div
            id="printable-area"
            data-label-fixed={preset.isThermalLabel ? 'true' : 'false'}
            className={`relative ${allowMultiPage && !preset.isThermalLabel ? 'allow-multipage' : ''}`}
          >
            {isGuestMode && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden select-none"
              >
                <span className="-rotate-35 text-7xl sm:text-8xl font-black tracking-[0.28em] text-rose-600/20 border-4 border-rose-600/20 px-8 py-2 rounded-lg">
                  DEMO
                </span>
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
void stampDemoWatermark;

// ---------------- 1. FORMATTED PURCHASE ORDER PRINT ----------------
export const PrintablePoModal: React.FC<{
  po: PurchaseOrder;
  org: Organisation | null;
  vendor?: Vendor;
  onClose: () => void;
}> = ({ po, org, vendor, onClose }) => {
  const subtotal = Math.round(po.qty * po.unitPrice * 100) / 100;
  const gstAmt = Math.round(((subtotal * po.gstPct) / 100) * 100) / 100;
  const grandTotal = po.totalAmount || subtotal + gstAmt;

  const exportPoPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFillColor(53, 74, 95);
    doc.rect(0, 0, 595, 70, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.text('PURCHASE ORDER', 40, 32);
    doc.setFontSize(9);
    doc.text(`${org?.name ?? 'Enterprise ERP'} (${org?.organisation_id ?? po.organisation_id})  |  GSTIN: ${org?.gstin ?? 'N/A'}`, 40, 50);

    doc.setTextColor(15, 23, 42);
    autoTable(doc, {
      startY: 86,
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [30, 41, 59] },
      head: [['PO Reference', 'Value', 'Vendor Details', 'Value']],
      body: [
        ['PO Number', po.poNumber, 'Vendor Name', po.vendorName],
        ['PR Reference', po.prNumber || 'Direct PO', 'Vendor GSTIN', vendor?.gstin || 'Registered'],
        ['Expected Delivery', po.expectedDate, 'Status', po.status],
        ['Organisation City', org?.city || 'Plant HQ', 'Currency', 'INR'],
      ],
    });

    const midY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 200;
    autoTable(doc, {
      startY: midY + 14,
      styles: { fontSize: 9, cellPadding: 6 },
      headStyles: { fillColor: [10, 110, 209] },
      head: [['#', 'Material Code', 'Description', 'Qty', 'UOM', 'Rate (INR)', 'Tax %', 'Line Total']],
      body: [
        [
          '1',
          po.materialCode,
          po.materialName,
          po.qty,
          po.uom,
          po.unitPrice.toLocaleString('en-IN'),
          `${po.gstPct}%`,
          subtotal.toLocaleString('en-IN'),
        ],
      ],
    });

    const sumY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300;
    autoTable(doc, {
      startY: sumY + 12,
      margin: { left: 320 },
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [30, 41, 59] },
      head: [['Summary', 'Amount (INR)']],
      body: [
        ['Taxable Subtotal', `INR ${subtotal.toLocaleString('en-IN')}`],
        [`GST (${po.gstPct}%)`, `INR ${gstAmt.toLocaleString('en-IN')}`],
        ['Grand Total', `INR ${grandTotal.toLocaleString('en-IN')}`],
      ],
    });

    const footY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 420;
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Terms: Supply strictly as per approved specification, CoA, and batch traceability requirements.', 40, footY + 26);
    doc.text('Prepared By: Procurement Desk', 40, footY + 62);
    const approvalLabel = po.status === 'APPROVED' || po.status === 'GATE_NOTIFIED' || po.status === 'GRN_POSTED' || po.status === 'CLOSED'
      ? `Approved (${po.status.replace(/_/g, ' ')})`
      : 'Pending Digital Sign-off';
    doc.text(`Approved By: ${approvalLabel}`, 320, footY + 62);
    stampDemoWatermark(doc);
    doc.save(`PO_${po.poNumber}.pdf`);
  };

  return (
    <PrintModalShell
      title={`Purchase Order — ${po.poNumber}`}
      subtitle="Formatted printable PO with GST breakdown & digital approval block"
      onClose={onClose}
      onDownloadPdf={exportPoPdf}
    >
      <div className="space-y-5 text-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0A6ED1] pb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#0A6ED1]">
              Purchase Order Document
            </p>
            <h1 className="text-xl font-bold text-slate-900">{org?.name ?? 'Enterprise ERP'}</h1>
            <p className="text-xs text-slate-600">
              Org ID: {org?.organisation_id ?? po.organisation_id} · {org?.city ?? 'Enterprise HQ'} · GSTIN:{' '}
              <span className="font-mono">{org?.gstin ?? 'N/A'}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="font-mono text-base font-bold text-slate-900">{po.poNumber}</p>
              <p className="text-xs text-slate-600">Expected: {po.expectedDate}</p>
              <span className="mt-1 inline-block rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#0A6ED1] border border-blue-200">
                {po.status}
              </span>
            </div>
            <QrCodeSvg value={`PO|${po.poNumber}|${po.vendorName}|${po.materialCode}|${grandTotal}`} size={72} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Vendor / Supplier</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{po.vendorName}</p>
            <p className="text-xs text-slate-600">
              {vendor?.category ?? 'Registered Supplier'} · GSTIN:{' '}
              <span className="font-mono">{vendor?.gstin ?? 'On File'}</span>
            </p>
            {vendor?.email && <p className="text-xs text-slate-600">{vendor.email}</p>}
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Order Metadata</p>
            <p className="mt-1 text-xs text-slate-700">
              PR Reference: <span className="font-mono font-semibold">{po.prNumber || 'Direct PO'}</span>
            </p>
            <p className="text-xs text-slate-700">
              Payment Terms: <span className="font-semibold">{vendor?.paymentTerms ?? 'Net 30 Days'}</span>
            </p>
            <p className="text-xs text-slate-700">
              Delivery Schedule: <span className="font-semibold">{po.expectedDate}</span>
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Material Code</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2">UOM</th>
                <th className="px-3 py-2 text-right">Unit Price</th>
                <th className="px-3 py-2 text-right">GST %</th>
                <th className="px-3 py-2 text-right">Taxable Value</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-200">
                <td className="px-3 py-2.5">1</td>
                <td className="px-3 py-2.5 font-mono font-semibold">{po.materialCode}</td>
                <td className="px-3 py-2.5 font-medium">{po.materialName}</td>
                <td className="px-3 py-2.5 text-right font-mono">{po.qty.toLocaleString('en-IN')}</td>
                <td className="px-3 py-2.5">{po.uom}</td>
                <td className="px-3 py-2.5 text-right font-mono">₹{po.unitPrice.toLocaleString('en-IN')}</td>
                <td className="px-3 py-2.5 text-right font-mono">{po.gstPct}%</td>
                <td className="px-3 py-2.5 text-right font-mono font-semibold">₹{subtotal.toLocaleString('en-IN')}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-4">
          <div className="max-w-md text-[11px] text-slate-600 space-y-1">
            <p className="font-bold text-slate-800 uppercase text-[10px]">Terms & Conditions</p>
            <p>1. Goods must arrive with original Certificate of Analysis (CoA), Packing List, and Tax Invoice.</p>
            <p>2. Material is subject to incoming QC sampling &amp; Quarantine inspection prior to release.</p>
            <p>3. Clearly mention PO Number, Batch No., Mfg Date &amp; Expiry Date on all containers.</p>
          </div>
          <div className="w-64 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600">Taxable Subtotal</span>
              <span className="font-mono font-semibold">₹{subtotal.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">GST ({po.gstPct}%)</span>
              <span className="font-mono font-semibold">₹{gstAmt.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold text-slate-900">
              <span>Grand Total</span>
              <span className="font-mono text-[#0A6ED1]">₹{grandTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-6 text-xs">
          <div className="text-center">
            <div className="h-10 border-b border-dashed border-slate-300 flex items-end justify-center pb-1 text-[10px] text-slate-500">
              Procurement Desk
            </div>
            <p className="mt-1 font-semibold text-slate-700">Prepared By</p>
          </div>
          <div className="text-center">
            <div className="h-10 border-b border-dashed border-slate-300 flex items-end justify-center pb-1 text-[10px] text-emerald-700 font-semibold">
              {po.status === 'APPROVED' || po.status === 'GATE_NOTIFIED' || po.status === 'GRN_POSTED' || po.status === 'CLOSED' ? (
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> {po.status.replace(/_/g, ' ')}
                </span>
              ) : (
                <span className="text-amber-600">Awaiting Approval</span>
              )}
            </div>
            <p className="mt-1 font-semibold text-slate-700">Digital Authorization</p>
          </div>
          <div className="text-center">
            <div className="h-10 border-b border-dashed border-slate-300 flex items-end justify-center pb-1 text-[10px] text-slate-400">
              Vendor Sign &amp; Stamp
            </div>
            <p className="mt-1 font-semibold text-slate-700">Vendor Acceptance</p>
          </div>
        </div>
      </div>
    </PrintModalShell>
  );
};

// ---------------- 2. FULL GRN PRINT ----------------
export const PrintableGrnModal: React.FC<{
  grn: GoodsReceiptNote;
  org: Organisation | null;
  onClose: () => void;
  onOpenLabels?: () => void;
}> = ({ grn, org, onClose, onOpenLabels }) => {
  const exportGrnPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFillColor(10, 110, 209);
    doc.rect(0, 0, 595, 68, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.text('GOODS RECEIPT NOTE (GRN)', 40, 32);
    doc.setFontSize(9);
    doc.text(`${org?.name ?? 'Enterprise ERP'} (${org?.organisation_id ?? grn.organisation_id})  |  GRN: ${grn.grnNumber}`, 40, 50);

    autoTable(doc, {
      startY: 86,
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [30, 41, 59] },
      head: [['Field', 'Value', 'Field', 'Value']],
      body: [
        ['GRN Number', grn.grnNumber, 'PO Reference', grn.poNumber],
        ['Vendor', grn.vendorName, 'Received Date', grn.postedAt.slice(0, 10)],
        ['Material Code', grn.materialCode, 'Material Name', grn.materialName],
        ['Batch / Lot No.', grn.batchNumber, 'AR Number', grn.arNumber || 'Pending Lab Login'],
        ['Qty Received', `${grn.qtyReceived} ${grn.uom}`, 'Containers', String(grn.containerCount || 1)],
        ['Store Type', grn.storeType || 'QUARANTINE', 'Bin Location', grn.binLocation],
        ['Mfg Date', grn.mfgDate || 'N/A', 'Expiry Date', grn.expiryDate || 'N/A'],
        ['QC Status', grn.status.replace(/_/g, ' '), 'Status', 'Posted to Quarantine'],
      ],
    });
    stampDemoWatermark(doc);
    doc.save(`GRN_${grn.grnNumber}_${grn.batchNumber}.pdf`);
  };

  return (
    <PrintModalShell
      title={`Goods Receipt Note — ${grn.grnNumber}`}
      subtitle="Complete receipt record with PO reference, batch/lot & QC status"
      onClose={onClose}
      onDownloadPdf={exportGrnPdf}
      extraControls={
        onOpenLabels ? (
          <button
            type="button"
            onClick={onOpenLabels}
            className="inline-flex items-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
          >
            <QrCode className="h-3.5 w-3.5" /> QR Material Labels
          </button>
        ) : undefined
      }
    >
      <div className="space-y-5 text-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0A6ED1] pb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#0A6ED1]">
              Full Goods Receipt Note (GRN)
            </p>
            <h1 className="text-xl font-bold text-slate-900">{org?.name ?? 'Enterprise ERP'}</h1>
            <p className="text-xs text-slate-600">
              {org?.organisation_id ?? grn.organisation_id} · {org?.city ?? ''} · GSTIN: {org?.gstin ?? 'N/A'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="font-mono text-base font-bold text-slate-900">{grn.grnNumber}</p>
              <p className="text-xs text-slate-600">PO Ref: {grn.poNumber}</p>
              <p className="text-xs text-slate-600">Date: {grn.postedAt.slice(0, 10)}</p>
            </div>
            <QrCodeSvg
              value={`GRN|${grn.grnNumber}|PO:${grn.poNumber}|MAT:${grn.materialCode}|BATCH:${grn.batchNumber}|AR:${grn.arNumber || 'PENDING'}`}
              size={72}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          {[
            ['Vendor / Supplier', grn.vendorName],
            ['Material Code', grn.materialCode],
            ['Material Name', grn.materialName],
            ['Batch / Lot No.', grn.batchNumber],
            ['AR Number', grn.arNumber || 'Pending Lab Login'],
            ['Quantity Received', `${grn.qtyReceived.toLocaleString('en-IN')} ${grn.uom}`],
            ['Container Count', `${grn.containerCount || 1} Container(s)`],
            ['Store Type', grn.storeType || 'QUARANTINE'],
            ['Bin Location', grn.binLocation],
            ['Mfg Date', grn.mfgDate || 'N/A'],
            ['Expiry Date', grn.expiryDate || 'N/A'],
            ['QC Status', grn.status.replace(/_/g, ' ')],
          ].map(([label, val]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <p className="text-[10px] font-bold uppercase text-slate-500">{label}</p>
              <p className="mt-0.5 font-semibold text-slate-900">{val}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-6 text-xs">
          <div className="text-center">
            <div className="h-9 border-b border-dashed border-slate-300" />
            <p className="mt-1 font-semibold text-slate-700">Received By (Stores)</p>
          </div>
          <div className="text-center">
            <div className="h-9 border-b border-dashed border-slate-300" />
            <p className="mt-1 font-semibold text-slate-700">Sampled By (QC)</p>
          </div>
          <div className="text-center">
            <div className="h-9 border-b border-dashed border-slate-300" />
            <p className="mt-1 font-semibold text-slate-700">Approved By (QA Head)</p>
          </div>
        </div>
      </div>
    </PrintModalShell>
  );
};

// ---------------- 3. CONTAINER-WISE QR MATERIAL LABELS ----------------
export interface MaterialLabelInput {
  materialCode: string;
  materialName: string;
  batchNumber: string;
  arNumber?: string;
  mfgDate?: string;
  expDate?: string;
  qcStatus: 'QUARANTINE' | 'QUALITY_HOLD' | 'APPROVED' | 'UNRESTRICTED_USE' | 'REJECTED' | 'BLOCKED';
  qty: number;
  uom: string;
  initialContainers?: number;
}

export const PrintableMaterialQrLabelsModal: React.FC<{
  item: MaterialLabelInput;
  org: Organisation | null;
  onClose: () => void;
}> = ({ item, org, onClose }) => {
  const { labelTemplates } = useErp();
  const [containerCount, setContainerCount] = useState<number>(Math.max(1, Math.min(50, item.initialContainers || 1)));

  const statusMeta = useMemo(() => {
    if (item.qcStatus === 'APPROVED' || item.qcStatus === 'UNRESTRICTED_USE') {
      return {
        label: 'APPROVED',
        headerBg: 'bg-emerald-600 text-white',
        border: 'border-emerald-600',
        pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    }
    if (item.qcStatus === 'REJECTED' || item.qcStatus === 'BLOCKED') {
      return {
        label: 'REJECTED',
        headerBg: 'bg-rose-600 text-white',
        border: 'border-rose-600',
        pill: 'bg-rose-50 text-rose-800 border-rose-200',
      };
    }
    return {
      label: 'QUARANTINE',
      headerBg: 'bg-amber-500 text-white',
      border: 'border-amber-500',
      pill: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }, [item.qcStatus]);

  const labels = useMemo(
    () => Array.from({ length: containerCount }, (_, i) => i + 1),
    [containerCount]
  );

  const buildMaterialZpl = (presetKey: PrintPaperPresetKey, dpi: 203 | 300) => {
    const preset = PRINT_PAPER_PRESETS[presetKey];
    if (!preset.isThermalLabel || !preset.zplSizeKey) return null;
    const sizeKey: LabelTemplateSizeKey = preset.zplSizeKey;
    const customTpl = (labelTemplates ?? []).find((t) => t.sizeKey === sizeKey);
    const chunks = labels.map((idx) => {
      const vals: LabelPlaceholderValues = {
        Org_ID: org?.organisation_id ?? 'ORG',
        Company_Name: org?.name ?? 'Dharmendra ERP',
        Item_Code: item.materialCode,
        Item_Name: item.materialName,
        Batch_Lot_No: item.batchNumber,
        AR_No: item.arNumber || 'PENDING',
        Status_Badge: statusMeta.label,
        Mfg_Date: item.mfgDate || 'N/A',
        Expiry_Retest_Date: item.expDate || 'N/A',
        Net_Weight: `${item.qty} ${item.uom}`,
        Container_X_of_Y: `${idx} of ${containerCount}`,
      };
      return generateZplLabel({ sizeKey, values: vals, template: customTpl, dpiOverride: dpi });
    });
    return {
      payload: chunks.join('\n'),
      fileName: `Material_${item.batchNumber}_${sizeKey}_${dpi}dpi.zpl`,
    };
  };

  return (
    <PrintModalShell
      title={`QR Material Status Labels — ${item.batchNumber}`}
      subtitle={`Container-wise thermal/A4 labels (${statusMeta.label}) with scannable QR`}
      onClose={onClose}
      defaultPreset="LABEL_75x50"
      allowMultiPage={containerCount > 1}
      thermalPayloadBuilder={buildMaterialZpl}
      extraControls={
        <div className="flex items-center gap-1.5 rounded bg-white/10 px-2 py-1 text-xs">
          <span>Containers:</span>
          <input
            type="number"
            min={1}
            max={50}
            value={containerCount}
            onChange={(e) => setContainerCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            className="w-14 rounded bg-white px-1.5 py-0.5 text-center text-xs font-semibold text-slate-900"
          />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-3">
        {labels.map((idx) => {
          const qrPayload = `MAT:${item.materialCode}|BATCH:${item.batchNumber}|AR:${item.arNumber || 'PENDING'}|MFG:${item.mfgDate || 'N/A'}|EXP:${item.expDate || 'N/A'}|STATUS:${statusMeta.label}|CONTAINER:${idx} of ${containerCount}`;
          return (
            <div
              key={idx}
              className={`break-inside-avoid rounded-lg border-2 ${statusMeta.border} bg-white overflow-hidden`}
            >
              <div className={`flex items-center justify-between px-3 py-1.5 ${statusMeta.headerBg}`}>
                <span className="text-xs font-black tracking-widest uppercase">{statusMeta.label}</span>
                <span className="text-[11px] font-bold">
                  Container {idx} of {containerCount}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 p-3 text-[11px]">
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">
                    {org?.name ?? 'Enterprise ERP'}
                  </p>
                  <p className="font-bold text-slate-900 truncate">{item.materialName}</p>
                  <p>
                    <span className="text-slate-500">Code:</span>{' '}
                    <span className="font-mono font-semibold">{item.materialCode}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Batch:</span>{' '}
                    <span className="font-mono font-semibold">{item.batchNumber}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">AR No.:</span>{' '}
                    <span className="font-mono font-semibold">{item.arNumber || 'PENDING'}</span>
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] pt-0.5">
                    <span>Mfg: <strong>{item.mfgDate || 'N/A'}</strong></span>
                    <span>Exp: <strong>{item.expDate || 'N/A'}</strong></span>
                  </div>
                  <p className="text-[10px] text-slate-600">
                    Batch Qty: <strong>{item.qty} {item.uom}</strong>
                  </p>
                </div>
                <div className="shrink-0 text-center">
                  <QrCodeSvg value={qrPayload} size={86} />
                  <p className="mt-0.5 font-mono text-[8px] text-slate-500">
                    {idx}/{containerCount}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </PrintModalShell>
  );
};

// ---------------- 4. MAINTENANCE / CALIBRATION STATUS LABEL ----------------
export const PrintableStatusLabelModal: React.FC<{
  kind: 'MAINTENANCE' | 'CALIBRATION';
  code: string;
  name: string;
  dateLabel: string;
  dateValue: string;
  nextDueDate: string;
  doneBy: string;
  qaVerifiedBy?: string;
  status: string;
  org: Organisation | null;
  onClose: () => void;
}> = ({ kind, code, name, dateLabel, dateValue, nextDueDate, doneBy, qaVerifiedBy, status, org, onClose }) => {
  const isPass = !['FAIL', 'FAILED', 'OVERDUE', 'UNDER_BREAKDOWN'].includes(status.toUpperCase());
  const headerClass =
    kind === 'CALIBRATION'
      ? isPass
        ? 'bg-emerald-600 text-white'
        : 'bg-rose-600 text-white'
      : isPass
        ? 'bg-[#0A6ED1] text-white'
        : 'bg-amber-600 text-white';
  const borderClass =
    kind === 'CALIBRATION'
      ? isPass
        ? 'border-emerald-600'
        : 'border-rose-600'
      : isPass
        ? 'border-[#0A6ED1]'
        : 'border-amber-600';

  const { labelTemplates } = useErp();
  const qrPayload = `${kind}|ID:${code}|NAME:${name}|${dateLabel}:${dateValue}|NEXT_DUE:${nextDueDate}|BY:${doneBy}|QA:${qaVerifiedBy || 'PENDING'}|STATUS:${status}`;

  const buildStatusThermal = (presetKey: PrintPaperPresetKey, dpi: 203 | 300) => {
    const preset = PRINT_PAPER_PRESETS[presetKey];
    if (!preset.isThermalLabel || !preset.zplSizeKey) return null;
    const sizeKey = preset.zplSizeKey;
    const customTpl = (labelTemplates ?? []).find((t) => t.sizeKey === sizeKey);
    return {
      payload: generateZplLabel({
        sizeKey,
        dpiOverride: dpi,
        template: customTpl,
        values: {
          Org_ID: org?.organisation_id ?? 'ORG',
          Company_Name: org?.name ?? 'Dharmendra ERP',
          Item_Code: code,
          Item_Name: name,
          Batch_Lot_No: code,
          Status_Badge: status,
          Mfg_Date: dateValue,
          Expiry_Retest_Date: nextDueDate,
          Verified_By: qaVerifiedBy || doneBy,
          QR_Payload: qrPayload,
        },
      }),
      fileName: `${kind}_${code}_${sizeKey}_${dpi}dpi.zpl`,
    };
  };

  return (
    <PrintModalShell
      title={`${kind === 'CALIBRATION' ? 'Calibration' : 'Maintenance'} Status Label — ${code}`}
      subtitle="Thermal/standard equipment status tag with QR traceability"
      onClose={onClose}
      maxWidthClass="max-w-lg"
      defaultPreset="LABEL_75x50"
      thermalPayloadBuilder={buildStatusThermal}
    >
      <div className={`mx-auto max-w-md rounded-lg border-2 ${borderClass} bg-white overflow-hidden`}>
        <div className={`flex items-center justify-between px-4 py-2 ${headerClass}`}>
          <span className="text-xs font-black tracking-widest uppercase">
            {kind === 'CALIBRATION' ? 'CALIBRATION STATUS' : 'MAINTENANCE STATUS'}
          </span>
          <span className="rounded bg-white/20 px-2 py-0.5 text-[10px] font-bold">{status}</span>
        </div>
        <div className="flex items-start justify-between gap-4 p-4 text-xs">
          <div className="space-y-1.5 flex-1">
            <p className="text-[10px] font-bold uppercase text-slate-500">{org?.name ?? 'Enterprise ERP'}</p>
            <p className="text-sm font-bold text-slate-900">{name}</p>
            <p>
              <span className="text-slate-500">{kind === 'CALIBRATION' ? 'Instrument ID:' : 'Equipment ID:'}</span>{' '}
              <span className="font-mono font-bold">{code}</span>
            </p>
            <p>
              <span className="text-slate-500">{dateLabel}:</span> <strong>{dateValue || '—'}</strong>
            </p>
            <p>
              <span className="text-slate-500">Next Due Date:</span>{' '}
              <strong className="text-rose-700">{nextDueDate || '—'}</strong>
            </p>
            <p>
              <span className="text-slate-500">{kind === 'CALIBRATION' ? 'Calibrated By:' : 'Done By:'}</span>{' '}
              <strong>{doneBy || '—'}</strong>
            </p>
            {kind === 'CALIBRATION' && (
              <p>
                <span className="text-slate-500">QA Verified:</span>{' '}
                <strong>{qaVerifiedBy || 'Pending QA Verification'}</strong>
              </p>
            )}
          </div>
          <QrCodeSvg value={qrPayload} size={96} />
        </div>
      </div>
    </PrintModalShell>
  );
};

// ---------------- 5. UNIVERSAL PRINT / EXPORT PDF MODAL ----------------
export const UniversalPrintModal: React.FC<{
  title: string;
  subtitle?: string;
  docNo: string;
  fields: Array<{ label: string; value: string }>;
  table?: { headers: string[]; rows: Array<Array<string | number>> };
  watermark?: string;
  org: Organisation | null;
  onClose: () => void;
}> = ({ title, subtitle, docNo, fields, table, watermark, org, onClose }) => {
  const exportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFillColor(53, 74, 95);
    doc.rect(0, 0, 595, 64, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.text(title, 40, 30);
    doc.setFontSize(9);
    doc.text(
      `${org?.name ?? 'Enterprise ERP'} (${org?.organisation_id ?? ''})  |  Ref: ${docNo}${watermark ? `  |  ${watermark}` : ''}`,
      40,
      48
    );

    autoTable(doc, {
      startY: 82,
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [30, 41, 59] },
      head: [['Field', 'Value']],
      body: fields.map((f) => [f.label, f.value]),
    });

    if (table && table.rows.length > 0) {
      const nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
      autoTable(doc, {
        startY: nextY + 14,
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [10, 110, 209] },
        head: [table.headers],
        body: table.rows,
      });
    }
    stampDemoWatermark(doc);
    doc.save(`${docNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
  };

  const { labelTemplates } = useErp();

  const buildUniversalThermal = (presetKey: PrintPaperPresetKey, dpi: 203 | 300) => {
    const preset = PRINT_PAPER_PRESETS[presetKey];
    if (preset.isEscPosRoll) {
      return {
        payload: generateEscPosSlip({
          companyName: org?.name ?? 'Dharmendra ERP',
          title,
          docNo,
          fields,
          barcodeValue: docNo,
        }),
        fileName: `${docNo.replace(/[^a-zA-Z0-9_-]/g, '_')}_80mm.prn`,
      };
    }
    if (preset.isThermalLabel && preset.zplSizeKey) {
      const sizeKey = preset.zplSizeKey;
      const customTpl = (labelTemplates ?? []).find((t) => t.sizeKey === sizeKey);
      return {
        payload: generateZplLabel({
          sizeKey,
          dpiOverride: dpi,
          template: customTpl,
          values: {
            Org_ID: org?.organisation_id ?? 'ORG',
            Company_Name: org?.name ?? 'Dharmendra ERP',
            Item_Code: docNo,
            Item_Name: title,
            Batch_Lot_No: docNo,
            Status_Badge: watermark || 'ACTIVE',
            PO_SO_Number: docNo,
          },
        }),
        fileName: `${docNo.replace(/[^a-zA-Z0-9_-]/g, '_')}_${sizeKey}_${dpi}dpi.zpl`,
      };
    }
    return null;
  };

  return (
    <PrintModalShell
      title={`${title} — ${docNo}`}
      subtitle={subtitle || 'Print-ready record slip with QR traceability & PDF export'}
      onClose={onClose}
      onDownloadPdf={exportPdf}
      defaultPreset={/slip|pass|weighbridge/i.test(title) ? 'THERMAL_80MM' : 'A4_PORTRAIT'}
      allowMultiPage
      thermalPayloadBuilder={buildUniversalThermal}
    >
      <div className="relative space-y-5 text-slate-800">
        {watermark && (
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center opacity-[0.06] print:fixed sm:absolute sm:inset-0">
            <span className="-rotate-25 text-5xl font-black uppercase tracking-[0.2em] text-rose-700 select-none">
              {watermark}
            </span>
          </div>
        )}
        <div className="relative flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0A6ED1] pb-4">
          <div>
            {watermark && (
              <span className="mb-1 inline-block rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-700">
                {watermark}
              </span>
            )}
            <h1 className="text-xl font-bold text-slate-900">{title}</h1>
            <p className="text-xs text-slate-600">
              {org?.name ?? 'Enterprise ERP'} ({org?.organisation_id ?? ''}) · Ref:{' '}
              <span className="font-mono font-semibold">{docNo}</span>
            </p>
            {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <QrCodeSvg value={`${title}|${docNo}|${org?.organisation_id ?? ''}`} size={68} />
        </div>

        <div className="relative grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 text-xs">
          {fields.map((f) => (
            <div key={f.label} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[10px] font-bold uppercase text-slate-500">{f.label}</p>
              <p className="mt-0.5 font-semibold text-slate-900 break-words">{f.value || '—'}</p>
            </div>
          ))}
        </div>

        {table && table.rows.length > 0 && (
          <div className="relative overflow-x-auto rounded border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  {table.headers.map((h) => (
                    <th key={h} className="px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, rIdx) => (
                  <tr key={rIdx} className="border-t border-slate-200">
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="relative flex items-center justify-between border-t border-slate-200 pt-3 text-[10px] text-slate-500">
          <span>Printed: {new Date().toLocaleString()}</span>
          <span>System-generated controlled output · Dharmendra ERP</span>
        </div>
      </div>
    </PrintModalShell>
  );
};
