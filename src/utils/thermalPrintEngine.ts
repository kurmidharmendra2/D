import type {
  LabelCategory,
  LabelFieldKey,
  LabelTemplateConfig,
  LabelTemplateSizeKey,
  PrintPaperPresetKey,
} from '../types/erp';

export interface PrintPaperPreset {
  key: PrintPaperPresetKey;
  label: string;
  shortLabel: string;
  widthCss: string;
  heightCss?: string;
  marginCss: string;
  pageCss: string;
  isThermalLabel: boolean;
  isEscPosRoll: boolean;
  zplSizeKey?: LabelTemplateSizeKey;
  widthMm?: number;
  heightMm?: number;
}

export const PRINT_PAPER_PRESETS: Record<PrintPaperPresetKey, PrintPaperPreset> = {
  LABEL_50x25: {
    key: 'LABEL_50x25',
    label: 'Small Item / Vial / Asset (50×25mm / 2×1in)',
    shortLabel: '50×25mm',
    widthCss: '50mm',
    heightCss: '25mm',
    marginCss: '0',
    pageCss: '@page { size: 50mm 25mm; margin: 0; }',
    isThermalLabel: true,
    isEscPosRoll: false,
    zplSizeKey: 'LABEL_50x25',
    widthMm: 50,
    heightMm: 25,
  },
  LABEL_75x50: {
    key: 'LABEL_75x50',
    label: 'Container / Drum / Bin Status (75×50mm / 3×2in)',
    shortLabel: '75×50mm',
    widthCss: '75mm',
    heightCss: '50mm',
    marginCss: '0',
    pageCss: '@page { size: 75mm 50mm; margin: 0; }',
    isThermalLabel: true,
    isEscPosRoll: false,
    zplSizeKey: 'LABEL_75x50',
    widthMm: 75,
    heightMm: 50,
  },
  LABEL_100x50: {
    key: 'LABEL_100x50',
    label: 'RM / PM Dispensing & Quarantine (100×50mm / 4×2in)',
    shortLabel: '100×50mm',
    widthCss: '100mm',
    heightCss: '50mm',
    marginCss: '0',
    pageCss: '@page { size: 100mm 50mm; margin: 0; }',
    isThermalLabel: true,
    isEscPosRoll: false,
    zplSizeKey: 'LABEL_100x50',
    widthMm: 100,
    heightMm: 50,
  },
  LABEL_100x150: {
    key: 'LABEL_100x150',
    label: 'Shipping / Dispatch / Pallet Master (100×150mm / 4×6in)',
    shortLabel: '100×150mm',
    widthCss: '100mm',
    heightCss: '150mm',
    marginCss: '0',
    pageCss: '@page { size: 100mm 150mm; margin: 0; }',
    isThermalLabel: true,
    isEscPosRoll: false,
    zplSizeKey: 'LABEL_100x150',
    widthMm: 100,
    heightMm: 150,
  },
  THERMAL_80MM: {
    key: 'THERMAL_80MM',
    label: 'Thermal Receipt / Weighbridge / Gate Slip (80mm Roll)',
    shortLabel: '80mm Roll',
    widthCss: '80mm',
    marginCss: '2mm',
    pageCss: '@page { size: 80mm auto; margin: 2mm; }',
    isThermalLabel: false,
    isEscPosRoll: true,
    widthMm: 80,
  },
  A4_PORTRAIT: {
    key: 'A4_PORTRAIT',
    label: 'Standard Report / Certificate (A4 Portrait 210×297mm)',
    shortLabel: 'A4 Portrait',
    widthCss: '210mm',
    marginCss: '10mm',
    pageCss: '@page { size: 210mm 297mm; margin: 10mm; }',
    isThermalLabel: false,
    isEscPosRoll: false,
    widthMm: 210,
    heightMm: 297,
  },
  A5_SLIP: {
    key: 'A5_SLIP',
    label: 'A5 Slip (148×210mm)',
    shortLabel: 'A5 Slip',
    widthCss: '148mm',
    marginCss: '8mm',
    pageCss: '@page { size: 148mm 210mm; margin: 8mm; }',
    isThermalLabel: false,
    isEscPosRoll: false,
    widthMm: 148,
    heightMm: 210,
  },
};

export interface DefaultZplTemplateSpec {
  name: string;
  widthMm: number;
  heightMm: number;
  dotsWidth: number;
  dotsHeight: number;
  zplTemplate: string;
}

