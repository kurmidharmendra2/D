import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Banknote,
  Beaker,
  Boxes,
  Building2,
  ClipboardList,
  Clock,
  Crown,
  Database,
  Eye,
  Factory,
  FlaskConical,
  FolderKanban,
  Globe,
  GraduationCap,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Sun,
  Thermometer,
  Trash2,
  Users,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ErpProvider, useErp } from './context/ErpContext';
import { I18nProvider, SUPPORTED_LANGUAGES, useI18n, type SupportedLanguage } from './context/I18nContext';
import { AuthPortal, ForcePasswordChangeScreen, PendingApprovalScreen } from './components/erp/AuthPortal';
import { useHandheldWedgeListener } from './hooks/useHandheldWedgeListener';
import { GuestRoleSwitcherBar } from './components/erp/GuestRoleSwitcherBar';
import { ErpLoadingSkeleton } from './components/ui/ErpDesignSystem';

const ExportHistoryButton = lazy(() =>
  import('./components/erp/ExportHistoryModal').then((m) => ({ default: m.ExportHistoryButton }))
);
const UniversalScanButton = lazy(() =>
  import('./components/erp/UniversalScannerModal').then((m) => ({ default: m.UniversalScanButton }))
);
const UniversalScannerModal = lazy(() =>
  import('./components/erp/UniversalScannerModal').then((m) => ({ default: m.UniversalScannerModal }))
);
const HelpingBot = lazy(() =>
  import('./components/erp/HelpingBot').then((m) => ({ default: m.HelpingBot }))
);
const CentralNotificationBell = lazy(() =>
  import('./components/erp/CentralNotificationBell').then((m) => ({ default: m.CentralNotificationBell }))
);
import {
  ENTERPRISE_SUITE_MODULES,
  SUITE_CATEGORIES,
  isSuiteModuleKey,
} from './config/enterpriseSuite.config';
import { DEMO_INDUSTRY_CATALOG } from './data/demoIndustryCatalog';
import type { DemoIndustryKey, ModuleKey } from './types/erp';

// Lazy-loaded heavy ERP views for fast initial load & optimal code splitting
const AdminRbacView = lazy(() => import('./components/erp/AdminRbacView').then((m) => ({ default: m.AdminRbacView })));
const MyRightsView = lazy(() => import('./components/erp/MyRightsView').then((m) => ({ default: m.MyRightsView })));
const SystemPurgeView = lazy(() => import('./components/erp/SystemPurgeView').then((m) => ({ default: m.SystemPurgeView })));
const SapMmView = lazy(() => import('./components/erp/SapMmView').then((m) => ({ default: m.SapMmView })));
const SapWmView = lazy(() => import('./components/erp/SapWmView').then((m) => ({ default: m.SapWmView })));
const SapPpView = lazy(() => import('./components/erp/SapPpView').then((m) => ({ default: m.SapPpView })));
const SapSdView = lazy(() => import('./components/erp/SapSdView').then((m) => ({ default: m.SapSdView })));
const SapFiCoView = lazy(() => import('./components/erp/SapFiCoView').then((m) => ({ default: m.SapFiCoView })));
const SapQmView = lazy(() => import('./components/erp/SapQmView').then((m) => ({ default: m.SapQmView })));
const VivaProeView = lazy(() => import('./components/erp/VivaProeView').then((m) => ({ default: m.VivaProeView })));
const SapPmView = lazy(() => import('./components/erp/SapPmView').then((m) => ({ default: m.SapPmView })));
const SapPlmPsView = lazy(() => import('./components/erp/SapPlmPsView').then((m) => ({ default: m.SapPlmPsView })));
const SecurityGateView = lazy(() => import('./components/erp/SecurityGateView').then((m) => ({ default: m.SecurityGateView })));
const SapHcmPayrollView = lazy(() => import('./components/erp/SapHcmPayrollView').then((m) => ({ default: m.SapHcmPayrollView })));
const ExecutiveCockpitView = lazy(() => import('./components/erp/ExecutiveCockpitView').then((m) => ({ default: m.ExecutiveCockpitView })));
const TrainingComplianceView = lazy(() => import('./components/erp/TrainingComplianceView').then((m) => ({ default: m.TrainingComplianceView })));
const IndustryOpsView = lazy(() => import('./components/erp/IndustryOpsView').then((m) => ({ default: m.IndustryOpsView })));
const ELogView = lazy(() => import('./components/erp/ELogView').then((m) => ({ default: m.ELogView })));
const EnterpriseSuiteView = lazy(() => import('./components/erp/EnterpriseSuiteView').then((m) => ({ default: m.EnterpriseSuiteView })));
const EnterpriseEmailView = lazy(() => import('./components/erp/EnterpriseEmailView').then((m) => ({ default: m.EnterpriseEmailView })));
const GlobalComplianceView = lazy(() => import('./components/erp/GlobalComplianceView').then((m) => ({ default: m.GlobalComplianceView })));
const BulkMasterHubView = lazy(() => import('./components/erp/BulkMasterHubView').then((m) => ({ default: m.BulkMasterHubView })));
const ScadaMonitoringView = lazy(() => import('./components/erp/ScadaMonitoringView').then((m) => ({ default: m.ScadaMonitoringView })));
const RootControlCentreView = lazy(() => import('./components/erp/RootControlCentreView').then((m) => ({ default: m.RootControlCentreView })));

