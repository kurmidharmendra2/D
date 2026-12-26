import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  PackageCheck,
  Search,
  ShoppingCart,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { computeGlobalShortages, computeMfrMrp } from '../utils/mrpMath';
import {
  buildAbcValuationSheet,
  buildApprovalRequestsSheet,
  buildAuditTrailSheet,
  buildLocationWiseSheets,
  buildMfrAndBomSheets,
  buildNearExpirySheet,
  buildNearRetestSheet,
  buildPurchaseOrdersSheets,
  buildReceiptRegisterSheet,
  buildRejectedHoldSheet,
  buildShortageSheet,
  buildStockRegisterSheet,
  buildTransferSlipsSheet,
  buildUndertestRegisterSheet,
  buildVendorDetailsSheet,
  buildWorkerAnalyticsSheet,
  buildWorkerPoolsSheet,
  exportAbcValuationExcel,
  exportAbcValuationPdf,
  exportApprovalRequestsExcel,
  exportApprovalRequestsPdf,
  exportAuditTrailExcel,
  exportAuditTrailPdf,
  exportBomOnlyExcel,
  exportInventoryListPdf,
  exportLocationWiseExcel,
  exportLocationWisePdf,
  exportMasterWorkbookExcel,
  exportMfrExcel,
  exportMfrReportPdf,
  exportNearExpiryExcel,
  exportNearExpiryPdf,
  exportNearRetestExcel,
  exportNearRetestPdf,
  exportPurchaseOrdersExcel,
  exportPurchaseOrdersPdf,
  exportReceiptRegisterExcel,
  exportReceiptRegisterPdf,
  exportRejectedHoldExcel,
  exportRejectedHoldPdf,
  exportShortageExcel,
  exportShortageReportPdf,
  exportSingleReceiptSlipExcel,
  exportSingleReceiptSlipPdf,
  exportSingleTransferSlipExcel,
  exportSingleTransferSlipPdf,
  exportStockRegisterExcel,
  exportTransferSlipsExcel,
  exportTransferSlipsPdf,
  exportUndertestRegisterExcel,
  exportUndertestRegisterPdf,
  exportVendorDetailsExcel,
  exportVendorDetailsPdf,
  exportWorkerAnalyticsExcel,
  exportWorkerAnalyticsPdf,
  exportWorkerPoolsExcel,
  exportWorkerPoolsPdf,
  extractTransferSlips,
  type ExportActorContext,
  type TransferSlipRecord,
} from '../utils/exportReports';

type ReportCategory =
  | 'All'
  | 'Stock & Locations'
  | 'QC, Retest & Expiry'
  | 'MFR, BOM & Forecast'
  | 'Vendors, PO, Receipts & Slips'
  | 'Workers & Approvals'
  | 'Audit & Valuation';

type ReportId =
  | 'stock'
  | 'location_wise'
  | 'mfr'
  | 'bom'
  | 'vendors'
  | 'near_retest'
  | 'near_expiry'
  | 'receipts'
  | 'transfer_slips'
  | 'undertest'
  | 'purchase_orders'
  | 'rejected_hold'
  | 'shortages'
  | 'worker_analytics'
  | 'worker_pools'
  | 'approval_ledger'
  | 'abc_valuation'
  | 'audit_trail';