export const DEFAULT_ZPL_TEMPLATES: Record<LabelTemplateSizeKey, DefaultZplTemplateSpec> = {
  LABEL_50x25: {
    name: 'Small Item / Asset Label (50mm × 25mm)',
    widthMm: 50,
    heightMm: 25,
    dotsWidth: 400,
    dotsHeight: 200,
    zplTemplate: `^XA
^CI28
^PW400
^LL200
^FO12,10^A0N,20,20^FD{{Company_Name}}^FS
^FO12,34^A0N,22,22^FD{{Item_Code}} | {{Batch_Lot_No}}^FS
^FO12,60^A0N,18,18^FD{{Item_Name}}^FS
^FO12,86^BY1.5,2.5,52^BCN,52,Y,N,N^FD{{Item_Code}}-{{Batch_Lot_No}}^FS
^FO300,14^BQN,2,3^FDQA,{{QR_Payload}}^FS
^FO12,168^A0N,16,16^FDExp: {{Expiry_Retest_Date}} | {{Net_Weight}}^FS
^XZ`,
  },
  LABEL_75x50: {
    name: 'Container / Status Label (75mm × 50mm)',
    widthMm: 75,
    heightMm: 50,
    dotsWidth: 600,
    dotsHeight: 400,
    zplTemplate: `^XA
^CI28
^PW600
^LL400
^FO10,10^GB580,380,2^FS
^FO10,10^GB580,46,46,B^FS
^FO22,20^FR^A0N,28,28^FD{{Status_Badge}} - {{Company_Name}}^FS
^FO22,70^A0N,24,24^FDItem: {{Item_Name}} ({{Item_Code}})^FS
^FO22,104^A0N,24,24^FDBatch/Lot: {{Batch_Lot_No}} | A.R.: {{AR_No}}^FS
^FO22,138^A0N,22,22^FDMfg: {{Mfg_Date}}  Exp/Retest: {{Expiry_Retest_Date}}^FS
^FO22,172^A0N,22,22^FDGross: {{Gross_Weight}} | Tare: {{Tare_Weight}} | Net: {{Net_Weight}}^FS
^FO22,206^A0N,20,20^FDContainer: {{Container_X_of_Y}}  Potency/LOD: {{Potency_LOD}}^FS
^FO22,245^BY2,2.5,68^BCN,68,Y,N,N^FD{{Batch_Lot_No}}^FS
^FO445,235^BQN,2,4^FDQA,{{QR_Payload}}^FS
^FO22,360^A0N,18,18^FDBy: {{Verified_By}} | {{Print_Timestamp}}^FS
^XZ`,
  },
  LABEL_100x50: {
    name: 'RM/PM Dispensing Label (100mm × 50mm)',
    widthMm: 100,
    heightMm: 50,
    dotsWidth: 800,
    dotsHeight: 400,
    zplTemplate: `^XA
^CI28
^PW800
^LL400
^FO12,10^GB776,380,2^FS
^FO24,22^A0N,28,28^FD{{Company_Name}} - DISPENSING LABEL^FS
^FO580,18^GB195,38,38,B^FS
^FO592,25^FR^A0N,24,24^FD{{Status_Badge}}^FS
^FO12,62^GB776,2,2^FS
^FO24,74^A0N,24,24^FDMaterial: {{Item_Name}} [{{Item_Code}}]^FS
^FO24,108^A0N,24,24^FDBatch No: {{Batch_Lot_No}} | Order/BMR: {{PO_SO_Number}}^FS
^FO24,142^A0N,22,22^FDGross Wt: {{Gross_Weight}}  Tare Wt: {{Tare_Weight}}  Net Wt: {{Net_Weight}}^FS
^FO24,176^A0N,22,22^FDPotency/LOD: {{Potency_LOD}} | Exp/Retest: {{Expiry_Retest_Date}}^FS
^FO24,210^A0N,20,20^FDContainer: {{Container_X_of_Y}} | Dispensed By: {{Verified_By}}^FS
^FO24,248^BY2,3,72^BCN,72,Y,N,N^FD{{Item_Code}}-{{Batch_Lot_No}}^FS
^FO625,230^BQN,2,5^FDQA,{{QR_Payload}}^FS
^FO24,358^A0N,18,18^FDPrinted: {{Print_Timestamp}}^FS
^XZ`,
  },
  LABEL_100x150: {
    name: 'Shipping / Dispatch Master Label (100mm × 150mm)',
    widthMm: 100,
    heightMm: 150,
    dotsWidth: 800,
    dotsHeight: 1200,
    zplTemplate: `^XA
^CI28
^PW800
^LL1200
^FO16,16^GB768,1168,3^FS
^FO32,34^A0N,34,34^FD{{Company_Name}}^FS
^FO32,76^A0N,22,22^FDDISPATCH / PALLET MASTER LABEL^FS
^FO16,112^GB768,3,3^FS
^FO32,132^A0N,22,22^FDSHIP TO / CUSTOMER:^FS
^FO32,162^A0N,32,32^FD{{Customer_Vendor_Name}}^FS
^FO32,206^A0N,24,24^FDPO / SO Ref: {{PO_SO_Number}}^FS
^FO16,250^GB768,3,3^FS
^FO32,272^A0N,24,24^FDPRODUCT / SKU:^FS
^FO32,304^A0N,32,32^FD{{Item_Name}}^FS
^FO32,348^A0N,26,26^FDCode: {{Item_Code}} | Batch/Lot: {{Batch_Lot_No}}^FS
^FO32,390^A0N,24,24^FDMfg Date: {{Mfg_Date}} | Expiry: {{Expiry_Retest_Date}}^FS
^FO16,436^GB768,3,3^FS
^FO32,460^A0N,28,28^FDGross Wt: {{Gross_Weight}}^FS
^FO400,460^A0N,28,28^FDNet Wt: {{Net_Weight}}^FS
^FO32,506^A0N,26,26^FDPackage / Pallet: {{Container_X_of_Y}}^FS
^FO400,506^A0N,26,26^FDStatus: {{Status_Badge}}^FS
^FO16,554^GB768,3,3^FS
^FO50,585^BY3,3,130^BCN,130,Y,N,N^FD{{PO_SO_Number}}-{{Batch_Lot_No}}^FS
^FO16,765^GB768,3,3^FS
^FO48,795^BQN,2,8^FDQA,{{QR_Payload}}^FS
^FO310,810^A0N,24,24^FDScan QR for Digital CoA,^FS
^FO310,844^A0N,24,24^FDE-Way Bill & Packing List^FS
^FO310,895^A0N,22,22^FDVerified By: {{Verified_By}}^FS
^FO310,930^A0N,22,22^FDTimestamp: {{Print_Timestamp}}^FS
^FO16,1090^GB768,3,3^FS
^FO32,1112^A0N,24,24^FDHANDLE WITH CARE | STORE AS PER LABEL INSTRUCTIONS^FS
^XZ`,
  },
};

