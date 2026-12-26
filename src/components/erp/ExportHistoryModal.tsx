import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  History,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { ModuleKey } from '../../types/erp';
import { exportTableToPdf } from '../../utils/erpPdfExcel';

interface ExportDataset {
  label: string;
  headers: string[];
  rows: Array<{
    date: string;
    status: string;
    deptOrUser: string;
    cells: Array<string | number>;
  }>;
}

function toIsoDate(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function formatDateLabel(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString();
}

export interface ExportHistoryButtonProps {
  activeModule: ModuleKey;
  compact?: boolean;
  label?: string;
  className?: string;
}

export const ExportHistoryButton: React.FC<ExportHistoryButtonProps> = ({
  activeModule,
  compact = false,
  label = 'Export History',
  className = '',
}) => {
  const {
    can,
    isGuestMode,
    activeOrgId,
    activeOrganisation,
    logHistoricalExport,
    notify,
    auditLogs,
    purchaseRequisitions,
    purchaseOrders,
    stockBatches,
    grns,
    dispensings,
    productionOrders,
    bmrs,
    salesOrders,
    dispatches,
    glEntries,
    apInvoices,
    arInvoices,
    costCenters,
    qcLots,
    sops,
    deviations,
    capas,
    changeControls,
    marketComplaints,
    equipment,
    pmSchedules,
    calibrationRecords,
    utilityLogs,
    breakdownTickets,
    plmFormulas,
    plmTrials,
    stabilityStudies,
    capexProjects,
    wbsTasks,
    visitorPasses,
    vehicleLogs,
    materialGatePasses,
    employees,
    attendanceLogs,
    leaveRequests,
    payrollRuns,
    payslips,
    exitClearances,
    trainingRecords,
    eLogEntries,
    industryOpsRecords,
    e2eTraces,
    documents,
  } = useErp();

  const [open, setOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('');
  const [format, setFormat] = useState<'XLSX' | 'CSV' | 'PDF'>('XLSX');
  const [includeAuditTrail, setIncludeAuditTrail] = useState(false);
  const [exporting, setExporting] = useState(false);

  const allowed = can(activeModule, 'view');

  const dataset: ExportDataset = useMemo(() => {
    switch (activeModule) {
      case 'mm':
        return {
          label: 'Procurement (MM) History',
          headers: ['Type', 'Doc No', 'Party / Dept', 'Material', 'Qty', 'Amount (INR)', 'Date', 'Status'],
          rows: [
            ...purchaseRequisitions.map((r) => ({
              date: toIsoDate(r.createdAt || r.requiredDate),
              status: r.status,
              deptOrUser: `${r.department} ${r.createdByName || ''}`.trim(),
              cells: ['PR', r.prNumber, r.department, r.materialName, `${r.qty} ${r.uom}`, r.qty * r.estimatedUnitCost, formatDateLabel(r.createdAt), r.status],
            })),
            ...purchaseOrders.map((p) => ({
              date: toIsoDate(p.createdAt || p.expectedDate),
              status: p.status,
              deptOrUser: `${p.vendorName} ${p.createdByName || ''}`.trim(),
              cells: ['PO', p.poNumber, p.vendorName, p.materialName, `${p.qty} ${p.uom}`, p.totalAmount, formatDateLabel(p.createdAt), p.status],
            })),
          ],
        };
      case 'wm':
        return {
          label: 'Warehouse (WM) History',
          headers: ['Type', 'Ref No', 'Batch No', 'Material', 'Bin / Store', 'Qty', 'Date', 'Status'],
          rows: [
            ...grns.map((g) => ({
              date: toIsoDate(g.postedAt),
              status: g.status,
              deptOrUser: g.vendorName,
              cells: ['GRN', g.grnNumber, g.batchNumber, g.materialName, g.binLocation, `${g.qtyReceived} ${g.uom}`, formatDateLabel(g.postedAt), g.status],
            })),
            ...dispensings.map((d) => ({
              date: toIsoDate(d.issuedAt),
              status: 'ISSUED',
              deptOrUser: d.issuedBy,
              cells: ['DISPENSE', d.dispenseNumber, d.batchNumber, d.materialName, d.productionOrderNo, `${d.qtyIssued} ${d.uom}`, formatDateLabel(d.issuedAt), 'ISSUED'],
            })),
            ...stockBatches.map((b) => ({
              date: toIsoDate(b.receivedDate),
              status: b.qcStatus,
              deptOrUser: b.storeType || b.rackZone,
              cells: ['BATCH', b.materialCode, b.batchNumber, b.materialName, b.binLocation, `${b.qty} ${b.uom}`, b.receivedDate, b.qcStatus],
            })),
          ],
        };
      case 'pp':
        return {
          label: 'Production (PP) & BMR History',
          headers: ['Type', 'Ref No', 'Product', 'Batch No', 'Equipment / Qty', 'Date', 'Status'],
          rows: [
            ...productionOrders.map((p) => ({
              date: toIsoDate(p.scheduledDate),
              status: p.status,
              deptOrUser: `${p.equipmentName} ${p.productName}`,
              cells: ['PROD_ORDER', p.orderNumber, p.productName, p.batchNumber, `${p.plannedQty} ${p.uom}`, p.scheduledDate, p.status],
            })),
            ...bmrs.map((b) => ({
              date: toIsoDate(b.completedAt),
              status: b.status,
              deptOrUser: b.lineClearanceBy || '',
              cells: ['BMR', b.bmrNumber, b.productName, b.batchNumber, `Yield ${b.yieldPct}%`, formatDateLabel(b.completedAt), b.status],
            })),
          ],
        };
      case 'sd':
        return {
          label: 'Sales & Dispatch (SD) History',
          headers: ['Type', 'Doc No', 'Customer', 'Product', 'Qty', 'Amount / Vehicle', 'Date', 'Status'],
          rows: [
            ...salesOrders.map((s) => ({
              date: toIsoDate(s.orderDate),
              status: s.status,
              deptOrUser: s.customerName,
              cells: ['SALES_ORDER', s.soNumber, s.customerName, s.productName, `${s.qty} ${s.uom}`, s.totalAmount, s.orderDate, s.status],
            })),
            ...dispatches.map((d) => ({
              date: toIsoDate(d.dispatchedAt),
              status: 'DISPATCHED',
              deptOrUser: d.customerName,
              cells: ['DISPATCH', d.challanNumber, d.customerName, d.productName, `${d.qtyDispatched} ${d.uom}`, d.vehicleNumber, formatDateLabel(d.dispatchedAt), 'DISPATCHED'],
            })),
          ],
        };
      case 'fi':
        return {
          label: 'Finance (FI) Ledger & Invoices History',
          headers: ['Type', 'Doc No', 'Account / Party', 'Cost Center / Ref', 'Debit / Taxable', 'Credit / Total', 'Date', 'Status'],
          rows: [
            ...glEntries.map((g) => ({
              date: toIsoDate(g.postingDate),
              status: g.sourceModule,
              deptOrUser: `${g.costCenterCode} ${g.accountName}`,
              cells: ['GL', g.entryNumber, `${g.accountCode} ${g.accountName}`, g.costCenterCode, g.debit, g.credit, g.postingDate, g.sourceModule],
            })),
            ...apInvoices.map((a) => ({
              date: toIsoDate(a.dueDate),
              status: a.status,
              deptOrUser: `${a.vendorName} ${a.approvedByName || ''}`.trim(),
              cells: ['AP', a.billNumber, a.vendorName, a.poNumber, a.amount, a.totalPayable, a.dueDate, a.status],
            })),
            ...arInvoices.map((r) => ({
              date: toIsoDate(r.dueDate),
              status: r.status,
              deptOrUser: r.customerName,
              cells: ['AR', r.invoiceNumber, r.customerName, r.soNumber, r.taxableAmount, r.totalReceivable, r.dueDate, r.status],
            })),
          ],
        };
      case 'co':
        return {
          label: 'Controlling (CO) Cost Centers',
          headers: ['Code', 'Name', 'Department', 'Owner', 'Annual Budget', 'Actual Spend', 'Utilization %', 'Status'],
          rows: costCenters.map((c) => {
            const pct = c.annualBudget > 0 ? Math.round((c.actualSpend / c.annualBudget) * 100) : 0;
            return {
              date: '',
              status: pct > 100 ? 'OVER_BUDGET' : 'WITHIN_BUDGET',
              deptOrUser: `${c.department} ${c.ownerName}`,
              cells: [c.code, c.name, c.department, c.ownerName, c.annualBudget, c.actualSpend, `${pct}%`, pct > 100 ? 'OVER_BUDGET' : 'WITHIN_BUDGET'],
            };
          }),
        };
      case 'qm':
        return {
          label: 'Quality Management (QM) & SOP History',
          headers: ['Type', 'Ref No', 'Title / Material', 'Dept / Analyst', 'Date', 'Stage / Status'],
          rows: [
            ...qcLots.map((q) => ({
              date: toIsoDate(q.decidedAt),
              status: q.status,
              deptOrUser: q.analystName || 'QA Lab',
              cells: ['QC_LOT', q.lotNumber, `${q.materialName} (${q.batchNumber})`, q.analystName || 'QA Lab', formatDateLabel(q.decidedAt), q.status],
            })),
            ...sops.map((s) => ({
              date: toIsoDate(s.effectiveDate || s.preparedAt),
              status: s.status,
              deptOrUser: `${s.department} ${s.preparedByName || ''}`.trim(),
              cells: ['SOP', `${s.sopNumber} v${s.version}`, s.title, s.department, s.effectiveDate, s.workflowStage || s.status],
            })),
            ...deviations.map((d) => ({
              date: toIsoDate(d.reportedDate),
              status: d.status,
              deptOrUser: d.department,
              cells: ['DEVIATION', d.devNumber, d.description.slice(0, 70), d.department, d.reportedDate, d.status],
            })),
            ...capas.map((c) => ({
              date: toIsoDate(c.dueDate),
              status: c.status,
              deptOrUser: c.ownerName,
              cells: ['CAPA', c.capaNumber, c.actionPlan.slice(0, 70), c.ownerName, c.dueDate, c.status],
            })),
            ...changeControls.map((c) => ({
              date: toIsoDate(c.qaApprovedAt),
              status: c.status,
              deptOrUser: c.requestedBy,
              cells: ['CHANGE_CTRL', c.ccfNumber, c.title, c.requestedBy, formatDateLabel(c.qaApprovedAt), c.status],
            })),
            ...marketComplaints.map((m) => ({
              date: toIsoDate(m.reportedDate),
              status: m.status,
              deptOrUser: m.customerName,
              cells: ['COMPLAINT', m.complaintNo, `${m.productName} (${m.batchNumber})`, m.customerName, m.reportedDate, m.status],
            })),
          ],
        };
      case 'pm':
        return {
          label: 'Plant Maintenance (PM) & Calibration History',
          headers: ['Type', 'Ref No', 'Equipment / Area', 'Owner / Tech', 'Date', 'Status'],
          rows: [
            ...equipment.map((e) => ({
              date: toIsoDate(e.nextPmDate),
              status: e.operationalStatus,
              deptOrUser: e.department,
              cells: ['EQUIPMENT', e.equipmentCode, e.name, e.department, e.nextPmDate, e.operationalStatus],
            })),
            ...pmSchedules.map((p) => ({
              date: toIsoDate(p.lastDoneDate || p.nextDueDate),
              status: p.status,
              deptOrUser: p.doneBy || '',
              cells: ['PM_SCHED', p.scheduleCode, p.equipmentName, p.doneBy || '—', p.lastDoneDate || p.nextDueDate, p.status],
            })),
            ...calibrationRecords.map((c) => ({
              date: toIsoDate(c.calibrationDate),
              status: c.overallResult,
              deptOrUser: c.calibratedBy,
              cells: ['CALIBRATION', c.calibrationNo, c.equipmentName, c.calibratedBy, c.calibrationDate, c.overallResult],
            })),
            ...utilityLogs.map((u) => ({
              date: toIsoDate(u.timestamp),
              status: u.status,
              deptOrUser: `${u.areaName} ${u.recordedBy}`,
              cells: ['UTILITY', u.areaName, `${u.tempCelsius}°C / ${u.humidityPct}% RH / ${u.hvacDpPa} Pa`, u.recordedBy, formatDateLabel(u.timestamp), u.status],
            })),
            ...breakdownTickets.map((b) => ({
              date: toIsoDate(b.reportedAt),
              status: b.status,
              deptOrUser: b.reportedBy,
              cells: ['BREAKDOWN', b.ticketNumber, `${b.equipmentName}: ${b.issueSummary}`, b.reportedBy, formatDateLabel(b.reportedAt), b.status],
            })),
          ],
        };
      case 'plm':
        return {
          label: 'R&D & PLM History',
          headers: ['Type', 'Code', 'Product / Condition', 'Version / Batch', 'Date', 'Status'],
          rows: [
            ...plmFormulas.map((f) => ({
              date: '',
              status: f.status,
              deptOrUser: f.productName,
              cells: ['FORMULA', f.formulaCode, f.productName, f.version, '—', f.status],
            })),
            ...plmTrials.map((t) => ({
              date: toIsoDate(t.trialDate),
              status: t.outcome,
              deptOrUser: t.productName,
              cells: ['TRIAL', t.trialCode, t.productName, `Yield ${t.yieldPct}%`, t.trialDate, t.outcome],
            })),
            ...stabilityStudies.map((s) => ({
              date: toIsoDate(s.nextPullDate),
              status: s.status,
              deptOrUser: s.formulaCode,
              cells: ['STABILITY', s.studyCode, s.condition, s.batchNo, s.nextPullDate, s.status],
            })),
          ],
        };
      case 'ps':
        return {
          label: 'CapEx Projects (PS) History',
          headers: ['Type', 'Code', 'Project / Task', 'Owner / CC', 'Budget (INR)', 'Actual (INR)', 'Date', 'Status'],
          rows: [
            ...capexProjects.map((c) => ({
              date: toIsoDate(c.targetEndDate),
              status: c.status,
              deptOrUser: `${c.managerName} ${c.costCenterCode}`,
              cells: ['PROJECT', c.projectCode, c.name, c.managerName, c.totalBudget, c.spentAmount, c.targetEndDate, c.status],
            })),
            ...wbsTasks.map((w) => ({
              date: toIsoDate(w.milestoneDate),
              status: w.status,
              deptOrUser: w.ownerName,
              cells: ['WBS', w.wbsCode, w.title, w.ownerName, w.budgetAllocated, w.actualCost, w.milestoneDate, w.status],
            })),
          ],
        };
      case 'gate':
        return {
          label: 'Security, Gate Pass & Weighbridge History',
          headers: ['Type', 'Ref No', 'Person / Vehicle', 'Party / Ref', 'Weight / Summary', 'Date', 'Status'],
          rows: [
            ...visitorPasses.map((v) => ({
              date: toIsoDate(v.checkInTime),
              status: v.status,
              deptOrUser: `${v.hostDepartment || ''} ${v.hostEmployee}`.trim(),
              cells: ['VISITOR', v.passNo, v.visitorName, v.company, v.purpose, formatDateLabel(v.checkInTime), v.status],
            })),
            ...vehicleLogs.map((v) => ({
              date: toIsoDate(v.entryTime),
              status: v.status,
              deptOrUser: `${v.driverName} ${v.weighbridgeOperator || ''}`.trim(),
              cells: ['VEHICLE', v.slipNo || v.logNo, v.vehicleNumber, v.transporterName || v.linkedRefNo, `Gross ${v.grossWeightKg} / Net ${v.netWeightKg ?? '—'} kg`, formatDateLabel(v.entryTime), v.status],
            })),
            ...materialGatePasses.map((m) => ({
              date: toIsoDate(m.timestamp),
              status: m.status,
              deptOrUser: m.partyName,
              cells: ['GATE_PASS', m.gatePassNo, m.vehicleNumber, m.partyName, m.materialSummary, formatDateLabel(m.timestamp), m.status],
            })),
          ],
        };
      case 'hcm':
        return {
          label: 'HR & Workforce (HCM) History',
          headers: ['Type', 'Emp Code', 'Name', 'Department', 'Detail', 'Date', 'Status'],
          rows: [
            ...employees.map((e) => ({
              date: toIsoDate(e.joiningDate),
              status: e.status,
              deptOrUser: `${e.department} ${e.name}`,
              cells: ['EMPLOYEE', e.empCode, e.name, e.department, e.designation, e.joiningDate, e.status],
            })),
            ...attendanceLogs.map((a) => ({
              date: toIsoDate(a.date),
              status: a.status,
              deptOrUser: `${a.department} ${a.empName}`,
              cells: ['ATTENDANCE', a.empCode, a.empName, a.department, `${a.checkInTime} - ${a.outTime || 'Active'}`, a.date, a.status],
            })),
            ...leaveRequests.map((l) => ({
              date: toIsoDate(l.fromDate),
              status: l.status,
              deptOrUser: `${l.department} ${l.empName}`,
              cells: ['LEAVE', l.empCode, l.empName, l.department, `${l.leaveType} (${l.days}d)`, `${l.fromDate} → ${l.toDate}`, l.status],
            })),
            ...exitClearances.map((x) => ({
              date: toIsoDate(x.lastWorkingDay),
              status: x.status,
              deptOrUser: `${x.department} ${x.empName}`,
              cells: ['EXIT', x.empCode, x.empName, x.department, x.exitType, x.lastWorkingDay, x.status],
            })),
          ],
        };
      case 'payroll':
        return {
          label: 'Payroll Runs & Payslips History',
          headers: ['Type', 'Ref No', 'Month / Employee', 'Dept / Count', 'Gross (INR)', 'Net (INR)', 'Date', 'Status'],
          rows: [
            ...payrollRuns.map((r) => ({
              date: toIsoDate(r.runAt),
              status: 'POSTED',
              deptOrUser: r.runBy,
              cells: ['RUN', r.runCode, r.month, `${r.employeeCount} emp`, r.totalGross, r.totalNetPayable, formatDateLabel(r.runAt), 'POSTED'],
            })),
            ...payslips.map((p) => ({
              date: toIsoDate(p.generatedAt),
              status: 'GENERATED',
              deptOrUser: `${p.department} ${p.empName}`,
              cells: ['PAYSLIP', p.payslipNo, `${p.empCode} ${p.empName} (${p.month})`, p.department, p.grossEarnings, p.netPayable, formatDateLabel(p.generatedAt), 'GENERATED'],
            })),
          ],
        };
      case 'training':
        return {
          label: 'GMP & SOP Training History',
          headers: ['Training No', 'Employee', 'Department', 'Category', 'Topic / SOP', 'Score', 'Due Date', 'Result'],
          rows: trainingRecords.map((t) => ({
            date: toIsoDate(t.completionDate || t.scheduledDate),
            status: t.result,
            deptOrUser: `${t.department} ${t.empName}`,
            cells: [
              t.trainingNo,
              `${t.empCode} ${t.empName}`,
              t.department,
              t.category,
              t.sopRef ? `${t.sopRef} · ${t.topicTitle}` : t.topicTitle,
              t.assessmentScore !== undefined ? `${t.assessmentScore}%` : '—',
              t.dueDate,
              t.result,
            ],
          })),
        };
      case 'elog':
        return {
          label: 'Electronic Logbook (eLog) History',
          headers: ['Entry No', 'Template', 'Department', 'Equipment / Area', 'Initiated By', 'Checked By', 'QA Approved By', 'Date', 'Status'],
          rows: eLogEntries.map((e) => ({
            date: toIsoDate(e.activityDate || e.initiatedAt),
            status: e.status,
            deptOrUser: `${e.department} ${e.initiatedByName} ${e.checkedByName || ''} ${e.qaApprovedByName || ''}`.trim(),
            cells: [
              e.entryNo,
              `${e.templateCode} ${e.templateTitle}`,
              e.department,
              e.equipmentOrAreaRef,
              e.initiatedByName,
              e.checkedByName || '—',
              e.qaApprovedByName || '—',
              formatDateLabel(e.initiatedAt),
              e.status,
            ],
          })),
        };
      case 'industry_ops':
        return {
          label: 'Industry Operations History',
          headers: ['Code', 'Title', 'Category', 'Owner', 'Metric', 'Target Date', 'Status'],
          rows: industryOpsRecords.map((r) => ({
            date: toIsoDate(r.createdAt || r.targetDate),
            status: r.status,
            deptOrUser: `${r.category} ${r.ownerName}`,
            cells: [r.recordCode, r.title, r.category, r.ownerName, `${r.metricLabel}: ${r.metricValue}`, r.targetDate, r.status],
          })),
        };
      case 'e2e':
        return {
          label: 'E2E Pipeline Traces (O2C/P2P)',
          headers: ['Trace Code', 'Flow', 'Title', 'Party', 'Material / Product', 'Completed Stages', 'Status'],
          rows: e2eTraces.map((tr) => {
            const done = tr.stages.filter((s) => s.status === 'COMPLETED').length;
            const st = done === tr.stages.length ? 'COMPLETED' : 'IN_PROGRESS';
            return {
              date: '',
              status: st,
              deptOrUser: tr.partyName,
              cells: [tr.traceCode, tr.flowType, tr.title, tr.partyName, tr.productOrMaterial, `${done}/${tr.stages.length}`, st],
            };
          }),
        };
      case 'admin':
      default:
        return {
          label: activeModule === 'admin' ? 'System Audit Trail Ledger' : `${activeModule.toUpperCase()} Audit & Activity History`,
          headers: ['Timestamp', 'User', 'Role', 'Module', 'Action', 'Record Ref', 'Old Value', 'New Value'],
          rows: auditLogs
            .map((l) => ({
              date: toIsoDate(l.timestamp),
              status: l.action,
              deptOrUser: `${l.userName} ${l.userRole} ${l.module}`,
              cells: [formatDateLabel(l.timestamp), l.userName, l.userRole, l.module, l.action, l.recordRef, l.oldValue, l.newValue],
            })),
        };
    }
  }, [
    activeModule,
    auditLogs,
    purchaseRequisitions,
    purchaseOrders,
    stockBatches,
    grns,
    dispensings,
    productionOrders,
    bmrs,
    salesOrders,
    dispatches,
    glEntries,
    apInvoices,
    arInvoices,
    costCenters,
    qcLots,
    sops,
    deviations,
    capas,
    changeControls,
    marketComplaints,
    equipment,
    pmSchedules,
    calibrationRecords,
    utilityLogs,
    breakdownTickets,
    plmFormulas,
    plmTrials,
    stabilityStudies,
    capexProjects,
    wbsTasks,
    visitorPasses,
    vehicleLogs,
    materialGatePasses,
    employees,
    attendanceLogs,
    leaveRequests,
    payrollRuns,
    payslips,
    exitClearances,
    trainingRecords,
    eLogEntries,
    industryOpsRecords,
    e2eTraces,
    documents,
  ]);

  const statusOptions = useMemo(() => {
    const s = new Set<string>();
    dataset.rows.forEach((r) => {
      if (r.status) s.add(r.status);
    });
    return Array.from(s).sort();
  }, [dataset.rows]);

  const filteredRows = useMemo(() => {
    const q = deptFilter.trim().toLowerCase();
    return dataset.rows.filter((r) => {
      if (dateFrom && r.date && r.date < dateFrom) return false;
      if (dateTo && r.date && r.date > dateTo) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q && !r.deptOrUser.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dataset.rows, dateFrom, dateTo, statusFilter, deptFilter]);

  const filteredAuditRows = useMemo(() => {
    const q = deptFilter.trim().toLowerCase();
    return auditLogs.filter((l) => {
      const modMatch =
        activeModule === 'admin' || activeModule === 'dashboard'
          ? true
          : l.module.toLowerCase().includes(activeModule.toLowerCase());
      if (!modMatch) return false;
      const d = toIsoDate(l.timestamp);
      if (dateFrom && d && d < dateFrom) return false;
      if (dateTo && d && d > dateTo) return false;
      if (q && !`${l.userName} ${l.userRole} ${l.module}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [auditLogs, activeModule, dateFrom, dateTo, deptFilter]);

  if (!allowed) return null;

  const handleExport = async () => {
    setExporting(true);
    try {
      const ok = await logHistoricalExport({
        module: activeModule,
        format,
        rowCount: filteredRows.length,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        statusFilter: statusFilter !== 'ALL' ? statusFilter : undefined,
        deptFilter: deptFilter.trim() || undefined,
      });
      if (!ok) {
        setExporting(false);
        return;
      }

      const dateTag = new Date().toISOString().slice(0, 10);
      const baseName = `${activeOrgId}_${activeModule}_history_${dateTag}`;
      const orgTitle = `${activeOrganisation?.name ?? 'Enterprise ERP'} (${activeOrgId})`;
      const filterLine = `Filters: From=${dateFrom || 'Any'} | To=${dateTo || 'Any'} | Status=${statusFilter} | Dept/User=${deptFilter.trim() || 'Any'} | Rows=${filteredRows.length}${isGuestMode ? ' | DEMO WATERMARK' : ''}`;

      if (format === 'PDF') {
        exportTableToPdf(
          `${dataset.label} — ${orgTitle}`,
          filterLine,
          dataset.headers,
          filteredRows.map((r) => r.cells),
          `${baseName}.pdf`,
          'landscape',
          isGuestMode
        );
      } else {
        const wb = XLSX.utils.book_new();
        const headerRows: Array<Array<string | number>> = [];
        if (isGuestMode) {
          headerRows.push(['*** DEMO SANDBOX EXPORT — NOT FOR OFFICIAL GMP / STATUTORY USE ***']);
        }
        headerRows.push([`${dataset.label} — ${orgTitle}`]);
        headerRows.push([filterLine]);
        headerRows.push(dataset.headers);
        const bodyRows = filteredRows.map((r) => r.cells);
        const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...bodyRows]);
        ws['!cols'] = dataset.headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
        XLSX.utils.book_append_sheet(wb, ws, activeModule.toUpperCase().slice(0, 31));

        if (format === 'XLSX' && includeAuditTrail && filteredAuditRows.length > 0) {
          const auditHeaders = ['Timestamp', 'User', 'Role', 'Module', 'Action', 'Record Ref', 'Old Value', 'New Value'];
          const auditData = filteredAuditRows.map((l) => [
            formatDateLabel(l.timestamp),
            l.userName,
            l.userRole,
            l.module,
            l.action,
            l.recordRef,
            l.oldValue,
            l.newValue,
          ]);
          const auditWs = XLSX.utils.aoa_to_sheet([auditHeaders, ...auditData]);
          XLSX.utils.book_append_sheet(wb, auditWs, 'Audit_Trail');
        }

        if (format === 'CSV') {
          XLSX.writeFile(wb, `${baseName}.csv`, { bookType: 'csv' });
        } else {
          XLSX.writeFile(wb, `${baseName}.xlsx`);
        }
      }

      notify(
        `Exported ${filteredRows.length} records (${format})${isGuestMode ? ' with DEMO watermark' : ''}. Logged to Audit Trail.`,
        'success'
      );
      setOpen(false);
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Export ${activeModule.toUpperCase()} Historical Data`}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors ${className}`}
      >
        <History className="w-3.5 h-3.5 text-[#0A6ED1] dark:text-sky-400" />
        <span className={compact ? 'hidden md:inline' : ''}>{label}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Download className="w-4 h-4 text-[#0A6ED1] dark:text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Export History / Download Past Data
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {dataset.label} · Organisation: {activeOrgId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {isGuestMode && (
                <div className="px-3 py-2 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 font-medium">
                  Guest Demo Mode: Exported PDF/Spreadsheet files will automatically include a <strong>DEMO</strong> watermark.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Filter className="w-3 h-3" /> Date From
                  </span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Date To</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Status Filter</span>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    <option value="ALL">All Statuses</option>
                    {statusOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Department / User Search</span>
                  <input
                    type="text"
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    placeholder="e.g., QA, Production, Sharma..."
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">Export Format</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'XLSX', label: 'Excel (.xlsx)', icon: FileSpreadsheet },
                      { key: 'CSV', label: 'CSV (.csv)', icon: FileSpreadsheet },
                      { key: 'PDF', label: 'PDF Report (.pdf)', icon: FileText },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = format === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setFormat(opt.key)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border font-semibold transition-colors ${
                          active
                            ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {format === 'XLSX' && (
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeAuditTrail}
                    onChange={(e) => setIncludeAuditTrail(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    Include module Audit Trail worksheet ({filteredAuditRows.length} matching events)
                  </span>
                </label>
              )}

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{filteredRows.length}</span>{' '}
                  <span className="text-slate-500">
                    of {dataset.rows.length} historical record(s) match your filters.
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Audit Action: EXPORT_HISTORY
                </span>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] disabled:opacity-60 text-white"
              >
                <Download className="w-3.5 h-3.5" />
                {exporting ? 'Logging & Exporting...' : `Download ${format}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