const ModuleLoadingFallback: React.FC = () => (
  <ErpLoadingSkeleton label="Loading module" />
);

type WorkspaceRouteKey =
  | ModuleKey
  | 'eway_bills'
  | 'grn_checklist'
  | 'bulk_masters'
  | 'scada_monitor';

function canViewRoute(
  key: WorkspaceRouteKey,
  canFn: (m: ModuleKey, action: 'view' | 'add' | 'edit' | 'delete' | 'approve') => boolean
): boolean {
  if (key === 'eway_bills') return canFn('fi', 'view') || canFn('sd', 'view') || canFn('gate', 'view');
  if (key === 'grn_checklist') return canFn('wm', 'view') || canFn('mm', 'view');
  if (key === 'bulk_masters') return canFn('admin', 'view') || canFn('mm', 'view') || canFn('wm', 'view') || canFn('hcm', 'view');
  if (key === 'scada_monitor') return canFn('pm', 'view') || canFn('wm', 'view') || canFn('qm', 'view');
  return canFn(key, 'view');
}

function getRouteLabel(
  key: WorkspaceRouteKey,
  fallback: string,
  getModLabel: (m: ModuleKey, def: string) => string
): string {
  if (key === 'eway_bills' || key === 'grn_checklist' || key === 'bulk_masters' || key === 'scada_monitor') {
    return fallback;
  }
  return getModLabel(key, fallback);
}

function toBaseModuleKey(key: WorkspaceRouteKey): ModuleKey {
  if (key === 'eway_bills') return 'fi';
  if (key === 'grn_checklist') return 'wm';
  if (key === 'bulk_masters') return 'admin';
  if (key === 'scada_monitor') return 'pm';
  return key;
}

interface NavGroup {
  group: string;
  items: Array<{
    key: WorkspaceRouteKey;
    label: string;
    icon: React.FC<{ className?: string }>;
  }>;
}

const SUITE_GROUP_LABELS: Record<string, string> = {
  'Security, Identity & IT': 'MODULE 5 – Security, Identity & IT',
  'Document & Digital Workspace': 'MODULE 6 – Document & Digital Workspace',
  'Communication & Collaboration': 'MODULE 7 – Communication & Collaboration',
  'Quality, Lab & Safety': 'MODULE 8 – Quality, Laboratory & Safety',
  'Project, Ops & Supply Chain': 'MODULE 9 – Projects, Operations & Supply Chain',
  'HR, Workforce & Learning': 'MODULE 10 – HR, Workforce & Learning',
  'BI, AI & Knowledge': 'MODULE 11 – BI, AI & Knowledge',
};

const SAP_NAV_GROUPS: NavGroup[] = [
  {
    group: 'MODULE 1 – Supply Chain & Manufacturing',
    items: [
      { key: 'dashboard', label: 'Executive Cockpit', icon: LayoutDashboard },
      { key: 'e2e', label: 'E2E Pipeline (O2C/P2P)', icon: Workflow },
      { key: 'mm', label: 'Procurement & Materials Management', icon: ShoppingCart },
      { key: 'wm', label: 'Warehouse Management', icon: Boxes },
      { key: 'pp', label: 'Production Planning', icon: Factory },
      { key: 'sd', label: 'Sales & Distribution', icon: ShoppingBag },
    ],
  },
  {
    group: 'MODULE 2 – Finance & Projects',
    items: [
      { key: 'fi', label: 'Finance & Accounting (GST)', icon: Landmark },
      { key: 'co', label: 'Cost Management', icon: Activity },
      { key: 'ps', label: 'Project Management (CapEx)', icon: FolderKanban },
      { key: 'bulk_masters', label: 'Bulk Master Hub (20)', icon: Database },
    ],
  },
  {
    group: 'MODULE 3 – Quality, R&D & Plant Operations',
    items: [
      { key: 'qm', label: 'Quality Management (QA & QC Lab)', icon: FlaskConical },
      { key: 'viva_proe', label: 'VIVA-ProE | Drug Testing & Tox Lab', icon: FlaskConical },
      { key: 'elog', label: 'Electronic Logbook (eLog)', icon: ClipboardList },
      { key: 'pm', label: 'Plant Maintenance', icon: Wrench },
      { key: 'scada_monitor', label: 'SCADA Temp & RH Monitor', icon: Thermometer },
      { key: 'plm', label: 'Product Lifecycle Management', icon: Beaker },
      { key: 'industry_ops', label: 'Industry Operations', icon: Layers },
      { key: 'gate', label: 'Security & Gate Pass', icon: ShieldCheck },
    ],
  },
  {
    group: 'MODULE 4 – Workforce & Governance',
    items: [
      { key: 'hcm', label: 'Human Capital Management', icon: Users },
      { key: 'payroll', label: 'Payroll Engine', icon: Banknote },
      { key: 'training', label: 'GMP & SOP Training', icon: GraduationCap },
      { key: 'my_rights', label: 'Profile & Settings', icon: Settings },
      { key: 'admin', label: 'Admin RBAC & Audit', icon: Shield },
      { key: 'purge', label: 'System Purge Console', icon: Trash2 },
    ],
  },
  ...SUITE_CATEGORIES.map((category) => ({
    group: SUITE_GROUP_LABELS[category] || category,
    items: ENTERPRISE_SUITE_MODULES.filter((m) => m.category === category).map((m) => ({
      key: m.key as WorkspaceRouteKey,
      label: `${m.index}. ${m.shortLabel}`,
      icon: Layers,
    })),
  })),
  {
    group: 'MODULE 12 – Super-Super Admin',
    items: [
      { key: 'root_control', label: 'Master Root Control', icon: Crown },
    ],
  },
];