export const ALL_LABEL_FIELDS: Array<{ key: LabelFieldKey; label: string }> = [
  { key: 'Company_Name', label: 'Company Name' },
  { key: 'Status_Badge', label: 'Status Badge' },
  { key: 'Item_Code', label: 'Item Code' },
  { key: 'Item_Name', label: 'Item Name' },
  { key: 'Batch_Lot_No', label: 'Batch / Lot No.' },
  { key: 'AR_No', label: 'A.R. No.' },
  { key: 'Mfg_Date', label: 'Mfg Date' },
  { key: 'Expiry_Retest_Date', label: 'Expiry / Retest Date' },
  { key: 'Gross_Weight', label: 'Gross Weight' },
  { key: 'Tare_Weight', label: 'Tare Weight' },
  { key: 'Net_Weight', label: 'Net Weight' },
  { key: 'Potency_LOD', label: 'Potency / LOD' },
  { key: 'Container_X_of_Y', label: 'Container X of Y' },
  { key: 'Customer_Vendor_Name', label: 'Customer / Vendor Name' },
  { key: 'PO_SO_Number', label: 'PO / SO / BMR Number' },
  { key: 'Verified_By', label: 'Verified / Dispensed By' },
  { key: 'Print_Timestamp', label: 'Print Timestamp' },
  { key: 'BARCODE_1D', label: '1D Barcode (Code 128)' },
  { key: 'QR_2D', label: '2D QR Code' },
];

