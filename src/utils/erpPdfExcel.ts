import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ArInvoice,
  AuditLogEntry,
  ExitClearanceCase,
  Organisation,
  PayslipRecord,
  QcInspectionLot,
  WarehouseStockBatch,
} from '../types/erp';

export function exportTableToExcel(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string
) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

let demoWatermarkActive = false;

export function setDemoWatermarkActive(active: boolean) {
  demoWatermarkActive = Boolean(active);
}

/**
 * Stamps a crisp diagonal semi-transparent "DEMO" watermark across every page of a jsPDF document
 * when running inside Guest Demo Sandbox mode (or when explicitly requested).
 */
export function stampDemoWatermark(doc: jsPDF, forceDemo?: boolean) {
  const shouldStamp = forceDemo !== undefined ? forceDemo : demoWatermarkActive;
  if (!shouldStamp) return;
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    doc.saveGraphicsState();
    // Apply soft opacity when supported by jsPDF build
    const gStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
    if (gStateCtor && typeof (doc as unknown as { setGState?: (s: unknown) => void }).setGState === 'function') {
      (doc as unknown as { setGState: (s: unknown) => void }).setGState(new gStateCtor({ opacity: 0.16 }));
    }
    doc.setTextColor(220, 38, 38);
    doc.setFontSize(88);
    doc.text('DEMO', width / 2, height / 2, { align: 'center', angle: 35 });
    doc.restoreGraphicsState();
  }
}

export function exportTableToPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'landscape',
  isDemo?: boolean
) {
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 40, 38);
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 40, 54);

  autoTable(doc, {
    startY: 68,
    styles: { fontSize: 7.5, cellPadding: 4 },
    headStyles: { fillColor: [10, 110, 209] },
    head: [headers],
    body: rows,
  });

  stampDemoWatermark(doc, isDemo);
  doc.save(filename);
}

