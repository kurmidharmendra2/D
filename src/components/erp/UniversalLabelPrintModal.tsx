import React, { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import { Download, Printer, QrCode, X } from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';
import { useErp } from '../../context/ErpContext';
import type { LabelTemplateSizeKey, PrintPaperPresetKey, ScanEntityType } from '../../types/erp';
import { stampDemoWatermark } from '../../utils/erpPdfExcel';
import {
  downloadRawPrinterFile,
  generateZplLabel,
  PRINT_PAPER_PRESETS,
  transmitThermalPayload,
} from '../../utils/thermalPrintEngine';
import { usePrintPagePreset } from './PrintDocuments';

export interface PrintableLabelData {
  entityType: ScanEntityType;
  code: string;
  title: string;
  batchOrAssetId: string;
  status: string;
  location?: string;
  secondaryRef?: string;
  dates?: Array<{ label: string; value: string }>;
  metrics?: Array<{ label: string; value: string }>;
  qrPayload?: string;
}

/**
 * Generates deterministic 1D Code-128 style bar strip SVG representing the code text
 * so labels remain crisp on thermal and standard laser printers.
 */
const BarcodeSvg: React.FC<{ value: string; height?: number }> = ({ value, height = 44 }) => {
  const bars = useMemo(() => {
    const clean = (value || 'NA').toUpperCase();
    const widths: Array<{ x: number; w: number }> = [];
    let x = 4;
    // Start guard
    widths.push({ x, w: 2 }); x += 4;
    widths.push({ x, w: 1 }); x += 2;
    widths.push({ x, w: 2 }); x += 4;
    for (let i = 0; i < clean.length; i += 1) {
      const code = clean.charCodeAt(i);
      for (let bit = 0; bit < 5; bit += 1) {
        const w = ((code >> bit) & 1) === 1 ? 2 : 1;
        const gap = ((code >> ((bit + 2) % 6)) & 1) === 1 ? 2 : 1;
        widths.push({ x, w });
        x += w + gap;
      }
    }
    // End guard
    widths.push({ x, w: 2 }); x += 3;
    widths.push({ x, w: 1 }); x += 2;
    widths.push({ x, w: 2 }); x += 4;
    return { widths, totalWidth: x };
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${bars.totalWidth} ${height}`}
      className="w-full max-w-[260px] h-11 bg-white"
      role="img"
      aria-label={`Barcode for ${value}`}
    >
      {bars.widths.map((b, idx) => (
        <rect key={idx} x={b.x} y={0} width={b.w} height={height} fill="#0f172a" />
      ))}
    </svg>
  );
};

export const UniversalLabelPrintModal: React.FC<{
  data: PrintableLabelData;
  onClose: () => void;
}> = ({ data, onClose }) => {
  const { activeOrganisation, activeOrgId, activeUser, isGuestMode, labelTemplates } = useErp();
  const [presetKey, setPresetKey] = useState<PrintPaperPresetKey>(
    data.entityType === 'MACHINE' || data.entityType === 'EQUIPMENT' ? 'LABEL_50x25' : 'LABEL_75x50'
  );
  const [dpi, setDpi] = useState<203 | 300>(203);
  const [thermalMsg, setThermalMsg] = useState('');
  const preset = PRINT_PAPER_PRESETS[presetKey];
  usePrintPagePreset(presetKey);

  const prefix =
    data.entityType === 'MATERIAL'
      ? 'MAT'
      : data.entityType === 'PRODUCT'
      ? 'PRD'
      : data.entityType === 'MACHINE'
      ? 'MCH'
      : 'EQP';

  const qrValue =
    data.qrPayload || `${prefix}|${activeOrgId}|${data.batchOrAssetId}|${data.code}|${data.status}`;

  const statusTone = useMemo(() => {
    const up = data.status.toUpperCase();
    if (up.includes('REJECT') || up.includes('OVERDUE') || up.includes('BREAKDOWN') || up.includes('BLOCK') || up.includes('EXPIRED')) {
      return 'bg-rose-600 text-white';
    }
    if (up.includes('QUARANTINE') || up.includes('HOLD') || up.includes('DUE') || up.includes('MAINTENANCE')) {
      return 'bg-amber-500 text-slate-950';
    }
    return 'bg-emerald-600 text-white';
  }, [data.status]);

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [420, 260] });
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(1.5);
    doc.rect(10, 10, 400, 240);

    // Header band
    doc.setFillColor(10, 110, 209);
    doc.rect(10, 10, 400, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.text(`${activeOrganisation?.name ?? 'Dharmendra ERP'} (${activeOrgId})`, 20, 26);
    doc.setFontSize(8);
    doc.text(`${data.entityType} QR / BARCODE LABEL`, 20, 38);

    // Status pill
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.text(data.title.slice(0, 44), 20, 64);

    doc.setFontSize(9);
    doc.text(`ID / Batch: ${data.batchOrAssetId}`, 20, 84);
    doc.text(`Code / SKU: ${data.code}`, 20, 99);
    doc.text(`Status: ${data.status.replace(/_/g, ' ')}`, 20, 114);
    if (data.location) doc.text(`Location: ${data.location}`, 20, 129);
    if (data.secondaryRef) doc.text(`Ref: ${data.secondaryRef}`, 20, 144);

    let y = 162;
    (data.dates ?? []).slice(0, 3).forEach((d) => {
      doc.setFontSize(8);
      doc.text(`${d.label}: ${d.value}`, 20, y);
      y += 13;
    });
    (data.metrics ?? []).slice(0, 2).forEach((m) => {
      doc.setFontSize(8);
      doc.text(`${m.label}: ${m.value}`, 20, y);
      y += 13;
    });

    // Draw QR string note & barcode representation
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(`QR Payload: ${qrValue.slice(0, 68)}`, 20, 236);

    // Simple crisp barcode bars in PDF bottom-right
    let bx = 265;
    const raw = (data.batchOrAssetId || data.code).toUpperCase();
    doc.setFillColor(15, 23, 42);
    for (let i = 0; i < Math.min(raw.length, 16); i += 1) {
      const c = raw.charCodeAt(i);
      const w = (c % 2) + 1;
      doc.rect(bx, 182, w, 34, 'F');
      bx += w + 2.5;
      doc.rect(bx, 182, 1, 34, 'F');
      bx += 3;
    }
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(data.batchOrAssetId, 265, 226);

    stampDemoWatermark(doc, isGuestMode);
    doc.save(`${data.entityType}_Label_${data.batchOrAssetId.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
  };

  const buildZplForModal = (): { payload: string; fileName: string } | null => {
    const sizeKey: LabelTemplateSizeKey | undefined = preset.zplSizeKey;
    if (!sizeKey) return null;
    const customTpl = (labelTemplates ?? []).find((t) => t.sizeKey === sizeKey);
    const expDate = (data.dates ?? []).find((d) => /exp|due|retest/i.test(d.label))?.value;
    const mfgDate = (data.dates ?? []).find((d) => /mfg|cal|date/i.test(d.label))?.value;
    const netWt = (data.metrics ?? []).find((m) => /net|qty|wt|weight/i.test(m.label))?.value;
    const payload = generateZplLabel({
      sizeKey,
      dpiOverride: dpi,
      template: customTpl,
      values: {
        Org_ID: activeOrgId,
        Company_Name: activeOrganisation?.name ?? 'Dharmendra ERP',
        Item_Code: data.code,
        Item_Name: data.title,
        Batch_Lot_No: data.batchOrAssetId,
        Status_Badge: data.status.replace(/_/g, ' '),
        Mfg_Date: mfgDate,
        Expiry_Retest_Date: expDate,
        Net_Weight: netWt,
        PO_SO_Number: data.secondaryRef,
        Verified_By: activeUser?.name,
        QR_Payload: qrValue,
      },
    });
    return {
      payload,
      fileName: `${data.entityType}_${data.batchOrAssetId.replace(/[^A-Za-z0-9_-]/g, '_')}_${sizeKey}_${dpi}dpi.zpl`,
    };
  };

  const handleDirectZpl = async () => {
    const built = buildZplForModal();
    if (!built) {
      setThermalMsg('Select a thermal label preset (50×25, 75×50, 100×50, or 100×150mm) for ZPL output.');
      return;
    }
    const res = await transmitThermalPayload({
      payload: built.payload,
      fallbackFileName: built.fileName,
    });
    setThermalMsg(res.message);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/65 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl shadow-2xl overflow-hidden print:border-0 print:shadow-none">
        <div className="px-4 py-3 bg-[#354A5F] text-white flex flex-wrap items-center justify-between gap-2 print:hidden no-print">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4" />
            <div>
              <h3 className="text-sm font-bold">Printable QR / Barcode Label</h3>
              <p className="text-[11px] text-slate-200">
                {data.entityType} · {data.batchOrAssetId}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={presetKey}
              onChange={(e) => {
                setPresetKey(e.target.value as PrintPaperPresetKey);
                setThermalMsg('');
              }}
              aria-label="Label size preset"
              className="rounded bg-white px-2 py-1 text-[11px] font-semibold text-slate-900"
            >
              {Object.values(PRINT_PAPER_PRESETS).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.shortLabel}
                </option>
              ))}
            </select>
            {preset.isThermalLabel && (
              <>
                <select
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value) === 300 ? 300 : 203)}
                  aria-label="Printer DPI"
                  className="rounded bg-white px-1.5 py-1 text-[11px] font-semibold text-slate-900"
                >
                  <option value={203}>203 DPI</option>
                  <option value={300}>300 DPI</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleDirectZpl()}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded bg-amber-600 hover:bg-amber-700 text-white"
                >
                  <Printer className="w-3.5 h-3.5" /> Direct ZPL
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const built = buildZplForModal();
                    if (built) {
                      downloadRawPrinterFile(built.payload, built.fileName);
                      setThermalMsg(`Downloaded ${built.fileName}.`);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded bg-slate-700 hover:bg-slate-600 text-white"
                >
                  <Download className="w-3 h-3" /> .zpl
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close label print preview"
              className="p-1 text-slate-200 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {thermalMsg && (
          <div className="bg-sky-50 border-b border-sky-200 px-4 py-1.5 text-[11px] font-medium text-sky-900 print:hidden no-print">
            {thermalMsg}
          </div>
        )}

        {/* Thermal / Standard Label Canvas */}
        <div className="p-5 bg-slate-100 dark:bg-slate-950 print:bg-white print:p-0">
          <div
            id="printable-area"
            data-label-fixed={preset.isThermalLabel ? 'true' : 'false'}
            className="relative bg-white text-slate-900 border-2 border-slate-900 rounded p-4 overflow-hidden"
          >
            {isGuestMode && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center select-none"
              >
                <span className="-rotate-25 text-6xl font-black tracking-[0.22em] text-rose-600/20 border-4 border-rose-600/20 px-5 py-1 rounded">
                  DEMO
                </span>
              </div>
            )}

            <div className="flex items-start justify-between gap-2 border-b-2 border-slate-900 pb-2 mb-3">
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wide text-[#0A6ED1]">
                  {activeOrganisation?.name ?? 'Dharmendra ERP'}
                </div>
                <div className="text-[10px] font-mono text-slate-600">
                  ORG: {activeOrgId} · {data.entityType} LABEL
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase whitespace-nowrap ${statusTone}`}>
                {data.status.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1 text-xs min-w-0 flex-1">
                <div className="font-bold text-sm leading-tight text-slate-900">{data.title}</div>
                <div className="font-mono">
                  <span className="text-slate-500">ID / Batch:</span>{' '}
                  <strong className="text-slate-900">{data.batchOrAssetId}</strong>
                </div>
                <div className="font-mono">
                  <span className="text-slate-500">Code / SKU:</span> <strong>{data.code}</strong>
                </div>
                {data.location && (
                  <div>
                    <span className="text-slate-500">Location:</span> <strong>{data.location}</strong>
                  </div>
                )}
                {data.secondaryRef && (
                  <div className="font-mono text-[11px]">
                    <span className="text-slate-500">Ref:</span> {data.secondaryRef}
                  </div>
                )}
                {(data.dates ?? []).length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono">
                    {data.dates!.map((d) => (
                      <span key={d.label}>
                        <span className="text-slate-500">{d.label}:</span> <strong>{d.value}</strong>
                      </span>
                    ))}
                  </div>
                )}
                {(data.metrics ?? []).length > 0 && (
                  <div className="pt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                    {data.metrics!.map((m) => (
                      <span key={m.label}>
                        <span className="text-slate-500">{m.label}:</span> <strong>{m.value}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="shrink-0 flex flex-col items-center">
                <QrCodeSvg value={qrValue} size={92} />
                <span className="text-[9px] font-mono text-slate-500 mt-1">SCAN QR</span>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-300 flex flex-col items-center gap-1">
              <BarcodeSvg value={data.batchOrAssetId} height={38} />
              <div className="text-[10px] font-mono tracking-widest text-slate-700 font-bold">
                *{data.batchOrAssetId}*
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