export const LABEL_CATEGORY_OPTIONS: Array<{ key: LabelCategory; label: string }> = [
  { key: 'MATERIAL_STATUS', label: 'Material Status' },
  { key: 'DISPENSING', label: 'Dispensing' },
  { key: 'FINISHED_GOODS', label: 'Finished Goods' },
  { key: 'SHIPPING', label: 'Shipping' },
  { key: 'ASSET_EQUIPMENT', label: 'Asset / Equipment' },
];

export interface LabelPlaceholderValues {
  Org_ID?: string;
  Company_Name?: string;
  Item_Code?: string;
  Item_Name?: string;
  Batch_Lot_No?: string;
  AR_No?: string;
  Status_Badge?: string;
  Mfg_Date?: string;
  Expiry_Retest_Date?: string;
  Gross_Weight?: string;
  Tare_Weight?: string;
  Net_Weight?: string;
  Potency_LOD?: string;
  Container_X_of_Y?: string;
  Customer_Vendor_Name?: string;
  PO_SO_Number?: string;
  Verified_By?: string;
  Print_Timestamp?: string;
  QR_Payload?: string;
}

export function buildDefaultLabelTemplateConfig(
  orgId: string,
  sizeKey: LabelTemplateSizeKey,
  category: LabelCategory = 'MATERIAL_STATUS'
): LabelTemplateConfig {
  const base = DEFAULT_ZPL_TEMPLATES[sizeKey];
  const orderedFields: LabelFieldKey[] = ALL_LABEL_FIELDS.map((f) => f.key);
  const enabledDefaults: Record<LabelTemplateSizeKey, LabelFieldKey[]> = {
    LABEL_50x25: [
      'Company_Name',
      'Item_Code',
      'Item_Name',
      'Batch_Lot_No',
      'Expiry_Retest_Date',
      'Net_Weight',
      'BARCODE_1D',
      'QR_2D',
    ],
    LABEL_75x50: [
      'Company_Name',
      'Status_Badge',
      'Item_Name',
      'Item_Code',
      'Batch_Lot_No',
      'AR_No',
      'Mfg_Date',
      'Expiry_Retest_Date',
      'Gross_Weight',
      'Tare_Weight',
      'Net_Weight',
      'Container_X_of_Y',
      'Potency_LOD',
      'Verified_By',
      'Print_Timestamp',
      'BARCODE_1D',
      'QR_2D',
    ],
    LABEL_100x50: [
      'Company_Name',
      'Status_Badge',
      'Item_Name',
      'Item_Code',
      'Batch_Lot_No',
      'PO_SO_Number',
      'Gross_Weight',
      'Tare_Weight',
      'Net_Weight',
      'Potency_LOD',
      'Expiry_Retest_Date',
      'Container_X_of_Y',
      'Verified_By',
      'Print_Timestamp',
      'BARCODE_1D',
      'QR_2D',
    ],
    LABEL_100x150: [
      'Company_Name',
      'Customer_Vendor_Name',
      'PO_SO_Number',
      'Item_Name',
      'Item_Code',
      'Batch_Lot_No',
      'Mfg_Date',
      'Expiry_Retest_Date',
      'Gross_Weight',
      'Net_Weight',
      'Container_X_of_Y',
      'Status_Badge',
      'Verified_By',
      'Print_Timestamp',
      'BARCODE_1D',
      'QR_2D',
    ],
  };

  return {
    id: `lbltpl_${orgId}_${sizeKey}_${category}`,
    organisation_id: orgId,
    sizeKey,
    category,
    name: base.name,
    dpi: 203,
    fontSize: 'MEDIUM',
    qrMagnification: sizeKey === 'LABEL_50x25' ? 3 : sizeKey === 'LABEL_75x50' ? 4 : sizeKey === 'LABEL_100x50' ? 5 : 8,
    barcodeHeightMm: sizeKey === 'LABEL_50x25' ? 6.5 : sizeKey === 'LABEL_75x50' ? 8.5 : sizeKey === 'LABEL_100x50' ? 9 : 16,
    showBorder: sizeKey !== 'LABEL_50x25',
    orderedFields,
    enabledFields: enabledDefaults[sizeKey],
  };
}

/** Structured QR payload: ORG|ITEM|BATCH|NET_WT|EXP|STATUS */
export function buildStructuredQrPayload(vals: LabelPlaceholderValues): string {
  if (vals.QR_Payload && vals.QR_Payload.trim()) return vals.QR_Payload.trim();
  return [
    vals.Org_ID || 'ORG',
    vals.Item_Code || 'ITEM',
    vals.Batch_Lot_No || 'BATCH',
    vals.Net_Weight || 'N/A',
    vals.Expiry_Retest_Date || 'N/A',
    (vals.Status_Badge || 'ACTIVE').replace(/\s+/g, '_'),
  ].join('|');
}