const ErpWorkspaceShell: React.FC = () => {
  const {
    activeUser,
    activeOrganisation,
    activeOrgId,
    knownOrganisations,
    switchOrganisation,
    isGuestMode,
    guestIndustry,
    switchGuestIndustry,
    can,
    getModuleLabel,
    pendingUsersCount,
    publishedRootUi,
    isSuperSuperAdmin,
    signOut,
    toast,
    clearToast,
    vendors,
    customers,
    purchaseRequisitions,
    purchaseOrders,
    grns,
    stockBatches,
    salesOrders,
    productionOrders,
    qcLots,
    deviations,
    capas,
    sops,
    equipment,
    employees,
    capexProjects,
    apInvoices,
    arInvoices,
    materialGatePasses,
    suiteRecords = [],
  } = useErp();
  const { language, setLanguage, t, tModule, tNavGroup } = useI18n();

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dharmendra_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dharmendra_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [favoriteModules, setFavoriteModules] = useState<WorkspaceRouteKey[]>(() => {
    try {
      const raw = localStorage.getItem('dharmendra_favorites');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed.slice(0, 8) as WorkspaceRouteKey[]) : ['dashboard', 'mm', 'wm', 'qm'];
    } catch {
      return ['dashboard', 'mm', 'wm', 'qm'];
    }
  });
  const [recentModules, setRecentModules] = useState<WorkspaceRouteKey[]>(() => {
    try {
      const raw = localStorage.getItem('dharmendra_recent_modules');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed.slice(0, 5) as WorkspaceRouteKey[]) : [];
    } catch {
      return [];
    }
  });
  const [activeModule, setActiveModule] = useState<WorkspaceRouteKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('dharmendra_recent_searches');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 6).map(String) : [];
    } catch {
      return [];
    }
  });
  const recordRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem('dharmendra_recent_searches', JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };
  const [wedgeScanCode, setWedgeScanCode] = useState<string | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  useHandheldWedgeListener({
    enabled: Boolean(activeUser && activeUser.status === 'ACTIVE' && !wedgeScanCode),
    onScan: (code) => setWedgeScanCode(code),
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('dharmendra_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('dharmendra_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('dharmendra_favorites', JSON.stringify(favoriteModules));
    } catch {
      // Ignore storage error
    }
  }, [favoriteModules]);

  useEffect(() => {
    if (!activeModule) return;
    setRecentModules((prev) => {
      const next = [activeModule, ...prev.filter((m) => m !== activeModule)].slice(0, 5);
      try {
        localStorage.setItem('dharmendra_recent_modules', JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, [activeModule]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape' && globalQuery) {
        setGlobalQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [globalQuery]);

  const toggleFavorite = (mod: WorkspaceRouteKey) => {
    setFavoriteModules((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [mod, ...prev].slice(0, 8)
    );
  };

  const navMetaMap = useMemo(() => {
    const map = new Map<WorkspaceRouteKey, { group: string; label: string; icon: React.FC<{ className?: string }> }>();
    for (const grp of SAP_NAV_GROUPS) {
      for (const item of grp.items) {
        map.set(item.key, { group: grp.group, label: item.label, icon: item.icon });
      }
    }
    return map;
  }, []);
  const activeNavMeta = navMetaMap.get(activeModule);

  // Global search results across active organisation's isolated records
  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: Array<{ id: string; module: ModuleKey; tag: string; title: string; subtitle: string }> = [];

    vendors.forEach((v) => {
      if (v.code.toLowerCase().includes(q) || v.name.toLowerCase().includes(q) || v.gstin.toLowerCase().includes(q)) {
        hits.push({ id: v.id, module: 'mm', tag: 'Vendor', title: `${v.code} — ${v.name}`, subtitle: `${v.category} · ${v.status}` });
      }
    });
    customers.forEach((c) => {
      if (c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.gstin.toLowerCase().includes(q)) {
        hits.push({ id: c.id, module: 'sd', tag: 'Customer', title: `${c.code} — ${c.name}`, subtitle: `${c.city} · ${c.status}` });
      }
    });
    purchaseRequisitions.forEach((pr) => {
      if (pr.prNumber.toLowerCase().includes(q) || pr.materialCode.toLowerCase().includes(q) || pr.materialName.toLowerCase().includes(q)) {
        hits.push({ id: pr.id, module: 'mm', tag: 'PR', title: `${pr.prNumber} — ${pr.materialName}`, subtitle: `${pr.qty} ${pr.uom} · ${pr.status}` });
      }
    });
    purchaseOrders.forEach((p) => {
      if (p.poNumber.toLowerCase().includes(q) || p.vendorName.toLowerCase().includes(q) || p.materialName.toLowerCase().includes(q) || p.materialCode.toLowerCase().includes(q)) {
        hits.push({ id: p.id, module: 'mm', tag: 'Procurement & Materials Management', title: `${p.poNumber} — ${p.materialName}`, subtitle: `${p.vendorName} · ${p.status}` });
      }
    });
    grns.forEach((g) => {
      if (g.grnNumber.toLowerCase().includes(q) || g.batchNumber.toLowerCase().includes(q) || g.materialCode.toLowerCase().includes(q) || g.materialName.toLowerCase().includes(q)) {
        hits.push({ id: g.id, module: 'wm', tag: 'GRN', title: `${g.grnNumber} — ${g.materialName}`, subtitle: `Batch ${g.batchNumber} · ${g.status}` });
      }
    });
    stockBatches.forEach((b) => {
      if (b.batchNumber.toLowerCase().includes(q) || b.materialCode.toLowerCase().includes(q) || b.materialName.toLowerCase().includes(q) || b.binLocation.toLowerCase().includes(q)) {
        hits.push({ id: b.id, module: 'wm', tag: 'Warehouse Management', title: `${b.materialCode} · Batch ${b.batchNumber}`, subtitle: `${b.materialName} · ${b.binLocation} · ${b.qcStatus}` });
      }
    });
    salesOrders.forEach((s) => {
      if (s.soNumber.toLowerCase().includes(q) || s.customerName.toLowerCase().includes(q) || s.productName.toLowerCase().includes(q)) {
        hits.push({ id: s.id, module: 'sd', tag: 'Sales & Distribution', title: `${s.soNumber} — ${s.customerName}`, subtitle: s.productName });
      }
    });
    productionOrders.forEach((pr) => {
      if (pr.orderNumber.toLowerCase().includes(q) || pr.batchNumber.toLowerCase().includes(q) || pr.productName.toLowerCase().includes(q)) {
        hits.push({ id: pr.id, module: 'pp', tag: 'Production Planning', title: `${pr.orderNumber} — ${pr.productName}`, subtitle: `Batch ${pr.batchNumber}` });
      }
    });
    qcLots.forEach((qc) => {
      if (qc.lotNumber.toLowerCase().includes(q) || qc.batchNumber.toLowerCase().includes(q) || qc.materialName.toLowerCase().includes(q)) {
        hits.push({ id: qc.id, module: 'qm', tag: 'Quality Management', title: `${qc.lotNumber} — ${qc.materialName}`, subtitle: qc.status });
      }
    });
    deviations.forEach((d) => {
      if (d.devNumber.toLowerCase().includes(q) || d.description.toLowerCase().includes(q) || d.batchOrRef.toLowerCase().includes(q)) {
        hits.push({ id: d.id, module: 'qm', tag: 'DEV', title: `${d.devNumber} — ${d.severity}`, subtitle: d.description.slice(0, 64) });
      }
    });
    capas.forEach((c) => {
      if (c.capaNumber.toLowerCase().includes(q) || c.actionPlan.toLowerCase().includes(q) || c.linkedDeviationNo.toLowerCase().includes(q)) {
        hits.push({ id: c.id, module: 'qm', tag: 'CAPA', title: `${c.capaNumber} — ${c.status}`, subtitle: c.actionPlan.slice(0, 64) });
      }
    });
    sops.forEach((s) => {
      if (s.sopNumber.toLowerCase().includes(q) || s.title.toLowerCase().includes(q) || s.department.toLowerCase().includes(q)) {
        hits.push({ id: s.id, module: 'qm', tag: 'SOP', title: `${s.sopNumber} — ${s.title}`, subtitle: `v${s.version} · ${s.status}` });
      }
    });
    equipment.forEach((eq) => {
      if (eq.equipmentCode.toLowerCase().includes(q) || eq.name.toLowerCase().includes(q)) {
        hits.push({ id: eq.id, module: 'pm', tag: 'Plant Maintenance', title: `${eq.equipmentCode} — ${eq.name}`, subtitle: eq.operationalStatus });
      }
    });
    employees.forEach((e) => {
      if (e.empCode.toLowerCase().includes(q) || e.name.toLowerCase().includes(q) || e.department.toLowerCase().includes(q)) {
        hits.push({ id: e.id, module: 'hcm', tag: 'Human Capital Management', title: `${e.empCode} — ${e.name}`, subtitle: e.department });
      }
    });
    capexProjects.forEach((c) => {
      if (c.projectCode.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) {
        hits.push({ id: c.id, module: 'ps', tag: 'Project Management', title: `${c.projectCode} — ${c.name}`, subtitle: c.status });
      }
    });
    apInvoices.forEach((ap) => {
      if (ap.billNumber.toLowerCase().includes(q) || ap.vendorName.toLowerCase().includes(q) || ap.poNumber.toLowerCase().includes(q)) {
        hits.push({ id: ap.id, module: 'fi', tag: 'AP Bill', title: `${ap.billNumber} — ${ap.vendorName}`, subtitle: `PO ${ap.poNumber} · ₹${ap.totalPayable.toLocaleString('en-IN')} · ${ap.status}` });
      }
    });
    arInvoices.forEach((ar) => {
      if (ar.invoiceNumber.toLowerCase().includes(q) || ar.customerName.toLowerCase().includes(q) || ar.soNumber.toLowerCase().includes(q)) {
        hits.push({ id: ar.id, module: 'fi', tag: 'AR Inv', title: `${ar.invoiceNumber} — ${ar.customerName}`, subtitle: `SO ${ar.soNumber} · ₹${ar.totalReceivable.toLocaleString('en-IN')}` });
      }
    });
    materialGatePasses.forEach((gp) => {
      if (gp.gatePassNo.toLowerCase().includes(q) || gp.vehicleNumber.toLowerCase().includes(q) || gp.partyName.toLowerCase().includes(q) || gp.linkedDocNo.toLowerCase().includes(q)) {
        hits.push({ id: gp.id, module: 'gate', tag: 'Gate', title: `${gp.gatePassNo} — ${gp.partyName}`, subtitle: `${gp.vehicleNumber} · Ref ${gp.linkedDocNo} · ${gp.status}` });
      }
    });
    suiteRecords.forEach((sr) => {
      if (
        !sr.isDeleted &&
        (sr.recordCode.toLowerCase().includes(q) || sr.title.toLowerCase().includes(q))
      ) {
        hits.push({
          id: sr.id,
          module: sr.moduleKey,
          tag: sr.recordCode.split('-')[0] || 'SUITE',
          title: `${sr.recordCode} — ${sr.title}`,
          subtitle: `${sr.department} · ${sr.status}`,
        });
      }
    });

    return hits.filter((h) => can(h.module, 'view')).slice(0, 16);
  }, [
    globalQuery,
    vendors,
    customers,
    purchaseRequisitions,
    purchaseOrders,
    grns,
    stockBatches,
    salesOrders,
    productionOrders,
    qcLots,
    deviations,
    capas,
    sops,
    equipment,
    employees,
    capexProjects,
    apInvoices,
    arInvoices,
    materialGatePasses,
    suiteRecords,
    can,
  ]);

  useEffect(() => {
    if (activeUser && activeUser.status === 'ACTIVE' && !canViewRoute(activeModule, can)) {
      const firstAllowed = SAP_NAV_GROUPS.flatMap((g) => g.items).find((item) => canViewRoute(item.key, can));
      if (firstAllowed) {
        setActiveModule(firstAllowed.key);
      }
    }
  }, [activeUser, activeModule, can]);

  if (!activeUser) {
    return (
      <>
        <AuthPortal darkMode={darkMode} onToggleDark={() => setDarkMode((d) => !d)} />
        <Suspense fallback={null}>
          <HelpingBot currentModule="home" />
        </Suspense>
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-md shadow-lg border border-slate-700 flex items-center justify-between gap-3 text-xs">
            <span>{toast.message}</span>
            <button type="button" onClick={clearToast} aria-label="Dismiss notification" className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </>
    );
  }

  if (
    activeUser.status === 'PENDING_APPROVAL' ||
    activeUser.status === 'PENDING_ADMIN_APPROVAL' ||
    activeUser.status === 'REJECTED'
  ) {
    return (
      <>
        <PendingApprovalScreen />
        <Suspense fallback={null}>
          <HelpingBot currentModule="pending_approval" />
        </Suspense>
      </>
    );
  }

  if (!isGuestMode && (activeUser.mustChangePassword || activeUser.passwordExpired)) {
    return (
      <>
        <ForcePasswordChangeScreen />
        <Suspense fallback={null}>
          <HelpingBot currentModule="password_setup" />
        </Suspense>
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-md shadow-lg border border-slate-700 flex items-center justify-between gap-3 text-xs">
            <span>{toast.message}</span>
            <button type="button" onClick={clearToast} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </>
    );
  }

  const renderModule = () => {
    if (!canViewRoute(activeModule, can)) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-8 text-center">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Module Access Restricted</h3>
          <p className="text-xs text-slate-500 mt-1">
            Your current role ({activeUser.roleTitle}) does not have View permission for {activeModule.toUpperCase()}. Contact your Organisation Admin.
          </p>
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <ExecutiveCockpitView initialTab="dashboard" onNavigateModule={setActiveModule} />;
      case 'e2e':
        return <ExecutiveCockpitView initialTab="e2e" onNavigateModule={setActiveModule} />;
      case 'mm':
        return <SapMmView />;
      case 'wm':
        return <SapWmView />;
      case 'grn_checklist':
        return <SapWmView initialTab="checklist" />;
      case 'pp':
        return <SapPpView />;
      case 'sd':
        return <SapSdView />;
      case 'eway_bills':
        return <SapFiCoView initialTab="eway" />;
      case 'fi':
        return <SapFiCoView initialTab="fi" />;
      case 'co':
        return <SapFiCoView initialTab="co" />;
      case 'qm':
        return <SapQmView />;
      case 'viva_proe':
        return <VivaProeView onNavigateModule={setActiveModule} />;
      case 'elog':
        return <ELogView />;
      case 'pm':
        return <SapPmView />;
      case 'scada_monitor':
        return <ScadaMonitoringView />;
      case 'plm':
        return <SapPlmPsView initialTab="plm" />;
      case 'ps':
        return <SapPlmPsView initialTab="ps" />;
      case 'bulk_masters':
        return <BulkMasterHubView />;
      case 'gate':
        return <SecurityGateView />;
      case 'hcm':
        return <SapHcmPayrollView initialTab="hcm" />;
      case 'payroll':
        return <SapHcmPayrollView initialTab="payroll" />;
      case 'training':
        return <TrainingComplianceView />;
      case 'industry_ops':
        return <IndustryOpsView />;
      case 'my_rights':
        return (
          <MyRightsView
            darkMode={darkMode}
            onToggleDark={() => setDarkMode((d) => !d)}
            onNavigateModule={setActiveModule}
          />
        );
      case 'admin':
        return <AdminRbacView />;
      case 'purge':
        return <SystemPurgeView />;
      case 'root_control':
        return <RootControlCentreView />;
      default:
        if (activeModule === 'suite_email') {
          return <EnterpriseEmailView onNavigateModule={setActiveModule} />;
        }
        if (activeModule === 'suite_komrisk') {
          return <GlobalComplianceView onNavigateModule={setActiveModule} />;
        }
        if (isSuiteModuleKey(activeModule)) {
          return <EnterpriseSuiteView moduleKey={activeModule} onNavigateModule={setActiveModule} />;
        }
        return <ExecutiveCockpitView initialTab="dashboard" onNavigateModule={setActiveModule} />;
    }
  };

  const renderSidebar = (isMobileOverlay = false) => {
    const collapsed = isMobileOverlay ? false : sidebarCollapsed;
    const pinnedVisible = favoriteModules.filter((k) => canViewRoute(k, can) && navMetaMap.has(k));
    const recentVisible = recentModules.filter(
      (k) => canViewRoute(k, can) && navMetaMap.has(k) && k !== activeModule && !pinnedVisible.includes(k)
    ).slice(0, 3);

    const sidebarBg =
      publishedRootUi?.layout.sidebarStyle === 'MIDNIGHT_BLUE'
        ? 'bg-blue-950'
        : publishedRootUi?.layout.sidebarStyle === 'CARBON'
          ? 'bg-zinc-950'
          : 'bg-slate-950';
    const showFavs = publishedRootUi?.layout.showFavorites ?? true;
    const showRec = publishedRootUi?.layout.showRecent ?? true;
    const disabledKeys = new Set(
      (publishedRootUi?.modules ?? []).filter((m) => !m.enabled || m.deleted).map((m) => m.key)
    );

    return (
      <div
        className={`flex flex-col h-full ${sidebarBg} text-slate-100 border-r border-slate-800 shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        <div className="h-14 px-3.5 flex items-center justify-between border-b border-slate-800/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-sm">
              DH
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate font-display tracking-tight">
                  {publishedRootUi?.layout.brandName || 'Dharmendra ERP'}
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  {activeOrganisation?.organisation_id ?? activeUser.organisation_id}
                </div>
              </div>
            )}
          </div>
          {isMobileOverlay ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="text-slate-400 hover:text-white p-1"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {!collapsed && showFavs && pinnedVisible.length > 0 && (
            <div>
              <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Star className="w-3 h-3 text-amber-400" />
                Favorites
              </div>
              <div className="space-y-0.5">
                {pinnedVisible.map((key) => {
                  const meta = navMetaMap.get(key)!;
                  const Icon = meta.icon;
                  const active = activeModule === key;
                  return (
                    <div key={`fav-${key}`} className="group flex items-center">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModule(key);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex-1 flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap min-w-0 ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{tModule(toBaseModuleKey(key), getRouteLabel(key, meta.label, getModuleLabel))}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(key)}
                        title="Remove from favorites"
                        className="opacity-0 group-hover:opacity-100 p-1 text-amber-400 hover:text-amber-300"
                      >
                        <Star className="w-3 h-3 fill-amber-400" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!collapsed && showRec && recentVisible.length > 0 && (
            <div>
              <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3 h-3 text-slate-400" />
                Recent
              </div>
              <div className="space-y-0.5">
                {recentVisible.map((key) => {
                  const meta = navMetaMap.get(key)!;
                  const Icon = meta.icon;
                  return (
                    <button
                      key={`rec-${key}`}
                      type="button"
                      onClick={() => {
                        setActiveModule(key);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors whitespace-nowrap"
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tModule(toBaseModuleKey(key), getRouteLabel(key, meta.label, getModuleLabel))}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {SAP_NAV_GROUPS.map((grp) => {
            const visibleItems = grp.items.filter(
              (i) =>
                canViewRoute(i.key, can) &&
                (i.key === 'root_control' ? isSuperSuperAdmin : !disabledKeys.has(i.key))
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={grp.group}>
                {!collapsed && (
                  <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {tNavGroup(grp.group)}
                  </div>
                )}
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeModule === item.key;
                    const isPinned = favoriteModules.includes(item.key);
                    const labelText = tModule(toBaseModuleKey(item.key), getRouteLabel(item.key, item.label, getModuleLabel));
                    return (
                      <div key={item.key} className="group flex items-center">
                        <button
                          type="button"
                          title={collapsed ? labelText : undefined}
                          onClick={() => {
                            setActiveModule(item.key);
                            setMobileMenuOpen(false);
                          }}
                          className={`flex-1 flex items-center ${
                            collapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                          } py-2 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap min-w-0 ${
                            active
                              ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white font-semibold shadow-sm shadow-blue-950/40'
                              : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            <Icon className="w-4 h-4 shrink-0" />
                            {!collapsed && <span className="truncate">{labelText}</span>}
                          </span>
                          {!collapsed && item.key === 'admin' && pendingUsersCount > 0 && (
                            <span
                              className={`text-[10px] font-mono font-bold tabular-nums ${
                                active ? 'text-white' : 'text-amber-400'
                              }`}
                            >
                              +{pendingUsersCount}
                            </span>
                          )}
                        </button>
                        {!collapsed && (
                          <button
                            type="button"
                            onClick={() => toggleFavorite(item.key)}
                            title={isPinned ? 'Unpin favorite' : 'Pin to favorites'}
                            className={`p-1 transition-opacity ${
                              isPinned
                                ? 'opacity-80 text-amber-400 hover:opacity-100'
                                : 'opacity-0 group-hover:opacity-60 text-slate-500 hover:text-amber-400'
                            }`}
                          >
                            <Star className={`w-3 h-3 ${isPinned ? 'fill-amber-400' : ''}`} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/90 text-xs">
          {!collapsed && (
            <>
              <div className="font-semibold text-white truncate">{activeUser.name}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {activeUser.roleTitle} · {activeUser.department}
              </div>
            </>
          )}
          <div className={`${collapsed ? 'flex flex-col gap-1.5' : 'mt-2.5 grid grid-cols-2 gap-1.5'}`}>
            <button
              type="button"
              title="Settings"
              onClick={() => {
                setActiveModule('my_rights');
                setMobileMenuOpen(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                activeModule === 'my_rights'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'border-slate-700 hover:bg-slate-800 text-slate-200'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              {!collapsed && t('header.settings', 'Settings')}
            </button>
            <button
              type="button"
              title="Sign Out"
              onClick={signOut}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border border-slate-700 rounded-lg hover:bg-slate-800 text-slate-200 whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {!collapsed && t('header.signOut', 'Sign Out')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const rootFontScaleClass =
    publishedRootUi?.layout.fontScale === 'SM'
      ? 'text-[13px]'
      : publishedRootUi?.layout.fontScale === 'LG'
        ? 'text-[15px]'
        : '';

  return (
    <div className={`min-h-screen flex bg-[#f4f7fb] dark:bg-[#060d1a] text-slate-900 dark:text-slate-100 ${rootFontScaleClass}`}>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex">{renderSidebar(false)}</aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 flex">{renderSidebar(true)}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Enterprise Shell Top Bar */}
        <header className="h-14 sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs min-w-0">
              <Building2 className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0" />
              {activeUser.isSuperDeveloper && knownOrganisations.length > 0 ? (
                <select
                  aria-label="Switch Organisation Tenant"
                  value={activeOrgId}
                  onChange={(e) => void switchOrganisation(e.target.value)}
                  className="font-mono font-bold text-blue-700 dark:text-sky-400 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1 text-xs"
                >
                  {knownOrganisations.map((org) => (
                    <option key={org.organisation_id} value={org.organisation_id}>
                      {org.organisation_id} — {org.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                  {activeOrganisation?.name ?? 'Enterprise Workspace'}
                </span>
              )}
              <span className="text-slate-300 dark:text-slate-700 hidden xl:inline">/</span>
              <span className="text-slate-500 dark:text-slate-400 hidden xl:inline truncate max-w-[140px]">
                {activeNavMeta ? tNavGroup(activeNavMeta.group) : 'Workspace'}
              </span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-blue-700 dark:text-sky-400 truncate max-w-[180px]">
                {activeNavMeta
                  ? tModule(toBaseModuleKey(activeModule), getRouteLabel(activeModule, activeNavMeta.label, getModuleLabel))
                  : activeModule.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Centralized Global Search (Ctrl+K) */}
          <div className="relative flex-1 min-w-36 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder={t('header.search', 'Search Material, Batch, Vendor, PO, Invoice, Gate Pass, SOP... (Ctrl+K)')}
              className="w-full pl-8 pr-8 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 transition-colors"
            />
            {globalQuery && (
              <button
                type="button"
                onClick={() => setGlobalQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {searchFocused && globalQuery.trim().length < 2 && recentSearches.length > 0 && (
              <div className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-96 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-40 p-3 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Recent Searches</div>
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setGlobalQuery(term);
                      }}
                      className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-xs font-mono text-slate-700 dark:text-slate-200"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchResults.length > 0 && (
              <div className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-96 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-40 divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {searchResults.map((hit) => (
                  <button
                    key={`${hit.module}-${hit.tag}-${hit.id}`}
                    type="button"
                    onClick={() => {
                      recordRecentSearch(globalQuery);
                      setActiveModule(hit.module);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{hit.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{hit.subtitle}</div>
                    </div>
                    <span className="font-mono text-[10px] font-semibold text-blue-700 dark:text-sky-400 shrink-0">
                      {hit.tag}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200"
              title="Display Language"
            >
              <Globe className="w-3.5 h-3.5 text-blue-700 dark:text-sky-400 shrink-0" />
              <select
                aria-label="Select Display Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer pr-1"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {lang.nativeLabel}
                  </option>
                ))}
              </select>
            </label>
            <Suspense fallback={null}>
              <CentralNotificationBell onNavigateModule={setActiveModule} />
              <UniversalScanButton compact onNavigateModule={setActiveModule} />
              <ExportHistoryButton activeModule={toBaseModuleKey(activeModule)} compact />
            </Suspense>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Interactive Guest Sandbox Banner */}
        {isGuestMode && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-medium min-w-0">
              <Eye className="w-4 h-4 shrink-0" />
              <span className="truncate">
                <strong>Interactive Guest Sandbox ({activeOrgId}):</strong> Isolated demo environment · All printed PDFs carry a DEMO watermark.
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap shrink-0">
                <span>Demo Industry:</span>
                <select
                  aria-label="Demo Industry Switcher"
                  value={guestIndustry}
                  onChange={(e) => {
                    void switchGuestIndustry(e.target.value as DemoIndustryKey);
                  }}
                  className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0A6ED1] cursor-pointer"
                >
                  {DEMO_INDUSTRY_CATALOG.map((preset) => (
                    <option key={preset.key} value={preset.key}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={signOut}
                className="text-xs font-bold text-[#0A6ED1] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                Sign In as Admin / Staff →
              </button>
            </div>
          </div>
        )}

        {/* Workspace Content */}
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            <ErrorBoundary resetKey={`${activeOrgId}-${activeModule}`} inline>
              <Suspense fallback={<ModuleLoadingFallback />}>
                <div key={`${activeOrgId}-${activeModule}`}>{renderModule()}</div>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
        {publishedRootUi?.layout.showFooter && publishedRootUi.layout.footerText && (
          <footer className="px-4 lg:px-6 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="truncate">{publishedRootUi.layout.footerText}</span>
            <span className="font-mono text-[10px] text-slate-400">
              {publishedRootUi.globalSettings.financialYear} · Config v{publishedRootUi.version}
            </span>
          </footer>
        )}
      </div>

      <GuestRoleSwitcherBar />
      <Suspense fallback={null}>
        <HelpingBot currentModule={activeModule} />
        {Boolean(wedgeScanCode) && (
          <UniversalScannerModal
            open={Boolean(wedgeScanCode)}
            onClose={() => setWedgeScanCode(null)}
            initialCode={wedgeScanCode ?? undefined}
            initialDeviceType="HANDHELD_SCANNER"
            onNavigateModule={setActiveModule}
          />
        )}
      </Suspense>

      {/* Toast Bar */}
      {toast && (
        <div
          key={`${toast.tone}-${toast.message}`}
          className={`fixed bottom-4 right-4 z-50 max-w-md px-4 py-3 rounded-md shadow-lg border flex items-center justify-between gap-3 text-xs font-medium ${
            toast.tone === 'error'
              ? 'bg-rose-950 text-rose-100 border-rose-800'
              : toast.tone === 'success'
              ? 'bg-emerald-950 text-emerald-100 border-emerald-800'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          <span>{toast.message}</span>
          <button type="button" onClick={clearToast} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <ErpProvider>
          <ErpWorkspaceShell />
        </ErpProvider>
      </I18nProvider>
      <Analytics />
    </ErrorBoundary>
  );
}

export default App;
