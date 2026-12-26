import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  AllowedUserDoc,
  ApprovalRequestDoc,
  AuditTrailDoc,
  ComputedApiSlot,
  ComputedBomRow,
  FormulaDoc,
  HeaderConfigDoc,
  MaterialLotDoc,
  PurchaseOrderDoc,
  ShortageSummaryRow,
  SupplierDoc,
  SyncActivityLogDoc,
  WarehouseDoc,
  WorkerAnalyticsRow,
  WorkerPoolAnalyticsRow,
} from '../types/inventory';
import {
  resolveOrganizationProfile,
  type OrganizationProfile,
} from '../data/organizationProfiles';

export interface ExportActorContext {
  workspaceName: string;
  headerConfig?: HeaderConfigDoc | null;
  activeStaffUser?: AllowedUserDoc | null;
  orgProfile?: OrganizationProfile;
  organizationId?: string;
}

export interface TransferSlipRecord {
  slipNo: string;
  dateText: string;
  controlNo: string;
  itemCode: string;
  materialName: string;
  qty: number;
  uom: string;
  fromLocation: string;
  toLocation: string;
  authorizedBy: string;
  reason: string;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRowsToCsv(
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string
) {
  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function parseFlexibleDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // DD/MM/YYYY or D/M/YYYY
  const ddmmyyyy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (ddmmyyyy) {
    const day = Number(ddmmyyyy[1]);
    const month = Number(ddmmyyyy[2]) - 1;
    const year = Number(ddmmyyyy[3]);
    const d = new Date(year, month, day);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // ISO YYYY-MM-DD or parseable
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getFlexibleDaysUntil(dateStr?: string): number | null {
  const d = parseFlexibleDate(dateStr);
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || 'Sheet1').slice(0, 31);
}

function buildWorksheet(
  headers: string[],
  rows: Array<Array<string | number>>,
  metaLines?: string[]
): XLSX.WorkSheet {
  const aoa: Array<Array<string | number>> = [];
  if (metaLines && metaLines.length > 0) {
    for (const line of metaLines) {
      aoa.push([line]);
    }
    aoa.push([]);
  }
  aoa.push(headers);
  for (const row of rows) {
    aoa.push(row);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const colWidths = headers.map((h, colIdx) => {
    let maxLen = String(h).length;
    for (const row of rows) {
      const valLen = String(row[colIdx] ?? '').length;
      if (valLen > maxLen) maxLen = valLen;
    }
    return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
  });
  ws['!cols'] = colWidths;
  return ws;
}

export function exportRowsToExcel(
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
  sheetName = 'Report',
  metaLines?: string[]
) {
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheet(headers, rows, metaLines);
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheetName));
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, safeName);
}

export interface ExcelSheetSpec {
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  metaLines?: string[];
}

export function exportMultiSheetExcel(sheets: ExcelSheetSpec[], filename: string) {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  for (const spec of sheets) {
    let base = sanitizeSheetName(spec.sheetName);
    let candidate = base;
    let idx = 2;
    while (usedNames.has(candidate)) {
      const suffix = ` (${idx++})`;
      candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    }
    usedNames.add(candidate);
    const ws = buildWorksheet(spec.headers, spec.rows, spec.metaLines);
    XLSX.utils.book_append_sheet(wb, ws, candidate);
  }
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, safeName);
}

function resolveCtxProfile(ctx?: ExportActorContext): {
  profile: OrganizationProfile;
  orgId: string;
} {
  const profile =
    ctx?.orgProfile ?? resolveOrganizationProfile(ctx?.headerConfig?.organizationNature);
  const orgId =
    ctx?.organizationId || ctx?.headerConfig?.organizationId || profile.defaultOrgId;
  return { profile, orgId };
}

function buildMetaLines(ctx: ExportActorContext, title: string): string[] {
  const { profile, orgId } = resolveCtxProfile(ctx);
  const appTitle = ctx.headerConfig?.appTitle || ctx.workspaceName || 'Dharmendra';
  const entityLbl = ctx.headerConfig?.entityHeaderLabel || profile.defaultEntityLabel;
  const divLbl = ctx.headerConfig?.divisionHeaderLabel || profile.defaultDivisionLabel;
  const storeLbl = ctx.headerConfig?.storeHeaderLabel || profile.defaultStoreLabel;
  const staffText = ctx.activeStaffUser
    ? `Prepared By: ${ctx.activeStaffUser.displayName} (${ctx.activeStaffUser.employeeId} · ${ctx.activeStaffUser.role} · Org Scope: ${ctx.activeStaffUser.organizationId || 'ALL'})`
    : 'Prepared By: Authorized Staff';
  const footerNote =
    ctx.headerConfig?.reportFooterNote || profile.defaultReportFooter;

  return [
    `${appTitle} [${orgId} · ${profile.shortLabel}] — ${title}`,
    `${entityLbl} / ${divLbl} / ${storeLbl}  |  ${staffText}  |  Generated: ${new Date().toLocaleString()}`,
    footerNote,
  ];
}