function sanitizeZplText(val: string | undefined): string {
  return String(val ?? '')
    .replace(/[\^~]/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

/** Scales raw ZPL II coordinates & dimensions by 1.5x when targeting 300 DPI. */
export function scaleZplForDpi(zpl: string, dpi: 203 | 300): string {
  if (dpi === 203) return zpl;
  const f = 1.5;
  const s = (n: string) => String(Math.max(1, Math.round(Number(n) * f)));
  return zpl
    .replace(/\^PW(\d+)/g, (_, w) => `^PW${s(w)}`)
    .replace(/\^LL(\d+)/g, (_, h) => `^LL${s(h)}`)
    .replace(/\^FO(\d+),(\d+)/g, (_, x, y) => `^FO${s(x)},${s(y)}`)
    .replace(/\^GB(\d+),(\d+),(\d+)/g, (_, w, h, t) => `^GB${s(w)},${s(h)},${s(t)}`)
    .replace(/\^A0N,(\d+),(\d+)/g, (_, h, w) => `^A0N,${s(h)},${s(w)}`)
    .replace(/\^BCN,(\d+),/g, (_, h) => `^BCN,${s(h)},`)
    .replace(/\^BY([\d.]+),([\d.]+),(\d+)/g, (_, mw, r, h) => {
      const scaledMw = Math.max(1, Math.min(10, Math.round(Number(mw) * f * 10) / 10));
      return `^BY${scaledMw},${r},${s(h)}`;
    })
    .replace(/\^BQN,(\d+),(\d+)/g, (_, model, mag) => {
      const scaledMag = Math.max(1, Math.min(10, Math.round(Number(mag) * f)));
      return `^BQN,${model},${scaledMag}`;
    });
}

function resolveFieldDisplay(key: LabelFieldKey, vals: LabelPlaceholderValues): string {
  switch (key) {
    case 'Company_Name':
      return vals.Company_Name || 'Dharmendra ERP';
    case 'Status_Badge':
      return `STATUS: ${vals.Status_Badge || 'ACTIVE'}`;
    case 'Item_Code':
      return `Code: ${vals.Item_Code || 'N/A'}`;
    case 'Item_Name':
      return `Item: ${vals.Item_Name || 'N/A'}`;
    case 'Batch_Lot_No':
      return `Batch/Lot: ${vals.Batch_Lot_No || 'N/A'}`;
    case 'AR_No':
      return `A.R. No: ${vals.AR_No || 'PENDING'}`;
    case 'Mfg_Date':
      return `Mfg Date: ${vals.Mfg_Date || 'N/A'}`;
    case 'Expiry_Retest_Date':
      return `Exp/Retest: ${vals.Expiry_Retest_Date || 'N/A'}`;
    case 'Gross_Weight':
      return `Gross Wt: ${vals.Gross_Weight || 'N/A'}`;
    case 'Tare_Weight':
      return `Tare Wt: ${vals.Tare_Weight || 'N/A'}`;
    case 'Net_Weight':
      return `Net Wt: ${vals.Net_Weight || 'N/A'}`;
    case 'Potency_LOD':
      return `Potency/LOD: ${vals.Potency_LOD || 'N/A'}`;
    case 'Container_X_of_Y':
      return `Container: ${vals.Container_X_of_Y || '1 of 1'}`;
    case 'Customer_Vendor_Name':
      return `Party: ${vals.Customer_Vendor_Name || 'N/A'}`;
    case 'PO_SO_Number':
      return `PO/SO/BMR: ${vals.PO_SO_Number || 'N/A'}`;
    case 'Verified_By':
      return `Verified By: ${vals.Verified_By || 'Authorized'}`;
    case 'Print_Timestamp':
      return `Printed: ${vals.Print_Timestamp || new Date().toISOString().slice(0, 19).replace('T', ' ')}`;
    default:
      return '';
  }
}

/**
 * Generates raw ZPL II label payload using either the canonical default template (with automatic DPI scaling)
 * or dynamic field reflow when customized in the Super Admin Label Template Designer.
 */
export function generateZplLabel(params: {
  sizeKey: LabelTemplateSizeKey;
  values: LabelPlaceholderValues;
  template?: LabelTemplateConfig | null;
  dpiOverride?: 203 | 300;
  useCustomReflow?: boolean;
}): string {
  const { sizeKey, values, template, dpiOverride, useCustomReflow } = params;
  const spec = DEFAULT_ZPL_TEMPLATES[sizeKey];
  const dpi: 203 | 300 = dpiOverride ?? template?.dpi ?? 203;
  const qrPayload = buildStructuredQrPayload(values);
  const fullVals: Required<LabelPlaceholderValues> = {
    Org_ID: sanitizeZplText(values.Org_ID || 'ORG'),
    Company_Name: sanitizeZplText(values.Company_Name || 'Dharmendra ERP'),
    Item_Code: sanitizeZplText(values.Item_Code || 'N/A'),
    Item_Name: sanitizeZplText(values.Item_Name || 'Material'),
    Batch_Lot_No: sanitizeZplText(values.Batch_Lot_No || 'N/A'),
    AR_No: sanitizeZplText(values.AR_No || 'PENDING'),
    Status_Badge: sanitizeZplText(values.Status_Badge || 'APPROVED'),
    Mfg_Date: sanitizeZplText(values.Mfg_Date || 'N/A'),
    Expiry_Retest_Date: sanitizeZplText(values.Expiry_Retest_Date || 'N/A'),
    Gross_Weight: sanitizeZplText(values.Gross_Weight || 'N/A'),
    Tare_Weight: sanitizeZplText(values.Tare_Weight || 'N/A'),
    Net_Weight: sanitizeZplText(values.Net_Weight || 'N/A'),
    Potency_LOD: sanitizeZplText(values.Potency_LOD || 'N/A'),
    Container_X_of_Y: sanitizeZplText(values.Container_X_of_Y || '1 of 1'),
    Customer_Vendor_Name: sanitizeZplText(values.Customer_Vendor_Name || 'N/A'),
    PO_SO_Number: sanitizeZplText(values.PO_SO_Number || 'N/A'),
    Verified_By: sanitizeZplText(values.Verified_By || 'Authorized'),
    Print_Timestamp: sanitizeZplText(
      values.Print_Timestamp || new Date().toISOString().slice(0, 19).replace('T', ' ')
    ),
    QR_Payload: sanitizeZplText(qrPayload),
  };

  // If custom ZPL override is provided, interpolate placeholders & scale DPI
  if (template?.customZplOverride && template.customZplOverride.trim()) {
    const filled = template.customZplOverride.replace(/\{\{(\w+)\}\}/g, (_, k) => {
      return fullVals[k as keyof LabelPlaceholderValues] ?? '';
    });
    return scaleZplForDpi(filled, dpi);
  }

  // If caller has a customized template with altered field selections/order, reflow Y coordinates dynamically
  if (template && (useCustomReflow || template.enabledFields.length > 0)) {
    const defaultCfg = buildDefaultLabelTemplateConfig(template.organisation_id, sizeKey, template.category);
    const sameOrder =
      template.enabledFields.length === defaultCfg.enabledFields.length &&
      template.enabledFields.every((f, idx) => f === defaultCfg.enabledFields[idx]) &&
      template.fontSize === defaultCfg.fontSize &&
      template.showBorder === defaultCfg.showBorder &&
      template.qrMagnification === defaultCfg.qrMagnification &&
      template.barcodeHeightMm === defaultCfg.barcodeHeightMm;

    if (!sameOrder) {
      const enabledSet = new Set(template.enabledFields);
      const activeTextFields = template.orderedFields.filter(
        (k) => k !== 'BARCODE_1D' && k !== 'QR_2D' && enabledSet.has(k)
      );
      const fontMult = template.fontSize === 'SMALL' ? 0.85 : template.fontSize === 'LARGE' ? 1.18 : 1;
      const baseFontH = sizeKey === 'LABEL_50x25' ? 18 : sizeKey === 'LABEL_100x150' ? 28 : 22;
      const fontH = Math.max(14, Math.round(baseFontH * fontMult));
      const lineStep = Math.round(fontH * 1.28);
      const qrMag = Math.max(1, Math.min(10, Math.round(template.qrMagnification || 4)));
      const barcodeDots = Math.max(28, Math.round((template.barcodeHeightMm || 8) * 8));

      const lines: string[] = [
        '^XA',
        '^CI28',
        `^PW${spec.dotsWidth}`,
        `^LL${spec.dotsHeight}`,
      ];
      if (template.showBorder) {
        lines.push(`^FO10,10^GB${spec.dotsWidth - 20},${spec.dotsHeight - 20},2^FS`);
      }

      let curY = template.showBorder ? 24 : 10;
      const textMaxW = enabledSet.has('QR_2D') ? Math.round(spec.dotsWidth * 0.68) : spec.dotsWidth - 36;
      const reservedBottom = enabledSet.has('BARCODE_1D') ? barcodeDots + 28 : 16;

      for (const fieldKey of activeTextFields) {
        if (curY + fontH > spec.dotsHeight - reservedBottom) break;
        const text = sanitizeZplText(resolveFieldDisplay(fieldKey, fullVals));
        if (!text) continue;
        lines.push(`^FO20,${curY}^A0N,${fontH},${fontH}^FB${textMaxW},1,0,L,0^FD${text}^FS`);
        curY += lineStep;
      }

      if (enabledSet.has('QR_2D')) {
        const qrX = Math.max(24, spec.dotsWidth - qrMag * 28 - 22);
        const qrY = sizeKey === 'LABEL_100x150' ? Math.min(spec.dotsHeight - 260, curY + 12) : 22;
        lines.push(`^FO${qrX},${qrY}^BQN,2,${qrMag}^FDQA,${fullVals.QR_Payload}^FS`);
      }
      if (enabledSet.has('BARCODE_1D')) {
        const bcY = Math.max(curY + 8, spec.dotsHeight - barcodeDots - 28);
        const bcMod = sizeKey === 'LABEL_100x150' ? 3 : sizeKey === 'LABEL_50x25' ? 1.5 : 2;
        const bcData = sanitizeZplText(`${fullVals.Item_Code}-${fullVals.Batch_Lot_No}`);
        lines.push(`^FO20,${bcY}^BY${bcMod},2.5,${barcodeDots}^BCN,${barcodeDots},Y,N,N^FD${bcData}^FS`);
      }
      lines.push('^XZ');
      return scaleZplForDpi(lines.join('\n'), dpi);
    }
  }

  // Canonical DEFAULT_ZPL_TEMPLATES path
  const filledDefault = spec.zplTemplate.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    return fullVals[k as keyof LabelPlaceholderValues] ?? '';
  });
  return scaleZplForDpi(filledDefault, dpi);
}

