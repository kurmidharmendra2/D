import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Database,
  Eye,
  Factory,
  FileText,
  FlaskConical,
  Globe,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  Menu,
  Moon,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import {
  CONNECTED_WORKFLOW_FLOWS,
  HERO_CAPABILITY_HIGHLIGHTS,
  INDUSTRY_SOLUTIONS,
  MODULE_ECOSYSTEM_GROUPS,
  PLATFORM_CAPABILITIES,
  PUBLIC_NAV_LINKS,
  REGULATORY_REFERENCE_FRAMEWORKS,
  RESOURCE_ENTRIES,
  SECURITY_CONTROLS,
  WHY_ADVANTAGES,
  type IndustrySolutionCard,
  type ResourceDocEntry,
} from '../../data/publicHomepage.config';
import { DEMO_INDUSTRY_CATALOG } from '../../data/demoIndustryPresets';
import type { DemoIndustryKey } from '../../types/erp';

/* ============================================================================
 * Dharmendra App — Public Enterprise Platform Homepage (Before Login)
 * Central positioning: One Enterprise. One Connected Platform. Complete Control.
 * Separate from the post-login Enterprise Command Centre.
 * ============================================================================ */

export interface KnownOrgSummary {
  organisation_id: string;
  name: string;
  industry: string;
  city: string;
}

interface IntegrationShowcaseItem {
  id: string;
  name: string;
  category: string;
  metric: string;
  subMetric: string;
  note: string;
}

const INTEGRATION_SHOWCASE: IntegrationShowcaseItem[] = [
  {
    id: 'db',
    name: 'PostgreSQL / Supabase',
    category: 'Database',
    metric: '99.98%',
    subMetric: '1.4M Rows',
    note: 'Multi-tenant transactional store with automated daily snapshots.',
  },
  {
    id: 'email',
    name: 'Enterprise Email / SMTP',
    category: 'Messaging',
    metric: '4,820',
    subMetric: '99.2% Delivery',
    note: 'Outbound notifications, approvals, and workflow alerts per month.',
  },
  {
    id: 'gst',
    name: 'GST & E-Invoicing API',
    category: 'Tax & Filing',
    metric: '1,245',
    subMetric: '180 ms Avg',
    note: 'Automated IRN generation, e-Way bills, and tax ledger reconciliation.',
  },
  {
    id: 'sso',
    name: 'Identity & MFA Gateway',
    category: 'Security',
    metric: '312',
    subMetric: '100% MFA',
    note: 'Role-based access with session revocation and audit trail hashing.',
  },
  {
    id: 'bi',
    name: 'Analytics & BI Export',
    category: 'Reporting',
    metric: '68',
    subMetric: '15 min Sync',
    note: 'Scheduled KPI pipelines and executive reporting packs.',
  },
];

const ANALYTICS_PREVIEW_METRICS = [
  { label: 'Procurement', value: '128 POs', sub: '+12% MoM' },
  { label: 'Inventory', value: '98.2%', sub: 'Stock Accuracy' },
  { label: 'Production', value: '342 Lots', sub: '94.6% Yield' },
  { label: 'Quality / QC', value: '97.4%', sub: 'Pass Rate' },
  { label: 'Approvals', value: '7 Open', sub: 'Avg 2.1 hrs' },
  { label: 'Training', value: '96.0%', sub: 'Compliance' },
  { label: 'Financials', value: '₹4.8 Cr', sub: 'MTD Turnover' },
  { label: 'Fulfilment', value: '95.8%', sub: 'On-Time Dispatch' },
  { label: 'Compliance', value: '100%', sub: 'Audit Ready' },
];

export interface PublicHomepageProps {
  darkMode: boolean;
  onToggleDark: () => void;
  isBusy: boolean;
  knownOrganisations: KnownOrgSummary[];
  onOpenLogin: (prefillOrgId?: string) => void;
  onOpenActivate: () => void;
  onOpenSuperAdmin: () => void;
  onLaunchGuestDemo: (accessCode: string, industryKey?: DemoIndustryKey) => Promise<{ ok: boolean; error?: string }>;
}

const CAPABILITY_ICONS = [Layers, Factory, Landmark, FlaskConical, BookOpen, Users, ShieldCheck, BarChart3];