function addPdfHeaderAndFooter(
  doc: jsPDF,
  title: string,
  subtitle: string,
  ctx?: ExportActorContext
) {
  const { profile, orgId } = resolveCtxProfile(ctx);
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 40, 36);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Org ID: ${orgId} (${profile.shortLabel})  |  ${subtitle}`, 40, 52);

  const staffTxt = ctx?.activeStaffUser
    ? `Prepared by: ${ctx.activeStaffUser.displayName} (${ctx.activeStaffUser.employeeId} · ${ctx.activeStaffUser.role})`
    : '';
  const noteTxt = ctx?.headerConfig?.reportFooterNote || profile.defaultReportFooter;
  const line = [staffTxt, noteTxt].filter(Boolean).join('  |  ');
  if (line) {
    doc.setFontSize(7.5);
    doc.text(line, 40, 64);
  }
}

function applyPdfPageFooters(doc: jsPDF, ctx?: ExportActorContext) {
  const { profile, orgId } = resolveCtxProfile(ctx);
  const totalPages = doc.getNumberOfPages();
  const note =
    ctx?.headerConfig?.reportFooterNote ||
    `${profile.defaultReportFooter} (${orgId})`;
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(note, 40, pageHeight - 18);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 90, pageHeight - 18);
  }
}

function getStockCellValue(
  m: MaterialLotDoc,
  key: string,
  warehouseNames: Map<string, string>
): string | number {
  const combinedQty = m.quarantineQty + m.undertestQty + m.approvedQty;
  const computedValue = m.materialValue ?? Number((combinedQty * m.poRate).toFixed(2));
  switch (key) {
    case 'entityCode':
      return m.entityCode ?? '183';
    case 'divisionCode':
      return m.divisionCode ?? 'F';
    case 'storeCode':
      return m.storeCode ?? '1';
    case 'materialType':
      return m.materialType ?? 'RM';
    case 'controlNo':
      return m.controlNo;
    case 'retestDate':
      return m.retestDate || '';
    case 'expiryDate':
      return m.expiryDate || '';
    case 'batchDate':
      return m.batchDate || '';
    case 'materialSource':
      return m.materialSource ?? 'L';
    case 'docCode':
      return m.docCode ?? '';
    case 'docDate':
      return m.docDate ?? '';
    case 'itemCode':
      return m.itemCode;
    case 'uom':
      return m.uom === 'KG' ? 'Kgs.' : m.uom === 'Ltr' ? 'Ltrs.' : m.uom;
    case 'name':
      return m.name;
    case 'masterUom':
      return m.uom === 'KG' ? 'Kgs.' : m.uom === 'Ltr' ? 'Ltrs.' : m.uom;
    case 'groupCode':
      return m.groupCode ?? (m.subGroup === 'API' ? 'A' : m.subGroup === 'Colour' ? 'C' : 'E');
    case 'vendorCode':
      return m.vendorCode || '';
    case 'vendorName':
      return m.vendorName || m.manufacturer;
    case 'challanNo':
      return m.challanNo || '';
    case 'challanDate':
      return m.challanDate || '';
    case 'retestPeriodDays':
      return m.retestPeriodDays;
    case 'poRate':
      return Number(m.poRate.toFixed(2));
    case 'materialValue':
      return Number(computedValue.toFixed(2));
    case 'quarantineQty':
      return Number(m.quarantineQty.toFixed(3));
    case 'undertestQty':
      return Number(m.undertestQty.toFixed(3));
    case 'approvedQty':
      return Number(m.approvedQty.toFixed(3));
    case 'rejectedOwnQty':
      return Number((m.rejectedOwnQty ?? m.rejectedQty ?? 0).toFixed(3));
    case 'rejectedPartyQty':
      return Number((m.rejectedPartyQty ?? 0).toFixed(3));
    case 'holdQty':
      return Number(m.holdQty.toFixed(3));
    case 'rejectedIssuedQty':
      return Number((m.rejectedIssuedQty ?? 0).toFixed(3));
    case 'warehouse':
      return warehouseNames.get(m.warehouseId) ?? m.warehouseId;
    default:
      return '';
  }
}

const DEFAULT_STOCK_KEYS = [
  'entityCode',
  'divisionCode',
  'storeCode',
  'materialType',
  'controlNo',
  'retestDate',
  'expiryDate',
  'batchDate',
  'materialSource',
  'docCode',
  'docDate',
  'itemCode',
  'uom',
  'name',
  'groupCode',
  'vendorCode',
  'vendorName',
  'challanNo',
  'challanDate',
  'retestPeriodDays',
  'poRate',
  'materialValue',
  'quarantineQty',
  'undertestQty',
  'approvedQty',
  'rejectedOwnQty',
  'rejectedPartyQty',
  'holdQty',
  'rejectedIssuedQty',
];

function resolveStockColumns(headerConfig?: HeaderConfigDoc | null): Array<{ key: string; label: string }> {
  if (headerConfig?.inventoryColumns && headerConfig.inventoryColumns.length > 0) {
    return headerConfig.inventoryColumns
      .filter((c) => c.visible)
      .map((c) => ({ key: c.key, label: c.label }));
  }
  return DEFAULT_STOCK_KEYS.map((k) => ({ key: k, label: k }));
}

// 1. STOCK REGISTER (EXCEL + PDF)
export function buildStockRegisterSheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const { profile } = resolveCtxProfile(ctx);
  const cols = resolveStockColumns(ctx.headerConfig);
  const headers = [...cols.map((c) => c.label), 'Sub-Group', profile.terms.locationLabel];
  const rows = materials.map((m) => [
    ...cols.map((c) => getStockCellValue(m, c.key, warehouseNames)),
    m.subGroup,
    warehouseNames.get(m.warehouseId) ?? m.warehouseId,
  ]);
  return {
    sheetName: 'Stock Register',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `${profile.terms.inventoryHeading} (${materials.length} Lots)`),
  };
}

export function exportStockRegisterExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildStockRegisterSheet(materials, warehouseNames, ctx);
  exportMultiSheetExcel(
    [spec],
    `RM_Stock_Register_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportInventoryListPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  workspaceName: string,
  headerConfig?: HeaderConfigDoc | null,
  activeStaffUser?: AllowedUserDoc | null
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const ctx: ExportActorContext = { workspaceName, headerConfig, activeStaffUser };
  const { profile } = resolveCtxProfile(ctx);
  const entityLbl = headerConfig?.entityHeaderLabel || profile.defaultEntityLabel;
  const divLbl = headerConfig?.divisionHeaderLabel || profile.defaultDivisionLabel;
  const storeLbl = headerConfig?.storeHeaderLabel || profile.defaultStoreLabel;

  addPdfHeaderAndFooter(
    doc,
    `${profile.terms.inventoryHeading.toUpperCase()} (${entityLbl} / ${divLbl} / ${storeLbl})`,
    `${workspaceName}  |  Total Lots: ${materials.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  const labelFor = (key: string, fallback: string) =>
    headerConfig?.inventoryColumns.find((c) => c.key === key)?.label || fallback;

  const pdfCols: Array<{ key: string; label: string; value: (m: MaterialLotDoc) => string }> = [
    { key: 'controlNo', label: labelFor('controlNo', 'Control No.'), value: (m) => m.controlNo },
    { key: 'itemCode', label: labelFor('itemCode', 'Code'), value: (m) => m.itemCode },
    { key: 'name', label: labelFor('name', 'Material Description'), value: (m) => m.name },
    { key: 'groupCode', label: labelFor('groupCode', 'Grp'), value: (m) => m.groupCode ?? m.subGroup },
    { key: 'vendorName', label: labelFor('vendorName', 'Vendor'), value: (m) => m.vendorName },
    { key: 'challanNo', label: labelFor('challanNo', 'Challan No.'), value: (m) => m.challanNo || '—' },
    { key: 'retestDate', label: labelFor('retestDate', 'Retest'), value: (m) => m.retestDate || '—' },
    { key: 'expiryDate', label: labelFor('expiryDate', 'Expiry'), value: (m) => m.expiryDate || '—' },
    { key: 'poRate', label: labelFor('poRate', 'PO Rate'), value: (m) => m.poRate.toFixed(2) },
    {
      key: 'materialValue',
      label: labelFor('materialValue', 'Mat. Value'),
      value: (m) => (m.materialValue ?? (m.quarantineQty + m.undertestQty + m.approvedQty) * m.poRate).toFixed(2),
    },
    { key: 'quarantineQty', label: labelFor('quarantineQty', 'Quar.'), value: (m) => m.quarantineQty.toFixed(3) },
    { key: 'undertestQty', label: labelFor('undertestQty', 'Under.'), value: (m) => m.undertestQty.toFixed(3) },
    { key: 'approvedQty', label: labelFor('approvedQty', 'Approved'), value: (m) => m.approvedQty.toFixed(3) },
  ];

  const activeCols = headerConfig
    ? pdfCols.filter((c) => headerConfig.inventoryColumns.find((hc) => hc.key === c.key)?.visible !== false)
    : pdfCols;

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 6.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [[...activeCols.map((c) => c.label), 'Warehouse']],
    body: materials.map((m) => [
      ...activeCols.map((c) => c.value(m)),
      warehouseNames.get(m.warehouseId) ?? m.warehouseId,
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`RM_Stock_Register_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 2. MFR & BOM MRP (EXCEL + PDF)
export function buildMfrAndBomSheets(
  formula: FormulaDoc,
  computedSlots: ComputedApiSlot[],
  computedRows: ComputedBomRow[],
  ctx: ExportActorContext
): ExcelSheetSpec[] {
  const potencyHeaders = [
    'Slot',
    'API RM Code',
    'API Material Name',
    'COA Assay (%)',
    'COA LOD (%)',
    'Effective Potency (%)',
    'Theoretical API Qty',
    'Actual API Dispense Qty',
    'Compensating Diluent',
    'Net Diluent Adj.',
    'Adjusted Diluent Dispense Qty',
  ];
  const potencyRows = computedSlots.map((s) => [
    s.slot,
    s.apiRmCode,
    s.apiName,
    Number(s.coaAssayPct.toFixed(2)),
    Number(s.coaLodPct.toFixed(2)),
    Number(s.effectivePotencyPct.toFixed(2)),
    Number(s.standardApiQty.toFixed(3)),
    Number(s.actualApiQtyToDispense.toFixed(3)),
    `${s.linkedDiluentCode} — ${s.diluentName}`,
    Number(s.netDiluentAdj.toFixed(3)),
    Number(s.adjustedDiluentQtyToDispense.toFixed(3)),
  ]);

  const bomHeaders = [
    'Part',
    'Sr. No.',
    'RM Code',
    'Material Description',
    'Approved Source',
    'Functional Category',
    'Std Qty / Batch',
    'Qty / Tab (mg/uL)',
    'Qty / 1000 Tabs (g/mL)',
    'Actual Batch Qty',
    'UOM',
    'Gross Order Qty (+Margin)',
    'Released Stock',
    'Quarantine / Undertest',
    'Short / (Excess)',
    'Net PO Qty',
  ];
  const bomRows = computedRows.map((r) => [
    r.part === 'A' ? 'Part A (Core Tablet)' : 'Part B (Film Coating)',
    r.srNo,
    r.rmCode,
    r.description,
    r.approvedSource,
    r.functionalCategory,
    Number(r.qtyPerStandardBatch.toFixed(3)),
    Number(r.qtyPerTabMg.toFixed(3)),
    Number(r.qtyPer1000TabsG.toFixed(3)),
    Number(r.actualBatchQty.toFixed(3)),
    r.uom,
    Number(r.grossOrderQty.toFixed(3)),
    Number(r.releasedStockInHand.toFixed(3)),
    Number(r.quarantineOnOrderStock.toFixed(3)),
    Number(r.shortOrExcess.toFixed(3)),
    Number(r.netPurchaseOrderQty.toFixed(3)),
  ]);

  return [
    {
      sheetName: `MFR Potency (${formula.productCode})`,
      headers: potencyHeaders,
      rows: potencyRows,
      metaLines: buildMetaLines(
        ctx,
        `MFR Potency Sheet — ${formula.productName} (${formula.productCode}) | Target Batch: ${formula.targetBatchSize.toLocaleString()} | Margin: ${formula.excessMarginPct}%`
      ),
    },
    {
      sheetName: `BOM MRP (${formula.productCode})`,
      headers: bomHeaders,
      rows: bomRows,
      metaLines: buildMetaLines(
        ctx,
        `BOM & MRP Requirements — ${formula.productName} (${formula.productCode}) | Target Batch: ${formula.targetBatchSize.toLocaleString()} | Excess: ${formula.excessMarginPct}%`
      ),
    },
  ];
}

export function exportMfrExcel(
  formula: FormulaDoc,
  computedSlots: ComputedApiSlot[],
  computedRows: ComputedBomRow[],
  ctx: ExportActorContext
) {
  const sheets = buildMfrAndBomSheets(formula, computedSlots, computedRows, ctx);
  exportMultiSheetExcel(
    sheets,
    `MFR_BOM_MRP_${formula.productCode}_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportBomOnlyExcel(
  formula: FormulaDoc,
  computedRows: ComputedBomRow[],
  ctx: ExportActorContext
) {
  const sheets = buildMfrAndBomSheets(formula, [], computedRows, ctx);
  exportMultiSheetExcel(
    [sheets[1]],
    `BOM_${formula.productCode}_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportMfrReportPdf(
  formula: FormulaDoc,
  rows: ComputedBomRow[],
  workspaceName: string,
  computedSlots?: ComputedApiSlot[],
  ctx?: ExportActorContext
) {
  const { profile } = resolveCtxProfile(ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    `${profile.terms.bomHeading.toUpperCase()} — ${formula.productName}`,
    `${workspaceName}  |  Code: ${formula.productCode}  |  Target Size: ${formula.targetBatchSize.toLocaleString()} ${profile.terms.batchUnitLabel}  |  Margin: ${formula.excessMarginPct}%  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  let startY = 74;
  if (computedSlots && computedSlots.length > 0) {
    autoTable(doc, {
      startY,
      styles: { fontSize: 7, cellPadding: 3 },
      headStyles: { fillColor: [30, 41, 59] },
      head: [[
        'API Slot',
        'API Code & Name',
        'Assay %',
        'LOD %',
        'Eff. Potency',
        'Theoretical Qty',
        'Actual API Qty',
        'Compensating Diluent',
        'Diluent Adj.',
      ]],
      body: computedSlots.map((s) => [
        s.slot,
        `${s.apiRmCode} — ${s.apiName}`,
        `${s.coaAssayPct.toFixed(2)}%`,
        `${s.coaLodPct.toFixed(2)}%`,
        `${s.effectivePotencyPct.toFixed(2)}%`,
        s.standardApiQty.toFixed(3),
        s.actualApiQtyToDispense.toFixed(3),
        s.linkedDiluentCode,
        s.netDiluentAdj.toFixed(3),
      ]),
    });
    const lastTable = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable;
    startY = (lastTable?.finalY ?? startY) + 14;
  }

  autoTable(doc, {
    startY,
    styles: { fontSize: 7, cellPadding: 3.5 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [[
      'Sr.',
      'Part',
      'RM Code',
      'Material Description',
      'Approved Source',
      'Category',
      'Qty/10 Lac',
      'Qty/Tab',
      'Actual Batch',
      'UOM',
      'Gross Order',
      'Released',
      'Quarantine',
      'Short/(Excess)',
      'Net PO Qty',
    ]],
    body: rows.map((r) => [
      r.srNo,
      r.part,
      r.rmCode,
      r.description,
      r.approvedSource,
      r.functionalCategory,
      r.qtyPerStandardBatch.toFixed(3),
      r.qtyPerTabMg.toFixed(3),
      r.actualBatchQty.toFixed(3),
      r.uom,
      r.grossOrderQty.toFixed(3),
      r.releasedStockInHand.toFixed(3),
      r.quarantineOnOrderStock.toFixed(3),
      r.shortOrExcess > 0 ? `+${r.shortOrExcess.toFixed(3)}` : `(${Math.abs(r.shortOrExcess).toFixed(3)})`,
      r.netPurchaseOrderQty.toFixed(3),
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`MFR_BOM_MRP_${formula.productCode}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 3. VENDOR DETAILS REPORT (EXCEL + PDF)
export function buildVendorDetailsSheet(
  suppliers: SupplierDoc[],
  materials: MaterialLotDoc[],
  purchaseOrders: PurchaseOrderDoc[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Vendor Code',
    'Vendor Name',
    'Category',
    'Email',
    'Lead Time (Days)',
    'On-Time Rate (%)',
    'Active RM Lots',
    'Total Stock Qty Supplied',
    'Stock Valuation (INR)',
    'PO Count',
    'Total PO Value (INR)',
  ];

  // Combine registered suppliers plus any vendor codes appearing directly in RM register
  const seenCodes = new Set<string>();
  const rows: Array<Array<string | number>> = [];

  for (const sup of suppliers) {
    seenCodes.add(sup.vendorCode);
    const supLots = materials.filter(
      (m) =>
        m.vendorCode === sup.vendorCode ||
        m.vendorName.toLowerCase() === sup.name.toLowerCase()
    );
    const supPos = purchaseOrders.filter(
      (p) => p.supplierId === sup.id || p.supplierName === sup.name
    );
    const totalQty = supLots.reduce(
      (s, m) => s + m.approvedQty + m.quarantineQty + m.undertestQty,
      0
    );
    const totalVal = supLots.reduce(
      (s, m) => s + (m.materialValue ?? (m.approvedQty + m.quarantineQty + m.undertestQty) * m.poRate),
      0
    );
    const totalPoAmt = supPos.reduce((s, p) => s + p.totalAmount, 0);

    rows.push([
      sup.vendorCode,
      sup.name,
      sup.category,
      sup.email,
      sup.leadTimeDays,
      sup.onTimeRate,
      supLots.length,
      Number(totalQty.toFixed(3)),
      Number(totalVal.toFixed(2)),
      supPos.length,
      Number(totalPoAmt.toFixed(2)),
    ]);
  }

  for (const lot of materials) {
    const code = lot.vendorCode || lot.vendorName;
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);
    const supLots = materials.filter((m) => (m.vendorCode || m.vendorName) === code);
    const totalQty = supLots.reduce(
      (s, m) => s + m.approvedQty + m.quarantineQty + m.undertestQty,
      0
    );
    const totalVal = supLots.reduce(
      (s, m) => s + (m.materialValue ?? (m.approvedQty + m.quarantineQty + m.undertestQty) * m.poRate),
      0
    );
    rows.push([
      lot.vendorCode || '—',
      lot.vendorName || lot.manufacturer,
      lot.subGroup,
      '—',
      14,
      95,
      supLots.length,
      Number(totalQty.toFixed(3)),
      Number(totalVal.toFixed(2)),
      0,
      0,
    ]);
  }

  return {
    sheetName: 'Vendor Details',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Approved Vendor & Supplier Directory (${rows.length} Vendors)`),
  };
}

export function exportVendorDetailsExcel(
  suppliers: SupplierDoc[],
  materials: MaterialLotDoc[],
  purchaseOrders: PurchaseOrderDoc[],
  ctx: ExportActorContext
) {
  const spec = buildVendorDetailsSheet(suppliers, materials, purchaseOrders, ctx);
  exportMultiSheetExcel([spec], `Vendor_Details_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportVendorDetailsPdf(
  suppliers: SupplierDoc[],
  materials: MaterialLotDoc[],
  purchaseOrders: PurchaseOrderDoc[],
  ctx: ExportActorContext
) {
  const { profile } = resolveCtxProfile(ctx);
  const spec = buildVendorDetailsSheet(suppliers, materials, purchaseOrders, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    `${profile.terms.vendorLabel.toUpperCase()} & SUPPLIER PERFORMANCE REPORT`,
    `${ctx.workspaceName}  |  Vendors: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7.5, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Vendor_Details_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 4. NEAR RETEST REPORT (EXCEL + PDF)
export function buildNearRetestSheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  windowDays: number,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const enriched = materials
    .map((m) => ({
      lot: m,
      daysLeft: getFlexibleDaysUntil(m.retestDate),
    }))
    .filter((x) => x.daysLeft !== null && x.daysLeft <= windowDays)
    .sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));

  const { profile } = resolveCtxProfile(ctx);
  const headers = [
    'Status',
    'Days Left',
    profile.terms.retestDateLabel,
    'Cycle Period (d)',
    profile.terms.controlNoLabel,
    'Item Code',
    'Description',
    `${profile.terms.stages.approved} Qty`,
    `${profile.terms.stages.quarantine}/${profile.terms.stages.undertest}`,
    'UOM',
    profile.terms.locationLabel,
    profile.terms.vendorLabel,
    'Material Value (INR)',
  ];

  const rows = enriched.map(({ lot, daysLeft }) => {
    const d = daysLeft ?? 0;
    const status = d < 0 ? 'OVERDUE RETEST' : d <= 30 ? 'CRITICAL <=30d' : 'DUE SOON';
    const val =
      lot.materialValue ??
      (lot.approvedQty + lot.quarantineQty + lot.undertestQty) * lot.poRate;
    return [
      status,
      d,
      lot.retestDate || '—',
      lot.retestPeriodDays,
      lot.controlNo,
      lot.itemCode,
      lot.name,
      Number(lot.approvedQty.toFixed(3)),
      Number((lot.quarantineQty + lot.undertestQty).toFixed(3)),
      lot.uom,
      warehouseNames.get(lot.warehouseId) ?? lot.warehouseId,
      lot.vendorName,
      Number(val.toFixed(2)),
    ];
  });

  return {
    sheetName: 'Near Retest',
    headers,
    rows,
    metaLines: buildMetaLines(
      ctx,
      `Near Retest Schedule (Within ${windowDays} Days · ${rows.length} Lots)`
    ),
  };
}

export function exportNearRetestExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  windowDays: number,
  ctx: ExportActorContext
) {
  const spec = buildNearRetestSheet(materials, warehouseNames, windowDays, ctx);
  exportMultiSheetExcel([spec], `Near_Retest_${windowDays}d_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportNearRetestPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  windowDays: number,
  ctx: ExportActorContext
) {
  const spec = buildNearRetestSheet(materials, warehouseNames, windowDays, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    `NEAR RETEST & OVERDUE QA SCHEDULE (NEXT ${windowDays} DAYS)`,
    `${ctx.workspaceName}  |  Qualifying Lots: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7.2, cellPadding: 3.5 },
    headStyles: { fillColor: [180, 83, 9] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Near_Retest_${windowDays}d_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 5. NEAR EXPIRY REPORT (EXCEL + PDF)
export function buildNearExpirySheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  windowDays: number,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const enriched = materials
    .map((m) => ({
      lot: m,
      daysLeft: getFlexibleDaysUntil(m.expiryDate),
    }))
    .filter((x) => x.daysLeft !== null && x.daysLeft <= windowDays)
    .sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));

  const { profile } = resolveCtxProfile(ctx);
  const headers = [
    'Validity Status',
    'Days to Expiry',
    profile.terms.expiryDateLabel,
    'Batch Date',
    profile.terms.controlNoLabel,
    'Item Code',
    'Description',
    `${profile.terms.stages.approved} Qty`,
    `${profile.terms.stages.quarantine}/${profile.terms.stages.undertest}`,
    'UOM',
    profile.terms.locationLabel,
    profile.terms.vendorLabel,
    'Value at Risk (INR)',
  ];

  const rows = enriched.map(({ lot, daysLeft }) => {
    const d = daysLeft ?? 0;
    const status = d < 0 ? 'EXPIRED' : d <= 60 ? 'CRITICAL EXPIRY' : 'NEAR EXPIRY';
    const val =
      lot.materialValue ??
      (lot.approvedQty + lot.quarantineQty + lot.undertestQty) * lot.poRate;
    return [
      status,
      d,
      lot.expiryDate || '—',
      lot.batchDate || '—',
      lot.controlNo,
      lot.itemCode,
      lot.name,
      Number(lot.approvedQty.toFixed(3)),
      Number((lot.quarantineQty + lot.undertestQty).toFixed(3)),
      lot.uom,
      warehouseNames.get(lot.warehouseId) ?? lot.warehouseId,
      lot.vendorName,
      Number(val.toFixed(2)),
    ];
  });

  return {
    sheetName: 'Near Expiry',
    headers,
    rows,
    metaLines: buildMetaLines(
      ctx,
      `Near Expiry & Shelf-Life Report (Within ${windowDays} Days · ${rows.length} Lots)`
    ),
  };
}

export function exportNearExpiryExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  windowDays: number,
  ctx: ExportActorContext
) {
  const spec = buildNearExpirySheet(materials, warehouseNames, windowDays, ctx);
  exportMultiSheetExcel([spec], `Near_Expiry_${windowDays}d_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportNearExpiryPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  windowDays: number,
  ctx: ExportActorContext
) {
  const spec = buildNearExpirySheet(materials, warehouseNames, windowDays, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    `NEAR EXPIRY & SHELF-LIFE REGISTER (NEXT ${windowDays} DAYS)`,
    `${ctx.workspaceName}  |  Qualifying Lots: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7.2, cellPadding: 3.5 },
    headStyles: { fillColor: [185, 28, 28] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Near_Expiry_${windowDays}d_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 6. MATERIAL RECEIPT / GRN & CHALLAN REGISTER + INDIVIDUAL RECEIPT SLIP (EXCEL + PDF)
export function buildReceiptRegisterSheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const { profile } = resolveCtxProfile(ctx);
  const headers = [
    'Doc Code',
    'Doc Date',
    profile.terms.challanNoLabel,
    'Challan Date',
    profile.terms.controlNoLabel,
    'Item Code',
    'Description',
    'Vendor Code',
    profile.terms.vendorLabel,
    'Source',
    'Received Total Qty',
    `${profile.terms.stages.approved} Qty`,
    `${profile.terms.stages.undertest} Qty`,
    `${profile.terms.stages.quarantine} Qty`,
    'UOM',
    'PO Rate',
    'Receipt Value (INR)',
    profile.terms.locationLabel,
  ];

  const sorted = [...materials].sort((a, b) => {
    const da = parseFlexibleDate(a.challanDate || a.docDate)?.getTime() ?? 0;
    const db = parseFlexibleDate(b.challanDate || b.docDate)?.getTime() ?? 0;
    return db - da;
  });

  const rows = sorted.map((m) => {
    const totQty = m.approvedQty + m.quarantineQty + m.undertestQty + m.holdQty + m.rejectedQty;
    const val = m.materialValue ?? totQty * m.poRate;
    return [
      m.docCode || '—',
      m.docDate || '—',
      m.challanNo || '—',
      m.challanDate || '—',
      m.controlNo,
      m.itemCode,
      m.name,
      m.vendorCode || '—',
      m.vendorName,
      m.materialSource || 'L',
      Number(totQty.toFixed(3)),
      Number(m.approvedQty.toFixed(3)),
      Number(m.undertestQty.toFixed(3)),
      Number(m.quarantineQty.toFixed(3)),
      m.uom,
      Number(m.poRate.toFixed(2)),
      Number(val.toFixed(2)),
      warehouseNames.get(m.warehouseId) ?? m.warehouseId,
    ];
  });

  return {
    sheetName: 'Receipt Register',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Material Receipt / GRN & Challan Register (${rows.length} Receipts)`),
  };
}

export function exportReceiptRegisterExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildReceiptRegisterSheet(materials, warehouseNames, ctx);
  exportMultiSheetExcel([spec], `Material_Receipts_GRN_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReceiptRegisterPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildReceiptRegisterSheet(materials, warehouseNames, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'GOODS RECEIPT NOTE (GRN) & CHALLAN REGISTER',
    `${ctx.workspaceName}  |  Receipts: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 6.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Material_Receipts_GRN_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportSingleReceiptSlipPdf(
  lot: MaterialLotDoc,
  warehouseName: string,
  ctx: ExportActorContext
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const totQty = lot.approvedQty + lot.quarantineQty + lot.undertestQty + lot.holdQty + lot.rejectedQty;
  const val = lot.materialValue ?? totQty * lot.poRate;

  addPdfHeaderAndFooter(
    doc,
    `GOODS RECEIPT SLIP / GRN — ${lot.controlNo}`,
    `${ctx.workspaceName}  |  ${ctx.headerConfig?.entityHeaderLabel || 'Entity 183'} / ${ctx.headerConfig?.divisionHeaderLabel || 'Div F'} / ${ctx.headerConfig?.storeHeaderLabel || 'Store 1'}`,
    ctx
  );

  autoTable(doc, {
    startY: 82,
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [['Receipt Field', 'Recorded Value']],
    body: [
      ['GRN / Doc Code & Date', `${lot.docCode || '—'} (${lot.docDate || '—'})`],
      ['Challan Number & Date', `${lot.challanNo || '—'} (${lot.challanDate || '—'})`],
      ['Control Number / Barcode', lot.controlNo],
      ['Material Code & Name', `${lot.itemCode} — ${lot.name}`],
      ['Material Group', `${lot.subGroup} (${lot.groupCode || '—'})`],
      ['Supplier / Vendor', `${lot.vendorCode || '—'} — ${lot.vendorName}`],
      ['Receiving Store / Warehouse', warehouseName],
      ['Batch Date / Expiry Date', `${lot.batchDate || '—'} / ${lot.expiryDate || '—'}`],
      ['Retest Date / Period', `${lot.retestDate || '—'} (${lot.retestPeriodDays} days)`],
      ['Received Total Qty', `${totQty.toFixed(3)} ${lot.uom}`],
      ['Approved / Undertest / Quarantine', `${lot.approvedQty.toFixed(3)} / ${lot.undertestQty.toFixed(3)} / ${lot.quarantineQty.toFixed(3)} ${lot.uom}`],
      ['PO Unit Rate & Receipt Value', `INR ${lot.poRate.toFixed(2)}  |  Total: INR ${val.toFixed(2)}`],
    ],
  });

  const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 450;
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Store Receiver Sign: ____________________', 40, lastY + 46);
  doc.text('QA Sampling Sign: ____________________', 320, lastY + 46);

  applyPdfPageFooters(doc, ctx);
  doc.save(`Receipt_Slip_${lot.controlNo}.pdf`);
}

export function exportSingleReceiptSlipExcel(
  lot: MaterialLotDoc,
  warehouseName: string,
  ctx: ExportActorContext
) {
  const totQty = lot.approvedQty + lot.quarantineQty + lot.undertestQty + lot.holdQty + lot.rejectedQty;
  const val = lot.materialValue ?? totQty * lot.poRate;
  exportRowsToExcel(
    ['Receipt Field', 'Recorded Value'],
    [
      ['GRN / Doc Code', lot.docCode || '—'],
      ['Doc Date', lot.docDate || '—'],
      ['Challan No.', lot.challanNo || '—'],
      ['Challan Date', lot.challanDate || '—'],
      ['Control No.', lot.controlNo],
      ['RM Code', lot.itemCode],
      ['Material Name', lot.name],
      ['Vendor Code', lot.vendorCode || '—'],
      ['Vendor Name', lot.vendorName],
      ['Receiving Warehouse', warehouseName],
      ['Batch Date', lot.batchDate || '—'],
      ['Expiry Date', lot.expiryDate || '—'],
      ['Retest Date', lot.retestDate || '—'],
      ['Total Received Qty', Number(totQty.toFixed(3))],
      ['Approved Qty', Number(lot.approvedQty.toFixed(3))],
      ['Undertest Qty', Number(lot.undertestQty.toFixed(3))],
      ['Quarantine Qty', Number(lot.quarantineQty.toFixed(3))],
      ['UOM', lot.uom],
      ['PO Rate', Number(lot.poRate.toFixed(2))],
      ['Material Value (INR)', Number(val.toFixed(2))],
    ],
    `Receipt_Slip_${lot.controlNo}.xlsx`,
    `GRN ${lot.controlNo}`,
    buildMetaLines(ctx, `Goods Receipt Slip — ${lot.controlNo}`)
  );
}

// 7. WAREHOUSE TRANSFER SLIPS & MOVEMENT REGISTER (EXCEL + PDF)
export function extractTransferSlips(
  auditTrail: AuditTrailDoc[],
  syncLogs: SyncActivityLogDoc[],
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>
): TransferSlipRecord[] {
  const slips: TransferSlipRecord[] = [];
  let seq = 1;

  for (const entry of auditTrail) {
    const whChange = entry.changes.find(
      (c) =>
        c.field.toLowerCase().includes('warehouse') ||
        c.field.toLowerCase().includes('location')
    );
    const isTransferReason =
      entry.reason.toLowerCase().includes('transfer') ||
      entry.entityType === 'WarehouseTransfer';

    if (whChange || isTransferReason) {
      const lot = materials.find((m) => m.id === entry.entityId || m.controlNo === entry.entityId);
      const qty = lot ? lot.approvedQty + lot.quarantineQty + lot.undertestQty : 0;
      slips.push({
        slipNo: `TRN-${String(seq++).padStart(4, '0')}`,
        dateText: entry.createdAtText || new Date().toLocaleDateString(),
        controlNo: lot?.controlNo || entry.entityId,
        itemCode: lot?.itemCode || '—',
        materialName: lot?.name || entry.entityLabel,
        qty: Number(qty.toFixed(3)),
        uom: lot?.uom || 'KG',
        fromLocation: whChange?.before
          ? warehouseNames.get(whChange.before) ?? whChange.before
          : entry.location || 'Source Store',
        toLocation: whChange?.after
          ? warehouseNames.get(whChange.after) ?? whChange.after
          : 'Destination Store',
        authorizedBy: `${entry.actorName} (${entry.actorEmployeeId})`,
        reason: entry.reason,
      });
    }
  }

  for (const log of syncLogs) {
    if (log.action.toLowerCase().includes('transfer')) {
      slips.push({
        slipNo: `TRN-${String(seq++).padStart(4, '0')}`,
        dateText: log.createdAtText || 'Logged',
        controlNo: log.action.replace(/Stock Transfer:\s*/i, '') || '—',
        itemCode: '—',
        materialName: log.action,
        qty: 0,
        uom: 'KG',
        fromLocation: 'Source Facility',
        toLocation: log.summary,
        authorizedBy: 'Floor Operations',
        reason: log.summary,
      });
    }
  }

  return slips;
}

export function buildTransferSlipsSheet(
  slips: TransferSlipRecord[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Transfer Slip No.',
    'Timestamp',
    'Control No.',
    'RM Code',
    'Material Name',
    'Qty',
    'UOM',
    'From Location',
    'To Location',
    'Authorized By',
    'Transfer Reason / Notes',
  ];

  const rows = slips.map((s) => [
    s.slipNo,
    s.dateText,
    s.controlNo,
    s.itemCode,
    s.materialName,
    s.qty,
    s.uom,
    s.fromLocation,
    s.toLocation,
    s.authorizedBy,
    s.reason,
  ]);

  return {
    sheetName: 'Transfer Slips',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Warehouse Transfer Slips Register (${slips.length} Movements)`),
  };
}

export function exportTransferSlipsExcel(
  slips: TransferSlipRecord[],
  ctx: ExportActorContext
) {
  const spec = buildTransferSlipsSheet(slips, ctx);
  exportMultiSheetExcel([spec], `Transfer_Slips_Register_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportTransferSlipsPdf(
  slips: TransferSlipRecord[],
  ctx: ExportActorContext
) {
  const spec = buildTransferSlipsSheet(slips, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'INTER-WAREHOUSE STOCK TRANSFER SLIPS REGISTER',
    `${ctx.workspaceName}  |  Total Transfer Slips: ${slips.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7.2, cellPadding: 3.5 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Transfer_Slips_Register_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportSingleTransferSlipPdf(
  slip: TransferSlipRecord,
  ctx: ExportActorContext
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    `MATERIAL TRANSFER SLIP — ${slip.slipNo}`,
    `${ctx.workspaceName}  |  ${ctx.headerConfig?.entityHeaderLabel || 'Entity 183'} / ${ctx.headerConfig?.divisionHeaderLabel || 'Div F'}`,
    ctx
  );

  autoTable(doc, {
    startY: 82,
    styles: { fontSize: 9.5, cellPadding: 6 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [['Transfer Slip Field', 'Details']],
    body: [
      ['Transfer Slip Number', slip.slipNo],
      ['Date / Timestamp', slip.dateText],
      ['Control Number', slip.controlNo],
      ['RM Code', slip.itemCode],
      ['Material Description', slip.materialName],
      ['Transfer Quantity & UOM', `${slip.qty.toFixed(3)} ${slip.uom}`],
      ['From Warehouse / Location', slip.fromLocation],
      ['To Warehouse / Location', slip.toLocation],
      ['Authorized By', slip.authorizedBy],
      ['Transfer Reason / Remarks', slip.reason],
    ],
  });

  const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 420;
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Issued By (Source Store): _______________', 40, lastY + 46);
  doc.text('Received By (Dest. Store): _______________', 310, lastY + 46);

  applyPdfPageFooters(doc, ctx);
  doc.save(`Transfer_Slip_${slip.slipNo}_${slip.controlNo}.pdf`);
}

export function exportSingleTransferSlipExcel(
  slip: TransferSlipRecord,
  ctx: ExportActorContext
) {
  exportRowsToExcel(
    ['Transfer Slip Field', 'Details'],
    [
      ['Transfer Slip Number', slip.slipNo],
      ['Date / Timestamp', slip.dateText],
      ['Control Number', slip.controlNo],
      ['RM Code', slip.itemCode],
      ['Material Description', slip.materialName],
      ['Transfer Quantity', slip.qty],
      ['UOM', slip.uom],
      ['From Warehouse / Location', slip.fromLocation],
      ['To Warehouse / Location', slip.toLocation],
      ['Authorized By', slip.authorizedBy],
      ['Transfer Reason', slip.reason],
    ],
    `Transfer_Slip_${slip.slipNo}_${slip.controlNo}.xlsx`,
    slip.slipNo,
    buildMetaLines(ctx, `Material Transfer Slip — ${slip.slipNo}`)
  );
}

// 8. UNDERTEST, QUARANTINE & QC HOLD REGISTER (EXCEL + PDF)
export function buildUndertestRegisterSheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const { profile } = resolveCtxProfile(ctx);
  const lots = materials.filter(
    (m) => m.undertestQty > 0 || m.quarantineQty > 0 || m.holdQty > 0
  );

  const headers = [
    'Inspection Stage',
    profile.terms.controlNoLabel,
    'Item Code',
    'Description',
    `${profile.terms.stages.undertest} Qty`,
    `${profile.terms.stages.quarantine} Qty`,
    `${profile.terms.stages.hold} Qty`,
    `${profile.terms.stages.approved} Qty`,
    'UOM',
    'Pending Value (INR)',
    profile.terms.challanNoLabel,
    'Challan Date',
    profile.terms.retestDateLabel,
    profile.terms.vendorLabel,
    profile.terms.locationLabel,
  ];

  const rows = lots.map((m) => {
    const stage =
      m.undertestQty > 0 && m.quarantineQty > 0
        ? `${profile.terms.stages.undertest} + ${profile.terms.stages.quarantine}`
        : m.undertestQty > 0
          ? profile.terms.stages.undertest
          : m.quarantineQty > 0
            ? profile.terms.stages.quarantine
            : profile.terms.stages.hold;
    const pendingVal = (m.undertestQty + m.quarantineQty + m.holdQty) * m.poRate;
    return [
      stage,
      m.controlNo,
      m.itemCode,
      m.name,
      Number(m.undertestQty.toFixed(3)),
      Number(m.quarantineQty.toFixed(3)),
      Number(m.holdQty.toFixed(3)),
      Number(m.approvedQty.toFixed(3)),
      m.uom,
      Number(pendingVal.toFixed(2)),
      m.challanNo || '—',
      m.challanDate || '—',
      m.retestDate || '—',
      m.vendorName,
      warehouseNames.get(m.warehouseId) ?? m.warehouseId,
    ];
  });

  return {
    sheetName: 'Undertest & Quarantine',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Undertest, Quarantine & QC Hold Register (${rows.length} Lots)`),
  };
}

export function exportUndertestRegisterExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildUndertestRegisterSheet(materials, warehouseNames, ctx);
  exportMultiSheetExcel([spec], `Undertest_Quarantine_Register_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportUndertestRegisterPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildUndertestRegisterSheet(materials, warehouseNames, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'UNDERTEST, QUARANTINE & QA HOLD REGISTER',
    `${ctx.workspaceName}  |  Pending Lots: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 6.8, cellPadding: 3 },
    headStyles: { fillColor: [3, 105, 161] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Undertest_Quarantine_Register_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 9. PURCHASE ORDERS (EXCEL + PDF)
export function buildPurchaseOrdersSheets(
  orders: PurchaseOrderDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
): ExcelSheetSpec[] {
  const summaryHeaders = [
    'PO Number',
    'Supplier',
    'Warehouse',
    'Status',
    'Line Items',
    'Total Amount (INR)',
    'QuickBooks Sync',
  ];
  const summaryRows = orders.map((po) => [
    po.poNumber,
    po.supplierName,
    warehouseNames.get(po.warehouseId) ?? po.warehouseId,
    po.status,
    po.items.length,
    Number(po.totalAmount.toFixed(2)),
    po.syncedToQuickBooks ? 'Synced' : 'Pending',
  ]);

  const lineHeaders = [
    'PO Number',
    'Supplier',
    'Warehouse',
    'Status',
    'RM Code',
    'Material Description',
    'Order Qty',
    'UOM',
    'Unit Rate (INR)',
    'Line Total (INR)',
  ];
  const lineRows: Array<Array<string | number>> = [];
  for (const po of orders) {
    const whName = warehouseNames.get(po.warehouseId) ?? po.warehouseId;
    for (const item of po.items) {
      lineRows.push([
        po.poNumber,
        po.supplierName,
        whName,
        po.status,
        item.itemCode,
        item.description,
        Number(item.qty.toFixed(3)),
        item.uom,
        Number(item.unitRate.toFixed(2)),
        Number(item.lineTotal.toFixed(2)),
      ]);
    }
  }

  return [
    {
      sheetName: 'PO Summary',
      headers: summaryHeaders,
      rows: summaryRows,
      metaLines: buildMetaLines(ctx, `Purchase Orders Summary (${orders.length} Orders)`),
    },
    {
      sheetName: 'PO Line Items',
      headers: lineHeaders,
      rows: lineRows,
      metaLines: buildMetaLines(ctx, `Purchase Order Line-Item Breakdown (${lineRows.length} Lines)`),
    },
  ];
}

export function exportPurchaseOrdersExcel(
  orders: PurchaseOrderDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const sheets = buildPurchaseOrdersSheets(orders, warehouseNames, ctx);
  exportMultiSheetExcel(sheets, `Purchase_Orders_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPurchaseOrdersPdf(
  orders: PurchaseOrderDoc[],
  workspaceName: string,
  warehouseNames?: Map<string, string>,
  ctx?: ExportActorContext
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'PURCHASE ORDERS SUMMARY & LINE BREAKDOWN',
    `${workspaceName}  |  Total Orders: ${orders.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 8.2, cellPadding: 4.5 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [['PO Number', 'Supplier', 'Warehouse', 'Status', 'Lines', 'Total Amount', 'QB Sync']],
    body: orders.map((po) => [
      po.poNumber,
      po.supplierName,
      warehouseNames?.get(po.warehouseId) ?? po.warehouseId,
      po.status,
      po.items.length,
      po.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      po.syncedToQuickBooks ? 'Synced' : 'Pending',
    ]),
  });

  const lineRows: Array<Array<string | number>> = [];
  for (const po of orders) {
    for (const item of po.items) {
      lineRows.push([
        po.poNumber,
        item.itemCode,
        item.description,
        item.qty.toFixed(3),
        item.uom,
        item.unitRate.toFixed(2),
        item.lineTotal.toFixed(2),
      ]);
    }
  }

  if (lineRows.length > 0) {
    const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 200;
    autoTable(doc, {
      startY: lastY + 18,
      styles: { fontSize: 7.5, cellPadding: 3.5 },
      headStyles: { fillColor: [51, 65, 85] },
      head: [['PO Number', 'RM Code', 'Material Description', 'Qty', 'UOM', 'Rate', 'Line Total']],
      body: lineRows,
    });
  }

  applyPdfPageFooters(doc, ctx);
  doc.save(`Purchase_Orders_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 10. LOCATION-WISE / WAREHOUSE-WISE STOCK REPORT (EXCEL + PDF)
export function buildLocationWiseSheets(
  warehouses: WarehouseDoc[],
  materials: MaterialLotDoc[],
  ctx: ExportActorContext
): ExcelSheetSpec[] {
  const summaryHeaders = [
    'Warehouse Code',
    'Warehouse Name',
    'Location',
    'Facility Type',
    'Lot Count',
    'Approved Qty',
    'Quarantine Qty',
    'Undertest Qty',
    'Hold / Rejected Qty',
    'Total Valuation (INR)',
  ];

  const summaryRows = warehouses.map((wh) => {
    const lots = materials.filter((m) => m.warehouseId === wh.id);
    const appr = lots.reduce((s, m) => s + m.approvedQty, 0);
    const quar = lots.reduce((s, m) => s + m.quarantineQty, 0);
    const ut = lots.reduce((s, m) => s + m.undertestQty, 0);
    const holdRej = lots.reduce(
      (s, m) =>
        s +
        m.holdQty +
        m.rejectedQty +
        (m.rejectedOwnQty ?? 0) +
        (m.rejectedPartyQty ?? 0) +
        (m.rejectedIssuedQty ?? 0),
      0
    );
    const val = lots.reduce(
      (s, m) => s + (m.materialValue ?? (m.approvedQty + m.quarantineQty + m.undertestQty) * m.poRate),
      0
    );
    return [
      wh.code,
      wh.name,
      wh.location,
      wh.facilityType,
      lots.length,
      Number(appr.toFixed(3)),
      Number(quar.toFixed(3)),
      Number(ut.toFixed(3)),
      Number(holdRej.toFixed(3)),
      Number(val.toFixed(2)),
    ];
  });

  const sheets: ExcelSheetSpec[] = [
    {
      sheetName: 'Location Summary',
      headers: summaryHeaders,
      rows: summaryRows,
      metaLines: buildMetaLines(ctx, `Location-Wise Stock Summary (${warehouses.length} Locations)`),
    },
  ];

  for (const wh of warehouses) {
    const lots = materials.filter((m) => m.warehouseId === wh.id);
    sheets.push({
      sheetName: `Loc ${wh.code}`,
      headers: [
        'Control No.',
        'RM Code',
        'Material Name',
        'Sub-Group',
        'Approved Qty',
        'Quarantine Qty',
        'Undertest Qty',
        'Hold Qty',
        'UOM',
        'PO Rate',
        'Material Value (INR)',
        'Retest Date',
        'Expiry Date',
        'Vendor',
      ],
      rows: lots.map((m) => [
        m.controlNo,
        m.itemCode,
        m.name,
        m.subGroup,
        Number(m.approvedQty.toFixed(3)),
        Number(m.quarantineQty.toFixed(3)),
        Number(m.undertestQty.toFixed(3)),
        Number(m.holdQty.toFixed(3)),
        m.uom,
        Number(m.poRate.toFixed(2)),
        Number((m.materialValue ?? (m.approvedQty + m.quarantineQty + m.undertestQty) * m.poRate).toFixed(2)),
        m.retestDate || '—',
        m.expiryDate || '—',
        m.vendorName,
      ]),
      metaLines: buildMetaLines(ctx, `${wh.code} — ${wh.name} (${wh.location}) · ${lots.length} Lots`),
    });
  }

  return sheets;
}

export function exportLocationWiseExcel(
  warehouses: WarehouseDoc[],
  materials: MaterialLotDoc[],
  ctx: ExportActorContext
) {
  const sheets = buildLocationWiseSheets(warehouses, materials, ctx);
  exportMultiSheetExcel(sheets, `Location_Wise_Stock_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportLocationWisePdf(
  warehouses: WarehouseDoc[],
  materials: MaterialLotDoc[],
  ctx: ExportActorContext
) {
  const { profile } = resolveCtxProfile(ctx);
  const sheets = buildLocationWiseSheets(warehouses, materials, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    `LOCATION-WISE / ${profile.terms.locationLabel.toUpperCase()} STOCK REPORT`,
    `${ctx.workspaceName}  |  Locations: ${warehouses.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7.5, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [sheets[0].headers],
    body: sheets[0].rows,
  });

  for (let i = 1; i < sheets.length; i++) {
    const s = sheets[i];
    if (s.rows.length === 0) continue;
    const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
    const nextY = lastY + 24;
    if (nextY > doc.internal.pageSize.getHeight() - 90) {
      doc.addPage();
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(s.metaLines?.[0] || s.sheetName, 40, 42);
      autoTable(doc, {
        startY: 54,
        styles: { fontSize: 6.5, cellPadding: 3 },
        headStyles: { fillColor: [51, 65, 85] },
        head: [s.headers],
        body: s.rows,
      });
    } else {
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(s.metaLines?.[0] || s.sheetName, 40, nextY);
      autoTable(doc, {
        startY: nextY + 10,
        styles: { fontSize: 6.5, cellPadding: 3 },
        headStyles: { fillColor: [51, 65, 85] },
        head: [s.headers],
        body: s.rows,
      });
    }
  }

  applyPdfPageFooters(doc, ctx);
  doc.save(`Location_Wise_Stock_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 11. REJECTED & HOLD REGISTER (EXCEL + PDF)
export function buildRejectedHoldSheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const lots = materials.filter(
    (m) =>
      m.holdQty > 0 ||
      m.rejectedQty > 0 ||
      (m.rejectedOwnQty ?? 0) > 0 ||
      (m.rejectedPartyQty ?? 0) > 0 ||
      (m.rejectedIssuedQty ?? 0) > 0
  );

  const headers = [
    'Control No.',
    'RM Code',
    'Material Name',
    'Hold Qty',
    'Rejected Own Qty',
    'Rejected Party Qty',
    'Rejected Issued Qty',
    'Total Blocked Qty',
    'UOM',
    'Blocked Value (INR)',
    'Challan No.',
    'Vendor Name',
    'Warehouse',
  ];

  const rows = lots.map((m) => {
    const rejOwn = m.rejectedOwnQty ?? m.rejectedQty ?? 0;
    const rejParty = m.rejectedPartyQty ?? 0;
    const rejIss = m.rejectedIssuedQty ?? 0;
    const totBlocked = m.holdQty + rejOwn + rejParty + rejIss;
    return [
      m.controlNo,
      m.itemCode,
      m.name,
      Number(m.holdQty.toFixed(3)),
      Number(rejOwn.toFixed(3)),
      Number(rejParty.toFixed(3)),
      Number(rejIss.toFixed(3)),
      Number(totBlocked.toFixed(3)),
      m.uom,
      Number((totBlocked * m.poRate).toFixed(2)),
      m.challanNo || '—',
      m.vendorName,
      warehouseNames.get(m.warehouseId) ?? m.warehouseId,
    ];
  });

  return {
    sheetName: 'Rejected & Hold',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Rejected & Hold Materials Register (${rows.length} Lots)`),
  };
}

export function exportRejectedHoldExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildRejectedHoldSheet(materials, warehouseNames, ctx);
  exportMultiSheetExcel([spec], `Rejected_Hold_Materials_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportRejectedHoldPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildRejectedHoldSheet(materials, warehouseNames, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'REJECTED & ON-HOLD MATERIALS REGISTER',
    `${ctx.workspaceName}  |  Flagged Lots: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7.2, cellPadding: 3.5 },
    headStyles: { fillColor: [153, 27, 27] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Rejected_Hold_Materials_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 12. SHORTAGE & EXCESS FORECAST (EXCEL + PDF)
export function buildShortageSheet(
  shortages: ShortageSummaryRow[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Code',
    'Material Name',
    'Planned Products',
    'Required Qty',
    'Avl Released Qty',
    'Quarantine / UT Qty',
    'Shortage / (Excess)',
    'UOM',
    'Days Cover',
    'Alternate Code',
  ];
  const rows = shortages.map((s) => [
    s.itemCode,
    s.name,
    s.plannedProducts.join(' | '),
    Number(s.requiredQty.toFixed(3)),
    Number(s.availableReleasedQty.toFixed(3)),
    Number(s.quarantineOnOrderQty.toFixed(3)),
    Number(s.shortageOrExcess.toFixed(3)),
    s.uom,
    s.daysOfCover,
    s.alternateCode || '—',
  ]);
  return {
    sheetName: 'Shortage Forecast',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `MRP Shortage & Excess Forecast (${rows.length} Materials)`),
  };
}

export function exportShortageExcel(
  shortages: ShortageSummaryRow[],
  ctx: ExportActorContext
) {
  const spec = buildShortageSheet(shortages, ctx);
  exportMultiSheetExcel([spec], `Shortage_Excess_Forecast_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportShortageReportPdf(
  shortages: ShortageSummaryRow[],
  workspaceName: string,
  ctx?: ExportActorContext
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'MATERIAL SHORTAGE & EXCESS FORECAST REPORT',
    `${workspaceName}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 8, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [[
      'Code',
      'Material Name',
      'Planned Products',
      'Required Qty',
      'Avl Released',
      'Quarantine',
      'Shortage / (Excess)',
      'UOM',
      'Days Cover',
      'Alternate Code',
    ]],
    body: shortages.map((s) => [
      s.itemCode,
      s.name,
      s.plannedProducts.join(', '),
      s.requiredQty.toFixed(3),
      s.availableReleasedQty.toFixed(3),
      s.quarantineOnOrderQty.toFixed(3),
      s.shortageOrExcess > 0 ? `+${s.shortageOrExcess.toFixed(3)}` : `(${Math.abs(s.shortageOrExcess).toFixed(3)})`,
      s.uom,
      `${s.daysOfCover}d`,
      s.alternateCode || '—',
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Shortage_Excess_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 13. ABC MATERIAL VALUATION ANALYSIS (EXCEL + PDF)
export function buildAbcValuationSheet(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
): ExcelSheetSpec {
  const items = materials.map((m) => {
    const qty = m.approvedQty + m.quarantineQty + m.undertestQty;
    const val = m.materialValue ?? qty * m.poRate;
    return { lot: m, qty, val };
  });
  items.sort((a, b) => b.val - a.val);
  const grandTotal = items.reduce((s, x) => s + x.val, 0) || 1;

  let cumulative = 0;
  const headers = [
    'Rank',
    'ABC Class',
    'Control No.',
    'RM Code',
    'Material Name',
    'Sub-Group',
    'Total Stock Qty',
    'UOM',
    'PO Rate (INR)',
    'Material Value (INR)',
    'Value Share (%)',
    'Cumulative Share (%)',
    'Warehouse',
  ];

  const rows = items.map((entry, idx) => {
    const sharePct = (entry.val / grandTotal) * 100;
    cumulative += sharePct;
    const abcClass = cumulative <= 70 ? 'Class A (High)' : cumulative <= 90 ? 'Class B (Med)' : 'Class C (Low)';
    return [
      idx + 1,
      abcClass,
      entry.lot.controlNo,
      entry.lot.itemCode,
      entry.lot.name,
      entry.lot.subGroup,
      Number(entry.qty.toFixed(3)),
      entry.lot.uom,
      Number(entry.lot.poRate.toFixed(2)),
      Number(entry.val.toFixed(2)),
      Number(sharePct.toFixed(2)),
      Number(cumulative.toFixed(2)),
      warehouseNames.get(entry.lot.warehouseId) ?? entry.lot.warehouseId,
    ];
  });

  return {
    sheetName: 'ABC Valuation',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `ABC Inventory Valuation Analysis (Total: INR ${grandTotal.toFixed(2)})`),
  };
}

export function exportAbcValuationExcel(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildAbcValuationSheet(materials, warehouseNames, ctx);
  exportMultiSheetExcel([spec], `ABC_Inventory_Valuation_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportAbcValuationPdf(
  materials: MaterialLotDoc[],
  warehouseNames: Map<string, string>,
  ctx: ExportActorContext
) {
  const spec = buildAbcValuationSheet(materials, warehouseNames, ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'ABC MATERIAL VALUATION & COST PARETO ANALYSIS',
    `${ctx.workspaceName}  |  Lots Analyzed: ${spec.rows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 6.8, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [spec.headers],
    body: spec.rows,
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`ABC_Inventory_Valuation_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 14. AUDIT TRAIL (EXCEL + PDF)
export function buildAuditTrailSheet(
  entries: AuditTrailDoc[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Timestamp',
    'Employee ID',
    'Actor Name',
    'Role',
    'Area',
    'Location',
    'Module',
    'Action Type',
    'Entity',
    'Reason',
    'Field Changes (Before -> After)',
  ];
  const rows = entries.map((e) => [
    e.createdAtText || '—',
    e.actorEmployeeId,
    e.actorName,
    e.actorRole,
    e.area,
    e.location,
    e.module,
    e.actionType,
    e.entityLabel,
    e.reason,
    e.changes.map((c) => `${c.field}: ${c.before} -> ${c.after}`).join(' | ') || '—',
  ]);
  return {
    sheetName: 'Audit Trail',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `GMP Audit Trail & Data Rectification Ledger (${rows.length} Events)`),
  };
}

export function exportAuditTrailExcel(
  entries: AuditTrailDoc[],
  ctx: ExportActorContext
) {
  const spec = buildAuditTrailSheet(entries, ctx);
  exportMultiSheetExcel([spec], `GMP_Audit_Trail_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportAuditTrailPdf(
  entries: AuditTrailDoc[],
  workspaceName: string,
  ctx?: ExportActorContext
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'GMP AUDIT TRAIL & DATA RECTIFICATION LOG',
    `${workspaceName}  |  Records: ${entries.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7, cellPadding: 3.5 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [['Timestamp', 'Actor (ID / Role)', 'Area / Location', 'Module', 'Action', 'Entity', 'Reason', 'Field Changes']],
    body: entries.map((e) => [
      e.createdAtText || '—',
      `${e.actorName} (${e.actorEmployeeId} · ${e.actorRole})`,
      `${e.area} · ${e.location}`,
      e.module,
      e.actionType,
      e.entityLabel,
      e.reason,
      e.changes.map((c) => `${c.field}: ${c.before} -> ${c.after}`).join(' | ') || '—',
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`GMP_Audit_Trail_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 15. EVERY WORKER ANALYTICAL DATA REPORT (EXCEL + PDF)
export function buildWorkerAnalyticsSheet(
  rowsData: WorkerAnalyticsRow[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Employee ID',
    'Staff Name',
    'Email',
    'Role',
    'Status',
    'Org Scope',
    'Locations',
    'Assigned Pool(s)',
    'Total Actions',
    'Creates',
    'Modifications / Rectify',
    'QC Releases',
    'Deletions',
    'Role Logins',
    'Requests Submitted',
    'Approved',
    'Rejected',
    'Pending',
    'Approval Rate %',
    'Admin Reviews',
    'Daily Target',
    'Target Attainment %',
    'Modules Touched',
    'Last Active',
  ];

  const rows = rowsData.map((w) => [
    w.employeeId,
    w.displayName,
    w.email,
    w.role,
    w.status,
    w.organizationId,
    w.allowedLocations.join(', '),
    w.poolCodes.join(', ') || 'Unassigned',
    w.totalActions,
    w.createsCount,
    w.modificationsCount,
    w.qcReleasesCount,
    w.deletionsCount,
    w.roleLoginsCount,
    w.requestsSubmitted,
    w.requestsApproved,
    w.requestsRejected,
    w.requestsPending,
    w.approvalRatePct,
    w.adminReviewsCompleted,
    w.targetPerDay,
    w.targetAttainmentPct,
    w.modulesTouched.join(', ') || '—',
    w.lastActiveText,
  ]);

  return {
    sheetName: 'Worker Analytics',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Every Worker Analytical Performance & Compliance Report (${rows.length} Workers)`),
  };
}

export function exportWorkerAnalyticsExcel(
  rowsData: WorkerAnalyticsRow[],
  ctx: ExportActorContext
) {
  const spec = buildWorkerAnalyticsSheet(rowsData, ctx);
  const { orgId } = resolveCtxProfile(ctx);
  exportMultiSheetExcel(
    [spec],
    `Worker_Analytics_${orgId}_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportWorkerAnalyticsPdf(
  rowsData: WorkerAnalyticsRow[],
  ctx: ExportActorContext
) {
  const { orgId } = resolveCtxProfile(ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'EVERY WORKER ANALYTICAL DATA & PRODUCTIVITY REPORT',
    `${ctx.workspaceName}  |  Workers Analyzed: ${rowsData.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 6.8, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [[
      'Emp ID',
      'Name',
      'Role',
      'Pool(s)',
      'Actions',
      'Creates',
      'Rectify',
      'QC',
      'Deletes',
      'Requests (A/R/P)',
      'Approval %',
      'Target %',
      'Last Active',
    ]],
    body: rowsData.map((w) => [
      w.employeeId,
      w.displayName,
      w.role,
      w.poolCodes.join(', ') || '—',
      w.totalActions,
      w.createsCount,
      w.modificationsCount,
      w.qcReleasesCount,
      w.deletionsCount,
      `${w.requestsSubmitted} (${w.requestsApproved}/${w.requestsRejected}/${w.requestsPending})`,
      `${w.approvalRatePct}%`,
      `${w.targetAttainmentPct}%`,
      w.lastActiveText,
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Worker_Analytics_${orgId}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 16. WORKER POOLS SUMMARY REPORT (EXCEL + PDF)
export function buildWorkerPoolsSheet(
  poolRows: WorkerPoolAnalyticsRow[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Pool Code',
    'Pool Name',
    'Department',
    'Shift',
    'Org ID',
    'Supervisor ID',
    'Assigned Locations',
    'Status',
    'Members',
    'Active Members',
    'Total Actions',
    'Modifications',
    'QC Releases',
    'Requests Submitted',
    'Approved',
    'Rejected',
    'Pending',
    'Daily Target',
    'Target Attainment %',
  ];

  const rows = poolRows.map((p) => [
    p.poolCode,
    p.name,
    p.department,
    p.shift,
    p.organizationId,
    p.supervisorEmployeeId || '—',
    p.assignedLocations.join(', '),
    p.status,
    p.memberCount,
    p.activeMemberCount,
    p.totalActions,
    p.modificationsCount,
    p.qcReleasesCount,
    p.requestsSubmitted,
    p.requestsApproved,
    p.requestsRejected,
    p.requestsPending,
    p.dailyTaskTarget,
    p.targetAttainmentPct,
  ]);

  return {
    sheetName: 'Worker Pools',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Operational Worker Pools & Shift Performance (${rows.length} Pools)`),
  };
}

export function exportWorkerPoolsExcel(
  poolRows: WorkerPoolAnalyticsRow[],
  ctx: ExportActorContext
) {
  const spec = buildWorkerPoolsSheet(poolRows, ctx);
  const { orgId } = resolveCtxProfile(ctx);
  exportMultiSheetExcel(
    [spec],
    `Worker_Pools_${orgId}_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportWorkerPoolsPdf(
  poolRows: WorkerPoolAnalyticsRow[],
  ctx: ExportActorContext
) {
  const { orgId } = resolveCtxProfile(ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'OPERATIONAL WORKER POOLS & SHIFT PERFORMANCE REPORT',
    `${ctx.workspaceName}  |  Pools: ${poolRows.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 7, cellPadding: 3.5 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [[
      'Pool Code',
      'Pool Name',
      'Dept / Shift',
      'Supervisor',
      'Locations',
      'Status',
      'Members',
      'Actions',
      'QC',
      'Requests (A/R/P)',
      'Target',
      'Attainment',
    ]],
    body: poolRows.map((p) => [
      p.poolCode,
      p.name,
      `${p.department} (${p.shift})`,
      p.supervisorEmployeeId || '—',
      p.assignedLocations.join(', '),
      p.status,
      `${p.activeMemberCount}/${p.memberCount}`,
      p.totalActions,
      p.qcReleasesCount,
      `${p.requestsSubmitted} (${p.requestsApproved}/${p.requestsRejected}/${p.requestsPending})`,
      p.dailyTaskTarget,
      `${p.targetAttainmentPct}%`,
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Worker_Pools_${orgId}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 17. MANDATORY ADMIN APPROVAL LEDGER (EXCEL + PDF)
export function buildApprovalRequestsSheet(
  requests: ApprovalRequestDoc[],
  ctx: ExportActorContext
): ExcelSheetSpec {
  const headers = [
    'Request Code',
    'Created At',
    'Category',
    'Operation',
    'Target',
    'Org ID',
    'Area / Location',
    'Requested By',
    'Requester Role',
    'Reason',
    'Changes',
    'Approval Status',
    'Reviewed By',
    'Review Note',
    'Reviewed At',
  ];

  const rows = requests.map((r) => [
    r.requestCode,
    r.createdAtText || '—',
    r.category,
    r.operation,
    r.targetLabel,
    r.organizationId,
    `${r.area} · ${r.location}`,
    `${r.requestedByEmployeeId} · ${r.requestedByName}`,
    r.requestedByRole,
    r.reason,
    r.changes.map((c) => `${c.field}: ${c.before} -> ${c.after}`).join(' | ') || '—',
    r.status,
    r.reviewedByEmployeeId ? `${r.reviewedByEmployeeId} · ${r.reviewedByName}` : 'Pending',
    r.reviewNote || '—',
    r.reviewedAtText || '—',
  ]);

  return {
    sheetName: 'Admin Approvals',
    headers,
    rows,
    metaLines: buildMetaLines(ctx, `Mandatory Admin Approval Ledger (${rows.length} Requests)`),
  };
}

export function exportApprovalRequestsExcel(
  requests: ApprovalRequestDoc[],
  ctx: ExportActorContext
) {
  const spec = buildApprovalRequestsSheet(requests, ctx);
  const { orgId } = resolveCtxProfile(ctx);
  exportMultiSheetExcel(
    [spec],
    `Admin_Approvals_${orgId}_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportApprovalRequestsPdf(
  requests: ApprovalRequestDoc[],
  ctx: ExportActorContext
) {
  const { orgId } = resolveCtxProfile(ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  addPdfHeaderAndFooter(
    doc,
    'MANDATORY ADMIN APPROVAL & MAKER-CHECKER LEDGER',
    `${ctx.workspaceName}  |  Records: ${requests.length}  |  Generated: ${new Date().toLocaleString()}`,
    ctx
  );

  autoTable(doc, {
    startY: 74,
    styles: { fontSize: 6.8, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [[
      'Code',
      'Category / Op',
      'Target',
      'Requested By',
      'Reason',
      'Changes',
      'Status',
      'Reviewed By',
      'Review Note',
    ]],
    body: requests.map((r) => [
      r.requestCode,
      `${r.category} (${r.operation})`,
      r.targetLabel,
      `${r.requestedByEmployeeId} · ${r.requestedByRole}`,
      r.reason,
      r.changes.map((c) => `${c.field}: ${c.before} -> ${c.after}`).join(' | ') || '—',
      r.status,
      r.reviewedByEmployeeId ? `${r.reviewedByEmployeeId} (${r.reviewedAtText})` : 'Pending',
      r.reviewNote || '—',
    ]),
  });

  applyPdfPageFooters(doc, ctx);
  doc.save(`Admin_Approvals_${orgId}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// 18. ALL-IN-ONE MASTER OPERATIONS WORKBOOK (EXCEL + EXECUTIVE SUMMARY PDF)
export function exportMasterWorkbookExcel(params: {
  materials: MaterialLotDoc[];
  warehouses: WarehouseDoc[];
  suppliers: SupplierDoc[];
  purchaseOrders: PurchaseOrderDoc[];
  formulas: Array<{
    formula: FormulaDoc;
    computedSlots: ComputedApiSlot[];
    computedRows: ComputedBomRow[];
  }>;
  shortages: ShortageSummaryRow[];
  auditTrail: AuditTrailDoc[];
  transferSlips: TransferSlipRecord[];
  warehouseNames: Map<string, string>;
  retestWindowDays: number;
  expiryWindowDays: number;
  ctx: ExportActorContext;
  allowedReportIds?: Set<string>;
  workerAnalytics?: WorkerAnalyticsRow[];
  poolAnalytics?: WorkerPoolAnalyticsRow[];
  approvalRequests?: ApprovalRequestDoc[];
}) {
  const {
    materials,
    warehouses,
    suppliers,
    purchaseOrders,
    formulas,
    shortages,
    auditTrail,
    transferSlips,
    warehouseNames,
    retestWindowDays,
    expiryWindowDays,
    ctx,
    allowedReportIds,
    workerAnalytics,
    poolAnalytics,
    approvalRequests,
  } = params;

  const canInclude = (id: string) => !allowedReportIds || allowedReportIds.has(id);
  const sheets: ExcelSheetSpec[] = [];

  if (canInclude('stock')) sheets.push(buildStockRegisterSheet(materials, warehouseNames, ctx));
  if (canInclude('location_wise')) sheets.push(...buildLocationWiseSheets(warehouses, materials, ctx));
  if (canInclude('undertest')) sheets.push(buildUndertestRegisterSheet(materials, warehouseNames, ctx));
  if (canInclude('near_retest')) sheets.push(buildNearRetestSheet(materials, warehouseNames, retestWindowDays, ctx));
  if (canInclude('near_expiry')) sheets.push(buildNearExpirySheet(materials, warehouseNames, expiryWindowDays, ctx));
  if (canInclude('receipts')) sheets.push(buildReceiptRegisterSheet(materials, warehouseNames, ctx));
  if (canInclude('transfer_slips')) sheets.push(buildTransferSlipsSheet(transferSlips, ctx));
  if (canInclude('rejected_hold')) sheets.push(buildRejectedHoldSheet(materials, warehouseNames, ctx));
  if (canInclude('vendors')) sheets.push(buildVendorDetailsSheet(suppliers, materials, purchaseOrders, ctx));
  if (canInclude('purchase_orders')) sheets.push(...buildPurchaseOrdersSheets(purchaseOrders, warehouseNames, ctx));
  if (canInclude('shortages')) sheets.push(buildShortageSheet(shortages, ctx));
  if (canInclude('abc_valuation')) sheets.push(buildAbcValuationSheet(materials, warehouseNames, ctx));
  if (canInclude('audit_trail')) sheets.push(buildAuditTrailSheet(auditTrail, ctx));
  if (canInclude('worker_analytics') && workerAnalytics && workerAnalytics.length > 0) {
    sheets.push(buildWorkerAnalyticsSheet(workerAnalytics, ctx));
  }
  if (canInclude('worker_pools') && poolAnalytics && poolAnalytics.length > 0) {
    sheets.push(buildWorkerPoolsSheet(poolAnalytics, ctx));
  }
  if (canInclude('approval_ledger') && approvalRequests && approvalRequests.length > 0) {
    sheets.push(buildApprovalRequestsSheet(approvalRequests, ctx));
  }

  if (canInclude('mfr') || canInclude('bom')) {
    for (const f of formulas) {
      const mfrAndBom = buildMfrAndBomSheets(f.formula, f.computedSlots, f.computedRows, ctx);
      if (canInclude('mfr') && canInclude('bom')) {
        sheets.push(...mfrAndBom);
      } else if (canInclude('mfr')) {
        sheets.push(mfrAndBom[0]);
      } else if (canInclude('bom')) {
        sheets.push(mfrAndBom[1]);
      }
    }
  }

  if (sheets.length === 0) return;

  const { orgId } = resolveCtxProfile(ctx);
  exportMultiSheetExcel(
    sheets,
    `Dharmendra_${orgId}_Master_Data_Pack_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}