/**
 * Generates raw ESC/POS byte sequence (Uint8Array) for 80mm thermal slip printers
 * (Gate Passes, Visitor Slips, Weighbridge Slips, Dispatch Receipts).
 * Includes ESC @ init, bold header, key-value lines, GS k Code128 barcode, and GS V auto-cut.
 */
export function generateEscPosSlip(params: {
  companyName: string;
  title: string;
  docNo: string;
  fields: Array<{ label: string; value: string }>;
  barcodeValue?: string;
  footer?: string;
}): Uint8Array {
  const bytes: number[] = [];
  const pushStr = (s: string) => {
    const clean = s.replace(/[^\x20-\x7E]/g, ' ');
    for (let i = 0; i < clean.length; i += 1) bytes.push(clean.charCodeAt(i));
  };
  const pushLine = (s = '') => {
    pushStr(s);
    bytes.push(0x0a);
  };

  // ESC @ (Initialize)
  bytes.push(0x1b, 0x40);
  // Align Center
  bytes.push(0x1b, 0x61, 0x01);
  // Bold ON + Double height
  bytes.push(0x1b, 0x45, 0x01, 0x1d, 0x21, 0x10);
  pushLine(params.companyName.slice(0, 32));
  // Reset size, keep bold
  bytes.push(0x1d, 0x21, 0x00);
  pushLine(params.title.slice(0, 42));
  bytes.push(0x1b, 0x45, 0x00);
  pushLine(`REF: ${params.docNo}`);
  pushLine('------------------------------------------------');

  // Align Left
  bytes.push(0x1b, 0x61, 0x00);
  for (const f of params.fields) {
    const left = `${f.label}: `;
    const line = `${left}${f.value || '-'}`;
    pushLine(line.slice(0, 48));
  }
  pushLine('------------------------------------------------');

  // Center Barcode (GS k 73 = Code128)
  if (params.barcodeValue) {
    const bc = params.barcodeValue.replace(/[^\x20-\x7E]/g, '').slice(0, 24);
    if (bc.length > 0) {
      bytes.push(0x1b, 0x61, 0x01);
      bytes.push(0x1d, 0x68, 0x40); // Height = 64 dots
      bytes.push(0x1d, 0x77, 0x02); // Module width = 2
      bytes.push(0x1d, 0x48, 0x02); // HRI below barcode
      const payload = `{B${bc}`;
      bytes.push(0x1d, 0x6b, 73, payload.length);
      pushStr(payload);
      bytes.push(0x0a, 0x0a);
    }
  }

  // Footer
  bytes.push(0x1b, 0x61, 0x01);
  pushLine(params.footer || `Printed: ${new Date().toLocaleString()}`);
  pushLine('Dharmendra ERP Controlled Slip');
  bytes.push(0x0a, 0x0a, 0x0a);

  // GS V 66 0 (Partial cut with feed)
  bytes.push(0x1d, 0x56, 0x42, 0x00);
  return new Uint8Array(bytes);
}