export const PublicHomepage: React.FC<PublicHomepageProps> = ({
  darkMode,
  onToggleDark,
  isBusy,
  knownOrganisations,
  onOpenLogin,
  onOpenActivate,
  onOpenSuperAdmin,
  onLaunchGuestDemo,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string>(MODULE_ECOSYSTEM_GROUPS[0].id);
  const [activeIndustryCat, setActiveIndustryCat] = useState<string>('All');
  const [selectedIndustry, setSelectedIndustry] = useState<IndustrySolutionCard | null>(null);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string>(CONNECTED_WORKFLOW_FLOWS[0].id);
  const [activeResource, setActiveResource] = useState<ResourceDocEntry | null>(null);
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [demoTab, setDemoTab] = useState<'apply' | 'code'>('apply');
  const [demoForm, setDemoForm] = useState<{
    name: string;
    org: string;
    role: string;
    email: string;
    industryKey: DemoIndustryKey;
    notes: string;
  }>({
    name: '',
    org: '',
    role: '',
    email: '',
    industryKey: 'PHARMA',
    notes: '',
  });
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [demoError, setDemoError] = useState('');
  const [demoSubmitted, setDemoSubmitted] = useState(false);
  const [demoRequestRef, setDemoRequestRef] = useState('');
  const [demoResultMessage, setDemoResultMessage] = useState('');
  const [demoAccessCode, setDemoAccessCode] = useState('');
  const [demoCodeIndustry, setDemoCodeIndustry] = useState<DemoIndustryKey>('PHARMA');
  const [demoCodeError, setDemoCodeError] = useState('');

  const openGuestDemoModal = (tab: 'apply' | 'code' = 'apply', presetIndustryName?: string) => {
    setDemoTab(tab);
    setDemoSubmitted(false);
    setDemoError('');
    setDemoCodeError('');
    if (presetIndustryName) {
      const lower = presetIndustryName.toLowerCase();
      const matched = DEMO_INDUSTRY_CATALOG.find(
        (p) => lower.includes(p.key.toLowerCase()) || p.label.toLowerCase().includes(lower)
      );
      if (matched) {
        setDemoForm((f) => ({ ...f, industryKey: matched.key }));
        setDemoCodeIndustry(matched.key);
      }
    }
    setShowDemoModal(true);
  };

  const handleSubmitGuestDemoRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setDemoError('');
    setDemoSubmitting(true);
    try {
      const resp = await fetch('/api/auth/guest-demo/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: demoForm.name.trim(),
          organisation: demoForm.org.trim(),
          roleTitle: demoForm.role.trim(),
          email: demoForm.email.trim(),
          industryKey: demoForm.industryKey,
          purpose: demoForm.notes.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        setDemoError(typeof data?.error === 'string' ? data.error : 'Could not submit your Guest Demo application.');
        return;
      }
      setDemoRequestRef(String(data.requestId || ''));
      setDemoResultMessage(
        String(
          data.message ||
            'Your Guest Demo application has been submitted. Access is enabled only after Super-Super Admin approval.'
        )
      );
      setDemoSubmitted(true);
    } catch {
      setDemoError('Unable to reach server. Please try again in a moment.');
    } finally {
      setDemoSubmitting(false);
    }
  };

  const handleRedeemGuestDemoCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setDemoCodeError('');
    const result = await onLaunchGuestDemo(demoAccessCode, demoCodeIndustry);
    if (!result.ok) {
      setDemoCodeError(result.error || 'Access denied. Valid Super-Super Admin approval code required.');
      return;
    }
    setShowDemoModal(false);
    setDemoAccessCode('');
  };

  const activeGroup = useMemo(
    () => MODULE_ECOSYSTEM_GROUPS.find((g) => g.id === activeGroupId) ?? MODULE_ECOSYSTEM_GROUPS[0],
    [activeGroupId]
  );

  const activeWorkflow = useMemo(
    () => CONNECTED_WORKFLOW_FLOWS.find((w) => w.id === activeWorkflowId) ?? CONNECTED_WORKFLOW_FLOWS[0],
    [activeWorkflowId]
  );

  const industryCategories = ['All', 'Life Sciences & Process', 'Manufacturing & Engineering', 'Commerce & Logistics', 'Services & Regulated'];

  const filteredIndustries = useMemo(
    () =>
      activeIndustryCat === 'All'
        ? INDUSTRY_SOLUTIONS
        : INDUSTRY_SOLUTIONS.filter((i) => i.category === activeIndustryCat),
    [activeIndustryCat]
  );

  const scrollToSection = (href: string) => {
    setMobileMenuOpen(false);
    const id = href.replace(/^#/, '');
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div id="home" className="min-h-screen bg-[#f4f7fb] dark:bg-[#051126] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* A. Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#07152e]/95 backdrop-blur-md border-b border-slate-200/90 dark:border-sky-900/50 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('#home');
            }}
            className="flex items-center gap-2.5 shrink-0"
          >
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 text-white flex items-center justify-center shadow-sm">
              <Layers className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold font-display tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                Dharmendra App
              </div>
              <div className="text-[10px] font-medium text-blue-700 dark:text-sky-400 whitespace-nowrap">
                Enterprise Operating Platform
              </div>
            </div>
          </a>

          <nav aria-label="Primary navigation" className="hidden xl:flex items-center gap-5 text-xs font-medium text-slate-600 dark:text-slate-300">
            {PUBLIC_NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(link.href);
                }}
                className="hover:text-blue-700 dark:hover:text-sky-300 whitespace-nowrap shrink-0 transition-colors"
              >
                {link.label}
              </a>
            ))}
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('#contact');
              }}
              className="hover:text-blue-700 dark:hover:text-sky-300 whitespace-nowrap shrink-0 transition-colors"
            >
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-sky-800/70 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="hidden sm:inline-flex erp-btn-secondary"
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => openGuestDemoModal('apply')}
              className="hidden sm:inline-flex erp-btn-primary"
            >
              Request Demo
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="xl:hidden w-9 h-9 rounded-lg border border-slate-200 dark:border-sky-800/70 flex items-center justify-center text-slate-700 dark:text-slate-200"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#07152e] px-4 py-4 space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs font-medium">
              {PUBLIC_NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection(link.href);
                  }}
                  className="px-3 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-sky-950/50"
                >
                  {link.label}
                </a>
              ))}
              <a
                href="#contact"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('#contact');
                }}
                className="px-3 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-sky-950/50"
              >
                Contact
              </a>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenLogin();
                }}
                className="flex-1 erp-btn-secondary"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openGuestDemoModal('apply');
                }}
                className="flex-1 erp-btn-primary"
              >
                Request Demo
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* B. Hero Section */}
        <section className="relative overflow-hidden erp-hero-gradient text-white">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(56,189,248,0.2),transparent_46%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.12),transparent_42%)] pointer-events-none" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-semibold tracking-wide text-sky-200">
                Dharmendra App — One Platform. Every Industry. Complete Enterprise Intelligence.
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold font-display tracking-tight leading-[1.12] text-balance text-white">
                One Intelligent Platform to Run Your Entire Enterprise.
              </h1>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-2xl">
                Connect people, processes, operations, data and decisions through one secure, intelligent and integrated enterprise platform.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('#platform')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg bg-white text-blue-950 hover:bg-blue-50 shadow-sm whitespace-nowrap shrink-0 transition-colors"
                >
                  Explore the Platform
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openGuestDemoModal('apply')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-sky-500/25 hover:bg-sky-500/35 text-white border border-sky-300/40 whitespace-nowrap shrink-0 transition-colors"
                >
                  Request a Demo
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogin()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/25 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Login to Workspace
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-4 border-t border-white/15">
                {HERO_CAPABILITY_HIGHLIGHTS.map((item) => (
                  <div key={item.title} className="space-y-0.5">
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{item.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug pl-5">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Abstract Enterprise Platform Architecture Preview (Clearly Labeled Illustrative) */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-sky-300/25 bg-[#081934]/85 backdrop-blur-sm p-5 shadow-2xl space-y-4">
                <div className="border-b border-white/10 pb-3">
                  <div className="text-xs font-bold font-display text-white">Enterprise Control Plane</div>
                  <div className="text-[10px] text-sky-200/80">Connected Operations Overview</div>
                </div>

                {/* Illustrative SVG Semicircle Gauge + Sample KPI Figures */}
                <div className="grid grid-cols-12 gap-3 items-center">
                  <div className="col-span-5 flex flex-col items-center">
                    <svg viewBox="0 0 140 82" className="w-full max-w-[140px]" role="img" aria-label="Illustrative operations health score of 94 percent">
                      <defs>
                        <linearGradient id="heroGaugeGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#0284c7" />
                          <stop offset="55%" stopColor="#38bdf8" />
                          <stop offset="100%" stopColor="#10b981" />
                        </linearGradient>
                      </defs>
                      <path d="M 16 70 A 54 54 0 0 1 124 70" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="12" strokeLinecap="round" />
                      <path d="M 16 70 A 54 54 0 0 1 121 52" fill="none" stroke="url(#heroGaugeGrad)" strokeWidth="12" strokeLinecap="round" />
                      <text x="70" y="64" textAnchor="middle" className="fill-white font-mono font-bold text-[22px]">
                        94%
                      </text>
                    </svg>
                    <span className="text-[10px] text-sky-200/80 text-center">Illustrative KPI Snapshot</span>
                  </div>
                  <div className="col-span-7 grid grid-cols-2 gap-2 text-[11px]">
                    {[
                      { label: 'POs Approved', value: '128' },
                      { label: 'QC Pass Rate', value: '97.4%' },
                      { label: 'Active Lots', value: '342' },
                      { label: 'Open Approvals', value: '7' },
                    ].map((tile) => (
                      <div key={tile.label} className="rounded-lg bg-white/5 border border-white/10 p-2.5">
                        <div className="text-[10px] text-sky-200/70">{tile.label}</div>
                        <div className="font-mono font-bold text-white mt-0.5 text-sm tabular-data">{tile.value}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-medium">
                  <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/25 px-2.5 py-2 text-emerald-200 text-center">
                    Tenant Isolation
                  </div>
                  <div className="rounded-lg bg-sky-500/15 border border-sky-400/25 px-2.5 py-2 text-sky-200 text-center">
                    Maker-Checker
                  </div>
                  <div className="rounded-lg bg-blue-500/15 border border-blue-400/25 px-2.5 py-2 text-blue-200 text-center">
                    Audit Hash Chain
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-16">
          {/* C. Platform Overview */}
          <section id="platform" className="scroll-mt-20 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Platform Overview</div>
              <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
                Eight Interconnected Enterprise Capabilities
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Every transaction moves forward automatically across departments—from procurement and lab release to finance ledgers, training compliance, and executive analytics.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {PLATFORM_CAPABILITIES.map((cap, idx) => {
                const Icon = CAPABILITY_ICONS[idx % CAPABILITY_ICONS.length];
                return (
                  <div key={cap.id} className="erp-intel-card p-5 flex flex-col justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700 dark:text-sky-400">
                          {cap.number}
                        </span>
                        <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-sky-500/15 text-blue-700 dark:text-sky-300 flex items-center justify-center">
                          <Icon className="w-4 h-4" />
                        </div>
                      </div>
                      <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white leading-snug">
                        {cap.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {cap.summary}
                      </p>
                    </div>
                    <div className="pt-2.5 border-t border-slate-200/80 dark:border-sky-400/15 text-[11px] font-medium text-blue-700 dark:text-sky-300">
                      {cap.connectedTo}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* D. Complete Module Ecosystem */}
          <section id="modules" className="scroll-mt-20 space-y-6">
            <div className="max-w-2xl space-y-1.5">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Complete Module Ecosystem</div>
              <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
                Unified Enterprise Modules Across Every Function
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Explore core ERP workspaces, quality management, governance, finance, supply chain, and workforce capabilities built on one connected platform.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {MODULE_ECOSYSTEM_GROUPS.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => setActiveGroupId(group.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    activeGroup.id === group.id
                      ? 'bg-blue-700 text-white border-blue-700 dark:bg-sky-600 dark:border-sky-500'
                      : 'bg-white dark:bg-[#0b1c36] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-sky-900/60 hover:border-blue-400'
                  }`}
                >
                  {group.title}
                </button>
              ))}
            </div>

            <div className="erp-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 dark:border-sky-900/50 pb-3">
                <div>
                  <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
                    {activeGroup.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{activeGroup.subtitle}</p>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {activeGroup.modules.length} modules
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {activeGroup.modules.map((mod) => (
                  <button
                    key={mod.name}
                    type="button"
                    onClick={() => onOpenLogin()}
                    className="text-left rounded-xl border border-slate-200 dark:border-sky-900/50 bg-slate-50/70 dark:bg-[#081830] hover:border-blue-500 p-4 space-y-2 transition-colors group"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug group-hover:text-blue-700 dark:group-hover:text-sky-300">
                      {mod.name}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {mod.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* E. Industry Solutions */}
          <section id="industries" className="scroll-mt-20 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Industry Solutions</div>
                <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
                  Tailored Presets Across Global Industries
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Select any sector to view relevant business processes and recommended modules tailored to your industry.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {industryCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveIndustryCat(cat)}
                    className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      activeIndustryCat === cat
                        ? 'bg-blue-700 text-white border-blue-700 dark:bg-sky-600'
                        : 'bg-white dark:bg-[#0b1c36] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-sky-900/60 hover:border-blue-400'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {filteredIndustries.map((ind) => (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => setSelectedIndustry(ind)}
                  className="erp-card-interactive p-4 text-left flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold text-blue-700 dark:text-sky-400">
                      {ind.category}
                    </div>
                    <h3 className="text-xs font-bold font-display text-slate-900 dark:text-white leading-snug">
                      {ind.name}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                      {ind.summary}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-sky-900/50 text-[11px] font-semibold text-blue-700 dark:text-sky-300">
                    <span>View Solution</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* F. Connected Enterprise Workflows */}
          <section id="workflows" className="scroll-mt-20 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Connected Enterprise Workflows</div>
              <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
                How Information Flows Across Your Organisation
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Actual transaction data, approvals, and status updates are maintained by the server backend and synchronized across departments.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {CONNECTED_WORKFLOW_FLOWS.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => setActiveWorkflowId(wf.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    activeWorkflow.id === wf.id
                      ? 'bg-blue-700 text-white border-blue-700 dark:bg-sky-600'
                      : 'bg-white dark:bg-[#0b1c36] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-sky-900/60 hover:border-blue-400'
                  }`}
                >
                  {wf.title}
                </button>
              ))}
            </div>

            <div className="erp-intel-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                    <Workflow className="w-4 h-4 text-blue-700 dark:text-sky-400" />
                    {activeWorkflow.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeWorkflow.subtitle}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeWorkflow.steps.map((step, idx) => (
                  <React.Fragment key={`${activeWorkflow.id}-${step.label}`}>
                    <div className="rounded-lg border border-blue-200 dark:border-sky-500/35 bg-white dark:bg-[#081830] px-3 py-2 flex flex-col min-w-[110px]">
                      <span className="text-[10px] font-mono font-bold text-blue-700 dark:text-sky-400">
                        {String(idx + 1).padStart(2, '0')} · {step.module}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                        {step.label}
                      </span>
                    </div>
                    {idx < activeWorkflow.steps.length - 1 && (
                      <ArrowRight className="w-3.5 h-3.5 text-blue-500 dark:text-sky-400 shrink-0" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </section>

          {/* G. Integration Ecosystem */}
          <section id="integrations" className="scroll-mt-20 space-y-6">
            <div className="max-w-2xl space-y-1.5">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Integration Ecosystem</div>
              <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
                Connected Infrastructure &amp; API Throughput
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Enterprise connectors unifying databases, messaging, tax filing, identity security, and reporting pipelines.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {INTEGRATION_SHOWCASE.map((item) => (
                <div key={item.id} className="erp-card p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      <span>{item.category}</span>
                      <Database className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                    </div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {item.note}
                    </p>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 dark:border-sky-900/50 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-mono font-bold text-blue-700 dark:text-sky-300 tabular-data">
                      {item.metric}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {item.subMetric}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* H. Security, Governance & Compliance */}
          <section id="security" className="scroll-mt-20 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Security, Governance &amp; Compliance</div>
              <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
                Built for Strict Isolation, Auditability &amp; Control
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Architectural controls designed to support regulated and multi-tenant enterprise operations.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {SECURITY_CONTROLS.map((ctrl) => (
                <div key={ctrl.title} className="erp-card p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-blue-700 dark:text-sky-400">
                    <Shield className="w-4 h-4 shrink-0" />
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">{ctrl.title}</h3>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">{ctrl.detail}</p>
                </div>
              ))}
            </div>
            <div className="erp-card p-5 space-y-3 bg-blue-50/50 dark:bg-[#091c3a]">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Applicability-Dependent Regulatory &amp; Standards References
              </div>
              <div className="flex flex-wrap gap-2">
                {REGULATORY_REFERENCE_FRAMEWORKS.map((fw) => (
                  <span
                    key={fw}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-blue-200 dark:border-sky-700/60 bg-white dark:bg-[#07152e] text-slate-700 dark:text-sky-200"
                  >
                    {fw}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Note: Standards listed above are mapped as applicability-dependent control references inside the Global Compliance workspace. Dharmendra App does not claim formal certification, regulatory validation, or legal compliance without documented evidence and independent third-party assessment.
              </p>
            </div>
          </section>

          {/* I. Why Dharmendra App? + J. Analytics & Intelligence Preview */}
          <section id="about" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 erp-card p-6 space-y-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Why Dharmendra App?</div>
                <h2 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white">
                  One Enterprise. One Connected Platform. Complete Control.
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {WHY_ADVANTAGES.map((adv) => (
                  <div key={adv.title} className="flex items-start gap-2.5 text-xs">
                    <Sparkles className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{adv.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{adv.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 erp-intel-card p-6 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white">
                  Analytics &amp; Intelligence Preview
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Connected enterprise KPI snapshot across core operations
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
                {ANALYTICS_PREVIEW_METRICS.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-slate-200 dark:border-sky-900/60 bg-white dark:bg-[#081830] p-2.5"
                  >
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{item.label}</div>
                    <div className="text-sm font-mono font-bold text-blue-700 dark:text-sky-300 mt-0.5 tabular-data">
                      {item.value}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.sub}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* K. Customer Onboarding & Registered Organisations */}
          <section id="login-section" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 erp-card p-6 space-y-4 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Customer Onboarding</div>
                <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                  Choose How You Want to Get Started
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs flex-1">
                <button
                  type="button"
                  onClick={() => onOpenLogin()}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:border-blue-500 bg-slate-50/70 dark:bg-[#081830] space-y-1"
                >
                  <Building2 className="w-4 h-4 text-blue-700 dark:text-sky-400" />
                  <div className="font-bold text-slate-900 dark:text-white">Existing Organisation Login</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Sign in with Organisation ID, Email/Mobile, and password.</p>
                </button>
                <button
                  type="button"
                  onClick={() => openGuestDemoModal('apply')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:border-blue-500 bg-slate-50/70 dark:bg-[#081830] space-y-1"
                >
                  <Globe className="w-4 h-4 text-blue-700 dark:text-sky-400" />
                  <div className="font-bold text-slate-900 dark:text-white">New Organisation Onboarding</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Provisioned via secure multi-tenant admin workflow.</p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActivate()}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:border-blue-500 bg-slate-50/70 dark:bg-[#081830] space-y-1"
                >
                  <GraduationCap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <div className="font-bold text-slate-900 dark:text-white">Activate Staff Account</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Redeem a single-use token issued by your Organisation Admin.</p>
                </button>
                <button
                  type="button"
                  onClick={() => openGuestDemoModal('apply')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:border-blue-500 bg-slate-50/70 dark:bg-[#081830] space-y-1"
                >
                  <Eye className="w-4 h-4 text-blue-700 dark:text-sky-400" />
                  <div className="font-bold text-slate-900 dark:text-white">Apply for Guest Demo</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Submit a request. Access opens only after Super-Super Admin approval.</p>
                </button>
              </div>
            </div>

            {/* Active Registered Organisations Directory */}
            <div className="lg:col-span-5 erp-card p-6 space-y-3 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Registered Organisations ({knownOrganisations.length})
                </h3>
                <span className="text-[11px] font-medium text-blue-700 dark:text-sky-400">
                  Click to pre-fill sign-in
                </span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-sky-900/50 text-xs max-h-60 overflow-y-auto flex-1">
                {knownOrganisations.map((org) => (
                  <button
                    key={org.organisation_id}
                    type="button"
                    onClick={() => onOpenLogin(org.organisation_id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/60 dark:hover:bg-sky-950/40 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{org.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{org.industry} · {org.city}</div>
                    </div>
                    <span className="font-mono text-blue-700 dark:text-sky-400 font-bold shrink-0">
                      {org.organisation_id}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* L. Resources & Contact */}
          <section id="resources" className="scroll-mt-20 space-y-6">
            <div id="contact" className="scroll-mt-20 max-w-3xl space-y-1.5">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Resources &amp; Support</div>
              <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
                Documentation, Policies &amp; Assistance
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {RESOURCE_ENTRIES.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => setActiveResource(res)}
                  className="erp-card-interactive p-4 text-left space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-blue-700 dark:text-sky-400">
                    <span>{res.category}</span>
                    {res.category === 'Support' ? <HelpCircle className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{res.title}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">{res.summary}</p>
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#07152e]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-4 gap-6 text-xs">
          <div className="space-y-2 md:col-span-2">
            <div className="flex items-center gap-2 font-bold font-display text-slate-900 dark:text-white">
              <Layers className="w-4 h-4 text-blue-700 dark:text-sky-400" />
              Dharmendra App
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md leading-relaxed">
              One Enterprise. One Connected Platform. Complete Control. Multi-tenant enterprise operations, quality management, governance, and intelligence.
            </p>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-slate-900 dark:text-white">Platform</div>
            <div className="flex flex-col gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <button type="button" onClick={() => scrollToSection('#platform')} className="text-left hover:text-blue-700 dark:hover:text-sky-400">Platform Overview</button>
              <button type="button" onClick={() => scrollToSection('#modules')} className="text-left hover:text-blue-700 dark:hover:text-sky-400">Module Ecosystem</button>
              <button type="button" onClick={() => scrollToSection('#industries')} className="text-left hover:text-blue-700 dark:hover:text-sky-400">Industry Solutions</button>
              <button type="button" onClick={() => scrollToSection('#integrations')} className="text-left hover:text-blue-700 dark:hover:text-sky-400">Integrations</button>
            </div>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-slate-900 dark:text-white">Governance &amp; Access</div>
            <div className="flex flex-col gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <button type="button" onClick={() => scrollToSection('#security')} className="text-left hover:text-blue-700 dark:hover:text-sky-400">Security &amp; Compliance</button>
              <button type="button" onClick={() => scrollToSection('#resources')} className="text-left hover:text-blue-700 dark:hover:text-sky-400">Resources &amp; Policies</button>
              <button
                type="button"
                onClick={onOpenSuperAdmin}
                className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-sky-400 hover:underline text-left"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Super-Super Admin Login &rarr;
              </button>
            </div>
          </div>
        </div>
        <div className="border-t border-slate-100 dark:border-sky-900/40 px-4 sm:px-6 py-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
          &copy; {new Date().getFullYear()} Dharmendra App. Multi-Tenant Enterprise Platform.
        </div>
      </footer>

      {/* Industry Detail Drawer / Modal */}
      {selectedIndustry && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0b1c36] border border-slate-200 dark:border-sky-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-5 py-4 erp-hero-gradient text-white flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold text-sky-200">{selectedIndustry.category}</div>
                <h3 className="text-base font-bold font-display">{selectedIndustry.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIndustry(null)}
                aria-label="Close industry details"
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{selectedIndustry.summary}</p>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white mb-1.5">Key Business Processes</div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                  {selectedIndustry.keyProcesses.map((proc) => (
                    <li key={proc} className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>{proc}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white mb-1.5">Relevant Modules</div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedIndustry.recommendedModules.map((m) => (
                    <span key={m} className="px-2 py-0.5 text-[11px] font-mono rounded bg-blue-50 dark:bg-sky-500/15 text-blue-800 dark:text-sky-200 border border-blue-200 dark:border-sky-500/30">
                      {m}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-sky-900/50">
                <button type="button" onClick={() => setSelectedIndustry(null)} className="erp-btn-secondary">
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = selectedIndustry.name;
                    setSelectedIndustry(null);
                    openGuestDemoModal('apply', name);
                  }}
                  className="erp-btn-primary"
                >
                  Apply for Guest Demo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Apply for Guest Demo / Enter Approved Code Modal */}
      {showDemoModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDemoModal(false);
          }}
        >
          <div className="bg-white dark:bg-[#0b1c36] border border-slate-200 dark:border-sky-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 erp-hero-gradient text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold font-display">Guest Demo Access Request</h3>
                <p className="text-[11px] text-sky-200">
                  Access is granted strictly after Super-Super Admin approval
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDemoModal(false)}
                aria-label="Close demo modal"
                className="text-white/80 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-4 flex gap-1.5 border-b border-slate-200 dark:border-sky-900/50 pb-3">
              <button
                type="button"
                onClick={() => {
                  setDemoTab('apply');
                  setDemoError('');
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors ${
                  demoTab === 'apply'
                    ? 'bg-blue-700 text-white border-blue-700 dark:bg-sky-600 dark:border-sky-500'
                    : 'bg-slate-50 dark:bg-[#081830] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-sky-900/60 hover:border-blue-400'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Apply for Guest Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  setDemoTab('code');
                  setDemoCodeError('');
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors ${
                  demoTab === 'code'
                    ? 'bg-blue-700 text-white border-blue-700 dark:bg-sky-600 dark:border-sky-500'
                    : 'bg-slate-50 dark:bg-[#081830] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-sky-900/60 hover:border-blue-400'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Enter Approval Code
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {demoTab === 'apply' ? (
                demoSubmitted ? (
                  <div className="space-y-3 text-center py-3">
                    <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
                    <div className="font-bold text-sm text-slate-900 dark:text-white">
                      Application Submitted for Approval
                    </div>
                    {demoRequestRef && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 dark:bg-sky-950/60 border border-blue-200 dark:border-sky-700 font-mono text-xs font-bold text-blue-800 dark:text-sky-200">
                        Reference: {demoRequestRef}
                      </div>
                    )}
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {demoResultMessage}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Once Super-Super Admin approves your request, return here and enter your issued access code under <strong>Enter Approval Code</strong>.
                    </p>
                    <div className="flex justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowDemoModal(false)}
                        className="erp-btn-secondary"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={() => setDemoTab('code')}
                        className="erp-btn-primary"
                      >
                        Have an Approval Code?
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSubmitGuestDemoRequest(e)} className="space-y-3">
                    {demoError && (
                      <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                        {demoError}
                      </div>
                    )}
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Full Name</label>
                      <input
                        required
                        minLength={2}
                        value={demoForm.name}
                        onChange={(e) => setDemoForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="Your full name"
                        className="erp-input"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Organisation</label>
                        <input
                          required
                          minLength={2}
                          value={demoForm.org}
                          onChange={(e) => setDemoForm((f) => ({ ...f, org: e.target.value }))}
                          placeholder="Company name"
                          className="erp-input"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Work Email</label>
                        <input
                          required
                          type="email"
                          value={demoForm.email}
                          onChange={(e) => setDemoForm((f) => ({ ...f, email: e.target.value }))}
                          placeholder="name@company.com"
                          className="erp-input"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Role / Designation</label>
                        <input
                          value={demoForm.role}
                          onChange={(e) => setDemoForm((f) => ({ ...f, role: e.target.value }))}
                          placeholder="e.g., QA Head / CFO"
                          className="erp-input"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Industry Focus</label>
                        <select
                          value={demoForm.industryKey}
                          onChange={(e) => setDemoForm((f) => ({ ...f, industryKey: e.target.value as DemoIndustryKey }))}
                          className="erp-input"
                        >
                          {DEMO_INDUSTRY_CATALOG.map((p) => (
                            <option key={p.key} value={p.key}>{p.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Purpose / Modules to Explore</label>
                      <textarea
                        rows={2}
                        value={demoForm.notes}
                        onChange={(e) => setDemoForm((f) => ({ ...f, notes: e.target.value }))}
                        placeholder="Briefly describe the workflows you want to review..."
                        className="erp-input"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="submit"
                        disabled={demoSubmitting}
                        className="erp-btn-primary w-full py-2.5 disabled:opacity-60"
                      >
                        {demoSubmitting ? 'Submitting Application...' : 'Submit Guest Demo Application'}
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <form onSubmit={(e) => void handleRedeemGuestDemoCode(e)} className="space-y-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Enter the one-time approval code issued by the Super-Super Admin after approving your Guest Demo application.
                  </p>
                  {demoCodeError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                      {demoCodeError}
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Approved Access Code
                    </label>
                    <input
                      required
                      value={demoAccessCode}
                      onChange={(e) => setDemoAccessCode(e.target.value.toUpperCase())}
                      placeholder="GDEMO-XXXX-XXXX-XXXX"
                      className="erp-input h-10 font-mono uppercase tracking-wider text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Demo Industry Workspace
                    </label>
                    <select
                      value={demoCodeIndustry}
                      onChange={(e) => setDemoCodeIndustry(e.target.value as DemoIndustryKey)}
                      className="erp-input"
                    >
                      {DEMO_INDUSTRY_CATALOG.map((p) => (
                        <option key={p.key} value={p.key}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={isBusy || !demoAccessCode.trim()}
                    className="erp-btn-primary w-full py-2.5 disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {isBusy ? 'Verifying Approval...' : 'Launch Approved Guest Demo'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Resource / Documentation / Policy Modal */}
      {activeResource && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0b1c36] border border-slate-200 dark:border-sky-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-5 py-4 erp-hero-gradient text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-semibold text-sky-200">{activeResource.category}</div>
                <h3 className="text-sm font-bold font-display">{activeResource.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveResource(null)}
                aria-label="Close document"
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeResource.body.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
              <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-sky-900/50">
                <button type="button" onClick={() => setActiveResource(null)} className="erp-btn-secondary">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
