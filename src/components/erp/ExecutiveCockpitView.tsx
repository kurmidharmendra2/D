import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Banknote,
  Boxes,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FlaskConical,
  Gauge,
  GraduationCap,
  IndianRupee,
  Layers,
  PackageSearch,
  Search,
  ShoppingCart,
  UserCheck,
  Users,
  Workflow,
  Wrench,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { exportTableToExcel } from '../../utils/erpPdfExcel';
import {
  CROSS_MODULE_WORKFLOWS,
  buildCentralNotifications,
  buildCentralSummary,
  buildMaterial360Trace,
  buildUniversalApprovals,
} from '../../config/enterpriseCenter.config';
import type { ModuleKey } from '../../types/erp';
import {
  EnterpriseCapabilitiesPanel,
  type CockpitCapabilityTab,
} from './EnterpriseCapabilitiesPanel';
import { ErpWorkflowTimeline } from '../ui/ErpDesignSystem';
import { ExecutiveAnalyticsDeck } from './ExecutiveAnalyticsDeck';

interface ExecutiveCockpitViewProps {
  initialTab?: 'dashboard' | 'e2e';
  onNavigateModule: (mod: ModuleKey) => void;
}

type RoleLens = 'executive' | 'warehouse' | 'quality' | 'procurement' | 'finance' | 'hr';

function inferDefaultLens(roleTemplate?: string, department?: string): RoleLens {
  const dept = (department || '').toLowerCase();
  if (roleTemplate === 'WAREHOUSE_OFFICER' || dept.includes('warehouse') || dept.includes('store')) return 'warehouse';
  if (roleTemplate === 'QA_QC_LEAD' || roleTemplate === 'AUDITOR_QA' || dept.includes('quality') || dept.includes('qa') || dept.includes('qc')) return 'quality';
  if (roleTemplate === 'FINANCE_CONTROLLER' || dept.includes('finance') || dept.includes('account')) return 'finance';
  if (roleTemplate === 'HR_PAYROLL_ADMIN' || dept.includes('hr') || dept.includes('human')) return 'hr';
  if (dept.includes('purchase') || dept.includes('procure') || dept.includes('scm')) return 'procurement';
  return 'executive';
}