export function downloadCoaPdf(lot: QcInspectionLot, org: Organisation | null) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFillColor(10, 110, 209);
  doc.rect(0, 0, 595, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('CERTIFICATE OF ANALYSIS (CoA)', 40, 32);
  doc.setFontSize(9);
  doc.text(
    `${org?.name ?? 'Enterprise ERP'} (${org?.organisation_id ?? ''})  |  CoA No: ${lot.coaNumber || lot.lotNumber}`,
    40,
    49
  );

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 84,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Attribute', 'Details', 'Attribute', 'Details']],
    body: [
      ['Inspection Lot', lot.lotNumber, 'Batch / Lot No.', lot.batchNumber],
      ['Material Code', lot.materialCode, 'Material Name', lot.materialName],
      ['Source Ref', `${lot.sourceType} · ${lot.sourceRef}`, 'Sample Qty', lot.sampleQty],
      ['QC Decision', lot.status, 'Analyst', lot.analystName || 'QA Lab'],
    ],
  });

  const nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
  autoTable(doc, {
    startY: nextY + 18,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [10, 110, 209] },
    head: [['Test Parameter', 'Min Spec', 'Max Spec', 'Observed Result', 'Unit', 'Compliance']],
    body: lot.parameters.map((p) => [
      p.name,
      p.specMin,
      p.specMax,
      p.observed === null ? 'Pending' : p.observed,
      p.unit,
      p.passed === null ? 'Pending' : p.passed ? 'PASS' : 'FAIL',
    ]),
  });

  const signY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 400;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Analyzed By: ${lot.analystName || 'QC Chemist'}`, 40, signY + 46);
  doc.text(`QA Approved By: Head of QA  |  Date: ${lot.decidedAt ? new Date(lot.decidedAt).toLocaleDateString() : new Date().toLocaleDateString()}`, 260, signY + 46);

  stampDemoWatermark(doc);
  doc.save(`CoA_${lot.batchNumber}_${lot.lotNumber}.pdf`);
}

export function downloadGstInvoicePdf(inv: ArInvoice, org: Organisation | null) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('TAX INVOICE (GST)', 40, 32);
  doc.setFontSize(9);
  doc.text(
    `${org?.name ?? 'Enterprise ERP'}  |  GSTIN: ${org?.gstin ?? 'N/A'}  |  ${org?.city ?? ''}`,
    40,
    50
  );

  autoTable(doc, {
    startY: 88,
    styles: { fontSize: 9.5, cellPadding: 6 },
    headStyles: { fillColor: [10, 110, 209] },
    head: [['Invoice Field', 'Details']],
    body: [
      ['Invoice Number', inv.invoiceNumber],
      ['Sales Order / Challan', `${inv.soNumber} / ${inv.challanNumber}`],
      ['Billed To (Customer)', inv.customerName],
      ['Customer GSTIN', inv.customerGstin],
      ['Taxable Value (INR)', `INR ${inv.taxableAmount.toLocaleString('en-IN')}`],
      ['CGST + SGST / IGST (12%)', `INR ${inv.gstAmount.toLocaleString('en-IN')}`],
      ['Total Invoice Value', `INR ${inv.totalReceivable.toLocaleString('en-IN')}`],
      ['Payment Due Date', inv.dueDate],
      ['Collection Status', inv.status],
    ],
  });

  stampDemoWatermark(doc);
  doc.save(`GST_Invoice_${inv.invoiceNumber}.pdf`);
}

export function downloadPayslipPdf(slip: PayslipRecord, org: Organisation | null) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFillColor(10, 110, 209);
  doc.rect(0, 0, 595, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(`EMPLOYEE SALARY PAYSLIP — ${slip.month}`, 40, 32);
  doc.setFontSize(9);
  doc.text(`${org?.name ?? 'Enterprise ERP'} (${org?.organisation_id ?? ''})  |  Ref: ${slip.payslipNo}`, 40, 49);

  autoTable(doc, {
    startY: 82,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Employee Detail', 'Value', 'Attendance Summary', 'Value']],
    body: [
      ['Employee Code', slip.empCode, 'Working Days', String(slip.workingDays)],
      ['Employee Name', slip.empName, 'Present Days', String(slip.presentDays)],
      ['Department', slip.department, 'Paid Leave Days', String(slip.paidLeaveDays)],
      ['Payslip Month', slip.month, 'Overtime Hours', `${slip.overtimeHours} hrs`],
    ],
  });

  const nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
  autoTable(doc, {
    startY: nextY + 18,
    styles: { fontSize: 9.5, cellPadding: 6 },
    headStyles: { fillColor: [10, 110, 209] },
    head: [['Earnings / Deductions Component', 'Amount (INR)']],
    body: [
      ['Prorated Gross Earnings (Basic + HRA + Allowances)', `INR ${slip.grossEarnings.toLocaleString('en-IN')}`],
      ['Overtime Pay (1.5x Hourly Rate)', `INR ${slip.overtimePay.toLocaleString('en-IN')}`],
      ['Less: Provident Fund (PF)', `- INR ${slip.pfDeduction.toLocaleString('en-IN')}`],
      ['Less: ESI Contribution', `- INR ${slip.esiDeduction.toLocaleString('en-IN')}`],
      ['Less: Professional Tax (PT)', `- INR ${(slip.ptDeduction ?? 0).toLocaleString('en-IN')}`],
      ['Less: Labour Welfare Fund (LWF)', `- INR ${(slip.lwfDeduction ?? 0).toLocaleString('en-IN')}`],
      ['Less: Income Tax / TDS', `- INR ${slip.taxDeduction.toLocaleString('en-IN')}`],
      ['NET PAYABLE SALARY', `INR ${slip.netPayable.toLocaleString('en-IN')}`],
    ],
  });

  stampDemoWatermark(doc);
  doc.save(`Payslip_${slip.empCode}_${slip.month}.pdf`);
}

export function exportAuditTrail(logs: AuditLogEntry[], orgId: string, format: 'excel' | 'pdf') {
  const headers = ['Timestamp', 'User', 'Role', 'Module', 'Action', 'Record Ref', 'Old Value', 'New Value'];
  const rows = logs.map((l) => [
    new Date(l.timestamp).toLocaleString(),
    l.userName,
    l.userRole,
    l.module,
    l.action,
    l.recordRef,
    l.oldValue,
    l.newValue,
  ]);
  if (format === 'excel') {
    exportTableToExcel('Audit Trail', headers, rows, `Audit_Trail_${orgId}.xlsx`);
  } else {
    exportTableToPdf(
      `Audit Trail Ledger — ${orgId}`,
      `Total Logged Events: ${logs.length}  |  Generated: ${new Date().toLocaleString()}`,
      headers,
      rows,
      `Audit_Trail_${orgId}.pdf`
    );
  }
}

export function exportWarehouseStock(batches: WarehouseStockBatch[], orgId: string, format: 'excel' | 'pdf') {
  const headers = ['Batch No', 'Code', 'Material', 'Type', 'Bin / Rack', 'Qty', 'UOM', 'Expiry', 'QC Status'];
  const rows = batches.map((b) => [
    b.batchNumber,
    b.materialCode,
    b.materialName,
    b.materialType,
    `${b.binLocation} (${b.rackZone})`,
    b.qty,
    b.uom,
    b.expiryDate,
    b.qcStatus,
  ]);
  if (format === 'excel') {
    exportTableToExcel('Warehouse Stock', headers, rows, `WM_Stock_${orgId}.xlsx`);
  } else {
    exportTableToPdf(
      `Warehouse Batch Inventory — ${orgId}`,
      `Total Batches: ${batches.length}  |  Generated: ${new Date().toLocaleString()}`,
      headers,
      rows,
      `WM_Stock_${orgId}.pdf`
    );
  }
}

export function downloadFnfSettlementPdf(exitCase: ExitClearanceCase, org: Organisation | null) {
  if (!exitCase.fnfSettlement) return;
  const fnf = exitCase.fnfSettlement;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFillColor(10, 110, 209);
  doc.rect(0, 0, 595, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text('FULL & FINAL (F&F) EXIT SETTLEMENT STATEMENT', 40, 32);
  doc.setFontSize(9);
  doc.text(
    `${org?.name ?? 'Enterprise ERP'} (${org?.organisation_id ?? ''})  |  Settlement Ref: ${fnf.settlementNo}`,
    40,
    50
  );

  autoTable(doc, {
    startY: 84,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Employee & Exit Attribute', 'Value', 'Clearance Attribute', 'Value']],
    body: [
      ['Exit Case No.', exitCase.exitNo, 'Employee Code', exitCase.empCode],
      ['Employee Name', exitCase.empName, 'Department', exitCase.department],
      ['Designation', exitCase.designation, 'Exit Category', exitCase.exitType],
      ['Last Working Day', exitCase.lastWorkingDay, 'FI Journal Ref', fnf.fiJournalEntryNo],
    ],
  });

  const midY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
  autoTable(doc, {
    startY: midY + 14,
    styles: { fontSize: 8.5, cellPadding: 4 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Department No-Dues Clearance', 'Status', 'Cleared By', 'Recovery (INR)', 'Remarks']],
    body: exitCase.clearances.map((c) => [
      c.departmentLabel,
      c.status,
      c.clearedBy || '—',
      `INR ${c.recoveryAmount.toLocaleString('en-IN')}`,
      c.remarks || 'Verified',
    ]),
  });

  const nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 360;
  autoTable(doc, {
    startY: nextY + 14,
    styles: { fontSize: 9.5, cellPadding: 6 },
    headStyles: { fillColor: [10, 110, 209] },
    head: [['Settlement Component', 'Amount (INR)']],
    body: [
      [`Prorated Salary Payable (${fnf.payableDays} days)`, `INR ${fnf.salaryPayable.toLocaleString('en-IN')}`],
      [`Leave Encashment (${fnf.leaveEncashmentDays} days)`, `INR ${fnf.leaveEncashmentAmount.toLocaleString('en-IN')}`],
      ['Less: Statutory PF & TDS Deductions', `- INR ${fnf.statutoryDeductions.toLocaleString('en-IN')}`],
      ['Less: Department No-Dues Recoveries', `- INR ${fnf.recoveryDeductions.toLocaleString('en-IN')}`],
      ['NET FULL & FINAL PAYABLE', `INR ${fnf.netFnfPayable.toLocaleString('en-IN')}`],
    ],
  });

  const signY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 520;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Authorized By: ${fnf.settledBy}  |  Settled: ${new Date(fnf.settledAt).toLocaleDateString()}`, 40, signY + 34);

  stampDemoWatermark(doc);
  doc.save(`FnF_Settlement_${exitCase.empCode}_${fnf.settlementNo}.pdf`);
}

