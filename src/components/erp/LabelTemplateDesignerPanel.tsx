import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { QrCodeSvg } from './QrCodeSvg';
import type {
  LabelCategory,
  LabelFieldKey,
  LabelTemplateConfig,
  LabelTemplateSizeKey,
} from '../../types/erp';
import {
  ALL_LABEL_FIELDS,
  buildDefaultLabelTemplateConfig,
  buildStructuredQrPayload,
  DEFAULT_ZPL_TEMPLATES,
  downloadRawPrinterFile,
  generateZplLabel,
  LABEL_CATEGORY_OPTIONS,
  transmitThermalPayload,
  type LabelPlaceholderValues,
} from '../../utils/thermalPrintEngine';

const SIZE_KEYS: LabelTemplateSizeKey[] = [
  'LABEL_50x25',
  'LABEL_75x50',
  'LABEL_100x50',
  'LABEL_100x150',
];

const SAMPLE_VALUES = (orgId: string, orgName: string): LabelPlaceholderValues => ({
  Org_ID: orgId,
  Company_Name: orgName,
  Item_Code: 'RM-API-104',
  Item_Name: 'Paracetamol IP Micronized',
  Batch_Lot_No: 'BTH-2026-089',
  AR_No: 'AR-QC-2026-441',
  Status_Badge: 'APPROVED',
  Mfg_Date: '2026-01-15',
  Expiry_Retest_Date: '2028-12-31',
  Gross_Weight: '26.400 kg',
  Tare_Weight: '1.400 kg',
  Net_Weight: '25.000 kg',
  Potency_LOD: '99.6% / 0.18%',
  Container_X_of_Y: '1 of 4',
  Customer_Vendor_Name: 'Apex Healthcare Distributors',
  PO_SO_Number: 'PO-2026-318',
  Verified_By: 'QA Authorized',
  Print_Timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
});