export function downloadRawPrinterFile(content: string | Uint8Array, filename: string) {
  const blob =
    typeof content === 'string'
      ? new Blob([content], { type: 'text/plain;charset=utf-8' })
      : new Blob([new Uint8Array(content)], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ThermalTransmitResult {
  ok: boolean;
  transport: 'WEB_SERIAL' | 'PRINT_BRIDGE' | 'DOWNLOAD_FALLBACK';
  message: string;
}

/**
 * Attempts direct raw thermal transmission via:
 * 1) Local Print Bridge WebSocket (ws://localhost:9100/print)
 * 2) Web Serial API (navigator.serial) if available & clicked by user
 * 3) Graceful fallback downloading .zpl / .prn file
 */
export async function transmitThermalPayload(params: {
  payload: string | Uint8Array;
  fallbackFileName: string;
  bridgeUrl?: string;
}): Promise<ThermalTransmitResult> {
  const bridgeUrl = params.bridgeUrl || 'ws://localhost:9100/print';
  const rawBytes =
    typeof params.payload === 'string'
      ? new TextEncoder().encode(params.payload)
      : params.payload;

  // Attempt 1: Local Print Bridge WebSocket (fast timeout so fallback stays responsive)
  const sentViaBridge = await new Promise<boolean>((resolve) => {
    try {
      const ws = new WebSocket(bridgeUrl);
      const timer = window.setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        resolve(false);
      }, 900);
      ws.onopen = () => {
        window.clearTimeout(timer);
        try {
          ws.send(
            typeof params.payload === 'string' ? params.payload : new Uint8Array(rawBytes)
          );
          window.setTimeout(() => {
            try {
              ws.close();
            } catch {
              // ignore
            }
          }, 150);
          resolve(true);
        } catch {
          resolve(false);
        }
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        resolve(false);
      };
    } catch {
      resolve(false);
    }
  });

  if (sentViaBridge) {
    return {
      ok: true,
      transport: 'PRINT_BRIDGE',
      message: `Sent directly to local thermal Print Bridge (${bridgeUrl}).`,
    };
  }

  // Attempt 2: Web Serial API (requires user gesture & browser support)
  const navAny = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        writable?: { getWriter: () => { write: (data: Uint8Array) => Promise<void>; releaseLock: () => void } };
        close: () => Promise<void>;
      }>;
    };
  };
  if (navAny.serial) {
    try {
      const port = await navAny.serial.requestPort();
      await port.open({ baudRate: 9600 });
      const writer = port.writable?.getWriter();
      if (writer) {
        await writer.write(rawBytes);
        writer.releaseLock();
      }
      await port.close();
      return {
        ok: true,
        transport: 'WEB_SERIAL',
        message: 'Sent directly to thermal printer via Web Serial API.',
      };
    } catch {
      // User cancelled or no serial printer attached — fall through gracefully
    }
  }

  // Attempt 3: Graceful .zpl / .prn file download fallback
  downloadRawPrinterFile(params.payload, params.fallbackFileName);
  return {
    ok: true,
    transport: 'DOWNLOAD_FALLBACK',
    message: `No printer bridge/serial port connected. Downloaded ${params.fallbackFileName}.`,
  };
}