export const ReportsExportCenterView: React.FC = () => {
  const {
    workspace,
    materials,
    warehouses,
    suppliers,
    formulas,
    purchaseOrders,
    auditTrail,
    syncLogs,
    workerAnalytics,
    poolAnalytics,
    approvalRequests,
    headerConfig,
    orgProfile,
    organizationId,
    orgMismatchReason,
    activeStaffUser,
    permissions,
    showToast,
  } = useInventory();

  const [categoryFilter, setCategoryFilter] = useState<ReportCategory>('All');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('ALL');
  const [selectedFormulaId, setSelectedFormulaId] = useState<string>(() => formulas[0]?.id ?? '');
  const [retestDays, setRetestDays] = useState<number>(365);
  const [expiryDays, setExpiryDays] = useState<number>(1460);
  const [previewReportId, setPreviewReportId] = useState<ReportId>('stock');
  const [previewSearch, setPreviewSearch] = useState<string>('');

  // Individual Slip Generators
  const [selectedReceiptLotId, setSelectedReceiptLotId] = useState<string>(() => materials[0]?.id ?? '');
  const [transferLotId, setTransferLotId] = useState<string>(() => materials[0]?.id ?? '');
  const [transferToWhId, setTransferToWhId] = useState<string>(
    () => warehouses[1]?.id ?? warehouses[0]?.id ?? ''
  );
  const [transferSlipReason, setTransferSlipReason] = useState<string>(
    'Store replenishment & batch dispensing transfer'
  );

  const exportCtx: ExportActorContext = useMemo(
    () => ({
      workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
      headerConfig,
      activeStaffUser,
      orgProfile,
      organizationId,
    }),
    [headerConfig, workspace?.name, activeStaffUser, orgProfile, organizationId]
  );

  const warehouseNames = useMemo(
    () => new Map(warehouses.map((w) => [w.id, `${w.code} — ${w.name}`])),
    [warehouses]
  );

  const scopedMaterials = useMemo(() => {
    if (selectedWarehouseId === 'ALL') return materials;
    return materials.filter((m) => m.warehouseId === selectedWarehouseId);
  }, [materials, selectedWarehouseId]);

  const scopedWarehouses = useMemo(() => {
    if (selectedWarehouseId === 'ALL') return warehouses;
    return warehouses.filter((w) => w.id === selectedWarehouseId);
  }, [warehouses, selectedWarehouseId]);

  const scopedPos = useMemo(() => {
    if (selectedWarehouseId === 'ALL') return purchaseOrders;
    return purchaseOrders.filter((p) => p.warehouseId === selectedWarehouseId);
  }, [purchaseOrders, selectedWarehouseId]);

  const activeFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) ?? formulas[0] ?? null,
    [formulas, selectedFormulaId]
  );

  const activeMfrComputed = useMemo(() => {
    if (!activeFormula) return null;
    return computeMfrMrp(activeFormula, scopedMaterials);
  }, [activeFormula, scopedMaterials]);

  const allFormulasComputed = useMemo(
    () =>
      formulas.map((f) => {
        const res = computeMfrMrp(f, scopedMaterials);
        return {
          formula: f,
          computedSlots: res.computedSlots,
          computedRows: res.computedRows,
        };
      }),
    [formulas, scopedMaterials]
  );

  const shortages = useMemo(
    () => computeGlobalShortages(formulas, scopedMaterials, 1),
    [formulas, scopedMaterials]
  );

  const transferSlips = useMemo(
    () => extractTransferSlips(auditTrail, syncLogs, scopedMaterials, warehouseNames),
    [auditTrail, syncLogs, scopedMaterials, warehouseNames]
  );

  // Build sheet specs once for counts + live preview
  const sheetSpecs = useMemo(() => {
    const stock = buildStockRegisterSheet(scopedMaterials, warehouseNames, exportCtx);
    const locationWise = buildLocationWiseSheets(scopedWarehouses, scopedMaterials, exportCtx);
    const nearRetest = buildNearRetestSheet(scopedMaterials, warehouseNames, retestDays, exportCtx);
    const nearExpiry = buildNearExpirySheet(scopedMaterials, warehouseNames, expiryDays, exportCtx);
    const receipts = buildReceiptRegisterSheet(scopedMaterials, warehouseNames, exportCtx);
    const transfers = buildTransferSlipsSheet(transferSlips, exportCtx);
    const undertest = buildUndertestRegisterSheet(scopedMaterials, warehouseNames, exportCtx);
    const poSheets = buildPurchaseOrdersSheets(scopedPos, warehouseNames, exportCtx);
    const rejectedHold = buildRejectedHoldSheet(scopedMaterials, warehouseNames, exportCtx);
    const vendors = buildVendorDetailsSheet(suppliers, scopedMaterials, scopedPos, exportCtx);
    const shortageSheet = buildShortageSheet(shortages, exportCtx);
    const abcSheet = buildAbcValuationSheet(scopedMaterials, warehouseNames, exportCtx);
    const auditSheet = buildAuditTrailSheet(auditTrail, exportCtx);
    const workerAnalyticsSheet = buildWorkerAnalyticsSheet(workerAnalytics, exportCtx);
    const workerPoolsSheet = buildWorkerPoolsSheet(poolAnalytics, exportCtx);
    const approvalLedgerSheet = buildApprovalRequestsSheet(approvalRequests, exportCtx);
    const mfrSheets =
      activeFormula && activeMfrComputed
        ? buildMfrAndBomSheets(
            activeFormula,
            activeMfrComputed.computedSlots,
            activeMfrComputed.computedRows,
            exportCtx
          )
        : [];

    return {
      stock,
      locationWise,
      nearRetest,
      nearExpiry,
      receipts,
      transfers,
      undertest,
      poSheets,
      rejectedHold,
      vendors,
      shortageSheet,
      abcSheet,
      auditSheet,
      workerAnalyticsSheet,
      workerPoolsSheet,
      approvalLedgerSheet,
      mfrSheets,
    };
  }, [
    scopedMaterials,
    scopedWarehouses,
    scopedPos,
    warehouseNames,
    exportCtx,
    retestDays,
    expiryDays,
    transferSlips,
    suppliers,
    shortages,
    auditTrail,
    workerAnalytics,
    poolAnalytics,
    approvalRequests,
    activeFormula,
    activeMfrComputed,
  ]);

  const notifyExport = (label: string, format: 'Excel' | 'PDF') => {
    showToast(`${label} exported as ${format}`, 'success');
  };

  const reportDefinitions: Array<{
    id: ReportId;
    category: Exclude<ReportCategory, 'All'>;
    isAllowed: boolean;
    title: string;
    subtitle: string;
    countLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    onExcel: () => void;
    onPdf: () => void;
  }> = [
    {
      id: 'stock',
      category: 'Stock & Locations',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: `${orgProfile.terms.inventoryHeading} & Valuation`,
      subtitle: `Complete stock register with ${orgProfile.terms.stages.approved}, ${orgProfile.terms.stages.quarantine}, ${orgProfile.terms.stages.undertest}, ${orgProfile.terms.stages.hold} & ${orgProfile.terms.stages.rejected} values.`,
      countLabel: `${sheetSpecs.stock.rows.length} lots`,
      icon: PackageCheck,
      onExcel: () => {
        exportStockRegisterExcel(scopedMaterials, warehouseNames, exportCtx);
        notifyExport(orgProfile.terms.inventoryHeading, 'Excel');
      },
      onPdf: () => {
        exportInventoryListPdf(
          scopedMaterials,
          warehouseNames,
          exportCtx.workspaceName,
          headerConfig,
          activeStaffUser
        );
        notifyExport(orgProfile.terms.inventoryHeading, 'PDF');
      },
    },
    {
      id: 'location_wise',
      category: 'Stock & Locations',
      isAllowed:
        permissions.canViewArea('RM Inventory') ||
        permissions.canViewArea('Warehouses & POs'),
      title: `Location-Wise / ${orgProfile.terms.locationLabel} Report`,
      subtitle: `Multi-location summary plus separate sheets breaking down quantities and valuation per ${orgProfile.terms.locationLabel.toLowerCase()}.`,
      countLabel: `${scopedWarehouses.length} locations`,
      icon: Building2,
      onExcel: () => {
        exportLocationWiseExcel(scopedWarehouses, scopedMaterials, exportCtx);
        notifyExport('Location-Wise Stock', 'Excel');
      },
      onPdf: () => {
        exportLocationWisePdf(scopedWarehouses, scopedMaterials, exportCtx);
        notifyExport('Location-Wise Stock', 'PDF');
      },
    },
    {
      id: 'mfr',
      category: 'MFR, BOM & Forecast',
      isAllowed: permissions.canViewArea('MFR & BOM'),
      title: `${orgProfile.terms.bomHeading} & Specs`,
      subtitle: `Scaled component quantities per ${orgProfile.terms.batchUnitLabel}, specification adjustments, and full formula table.`,
      countLabel: activeFormula ? `${activeFormula.productCode}` : '0 specs',
      icon: FlaskConical,
      onExcel: () => {
        if (!activeFormula || !activeMfrComputed) return;
        exportMfrExcel(
          activeFormula,
          activeMfrComputed.computedSlots,
          activeMfrComputed.computedRows,
          exportCtx
        );
        notifyExport(`MFR ${activeFormula.productCode}`, 'Excel');
      },
      onPdf: () => {
        if (!activeFormula || !activeMfrComputed) return;
        exportMfrReportPdf(
          activeFormula,
          activeMfrComputed.computedRows,
          exportCtx.workspaceName,
          activeMfrComputed.computedSlots,
          exportCtx
        );
        notifyExport(`MFR ${activeFormula.productCode}`, 'PDF');
      },
    },
    {
      id: 'bom',
      category: 'MFR, BOM & Forecast',
      isAllowed: permissions.canViewArea('MFR & BOM'),
      title: 'Bill of Materials (BOM) & Net MRP',
      subtitle: `BOM line requirements scaled to ${orgProfile.terms.batchUnitLabel} against ${orgProfile.terms.stages.approved.toLowerCase()} stock and net PO quantities.`,
      countLabel: `${activeMfrComputed?.computedRows.length ?? 0} lines`,
      icon: FileSpreadsheet,
      onExcel: () => {
        if (!activeFormula || !activeMfrComputed) return;
        exportBomOnlyExcel(activeFormula, activeMfrComputed.computedRows, exportCtx);
        notifyExport(`BOM ${activeFormula.productCode}`, 'Excel');
      },
      onPdf: () => {
        if (!activeFormula || !activeMfrComputed) return;
        exportMfrReportPdf(
          activeFormula,
          activeMfrComputed.computedRows,
          exportCtx.workspaceName,
          undefined,
          exportCtx
        );
        notifyExport(`BOM ${activeFormula.productCode}`, 'PDF');
      },
    },
    {
      id: 'shortages',
      category: 'MFR, BOM & Forecast',
      isAllowed:
        permissions.canViewArea('Forecast & Alerts') ||
        permissions.canViewArea('MFR & BOM'),
      title: 'Shortage & Excess Forecast Report',
      subtitle: 'Aggregated MRP shortages, days of stock cover, quarantine coverage, and alternate RM codes.',
      countLabel: `${sheetSpecs.shortageSheet.rows.length} materials`,
      icon: TrendingUp,
      onExcel: () => {
        exportShortageExcel(shortages, exportCtx);
        notifyExport('Shortage & Excess Forecast', 'Excel');
      },
      onPdf: () => {
        exportShortageReportPdf(shortages, exportCtx.workspaceName, exportCtx);
        notifyExport('Shortage & Excess Forecast', 'PDF');
      },
    },
    {
      id: 'near_retest',
      category: 'QC, Retest & Expiry',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: `Near ${orgProfile.terms.retestDateLabel} (≤ ${retestDays} Days)`,
      subtitle: `Overdue and upcoming ${orgProfile.terms.retestDateLabel.toLowerCase()} items ranked by urgency with ${orgProfile.terms.vendorLabel.toLowerCase()} and value.`,
      countLabel: `${sheetSpecs.nearRetest.rows.length} lots`,
      icon: CalendarClock,
      onExcel: () => {
        exportNearRetestExcel(scopedMaterials, warehouseNames, retestDays, exportCtx);
        notifyExport('Near Retest Schedule', 'Excel');
      },
      onPdf: () => {
        exportNearRetestPdf(scopedMaterials, warehouseNames, retestDays, exportCtx);
        notifyExport('Near Retest Schedule', 'PDF');
      },
    },
    {
      id: 'near_expiry',
      category: 'QC, Retest & Expiry',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: `Near ${orgProfile.terms.expiryDateLabel} (≤ ${expiryDays} Days)`,
      subtitle: `Items nearing ${orgProfile.terms.expiryDateLabel.toLowerCase()} or expired lots with inventory value at risk.`,
      countLabel: `${sheetSpecs.nearExpiry.rows.length} lots`,
      icon: ShieldAlert,
      onExcel: () => {
        exportNearExpiryExcel(scopedMaterials, warehouseNames, expiryDays, exportCtx);
        notifyExport('Near Expiry Register', 'Excel');
      },
      onPdf: () => {
        exportNearExpiryPdf(scopedMaterials, warehouseNames, expiryDays, exportCtx);
        notifyExport('Near Expiry Register', 'PDF');
      },
    },
    {
      id: 'undertest',
      category: 'QC, Retest & Expiry',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: `${orgProfile.terms.stages.undertest} & ${orgProfile.terms.stages.quarantine} Register`,
      subtitle: `All items pending clearance across ${orgProfile.terms.stages.undertest}, ${orgProfile.terms.stages.quarantine}, and ${orgProfile.terms.stages.hold} stages.`,
      countLabel: `${sheetSpecs.undertest.rows.length} pending lots`,
      icon: FlaskConical,
      onExcel: () => {
        exportUndertestRegisterExcel(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('Undertest & Quarantine Register', 'Excel');
      },
      onPdf: () => {
        exportUndertestRegisterPdf(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('Undertest & Quarantine Register', 'PDF');
      },
    },
    {
      id: 'rejected_hold',
      category: 'QC, Retest & Expiry',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: `${orgProfile.terms.stages.rejected} & ${orgProfile.terms.stages.hold} Report`,
      subtitle: `Breakdown of ${orgProfile.terms.stages.rejected} and ${orgProfile.terms.stages.hold} quantities with ${orgProfile.terms.vendorLabel.toLowerCase()} details.`,
      countLabel: `${sheetSpecs.rejectedHold.rows.length} flagged`,
      icon: ShieldAlert,
      onExcel: () => {
        exportRejectedHoldExcel(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('Rejected & Hold Materials', 'Excel');
      },
      onPdf: () => {
        exportRejectedHoldPdf(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('Rejected & Hold Materials', 'PDF');
      },
    },
    {
      id: 'vendors',
      category: 'Vendors, PO, Receipts & Slips',
      isAllowed: permissions.canViewArea('Warehouses & POs'),
      title: `${orgProfile.terms.vendorLabel} Details`,
      subtitle: 'Vendor master directory with lead times, on-time %, active RM lots, stock value supplied, and PO spend.',
      countLabel: `${sheetSpecs.vendors.rows.length} vendors`,
      icon: Truck,
      onExcel: () => {
        exportVendorDetailsExcel(suppliers, scopedMaterials, scopedPos, exportCtx);
        notifyExport('Vendor Details', 'Excel');
      },
      onPdf: () => {
        exportVendorDetailsPdf(suppliers, scopedMaterials, scopedPos, exportCtx);
        notifyExport('Vendor Details', 'PDF');
      },
    },
    {
      id: 'receipts',
      category: 'Vendors, PO, Receipts & Slips',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: `Receipts & ${orgProfile.terms.challanNoLabel} Register`,
      subtitle: `Chronological goods receipt register showing Doc Code, ${orgProfile.terms.challanNoLabel}, Vendor, Qty & Valuation.`,
      countLabel: `${sheetSpecs.receipts.rows.length} receipts`,
      icon: CheckCircle2,
      onExcel: () => {
        exportReceiptRegisterExcel(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('Material Receipt / GRN Register', 'Excel');
      },
      onPdf: () => {
        exportReceiptRegisterPdf(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('Material Receipt / GRN Register', 'PDF');
      },
    },
    {
      id: 'transfer_slips',
      category: 'Vendors, PO, Receipts & Slips',
      isAllowed:
        permissions.canViewArea('Warehouses & POs') ||
        permissions.canViewArea('RM Inventory'),
      title: `${orgProfile.terms.locationLabel} Transfer Slips`,
      subtitle: `All logged ${orgProfile.terms.locationLabel.toLowerCase()} movements with slip numbers, source/destination & authorizer.`,
      countLabel: `${sheetSpecs.transfers.rows.length} slips`,
      icon: ArrowLeftRight,
      onExcel: () => {
        exportTransferSlipsExcel(transferSlips, exportCtx);
        notifyExport('Transfer Slips Register', 'Excel');
      },
      onPdf: () => {
        exportTransferSlipsPdf(transferSlips, exportCtx);
        notifyExport('Transfer Slips Register', 'PDF');
      },
    },
    {
      id: 'purchase_orders',
      category: 'Vendors, PO, Receipts & Slips',
      isAllowed: permissions.canViewArea('Warehouses & POs'),
      title: `${orgProfile.terms.poLabel} & Line Items`,
      subtitle: 'Multi-sheet PO summary and expanded material line-item breakdown with QuickBooks sync status.',
      countLabel: `${scopedPos.length} orders`,
      icon: ShoppingCart,
      onExcel: () => {
        exportPurchaseOrdersExcel(scopedPos, warehouseNames, exportCtx);
        notifyExport('Purchase Orders', 'Excel');
      },
      onPdf: () => {
        exportPurchaseOrdersPdf(scopedPos, exportCtx.workspaceName, warehouseNames, exportCtx);
        notifyExport('Purchase Orders', 'PDF');
      },
    },
    {
      id: 'worker_analytics',
      category: 'Workers & Approvals',
      isAllowed: permissions.canViewArea('Worker Pools') || permissions.canApproveRequests,
      title: 'Every Worker Analytical Performance',
      subtitle: 'Individual activity scorecards across actions, QC releases, rectifications, approval request outcomes, and pool targets.',
      countLabel: `${workerAnalytics.length} workers`,
      icon: Users,
      onExcel: () => {
        exportWorkerAnalyticsExcel(workerAnalytics, exportCtx);
        notifyExport('Every Worker Analytical Report', 'Excel');
      },
      onPdf: () => {
        exportWorkerAnalyticsPdf(workerAnalytics, exportCtx);
        notifyExport('Every Worker Analytical Report', 'PDF');
      },
    },
    {
      id: 'worker_pools',
      category: 'Workers & Approvals',
      isAllowed: permissions.canViewArea('Worker Pools'),
      title: 'Worker Pools & Shift Capacity Rollup',
      subtitle: 'Operational worker pools with supervisors, assigned locations, staffing capacity, and daily task attainment.',
      countLabel: `${poolAnalytics.length} pools`,
      icon: Users,
      onExcel: () => {
        exportWorkerPoolsExcel(poolAnalytics, exportCtx);
        notifyExport('Worker Pools Rollup', 'Excel');
      },
      onPdf: () => {
        exportWorkerPoolsPdf(poolAnalytics, exportCtx);
        notifyExport('Worker Pools Rollup', 'PDF');
      },
    },
    {
      id: 'approval_ledger',
      category: 'Workers & Approvals',
      isAllowed: permissions.canViewArea('Admin Approvals') || permissions.canViewAuditTrail,
      title: 'Admin Approval Governance Ledger',
      subtitle: 'Complete decision log of Pending, Approved, and Rejected User, Pool, and Operational change requests.',
      countLabel: `${approvalRequests.length} requests`,
      icon: ShieldCheck,
      onExcel: () => {
        exportApprovalRequestsExcel(approvalRequests, exportCtx);
        notifyExport('Admin Approval Ledger', 'Excel');
      },
      onPdf: () => {
        exportApprovalRequestsPdf(approvalRequests, exportCtx);
        notifyExport('Admin Approval Ledger', 'PDF');
      },
    },
    {
      id: 'abc_valuation',
      category: 'Audit & Valuation',
      isAllowed: permissions.canViewArea('RM Inventory'),
      title: 'ABC Inventory Valuation & Cost Pareto',
      subtitle: 'Items ranked by valuation into Class A (70%), Class B (20%), and Class C (10%) cost tiers.',
      countLabel: `${sheetSpecs.abcSheet.rows.length} lots`,
      icon: TrendingUp,
      onExcel: () => {
        exportAbcValuationExcel(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('ABC Inventory Valuation', 'Excel');
      },
      onPdf: () => {
        exportAbcValuationPdf(scopedMaterials, warehouseNames, exportCtx);
        notifyExport('ABC Inventory Valuation', 'PDF');
      },
    },
    {
      id: 'audit_trail',
      category: 'Audit & Valuation',
      isAllowed: permissions.canViewAuditTrail,
      title: 'Audit Trail & Rectification Ledger',
      subtitle: 'Immutable compliance log of all rectifications, header updates, approvals, and role logins.',
      countLabel: `${sheetSpecs.auditSheet.rows.length} events`,
      icon: FileCheck2,
      onExcel: () => {
        exportAuditTrailExcel(auditTrail, exportCtx);
        notifyExport('Audit Trail', 'Excel');
      },
      onPdf: () => {
        exportAuditTrailPdf(auditTrail, exportCtx.workspaceName, exportCtx);
        notifyExport('Audit Trail', 'PDF');
      },
    },
  ];

  const permittedReports = reportDefinitions.filter((r) => r.isAllowed);

  useEffect(() => {
    if (
      permittedReports.length > 0 &&
      !permittedReports.some((r) => r.id === previewReportId)
    ) {
      setPreviewReportId(permittedReports[0].id);
    }
  }, [permittedReports, previewReportId]);

  const visibleReports =
    categoryFilter === 'All'
      ? permittedReports
      : permittedReports.filter((r) => r.category === categoryFilter);

  const previewSpec = useMemo(() => {
    switch (previewReportId) {
      case 'stock':
        return sheetSpecs.stock;
      case 'location_wise':
        return sheetSpecs.locationWise[0];
      case 'mfr':
        return sheetSpecs.mfrSheets[0] ?? sheetSpecs.stock;
      case 'bom':
        return sheetSpecs.mfrSheets[1] ?? sheetSpecs.mfrSheets[0] ?? sheetSpecs.stock;
      case 'vendors':
        return sheetSpecs.vendors;
      case 'near_retest':
        return sheetSpecs.nearRetest;
      case 'near_expiry':
        return sheetSpecs.nearExpiry;
      case 'receipts':
        return sheetSpecs.receipts;
      case 'transfer_slips':
        return sheetSpecs.transfers;
      case 'undertest':
        return sheetSpecs.undertest;
      case 'purchase_orders':
        return sheetSpecs.poSheets[1]?.rows.length ? sheetSpecs.poSheets[1] : sheetSpecs.poSheets[0];
      case 'rejected_hold':
        return sheetSpecs.rejectedHold;
      case 'shortages':
        return sheetSpecs.shortageSheet;
      case 'worker_analytics':
        return sheetSpecs.workerAnalyticsSheet;
      case 'worker_pools':
        return sheetSpecs.workerPoolsSheet;
      case 'approval_ledger':
        return sheetSpecs.approvalLedgerSheet;
      case 'abc_valuation':
        return sheetSpecs.abcSheet;
      case 'audit_trail':
        return sheetSpecs.auditSheet;
      default:
        return sheetSpecs.stock;
    }
  }, [previewReportId, sheetSpecs]);

  const filteredPreviewRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    if (!q) return previewSpec.rows;
    return previewSpec.rows.filter((row) =>
      row.some((cell) => String(cell).toLowerCase().includes(q))
    );
  }, [previewSpec, previewSearch]);

  const selectedReceiptLot = useMemo(
    () => scopedMaterials.find((m) => m.id === selectedReceiptLotId) ?? scopedMaterials[0] ?? null,
    [scopedMaterials, selectedReceiptLotId]
  );

  const selectedTransferLot = useMemo(
    () => scopedMaterials.find((m) => m.id === transferLotId) ?? scopedMaterials[0] ?? null,
    [scopedMaterials, transferLotId]
  );

  const buildCustomTransferSlip = (): TransferSlipRecord | null => {
    if (!selectedTransferLot) return null;
    const fromWh =
      warehouseNames.get(selectedTransferLot.warehouseId) ?? selectedTransferLot.warehouseId;
    const toWh = warehouseNames.get(transferToWhId) ?? transferToWhId;
    const qty =
      selectedTransferLot.approvedQty +
      selectedTransferLot.quarantineQty +
      selectedTransferLot.undertestQty;
    return {
      slipNo: `TRN-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${selectedTransferLot.controlNo.slice(-3)}`,
      dateText: new Date().toLocaleString(),
      controlNo: selectedTransferLot.controlNo,
      itemCode: selectedTransferLot.itemCode,
      materialName: selectedTransferLot.name,
      qty: Number(qty.toFixed(3)),
      uom: selectedTransferLot.uom,
      fromLocation: fromWh,
      toLocation: toWh || 'Destination Store',
      authorizedBy: activeStaffUser
        ? `${activeStaffUser.displayName} (${activeStaffUser.employeeId} · ${activeStaffUser.role})`
        : 'Authorized Staff',
      reason: transferSlipReason.trim() || 'Inter-store material transfer',
    };
  };

  if (orgMismatchReason) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 rounded-xl p-8 text-center space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Organization Isolation Active — Reports Restricted
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
          {orgMismatchReason}
        </p>
      </div>
    );
  }

  if (!permissions.canExport || permittedReports.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
        No exportable reports are enabled for your current staff account&apos;s allowed areas ({activeStaffUser?.allowedAreas.join(', ') || 'None'}).
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Master Export Banner & Global Scope Parameters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
              {orgProfile.shortLabel} Reports &amp; Data Export Center ({organizationId})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Strictly scoped to your authorized Organization ({activeStaffUser?.organizationId || 'ALL'}), Areas ({activeStaffUser?.allowedAreas.join(', ')}), and Locations ({activeStaffUser?.allowedLocations.join(', ')}). Showing {permittedReports.length} permitted report(s).
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              exportMasterWorkbookExcel({
                materials: scopedMaterials,
                warehouses: scopedWarehouses,
                suppliers,
                purchaseOrders: scopedPos,
                formulas: allFormulasComputed,
                shortages,
                auditTrail,
                transferSlips,
                workerAnalytics,
                poolAnalytics,
                approvalRequests,
                warehouseNames,
                retestWindowDays: retestDays,
                expiryWindowDays: expiryDays,
                ctx: exportCtx,
                allowedReportIds: new Set(permittedReports.map((r) => r.id)),
              });
              notifyExport('Area-Scoped Master Operations Workbook', 'Excel');
            }}
            className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Permitted Master Excel (.xlsx)
          </button>
        </div>

        {/* Scope Parameters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Location / Warehouse Scope
            </label>
            <select
              value={selectedWarehouseId}
              onChange={(e) => setSelectedWarehouseId(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Allowed Locations ({warehouses.length})</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              MFR / BOM Formula
            </label>
            <select
              value={activeFormula?.id ?? ''}
              onChange={(e) => setSelectedFormulaId(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {formulas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.productCode} — {f.productName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Near Retest Window
            </label>
            <select
              value={retestDays}
              onChange={(e) => setRetestDays(Number(e.target.value))}
              className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value={30}>Next 30 Days + Overdue</option>
              <option value={60}>Next 60 Days + Overdue</option>
              <option value={90}>Next 90 Days + Overdue</option>
              <option value={180}>Next 180 Days + Overdue</option>
              <option value={365}>Next 365 Days + Overdue</option>
              <option value={730}>Next 24 Months + Overdue</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Near Expiry Window
            </label>
            <select
              value={expiryDays}
              onChange={(e) => setExpiryDays(Number(e.target.value))}
              className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value={90}>Next 90 Days + Expired</option>
              <option value={180}>Next 180 Days + Expired</option>
              <option value={365}>Next 365 Days + Expired</option>
              <option value={730}>Next 2 Years + Expired</option>
              <option value={1460}>Next 4 Years + Expired</option>
            </select>
          </div>
        </div>
      </div>

      {/* Category Filter Segmented Control */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        {(
          [
            'All',
            'Stock & Locations',
            'QC, Retest & Expiry',
            'MFR, BOM & Forecast',
            'Vendors, PO, Receipts & Slips',
            'Workers & Approvals',
            'Audit & Valuation',
          ] as ReportCategory[]
        ).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === cat
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Report Catalog Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleReports.map((rep) => {
          const Icon = rep.icon;
          const isPreviewed = previewReportId === rep.id;
          return (
            <div
              key={rep.id}
              className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                isPreviewed
                  ? 'border-sky-500 dark:border-sky-500'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{rep.category}</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-data">
                    {rep.countLabel}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Icon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {rep.title}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {rep.subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={rep.onExcel}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={rep.onPdf}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewReportId(rep.id)}
                  className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 ml-auto whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {isPreviewed ? 'Previewing' : 'Preview'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Individual Slip Generators (Receipt Slip & Warehouse Transfer Slip) */}
      {(permissions.canViewArea('RM Inventory') || permissions.canViewArea('Warehouses & POs')) && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Individual GRN / Receipt Slip */}
        {permissions.canViewArea('RM Inventory') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Individual Material Receipt / {orgProfile.terms.challanNoLabel} Slip Generator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate a signed single-lot Receipt Slip with stage quantities in Excel or PDF.
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Select Lot / Challan Record
              </label>
              <select
                value={selectedReceiptLot?.id ?? ''}
                onChange={(e) => setSelectedReceiptLotId(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {scopedMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.controlNo} · {m.itemCode} — {m.name} (Challan: {m.challanNo || '—'})
                  </option>
                ))}
              </select>
            </div>
            {selectedReceiptLot && (
              <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
                <span>Doc: {selectedReceiptLot.docCode || '—'}</span>
                <span>·</span>
                <span>Challan: {selectedReceiptLot.challanNo || '—'} ({selectedReceiptLot.challanDate || '—'})</span>
                <span>·</span>
                <span>Vendor: {selectedReceiptLot.vendorName}</span>
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={!selectedReceiptLot}
                onClick={() => {
                  if (!selectedReceiptLot) return;
                  exportSingleReceiptSlipExcel(
                    selectedReceiptLot,
                    warehouseNames.get(selectedReceiptLot.warehouseId) ?? selectedReceiptLot.warehouseId,
                    exportCtx
                  );
                  notifyExport(`Receipt Slip ${selectedReceiptLot.controlNo}`, 'Excel');
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Download Receipt Slip Excel
              </button>
              <button
                type="button"
                disabled={!selectedReceiptLot}
                onClick={() => {
                  if (!selectedReceiptLot) return;
                  exportSingleReceiptSlipPdf(
                    selectedReceiptLot,
                    warehouseNames.get(selectedReceiptLot.warehouseId) ?? selectedReceiptLot.warehouseId,
                    exportCtx
                  );
                  notifyExport(`Receipt Slip ${selectedReceiptLot.controlNo}`, 'PDF');
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-40"
              >
                <FileText className="w-3.5 h-3.5" />
                Download Receipt Slip PDF
              </button>
            </div>
          </div>
        </div>
        )}

        {/* Individual Transfer Slip */}
        {(permissions.canViewArea('Warehouses & POs') || permissions.canViewArea('RM Inventory')) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {orgProfile.terms.locationLabel} Transfer Slip Generator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Print an authorized transfer slip with source, destination, {orgProfile.terms.controlNoLabel.toLowerCase()}, and sign-off blocks.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Material Lot
              </label>
              <select
                value={selectedTransferLot?.id ?? ''}
                onChange={(e) => setTransferLotId(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {scopedMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.controlNo} · {m.itemCode} — {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Destination Warehouse
              </label>
              <select
                value={transferToWhId}
                onChange={(e) => setTransferToWhId(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Transfer Remarks / Purpose
            </label>
            <input
              type="text"
              value={transferSlipReason}
              onChange={(e) => setTransferSlipReason(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!selectedTransferLot}
              onClick={() => {
                const slip = buildCustomTransferSlip();
                if (!slip) return;
                exportSingleTransferSlipExcel(slip, exportCtx);
                notifyExport(`Transfer Slip ${slip.slipNo}`, 'Excel');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Download Transfer Slip Excel
            </button>
            <button
              type="button"
              disabled={!selectedTransferLot}
              onClick={() => {
                const slip = buildCustomTransferSlip();
                if (!slip) return;
                exportSingleTransferSlipPdf(slip, exportCtx);
                notifyExport(`Transfer Slip ${slip.slipNo}`, 'PDF');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-40"
            >
              <FileText className="w-3.5 h-3.5" />
              Download Transfer Slip PDF
            </button>
          </div>
        </div>
        )}
      </div>
      )}

      {/* Live Tabular Data Preview */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live Data Preview — {previewSpec.sheetName}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filteredPreviewRows.length} matching row(s) · Showing up to 50 rows in preview; exports include all matching rows.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={previewSearch}
                onChange={(e) => setPreviewSearch(e.target.value)}
                placeholder="Filter preview rows..."
                className="h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={() => permittedReports.find((r) => r.id === previewReportId)?.onExcel()}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => permittedReports.find((r) => r.id === previewReportId)?.onPdf()}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                {previewSpec.headers.map((hdr, idx) => (
                  <th key={`${hdr}-${idx}`} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    {hdr}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredPreviewRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, previewSpec.headers.length)}
                    className="py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    No records match the current location, threshold, or search filter.
                  </td>
                </tr>
              ) : (
                filteredPreviewRows.slice(0, 50).map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    {row.map((cell, cIdx) => {
                      const isNum = typeof cell === 'number';
                      return (
                        <td
                          key={cIdx}
                          className={`py-2 px-3 whitespace-nowrap ${
                            isNum
                              ? 'text-right tabular-data font-mono text-slate-800 dark:text-slate-200'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cell === '' ? '—' : String(cell)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