export const LabelTemplateDesignerPanel: React.FC = () => {
  const {
    activeUser,
    activeOrganisation,
    activeOrgId,
    isBusy,
    labelTemplates,
    saveLabelTemplate,
    resetLabelTemplate,
  } = useErp();

  const isAuthorized = Boolean(
    activeUser &&
      activeUser.status === 'ACTIVE' &&
      !activeUser.isGuest &&
      (activeUser.isSuperDeveloper || activeUser.isSuperAdmin || activeUser.roleTemplate === 'SUPER_ADMIN')
  );

  const [sizeKey, setSizeKey] = useState<LabelTemplateSizeKey>('LABEL_75x50');
  const [category, setCategory] = useState<LabelCategory>('MATERIAL_STATUS');
  const [showRawZpl, setShowRawZpl] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const resolvedConfig = useMemo<LabelTemplateConfig>(() => {
    const saved = (labelTemplates ?? []).find(
      (t) => t.sizeKey === sizeKey && t.category === category
    );
    if (saved) return saved;
    return buildDefaultLabelTemplateConfig(activeOrgId, sizeKey, category);
  }, [labelTemplates, activeOrgId, sizeKey, category]);

  const [draft, setDraft] = useState<LabelTemplateConfig>(resolvedConfig);

  const selectTemplateKey = (nextSize: LabelTemplateSizeKey, nextCat: LabelCategory) => {
    setSizeKey(nextSize);
    setCategory(nextCat);
    const saved = (labelTemplates ?? []).find(
      (t) => t.sizeKey === nextSize && t.category === nextCat
    );
    setDraft(saved ?? buildDefaultLabelTemplateConfig(activeOrgId, nextSize, nextCat));
    setStatusMsg('');
  };

  const sampleVals = useMemo(
    () => SAMPLE_VALUES(activeOrgId, activeOrganisation?.name ?? 'Dharmendra ERP'),
    [activeOrgId, activeOrganisation?.name]
  );

  const previewZpl = useMemo(
    () =>
      generateZplLabel({
        sizeKey,
        values: sampleVals,
        template: draft,
        dpiOverride: draft.dpi,
        useCustomReflow: true,
      }),
    [sizeKey, sampleVals, draft]
  );

  const qrPayload = useMemo(() => buildStructuredQrPayload(sampleVals), [sampleVals]);

  if (!isAuthorized) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl p-8 text-center text-xs text-rose-700 dark:text-rose-300 flex flex-col items-center gap-2">
        <ShieldAlert className="w-5 h-5" />
        <span>Label Template Designer is restricted to Super Admin and Super-Super Admin roles.</span>
      </div>
    );
  }

  const toggleField = (fieldKey: LabelFieldKey) => {
    setDraft((prev) => {
      const has = prev.enabledFields.includes(fieldKey);
      return {
        ...prev,
        enabledFields: has
          ? prev.enabledFields.filter((f) => f !== fieldKey)
          : [...prev.enabledFields, fieldKey],
      };
    });
  };

  const moveField = (idx: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.orderedFields.length) return prev;
      const next = [...prev.orderedFields];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, orderedFields: next };
    });
  };

  const handleSave = async () => {
    const saved = await saveLabelTemplate({ ...draft, sizeKey, category });
    if (saved) {
      setDraft(saved);
      setStatusMsg(`Saved ${sizeKey} (${category}) template for ${activeOrgId}.`);
    }
  };

  const handleReset = async () => {
    const ok = await resetLabelTemplate(sizeKey, category);
    if (ok) {
      setDraft(buildDefaultLabelTemplateConfig(activeOrgId, sizeKey, category));
      setStatusMsg(`Reset ${sizeKey} (${category}) to DEFAULT_ZPL_TEMPLATES.`);
    }
  };

  const handleTestPrint = async () => {
    const fileName = `TEST_${sizeKey}_${draft.dpi}dpi.zpl`;
    const res = await transmitThermalPayload({
      payload: previewZpl,
      fallbackFileName: fileName,
    });
    setStatusMsg(res.message);
  };

  const spec = DEFAULT_ZPL_TEMPLATES[sizeKey];
  const enabledSet = new Set(draft.enabledFields);
  const previewTextFields = draft.orderedFields.filter(
    (k) => k !== 'BARCODE_1D' && k !== 'QR_2D' && enabledSet.has(k)
  );
  const fontSizeClass =
    draft.fontSize === 'SMALL' ? 'text-[9px]' : draft.fontSize === 'LARGE' ? 'text-[12px]' : 'text-[10.5px]';

  // Keep live visual preview proportional to exact millimeter footprint
  const scalePxPerMm = sizeKey === 'LABEL_100x150' ? 3.2 : sizeKey === 'LABEL_100x50' ? 4.2 : 4.6;
  const previewW = Math.round(spec.widthMm * scalePxPerMm);
  const previewH = Math.round(spec.heightMm * scalePxPerMm);

  return (
    <div className="space-y-4 text-xs">
      {/* Header Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
              Label Size Preset
            </label>
            <select
              value={sizeKey}
              onChange={(e) => selectTemplateKey(e.target.value as LabelTemplateSizeKey, category)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
            >
              {SIZE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {DEFAULT_ZPL_TEMPLATES[k].name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
              Label Category
            </label>
            <select
              value={category}
              onChange={(e) => selectTemplateKey(sizeKey, e.target.value as LabelCategory)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
            >
              {LABEL_CATEGORY_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
              Printer DPI
            </label>
            <select
              value={draft.dpi}
              onChange={(e) => setDraft((p) => ({ ...p, dpi: Number(e.target.value) === 300 ? 300 : 203 }))}
              className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-semibold"
            >
              <option value={203}>203 DPI (Base 1×)</option>
              <option value={300}>300 DPI (Auto 1.5×)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleReset()}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset to Default
          </button>
          <button
            type="button"
            onClick={() => void handleTestPrint()}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Test Print Label
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleSave()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold"
          >
            <Save className="w-3.5 h-3.5" /> Save Template
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-lg px-3 py-2 text-[11px] font-medium text-sky-900 dark:text-sky-200">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Field Selection, Ordering & Scaling */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div>
            <h4 className="font-bold text-slate-900 dark:text-white mb-2">
              Typography &amp; Barcode Scaling
            </h4>
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              <div>
                <label className="block text-slate-500 mb-1">Font Size</label>
                <select
                  value={draft.fontSize}
                  onChange={(e) => setDraft((p) => ({ ...p, fontSize: e.target.value as LabelTemplateConfig['fontSize'] }))}
                  className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="SMALL">Small</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LARGE">Large</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">QR Magnification (1–10)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={draft.qrMagnification}
                  onChange={(e) => setDraft((p) => ({ ...p, qrMagnification: Math.max(1, Math.min(10, Number(e.target.value) || 1)) }))}
                  className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">1D Barcode Height (mm)</label>
                <input
                  type="number"
                  min={4}
                  max={40}
                  step={0.5}
                  value={draft.barcodeHeightMm}
                  onChange={(e) => setDraft((p) => ({ ...p, barcodeHeightMm: Math.max(4, Math.min(40, Number(e.target.value) || 8)) }))}
                  className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.showBorder}
                    onChange={(e) => setDraft((p) => ({ ...p, showBorder: e.target.checked }))}
                    className="accent-[#0A6ED1]"
                  />
                  Border Box (^GB)
                </label>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
            <h4 className="font-bold text-slate-900 dark:text-white mb-1">
              Dynamic Fields &amp; Vertical Order
            </h4>
            <p className="text-[11px] text-slate-500 mb-2">
              Unchecked fields collapse automatically in the generated ZPL output.
            </p>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {draft.orderedFields.map((fieldKey, idx) => {
                const meta = ALL_LABEL_FIELDS.find((f) => f.key === fieldKey);
                const checked = enabledSet.has(fieldKey);
                return (
                  <div key={fieldKey} className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleField(fieldKey)}
                        className="accent-[#0A6ED1]"
                      />
                      <span className="truncate font-medium">{meta?.label ?? fieldKey}</span>
                      <span className="font-mono text-[9px] text-slate-400 truncate hidden sm:inline">
                        {`{{${fieldKey}}}`}
                      </span>
                    </label>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveField(idx, -1)}
                        aria-label={`Move ${fieldKey} up`}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.orderedFields.length - 1}
                        onClick={() => moveField(idx, 1)}
                        aria-label={`Move ${fieldKey} down`}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Visual & Raw ZPL Preview */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-white">
                Live Scaled Visual Preview ({spec.widthMm}mm × {spec.heightMm}mm @ {draft.dpi} DPI)
              </h4>
              <span className="font-mono text-[10px] text-slate-500">
                Dots: {draft.dpi === 300 ? Math.round(spec.dotsWidth * 1.5) : spec.dotsWidth} ×{' '}
                {draft.dpi === 300 ? Math.round(spec.dotsHeight * 1.5) : spec.dotsHeight}
              </span>
            </div>

            <div className="overflow-x-auto bg-slate-100 dark:bg-slate-950 p-4 rounded-lg flex items-center justify-center min-h-[220px]">
              <div
                style={{ width: `${previewW}px`, height: `${previewH}px` }}
                className={`relative bg-white text-slate-900 overflow-hidden p-2 flex flex-col justify-between shrink-0 ${
                  draft.showBorder ? 'border-2 border-slate-900' : 'border border-dashed border-slate-400'
                }`}
              >
                <div className="flex items-start justify-between gap-2 overflow-hidden flex-1 min-h-0">
                  <div className={`space-y-0.5 leading-tight min-w-0 flex-1 overflow-hidden ${fontSizeClass}`}>
                    {previewTextFields.map((fk) => (
                      <div key={fk} className="truncate font-semibold">
                        <span className="text-slate-500 font-normal">{fk.replace(/_/g, ' ')}:</span>{' '}
                        {sampleVals[fk as keyof LabelPlaceholderValues] ?? ''}
                      </div>
                    ))}
                  </div>
                  {enabledSet.has('QR_2D') && (
                    <div className="shrink-0">
                      <QrCodeSvg value={qrPayload} size={Math.max(40, Math.min(88, draft.qrMagnification * 11))} />
                    </div>
                  )}
                </div>
                {enabledSet.has('BARCODE_1D') && (
                  <div className="pt-1 border-t border-slate-300 flex flex-col items-center shrink-0">
                    <div
                      style={{ height: `${Math.max(12, Math.min(44, draft.barcodeHeightMm * 2.2))}px` }}
                      className="w-4/5 bg-[repeating-linear-gradient(90deg,#0f172a_0px,#0f172a_2px,#fff_2px,#fff_4px,#0f172a_4px,#0f172a_5px,#fff_5px,#fff_8px)]"
                    />
                    <span className="font-mono text-[8px] tracking-widest mt-0.5">
                      {sampleVals.Item_Code}-{sampleVals.Batch_Lot_No}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRawZpl((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-left font-bold hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <span className="flex items-center gap-1.5">
                {showRawZpl ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                Raw ZPL II Output Preview (^XA ... ^XZ)
              </span>
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  downloadRawPrinterFile(previewZpl, `${sizeKey}_${draft.dpi}dpi.zpl`);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    downloadRawPrinterFile(previewZpl, `${sizeKey}_${draft.dpi}dpi.zpl`);
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold"
              >
                <Download className="w-3 h-3" /> Download .zpl
              </span>
            </button>
            {showRawZpl && (
              <pre className="p-4 bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-72 border-t border-slate-800">
                {previewZpl}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