export const ExecutiveCockpitView: React.FC<ExecutiveCockpitViewProps> = ({
  initialTab = 'dashboard',
  onNavigateModule,
}) => {
  const {
    activeUser,
    activeOrganisation,
    activeOrgId,
    isGuestMode,
    guestRole,
    can,
    vendors,
    customers,
    employees,
    purchaseRequisitions,
    purchaseOrders,
    grns,
    dispensings,
    stockBatches,
    qcLots,
    deviations,
    capas,
    changeControls,
    sops,
    calibrationRecords,
    breakdownTickets,
    leaveRequests,
    payrollRuns,
    arInvoices,
    apInvoices,
    salesOrders,
    capexProjects,
    equipment,
    materialGatePasses,
    orgUsers,
    passwordResetTickets,
    pendingUsersCount,
    costCenters,
    productionOrders,
    bmrs,
    fixedAssets,
    bankAccounts,
    taxEntries,
    transportShipments,
    lmsCourses,
    trainingRecords,
    suiteRecords = [],
    e2eTraces,
  } = useErp();

  const [viewMode, setViewMode] = useState<'dashboard' | 'e2e' | CockpitCapabilityTab>(initialTab);
  const [roleLens, setRoleLens] = useState<RoleLens>(() =>
    inferDefaultLens(activeUser?.roleTemplate, activeUser?.department)
  );
  const [selectedTraceId, setSelectedTraceId] = useState<string>(e2eTraces[0]?.id ?? '');
  const [hoveredCcId, setHoveredCcId] = useState<string | null>(null);
  const [hoveredYieldId, setHoveredYieldId] = useState<string | null>(null);
  const [hoveredValId, setHoveredValId] = useState<string | null>(null);
  const [materialQuery, setMaterialQuery] = useState<string>('');
  const [nowClock, setNowClock] = useState<Date>(() => new Date());

  const flags = activeOrganisation?.schemaConfig?.featureFlags;
  const isPharmaOrChem = flags ? flags.showPotencyLodAr : true;
  const hasManufacturing = flags ? flags.showMfrBmr : true;
  const hasGmp = flags ? flags.showGmpTraining : true;
  const hasEway = flags ? flags.showEwayBill !== false : true;
  const isServiceIndustry = !hasManufacturing && !hasEway;

  useEffect(() => {
    setViewMode(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowClock(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!e2eTraces.some((t) => t.id === selectedTraceId) && e2eTraces[0]) {
      setSelectedTraceId(e2eTraces[0].id);
    }
  }, [e2eTraces, selectedTraceId]);

  const greeting = useMemo(() => {
    const h = nowClock.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, [nowClock]);

  const centralDbSlice = useMemo(
    () => ({
      stockBatches,
      vendors,
      customers,
      employees,
      grns,
      dispensings,
      qcLots,
      deviations,
      capas,
      changeControls,
      sops,
      trainingRecords,
      calibrationRecords,
      purchaseOrders,
      purchaseRequisitions,
      productionOrders,
      breakdownTickets,
      leaveRequests,
      arInvoices,
      apInvoices,
      salesOrders,
      costCenters,
      capexProjects,
      equipment,
      materialGatePasses,
      bmrs,
      payrollRuns,
      users: orgUsers,
      passwordResetTickets: passwordResetTickets as never[],
      suiteRecords,
    }),
    [
      stockBatches,
      vendors,
      customers,
      employees,
      grns,
      dispensings,
      qcLots,
      deviations,
      capas,
      changeControls,
      sops,
      trainingRecords,
      calibrationRecords,
      purchaseOrders,
      purchaseRequisitions,
      productionOrders,
      breakdownTickets,
      leaveRequests,
      arInvoices,
      apInvoices,
      salesOrders,
      costCenters,
      capexProjects,
      equipment,
      materialGatePasses,
      bmrs,
      payrollRuns,
      orgUsers,
      passwordResetTickets,
      suiteRecords,
    ]
  );

  const criticalAlerts = useMemo(
    () =>
      buildCentralNotifications(
        centralDbSlice,
        activeOrgId,
        activeUser,
        (m) => can(m, 'view'),
        (m) => can(m, 'approve')
      ),
    [centralDbSlice, activeOrgId, activeUser, can]
  );

  const summary = useMemo(
    () => buildCentralSummary(centralDbSlice, activeOrgId),
    [centralDbSlice, activeOrgId]
  );

  const universalApprovals = useMemo(
    () =>
      buildUniversalApprovals(
        centralDbSlice,
        activeOrgId,
        activeUser,
        (m) => can(m, 'view'),
        (m) => can(m, 'approve')
      ),
    [centralDbSlice, activeOrgId, activeUser, can]
  );

  const sampleMaterialCodes = useMemo(() => {
    const codes = Array.from(new Set(stockBatches.map((b) => b.materialCode))).slice(0, 5);
    return codes;
  }, [stockBatches]);

  const materialTrace = useMemo(
    () => buildMaterial360Trace(centralDbSlice, activeOrgId, materialQuery, (m) => can(m, 'view')),
    [centralDbSlice, activeOrgId, materialQuery, can]
  );

  const totalRevenue = summary.totalRevenue;
  const pendingPoCount = summary.pendingPoCount;
  const qcHoldCount = summary.qcHoldBatches;
  const activeBreakdowns = summary.openBreakdowns;
  const latestPayrollCost = summary.latestPayrollCost;
  const overdueTrainingCount = summary.overdueTraining;

  const agingBuckets = useMemo(() => {
    const now = Date.now();
    let fresh = 0;
    let mid = 0;
    let nearExp = 0;
    let qcHold = 0;
    for (const b of stockBatches) {
      if (b.qcStatus === 'QUALITY_HOLD') {
        qcHold += b.qty;
        continue;
      }
      const days = Math.ceil((new Date(b.expiryDate).getTime() - now) / 86400000);
      if (days <= 90) nearExp += b.qty;
      else if (days <= 240) mid += b.qty;
      else fresh += b.qty;
    }
    const total = Math.max(1, fresh + mid + nearExp + qcHold);
    return [
      {
        label: isPharmaOrChem ? 'Unrestricted >240d Shelf Life' : isServiceIndustry ? 'Active >240d Validity' : 'Healthy Stock >240d',
        qty: fresh,
        pct: Math.round((fresh / total) * 100),
        color: 'bg-emerald-600',
      },
      {
        label: isPharmaOrChem ? 'Mid-Life 91–240d Remaining' : isServiceIndustry ? 'Mid-Term 91–240d' : 'Aging 91–240d',
        qty: mid,
        pct: Math.round((mid / total) * 100),
        color: 'bg-blue-700',
      },
      {
        label: isPharmaOrChem ? 'Near Expiry (<=90d FEFO Priority)' : isServiceIndustry ? 'Renewal Due (<=90d)' : 'Near Expiry (<=90d)',
        qty: nearExp,
        pct: Math.round((nearExp / total) * 100),
        color: 'bg-rose-600',
      },
      {
        label: isPharmaOrChem ? 'Quarantine / QC Hold' : isServiceIndustry ? 'Pending UAT / Review' : 'QC Hold / Review',
        qty: qcHold,
        pct: Math.round((qcHold / total) * 100),
        color: 'bg-amber-500',
      },
    ];
  }, [stockBatches, isPharmaOrChem, isServiceIndustry]);

  const yieldSeries = useMemo(() => {
    const combined = [
      ...bmrs
        .filter((b) => b.yieldPct > 0)
        .map((b) => ({ id: b.id, label: b.batchNumber, product: b.productName, pct: b.yieldPct })),
      ...productionOrders
        .filter((p) => p.yieldPct > 0 && !bmrs.some((b) => b.batchNumber === p.batchNumber && b.yieldPct > 0))
        .map((p) => ({ id: p.id, label: p.batchNumber, product: p.productName, pct: p.yieldPct })),
    ];
    return combined.slice(0, 6);
  }, [bmrs, productionOrders]);

  const inventoryValueSeries = useMemo(() => {
    return stockBatches
      .map((b) => ({
        id: b.id,
        label: b.materialCode.length > 10 ? b.materialCode.slice(0, 10) : b.materialCode,
        name: b.materialName,
        value: Math.round(b.qty * b.unitCost),
        qtyLabel: `${b.qty.toLocaleString('en-IN')} ${b.uom}`,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [stockBatches]);

  const maxInventoryVal = Math.max(1, ...inventoryValueSeries.map((v) => v.value));
  const maxCcValue = Math.max(1, ...costCenters.map((c) => Math.max(c.annualBudget, c.actualSpend)));
  const selectedTrace = e2eTraces.find((t) => t.id === selectedTraceId) ?? e2eTraces[0] ?? null;

  const quickShortcuts: Array<{ label: string; module: ModuleKey }> = useMemo(() => {
    const candidates: Array<{ label: string; module: ModuleKey }> = [
      { label: 'Procurement', module: 'mm' },
      { label: 'Warehouse & GRN', module: 'wm' },
      { label: 'QC & QMS Lab', module: 'qm' },
      { label: 'Production', module: 'pp' },
      { label: 'Finance & GST', module: 'fi' },
      { label: 'HR & Payroll', module: 'hcm' },
      { label: 'Master Sheet', module: 'suite_master_sheet' },
      { label: 'Control Centre', module: 'admin' },
    ];
    return candidates.filter((c) => can(c.module, 'view')).slice(0, 6);
  }, [can]);

  const kpiCards = useMemo(() => {
    type KpiCard = {
      id: string;
      label: string;
      value: string;
      sub: string;
      module: ModuleKey;
      icon: React.FC<{ className?: string }>;
      tone: string;
      lenses: RoleLens[];
    };
    const all: KpiCard[] = [
      {
        id: 'rev',
        label: 'Total Revenue',
        value: `₹${totalRevenue.toLocaleString('en-IN')}`,
        sub: isGuestMode ? `${arInvoices.length} sample invoices (Demo)` : `${arInvoices.length} GST invoices`,
        module: 'fi',
        icon: IndianRupee,
        tone: 'text-emerald-600 dark:text-emerald-400',
        lenses: ['executive', 'finance'],
      },
      {
        id: 'inv',
        label: 'Inventory Value',
        value: `₹${summary.totalInventoryValue.toLocaleString('en-IN')}`,
        sub: `${summary.totalMaterials} materials · ${summary.totalStockBatches} lots`,
        module: 'wm',
        icon: Boxes,
        tone: 'text-blue-700 dark:text-sky-400',
        lenses: ['executive', 'warehouse', 'finance', 'procurement'],
      },
      {
        id: 'approvals',
        label: 'Pending Approvals',
        value: String(universalApprovals.length),
        sub: `${universalApprovals.filter((a) => a.isOverdue).length} overdue >48h`,
        module: universalApprovals[0]?.sourceModule || 'dashboard',
        icon: ClipboardCheck,
        tone: universalApprovals.some((a) => a.isOverdue) ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400',
        lenses: ['executive', 'warehouse', 'quality', 'procurement', 'finance', 'hr'],
      },
      {
        id: 'po',
        label: 'Pending POs',
        value: String(pendingPoCount),
        sub: `${summary.pendingPrCount} PRs awaiting review`,
        module: 'mm',
        icon: ShoppingCart,
        tone: 'text-blue-700 dark:text-sky-400',
        lenses: ['executive', 'procurement', 'warehouse'],
      },
      {
        id: 'qchold',
        label: isServiceIndustry ? 'UAT / QA Review' : isPharmaOrChem ? 'QC Hold Batches' : 'QC Hold Stock',
        value: String(qcHoldCount),
        sub: `${summary.pendingQcSamples} pending QC samples`,
        module: 'qm',
        icon: FlaskConical,
        tone: qcHoldCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
        lenses: ['executive', 'quality', 'warehouse'],
      },
      {
        id: 'capa',
        label: 'Open Dev / CAPA',
        value: `${summary.openDeviations} / ${summary.openCapas}`,
        sub: `${summary.overdueCapas} overdue CAPAs`,
        module: 'qm',
        icon: AlertOctagon,
        tone: summary.overdueCapas > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100',
        lenses: ['executive', 'quality'],
      },
      {
        id: 'lowstock',
        label: 'Low Stock Alerts',
        value: String(summary.lowStockItems),
        sub: `${summary.expiringSoonItems} expiring <=60d`,
        module: 'wm',
        icon: Boxes,
        tone: summary.lowStockItems > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
        lenses: ['warehouse', 'procurement', 'executive'],
      },
      {
        id: 'cal',
        label: 'Calibration Due',
        value: String(summary.calibrationDue),
        sub: `${activeBreakdowns} open breakdown${activeBreakdowns === 1 ? '' : 's'}`,
        module: 'pm',
        icon: Wrench,
        tone: summary.calibrationDue > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
        lenses: ['quality', 'warehouse', 'executive'],
      },
      {
        id: 'payroll',
        label: 'Monthly Payroll',
        value: `₹${latestPayrollCost.toLocaleString('en-IN')}`,
        sub: `${summary.totalEmployees} employees · ${summary.openLeaves} leaves`,
        module: 'payroll',
        icon: Banknote,
        tone: 'text-blue-700 dark:text-sky-400',
        lenses: ['executive', 'finance', 'hr'],
      },
      {
        id: 'vendors',
        label: 'Master Vendors',
        value: String(summary.totalVendors),
        sub: `${summary.totalCustomers} active customers`,
        module: 'mm',
        icon: Users,
        tone: 'text-slate-800 dark:text-slate-100',
        lenses: ['procurement', 'finance'],
      },
      {
        id: 'training',
        label: 'Overdue Training',
        value: String(overdueTrainingCount),
        sub: hasGmp ? 'Mandatory GMP / SOP' : 'Mandatory SOP / Policy',
        module: 'training',
        icon: GraduationCap,
        tone: overdueTrainingCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
        lenses: ['hr', 'quality', 'executive'],
      },
      {
        id: 'users',
        label: 'User Approvals',
        value: String(pendingUsersCount),
        sub: 'Pending Org Admin review',
        module: 'admin',
        icon: UserCheck,
        tone: pendingUsersCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
        lenses: ['executive', 'hr'],
      },
    ];
    const permitted = all.filter((c) => c.module === 'dashboard' || can(c.module, 'view'));
    const byLens = roleLens === 'executive' ? permitted.slice(0, 6) : permitted.filter((c) => c.lenses.includes(roleLens));
    return byLens.length > 0 ? byLens : permitted.slice(0, 6);
  }, [
    totalRevenue,
    arInvoices.length,
    isGuestMode,
    summary,
    universalApprovals,
    pendingPoCount,
    qcHoldCount,
    isServiceIndustry,
    isPharmaOrChem,
    activeBreakdowns,
    latestPayrollCost,
    overdueTrainingCount,
    hasGmp,
    pendingUsersCount,
    can,
    roleLens,
  ]);

  const stageTone = (status: string) => {
    if (status === 'COMPLETED') return 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300';
    if (status === 'IN_PROGRESS') return 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300';
    if (status === 'ON_HOLD') return 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300';
    return 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 text-slate-500';
  };

  const formattedDateTime = nowClock.toLocaleString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-6">
      {/* Premium Personalized Welcome Banner */}
      <div className="erp-hero-gradient rounded-2xl text-white border border-blue-900/40 p-5 sm:p-6 shadow-[0_10px_28px_rgba(11,31,59,0.22)]">
        <div className="flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-5">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-sky-300/90">
              <span>{activeOrganisation?.name ?? 'Enterprise Workspace'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{activeOrganisation?.organisation_id ?? activeOrgId}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Calendar className="w-3 h-3" />
                {formattedDateTime}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold font-display tracking-tight text-white">
              {greeting}, {activeUser?.name?.split(' ')[0] || 'Executive'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              {activeUser?.roleTitle} · {activeUser?.department}
              {isGuestMode ? ` · Interactive Demo Sandbox (${guestRole})` : ' · Centralized Enterprise Command Centre'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex flex-wrap items-center bg-slate-900/90 border border-slate-700/80 rounded-lg p-1 text-xs gap-0.5">
              {(
                [
                  { id: 'dashboard', label: 'Command Centre' },
                  { id: 'command11', label: '11-Module Matrix' },
                  { id: 'barcode', label: 'Barcode Ops' },
                  { id: 'ai_intel', label: 'AI Intelligence' },
                  { id: 'workflow', label: 'Workflow Engine' },
                  { id: 'security', label: 'Security Centre' },
                  { id: 'e2e', label: `E2E Pipeline (${e2eTraces.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-2.5 py-1.5 font-medium rounded-md whitespace-nowrap transition-colors ${
                    viewMode === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Action Shortcuts */}
        {quickShortcuts.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-slate-400 mr-1">Quick access:</span>
            {quickShortcuts.map((s) => (
              <button
                key={s.module}
                type="button"
                onClick={() => onNavigateModule(s.module)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>{s.label}</span>
                <ArrowRight className="w-3 h-3 opacity-75" />
              </button>
            ))}
          </div>
        )}
      </div>

      {(viewMode === 'command11' ||
        viewMode === 'barcode' ||
        viewMode === 'ai_intel' ||
        viewMode === 'workflow' ||
        viewMode === 'security') && (
        <EnterpriseCapabilitiesPanel
          activeTab={viewMode}
          dbSlice={centralDbSlice}
          universalApprovals={universalApprovals}
          criticalAlerts={criticalAlerts}
          onNavigateModule={onNavigateModule}
        />
      )}

      {viewMode === 'dashboard' && (
        <>
          {/* Role-Based Dashboard Lens Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Gauge className="w-4 h-4 text-blue-700 dark:text-sky-400" />
              <span className="font-semibold text-slate-800 dark:text-slate-200">Role-Based View</span>
              <span aria-hidden="true">·</span>
              <span>Live records from {activeOrganisation?.organisation_id}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
              {(
                [
                  ['executive', 'Executive'],
                  ['procurement', 'Procurement'],
                  ['warehouse', 'Warehouse'],
                  ['quality', 'QA / QC'],
                  ['finance', 'Finance'],
                  ['hr', 'HR & LMS'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRoleLens(id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    roleLens === id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* KPI Strip (Elevated Corporate Cards, Tabular Numerals) */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onNavigateModule(card.module)}
                  className="erp-card-interactive text-left p-4 flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span className="leading-tight">{card.label}</span>
                    <span className="w-7 h-7 rounded-md bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center shrink-0">
                      <Icon className={`w-3.5 h-3.5 ${card.tone}`} />
                    </span>
                  </div>
                  <div className={`text-xl font-bold mt-2.5 tabular-nums font-mono tracking-tight ${card.tone}`}>
                    {card.value}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                    {card.sub}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Executive Operational Intelligence Deck (Live Gauges, Risk Heatmap, Alerts & Trends) */}
          <ExecutiveAnalyticsDeck
            qcLots={qcLots}
            stockBatches={stockBatches}
            deviations={deviations}
            capas={capas}
            calibrationRecords={calibrationRecords}
            sops={sops}
            bmrs={bmrs}
            productionOrders={productionOrders}
            overdueTrainingCount={overdueTrainingCount}
            isPharmaOrChem={isPharmaOrChem}
            onNavigateModule={onNavigateModule}
          />

          {/* Real-Data Cross-Module Workflow Pipeline Timeline */}
          <ErpWorkflowTimeline
            title="Live Enterprise Transaction Pipeline"
            subtitle="Actual record counts across connected procurement, warehouse, quality, production, and sales modules"
            steps={[
              {
                id: 'pr',
                label: 'Requisitions',
                count: purchaseRequisitions.length,
                sublabel: 'SAP MM PRs',
                onClick: () => onNavigateModule('mm'),
              },
              {
                id: 'po',
                label: 'Purchase Orders',
                count: purchaseOrders.length,
                sublabel: `${pendingPoCount} pending`,
                onClick: () => onNavigateModule('mm'),
              },
              {
                id: 'grn',
                label: 'Goods Receipts',
                count: grns.length,
                sublabel: 'Warehouse WM',
                onClick: () => onNavigateModule('wm'),
              },
              {
                id: 'qc',
                label: 'QC Inspections',
                count: qcLots.length,
                sublabel: `${qcHoldCount} on hold`,
                onClick: () => onNavigateModule('qm'),
              },
              {
                id: 'pp',
                label: 'Production',
                count: productionOrders.length,
                sublabel: `${bmrs.length} BMR/BPR`,
                onClick: () => onNavigateModule('pp'),
              },
              {
                id: 'sd',
                label: 'Sales Orders',
                count: salesOrders.length,
                sublabel: `${arInvoices.length} AR invoices`,
                onClick: () => onNavigateModule('sd'),
              },
            ]}
          />

          {/* Post-Login My Workspace, Permission-Controlled Quick Actions & Live Operational Alerts */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-4 erp-card p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                  My Workspace
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Authorized shortcuts for your daily work
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { label: 'My Tasks', mod: 'suite_project_tracker' as ModuleKey },
                    { label: 'My Approvals', mod: universalApprovals[0]?.sourceModule || ('dashboard' as ModuleKey) },
                    { label: 'My Documents', mod: 'suite_dms' as ModuleKey },
                    { label: 'My Training', mod: 'training' as ModuleKey },
                    { label: 'My Reports', mod: 'suite_bi' as ModuleKey },
                    { label: 'Enterprise Email', mod: 'suite_email' as ModuleKey },
                    { label: 'Profile & Rights', mod: 'my_rights' as ModuleKey },
                    { label: 'E2E Activity', mod: 'e2e' as ModuleKey },
                  ]
                )
                  .filter((s) => s.mod === 'dashboard' || s.mod === 'my_rights' || can(s.mod, 'view'))
                  .map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => onNavigateModule(item.mod)}
                      className="flex items-center justify-between gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-sky-900/60 bg-slate-50/70 dark:bg-[#081830] hover:border-blue-500 hover:text-blue-700 dark:hover:text-sky-300 font-medium text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <span className="truncate">{item.label}</span>
                      <ArrowRight className="w-3 h-3 shrink-0 opacity-60" />
                    </button>
                  ))}
              </div>
            </div>

            <div className="xl:col-span-4 erp-card p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                  Quick Actions
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Permission-controlled workflows based on your role
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {(
                  [
                    { label: '+ Purchase Req / PO', mod: 'mm' as ModuleKey },
                    { label: '+ Create GRN', mod: 'wm' as ModuleKey },
                    { label: '+ Production Order', mod: 'pp' as ModuleKey },
                    { label: '+ QC Inspection / SOP', mod: 'qm' as ModuleKey },
                    { label: '+ Assign Training', mod: 'training' as ModuleKey },
                    { label: '+ Sales Order', mod: 'sd' as ModuleKey },
                    { label: '+ Create Project', mod: 'ps' as ModuleKey },
                    { label: '+ Upload Document', mod: 'suite_dms' as ModuleKey },
                  ]
                )
                  .filter((act) => can(act.mod, 'add'))
                  .map((act) => (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => onNavigateModule(act.mod)}
                      className="erp-btn-secondary text-[11px] px-2.5 py-1.5"
                    >
                      {act.label}
                    </button>
                  ))}
                {!(['mm', 'wm', 'pp', 'qm', 'training', 'sd', 'ps', 'suite_dms'] as ModuleKey[]).some((m) => can(m, 'add')) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">
                    Read-only access active. No transaction creation actions are enabled for your current role.
                  </p>
                )}
              </div>
            </div>

            <div className="xl:col-span-4 erp-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                    Operational Alerts
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Permission-filtered alerts requiring attention
                  </p>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {criticalAlerts.length}
                </span>
              </div>
              {criticalAlerts.length === 0 ? (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 py-4">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>No active operational alerts in your authorized scope.</span>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {criticalAlerts.slice(0, 5).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onNavigateModule(al.targetModule)}
                      className="w-full text-left flex items-start justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-sky-900/50 hover:border-blue-500 bg-slate-50/60 dark:bg-[#081830] text-[11px] transition-colors"
                    >
                      <span className="min-w-0">
                        <span className="block font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {al.title}
                        </span>
                        <span className="block text-[10px] text-slate-500 truncate">{al.category}</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold shrink-0 ${
                          al.severity === 'CRITICAL'
                            ? 'text-rose-600 dark:text-rose-400'
                            : al.severity === 'WARNING'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-blue-600 dark:text-sky-400'
                        }`}
                      >
                        {al.severity}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Centralized Universal Approval Inbox + Single-Source Material 360 Trace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Universal Workflow & Approval Inbox */}
            <div className="xl:col-span-7 erp-card overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
                    Centralized Approval Inbox
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {universalApprovals.length} pending Maker-Checker items across authorized departments
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold tabular-nums text-blue-700 dark:text-sky-400">
                  {universalApprovals.filter((a) => a.isOverdue).length} overdue
                </span>
              </div>

              {universalApprovals.length === 0 ? (
                <div className="px-5 py-10 text-center space-y-1.5">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    All workflow queues are up to date
                  </div>
                  <div className="text-[11px] text-slate-500">
                    No pending approvals require your review across authorized modules.
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Reference</th>
                        <th className="py-2.5 px-3">Domain</th>
                        <th className="py-2.5 px-3">Summary</th>
                        <th className="py-2.5 px-3">Maker</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {universalApprovals.slice(0, 7).map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {item.refNo}
                            {item.isOverdue && (
                              <span className="ml-1.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                ({item.ageHours}h)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {item.domain}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200 max-w-[220px] truncate">
                            {item.title}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                            {item.makerName}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onNavigateModule(item.sourceModule)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline"
                            >
                              {item.canApprove && !item.isSelfMaker ? 'Review' : 'Open'}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Single-Source Material 360 Explorer */}
            <div className="xl:col-span-5 erp-card p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white font-display flex items-center gap-2">
                    <PackageSearch className="w-4 h-4 text-blue-700 dark:text-sky-400" />
                    Material 360 Traceability
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Single source of truth across WM, MM, GRN, QC, and SOPs
                  </p>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={materialQuery}
                  onChange={(e) => setMaterialQuery(e.target.value)}
                  placeholder="Enter material code, name, or batch..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {sampleMaterialCodes.length > 0 && !materialQuery && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">Try:</span>
                  {sampleMaterialCodes.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setMaterialQuery(code)}
                      className="px-2 py-0.5 font-mono text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-blue-700 dark:text-sky-400 rounded transition-colors"
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}

              {!materialQuery ? (
                <div className="flex-1 flex items-center justify-center py-8 text-center text-xs text-slate-500">
                  Search any material code to inspect synchronized stock bins, purchase orders, GRNs, QC results, and dispensing logs.
                </div>
              ) : (
                <div className="space-y-2.5 text-xs overflow-y-auto max-h-56 pr-1">
                  <div className="grid grid-cols-3 gap-2 text-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
                    <div>
                      <div className="text-[10px] text-slate-500">Stock Lots</div>
                      <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {materialTrace.stockBatches.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">PO / GRN</div>
                      <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {materialTrace.purchaseOrders.length} / {materialTrace.grns.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">QC / Issued</div>
                      <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {materialTrace.qcLots.length} / {materialTrace.dispensings.length}
                      </div>
                    </div>
                  </div>
                  {materialTrace.stockBatches.slice(0, 3).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onNavigateModule('wm')}
                      className="w-full text-left flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 hover:text-blue-700 dark:hover:text-sky-400"
                    >
                      <span className="truncate pr-2">
                        <span className="font-mono font-semibold">{b.batchNumber}</span> · {b.binLocation}
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {b.qty} {b.uom} · {b.qcStatus}
                      </span>
                    </button>
                  ))}
                  {materialTrace.purchaseOrders.slice(0, 2).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onNavigateModule('mm')}
                      className="w-full text-left flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 hover:text-blue-700 dark:hover:text-sky-400"
                    >
                      <span className="truncate pr-2">
                        <span className="font-mono font-semibold">{p.poNumber}</span> · {p.vendorName}
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        ₹{p.totalAmount.toLocaleString('en-IN')}
                      </span>
                    </button>
                  ))}
                  {materialTrace.stockBatches.length === 0 &&
                    materialTrace.purchaseOrders.length === 0 &&
                    materialTrace.grns.length === 0 && (
                      <div className="py-4 text-center text-slate-500">
                        No authorized cross-module records matched &ldquo;{materialQuery}&rdquo;.
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Analytics Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Department-wise Expenses (Actual vs Budget) */}
            <div className="erp-intel-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 font-display">
                    Department Expenses vs Budget
                  </h3>
                  <p className="text-[11px] text-slate-500">Hover or tap bars for utilization</p>
                </div>
                <Activity className="w-4 h-4 text-blue-700 dark:text-sky-400" />
              </div>

              <div className="space-y-3 pt-1">
                {costCenters.length === 0 ? (
                  <div className="text-xs text-slate-500 py-8 text-center">No cost center records available.</div>
                ) : (
                  costCenters.map((cc) => {
                    const spendW = Math.round((cc.actualSpend / maxCcValue) * 100);
                    const budgetW = Math.round((cc.annualBudget / maxCcValue) * 100);
                    const utilPct = cc.annualBudget > 0 ? Math.round((cc.actualSpend / cc.annualBudget) * 100) : 0;
                    const active = hoveredCcId === cc.id;
                    return (
                      <div
                        key={cc.id}
                        onMouseEnter={() => setHoveredCcId(cc.id)}
                        onMouseLeave={() => setHoveredCcId(null)}
                        onClick={() => setHoveredCcId(active ? null : cc.id)}
                        className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                          active ? 'border-blue-600 bg-slate-50 dark:bg-slate-950' : 'border-transparent'
                        }`}
                      >
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{cc.code} · {cc.name}</span>
                          <span className="tabular-nums font-mono font-semibold text-blue-700 dark:text-sky-400">
                            ₹{Math.round(cc.actualSpend / 1000).toLocaleString('en-IN')}k
                          </span>
                        </div>
                        <div className="mt-1.5 space-y-1">
                          <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                            <div className="h-full bg-blue-700 dark:bg-sky-500" style={{ width: `${spendW}%` }} />
                          </div>
                          <div className="h-1 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                            <div className="h-full bg-slate-300 dark:bg-slate-600" style={{ width: `${budgetW}%` }} />
                          </div>
                        </div>
                        {active && (
                          <div className="text-[10px] text-slate-500 mt-1 tabular-nums font-mono">
                            Spend ₹{cc.actualSpend.toLocaleString('en-IN')} of ₹{cc.annualBudget.toLocaleString('en-IN')} ({utilPct}%)
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Production Yield % or Inventory Valuation SVG Chart */}
            <div className="erp-intel-card p-5 flex flex-col justify-between">
              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 font-display">
                  {yieldSeries.length > 0
                    ? 'Production Batch Yield %'
                    : isServiceIndustry
                    ? 'Active Engagement / License Value'
                    : 'Top Inventory Valuation (INR)'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {yieldSeries.length > 0
                    ? 'Actual vs theoretical recovery (Target ≥97%)'
                    : `${stockBatches.length} active ${isServiceIndustry ? 'deliverable / license pools' : 'stock lots'} in workspace`}
                </p>
              </div>

              <div className="py-4">
                {yieldSeries.length > 0 ? (
                  <svg viewBox="0 0 320 155" className="w-full h-40 overflow-visible">
                    <line x1="25" y1="20" x2="310" y2="20" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                    <line x1="25" y1="125" x2="310" y2="125" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                    <text x="0" y="24" className="fill-slate-400 text-[9px]">100%</text>
                    <text x="4" y="128" className="fill-slate-400 text-[9px]">85%</text>
                    {yieldSeries.map((pt, idx) => {
                      const barW = 30;
                      const gap = 46;
                      const x = 36 + idx * gap;
                      const norm = Math.max(0, Math.min(15, pt.pct - 85));
                      const h = (norm / 15) * 105;
                      const y = 125 - h;
                      const active = hoveredYieldId === pt.id;
                      return (
                        <g
                          key={pt.id}
                          onMouseEnter={() => setHoveredYieldId(pt.id)}
                          onMouseLeave={() => setHoveredYieldId(null)}
                          onClick={() => setHoveredYieldId(active ? null : pt.id)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={Math.max(4, h)}
                            rx={3}
                            className={active ? 'fill-emerald-600' : 'fill-blue-700'}
                          />
                          <text x={x + barW / 2} y={y - 5} textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold">
                            {pt.pct}%
                          </text>
                          <text x={x + barW / 2} y="142" textAnchor="middle" className="fill-slate-500 text-[8.5px] font-mono">
                            {pt.label.length > 10 ? pt.label.slice(0, 10) : pt.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                ) : inventoryValueSeries.length === 0 ? (
                  <div className="text-xs text-slate-500 py-10 text-center">No active inventory records in this workspace.</div>
                ) : (
                  <svg viewBox="0 0 320 155" className="w-full h-40 overflow-visible">
                    <line x1="25" y1="20" x2="310" y2="20" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                    <line x1="25" y1="125" x2="310" y2="125" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                    <text x="0" y="24" className="fill-slate-400 text-[8.5px]">₹{Math.round(maxInventoryVal / 100000)}L</text>
                    <text x="8" y="128" className="fill-slate-400 text-[8.5px]">0</text>
                    {inventoryValueSeries.map((pt, idx) => {
                      const barW = 36;
                      const gap = Math.min(72, Math.floor(260 / Math.max(1, inventoryValueSeries.length)));
                      const x = 40 + idx * gap;
                      const h = (pt.value / maxInventoryVal) * 100;
                      const y = 125 - h;
                      const active = hoveredValId === pt.id;
                      const labelText = pt.value >= 100000 ? `₹${(pt.value / 100000).toFixed(1)}L` : `₹${Math.round(pt.value / 1000)}k`;
                      return (
                        <g
                          key={pt.id}
                          onMouseEnter={() => setHoveredValId(pt.id)}
                          onMouseLeave={() => setHoveredValId(null)}
                          onClick={() => setHoveredValId(active ? null : pt.id)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={Math.max(4, h)}
                            rx={3}
                            className={active ? 'fill-emerald-600' : 'fill-blue-700'}
                          />
                          <text x={x + barW / 2} y={y - 5} textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[8.5px] font-bold">
                            {labelText}
                          </text>
                          <text x={x + barW / 2} y="142" textAnchor="middle" className="fill-slate-500 text-[8px] font-mono">
                            {pt.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>

              <div className="text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-2">
                {yieldSeries.length > 0
                  ? hoveredYieldId
                    ? (() => {
                        const match = yieldSeries.find((y) => y.id === hoveredYieldId);
                        return match ? `${match.label} (${match.product}): ${match.pct}% yield` : '';
                      })()
                    : 'Hover or tap a batch bar to inspect product yield'
                  : hoveredValId
                  ? (() => {
                      const match = inventoryValueSeries.find((v) => v.id === hoveredValId);
                      return match ? `${match.name}: ₹${match.value.toLocaleString('en-IN')} (${match.qtyLabel})` : '';
                    })()
                  : 'Hover or tap a bar to inspect item valuation'}
              </div>
            </div>

            {/* Inventory Aging */}
            <div className="erp-intel-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 font-display">
                    {isServiceIndustry ? 'Deliverable & License Validity' : 'Inventory Aging & QC Hold Profile'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isPharmaOrChem
                      ? `FEFO shelf-life distribution across ${stockBatches.length} batches`
                      : `Validity distribution across ${stockBatches.length} ${isServiceIndustry ? 'active items' : 'stock lots'}`}
                  </p>
                </div>
                <Boxes className="w-4 h-4 text-blue-700 dark:text-sky-400" />
              </div>

              <div className="space-y-3 pt-1">
                {agingBuckets.map((b) => (
                  <div key={b.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{b.label}</span>
                      <span className="tabular-nums font-mono font-semibold text-slate-900 dark:text-white">
                        {b.qty.toLocaleString('en-IN')} ({b.pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                      <div className={`h-full ${b.color}`} style={{ width: `${b.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Connected Cross-Module Workflow Blueprints */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
                  Integrated Enterprise Workflows
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click any stage to jump directly into its connected module
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {CROSS_MODULE_WORKFLOWS.map((wf) => (
                <div key={wf.id} className="space-y-2 pb-3 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{wf.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{wf.description}</div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {wf.steps.map((step, idx) => {
                      const allowed = can(step.module, 'view');
                      return (
                        <React.Fragment key={`${wf.id}-${step.label}`}>
                          <button
                            type="button"
                            disabled={!allowed}
                            onClick={() => allowed && onNavigateModule(step.module)}
                            className={`text-[11px] font-medium px-2 py-1 rounded border transition-colors whitespace-nowrap ${
                              allowed
                                ? 'border-slate-200 dark:border-slate-700 hover:border-blue-600 hover:text-blue-700 dark:hover:text-sky-400 text-slate-700 dark:text-slate-300'
                                : 'border-slate-100 dark:border-slate-800 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            {step.label}
                          </button>
                          {idx < wf.steps.length - 1 && (
                            <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Interactive End-to-End Automation Tracker */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Workflow className="w-5 h-5 text-blue-700 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
                End-to-End Automation Pipeline Tracker (O2C & P2P)
              </h3>
              <p className="text-xs text-slate-500">
                Select any live order trace below and click any stage to jump directly to that department
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {e2eTraces.map((tr) => {
            const active = selectedTrace?.id === tr.id;
            const completedStages = tr.stages.filter((s) => s.status === 'COMPLETED').length;
            return (
              <button
                key={tr.id}
                type="button"
                onClick={() => setSelectedTraceId(tr.id)}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-blue-700 dark:text-sky-400">{tr.traceCode}</span>
                  <span className="font-medium text-slate-500 tabular-nums">{tr.flowType} · {completedStages}/10</span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1 truncate">{tr.title}</div>
                <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-sm overflow-hidden mt-2.5">
                  <div className="h-full bg-emerald-600" style={{ width: `${(completedStages / 10) * 100}%` }} />
                </div>
              </button>
            );
          })}
        </div>

        {selectedTrace && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                Active Trace: {selectedTrace.traceCode} — {selectedTrace.partyName}
              </span>
              <span className="text-slate-500">{selectedTrace.productOrMaterial}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {selectedTrace.stages.map((st, idx) => {
                const allowed = can(st.module, 'view');
                return (
                  <button
                    key={st.key}
                    type="button"
                    disabled={!allowed}
                    onClick={() => allowed && onNavigateModule(st.module)}
                    className={`text-left border rounded-lg p-3 transition-transform ${
                      allowed ? 'hover:-translate-y-0.5' : 'opacity-70 cursor-not-allowed'
                    } ${stageTone(st.status)}`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="tabular-nums">
                        {idx + 1}. {st.label}
                      </span>
                      {st.status === 'COMPLETED' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : st.status === 'IN_PROGRESS' ? (
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ArrowRight className="w-3 h-3 opacity-50 shrink-0" />
                      )}
                    </div>
                    <div className="font-mono text-xs font-semibold mt-1.5 truncate">{st.docRef}</div>
                    <div className="text-[11px] opacity-90 mt-1 line-clamp-2">{st.detail}</div>
                    <div className="text-[10px] opacity-70 mt-2 font-medium">
                      {st.status.replace(/_/g, ' ')} · {st.module.toUpperCase()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Enterprise Platform Module Map & BI Report Builder */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-blue-700 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white font-display">
                Enterprise Platform Module Map &amp; BI Report Builder
              </h3>
              <p className="text-xs text-slate-500">
                Full-suite ERP functional matrix scoped to {activeOrganisation?.organisation_id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const orgId = activeOrganisation?.organisation_id || 'ORG';
              const rows: Array<Array<string | number>> = [];
              if (isGuestMode) {
                rows.push(['DEMO SANDBOX — SAMPLE DATA', activeOrganisation?.industry || orgId, 'NOT FOR OFFICIAL USE']);
              }
              rows.push(
                ['Finance & Accounting / AR Revenue', `INR ${totalRevenue.toLocaleString('en-IN')}`, isGuestMode ? 'Demo Live' : 'Live'],
                ['Fixed Assets Net Book Value', `INR ${fixedAssets.reduce((s, a) => s + a.netBookValue, 0).toLocaleString('en-IN')}`, `${fixedAssets.length} Assets`],
                ['Treasury Bank Liquidity', `INR ${bankAccounts.reduce((s, b) => s + b.bookBalance, 0).toLocaleString('en-IN')}`, `${bankAccounts.length} Accounts`],
                [hasEway ? 'Statutory Tax Entries (GST/TDS/E-Way)' : 'Statutory Tax Entries (GST/TDS)', taxEntries.length, 'Compliant'],
                ['WM Stock Batches & Valuation', `INR ${summary.totalInventoryValue.toLocaleString('en-IN')}`, `${stockBatches.length} Lots`],
                ['Transportation Shipments (TM)', transportShipments.length, 'Tracked'],
                [hasManufacturing ? 'Production Orders & BMRs' : 'Active Work / Service Orders', productionOrders.length, hasManufacturing ? `${bmrs.length} eBMRs` : 'Active'],
                ['LMS Compliance Courses', lmsCourses.length, 'Active'],
                ['Enterprise Suite Records (32 Modules)', summary.suiteRecordsCount, 'Active']
              );
              exportTableToExcel(
                'Executive MIS',
                ['Functional Domain', 'Active Records / Value', 'Module Status'],
                rows,
                `Executive_MIS_Report_${orgId}${isGuestMode ? '_DEMO' : ''}.xlsx`
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {isGuestMode ? 'Generate MIS Report (Demo Excel)' : 'Generate MIS Executive Report (Excel)'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            {
              domain: 'Finance & Statutory',
              mod: 'fi' as ModuleKey,
              summary: `GL, AP/AR, Balance Sheet & P&L, ${fixedAssets.length} Fixed Assets, ${taxEntries.length} Tax${hasEway ? '/E-Way' : ''} docs, ${bankAccounts.length} Bank Accounts`,
            },
            {
              domain: 'SCM, WM & Logistics',
              mod: 'wm' as ModuleKey,
              summary: `Procurement (PR/RFQ/PO), ${stockBatches.length} ${isPharmaOrChem ? 'FEFO Batches' : 'Active Lots'}, FIFO Valuation & Cycle Counts, ${transportShipments.length} TM Shipments`,
            },
            {
              domain: hasManufacturing ? 'Manufacturing & Quality' : 'Quality & Operations',
              mod: (hasManufacturing ? 'pp' : 'qm') as ModuleKey,
              summary: hasManufacturing
                ? `BOM & MRP, ${productionOrders.length} Production Orders, ${bmrs.length} eBMRs, Quality Management CoA/CAPA, Plant Maintenance & PLM`
                : `Quality Checklists, UAT / SLA Sign-Offs, CAPA Tracking, ${stockBatches.length} Active Deliverables`,
            },
            {
              domain: 'HCM, Payroll & Security',
              mod: 'hcm' as ModuleKey,
              summary: `Employee Master, Time Office, PF/ESI/PT/LWF Payroll, ${lmsCourses.length} LMS Courses, Exit & F&F, Gate Control`,
            },
          ].filter((card) => can(card.mod, 'view')).map((card) => (
            <button
              key={card.domain}
              type="button"
              onClick={() => onNavigateModule(card.mod)}
              className="text-left border border-slate-200 dark:border-slate-800 hover:border-blue-600 rounded-lg p-3.5 bg-slate-50/70 dark:bg-slate-950/60 transition-colors space-y-1.5"
            >
              <div className="font-semibold text-blue-700 dark:text-sky-400">{card.domain}</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{card.summary}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
