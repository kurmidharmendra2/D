import type { DemoIndustryKey, ModuleKey } from '../types/erp';

/* ============================================================================
 * Dharmendra App — Public Homepage Catalog
 * Grounded strictly in actual implemented ERP modules and industry presets.
 * Zero fabricated customer logos, certifications, addresses, or phone numbers.
 * ============================================================================ */

export type ModuleAvailabilityStatus = 'LIVE' | 'CONFIG_REQUIRED' | 'PLANNED';

export interface HomepageNavLink {
  label: string;
  href: string;
}

export const PUBLIC_NAV_LINKS: HomepageNavLink[] = [
  { label: 'Home', href: '#home' },
  { label: 'Platform', href: '#platform' },
  { label: 'Solutions', href: '#workflows' },
  { label: 'Industries', href: '#industries' },
  { label: 'Modules', href: '#modules' },
  { label: 'Integrations', href: '#integrations' },
  { label: 'Security', href: '#security' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'Resources', href: '#resources' },
  { label: 'About', href: '#about' },
];

export const HERO_CAPABILITY_HIGHLIGHTS = [
  {
    title: 'Unified Enterprise Operations',
    detail: 'Procurement, warehouse, production, sales, finance, and HR on one shared record layer.',
  },
  {
    title: 'Real-Time Business Intelligence',
    detail: 'Executive dashboards, role-based KPIs, and transaction pipelines built from live data.',
  },
  {
    title: 'Intelligent Automation',
    detail: 'Event-driven handoffs from PO approval to gate inward, QC hold, BMR, and GL posting.',
  },
  {
    title: 'Integrated Quality & Compliance',
    detail: 'LIMS, QMS, EDMS, SOP training, e-signatures, and hash-chained audit logs.',
  },
  {
    title: 'Multi-Industry Architecture',
    detail: 'Dynamic labels, feature flags, and module presets tailored to each operating sector.',
  },
  {
    title: 'Secure Multi-Tenant Environment',
    detail: 'Organisation-scoped data isolation with RBAC, MFA, and Maker-Checker approvals.',
  },
];

export interface PlatformCapability {
  id: string;
  number: string;
  title: string;
  summary: string;
  connectedTo: string;
  targetModule?: ModuleKey;
}

export const PLATFORM_CAPABILITIES: PlatformCapability[] = [
  {
    id: 'erp',
    number: '01',
    title: 'Enterprise Resource Planning',
    summary: 'Centralized master data, multi-tenant governance, and synchronized transaction ledgers across departments.',
    connectedTo: 'Feeds SCM, Finance, Quality, HR & Executive BI',
    targetModule: 'dashboard',
  },
  {
    id: 'scm',
    number: '02',
    title: 'Supply Chain & Manufacturing',
    summary: 'PR/RFQ/PO procurement, FEFO/bin warehouse control, MRP checks, production orders, eBMR/eBPR, and dispatch.',
    connectedTo: 'Triggers QC lots, Gate Passes, AR invoices & GL',
    targetModule: 'mm',
  },
  {
    id: 'finance',
    number: '03',
    title: 'Finance & Accounting',
    summary: 'General ledger, AP/AR invoicing, cost centers, fixed assets, treasury accounts, GST/TDS, and e-Way registers.',
    connectedTo: 'Auto-posts from GRN receipts, sales dispatches & payroll',
    targetModule: 'fi',
  },
  {
    id: 'quality',
    number: '04',
    title: 'Quality & Laboratory Management',
    summary: 'LIMS sample testing, CoA generation, deviations, CAPAs, change controls, calibration locks, and stability.',
    connectedTo: 'Releases or holds warehouse batches and production lines',
    targetModule: 'qm',
  },
  {
    id: 'edms_lms',
    number: '05',
    title: 'Document & Learning Management',
    summary: 'Controlled SOP authoring and uploads, multi-stage approvals, version history, and linked employee assessments.',
    connectedTo: 'Enforces retraining impact whenever effective SOPs revise',
    targetModule: 'training',
  },
  {
    id: 'hcm',
    number: '06',
    title: 'Human Resources & Workforce',
    summary: 'Employee master, attendance, shift rosters, leave approvals, statutory payroll, ESS portal, and exit FnF.',
    connectedTo: 'Links department roles to training compliance & payroll GL',
    targetModule: 'hcm',
  },
  {
    id: 'security',
    number: '07',
    title: 'Security & Governance',
    summary: 'Granular 6-flag RBAC matrix, Maker-Checker separation, TOTP MFA, session security, and tamper-evident audit logs.',
    connectedTo: 'Governs every read, write, print, export & approval route',
    targetModule: 'admin',
  },
  {
    id: 'bi_ai',
    number: '08',
    title: 'AI, Analytics & Automation',
    summary: 'Executive Cockpit, anomaly insights, cross-module workflow pipelines, and permission-filtered assistant tools.',
    connectedTo: 'Synthesizes authorized metrics across active modules',
    targetModule: 'suite_bi',
  },
];

export interface EcosystemModuleItem {
  name: string;
  description: string;
  status: ModuleAvailabilityStatus;
  moduleKey?: ModuleKey;
}

export interface EcosystemModuleGroup {
  id: string;
  title: string;
  subtitle: string;
  modules: EcosystemModuleItem[];
}

export const MODULE_ECOSYSTEM_GROUPS: EcosystemModuleGroup[] = [
  {
    id: 'scm_mfg',
    title: 'Supply Chain & Manufacturing',
    subtitle: 'End-to-end plan, procure, store, produce, and fulfill',
    modules: [
      { name: 'Executive Cockpit', description: 'Role-based KPIs, gauges, approvals, and Material 360 search.', status: 'LIVE', moduleKey: 'dashboard' },
      { name: 'E2E Pipeline (O2C / P2P)', description: 'Interactive 10-stage order-to-cash and procure-to-pay tracker.', status: 'LIVE', moduleKey: 'e2e' },
      { name: 'MM — Procurement', description: 'Purchase requisitions, RFQ bidding, PO approvals, and vendor scoring.', status: 'LIVE', moduleKey: 'mm' },
      { name: 'WM — Warehouse', description: 'Bin/rack inventory, GRN pre-checklist, FEFO lots, and dispensing.', status: 'LIVE', moduleKey: 'wm' },
      { name: 'PP — Manufacturing', description: 'BOM, MRP, production orders, eBMR/eBPR, and yield tracking.', status: 'LIVE', moduleKey: 'pp' },
      { name: 'SD — Sales & Distribution', description: 'Sales orders, ATP checks, dispatch planning, and returns.', status: 'LIVE', moduleKey: 'sd' },
    ],
  },
  {
    id: 'finance_projects',
    title: 'Finance & Projects',
    subtitle: 'Accounting controls, budgets, capital projects, and master data',
    modules: [
      { name: 'FI — Finance & GST', description: 'General ledger, AP/AR, GST/TDS, e-Way bills, and fixed assets.', status: 'LIVE', moduleKey: 'fi' },
      { name: 'CO — Controlling', description: 'Cost centers, budgets vs actual spend, and internal orders.', status: 'LIVE', moduleKey: 'co' },
      { name: 'PS — Project Systems', description: 'WBS milestones, CapEx budgets, and project governance.', status: 'LIVE', moduleKey: 'ps' },
      { name: 'Bulk Master Hub', description: 'Bulk spreadsheet import/export for 20+ master registers.', status: 'LIVE' },
    ],
  },
  {
    id: 'quality_plant',
    title: 'Quality, R&D & Plant Operations',
    subtitle: 'Laboratory execution, QMS workflows, assets, and plant safety',
    modules: [
      { name: 'QM — Quality Management', description: 'Inspection lots, deviations, CAPAs, change controls, and CoAs.', status: 'LIVE', moduleKey: 'qm' },
      { name: 'LIMS — Laboratory Information Management', description: 'Sample login, A.R. numbers, assay testing, and OOS tracking.', status: 'LIVE', moduleKey: 'suite_lims' },
      { name: 'eLog', description: 'Electronic operational logbooks and shift verification records.', status: 'LIVE', moduleKey: 'elog' },
      { name: 'PM — Plant Maintenance', description: 'Preventive maintenance, breakdown tickets, and calibration locks.', status: 'LIVE', moduleKey: 'pm' },
      { name: 'SCADA Temperature & RH Monitoring', description: 'Monitoring dashboard with live sensor hardware connectors optional.', status: 'CONFIG_REQUIRED' },
      { name: 'PLM — Product Lifecycle Management', description: 'R&D formulation revisions and controlled handover to production.', status: 'LIVE', moduleKey: 'plm' },
      { name: 'Stability & Pharmacovigilance', description: 'Industry-adaptive stability studies and specialized ops console.', status: 'LIVE', moduleKey: 'industry_ops' },
      { name: 'Security & Gate Pass', description: 'Material inward/outward gate passes, vehicle checks, and weighbridge.', status: 'LIVE', moduleKey: 'gate' },
    ],
  },
  {
    id: 'workforce_gov',
    title: 'Workforce & Governance',
    subtitle: 'People operations, training compliance, RBAC, and retention controls',
    modules: [
      { name: 'HCM', description: 'Employee directory, org hierarchy, attendance, and leave workflows.', status: 'LIVE', moduleKey: 'hcm' },
      { name: 'Payroll Engine', description: 'Monthly payroll runs with PF/ESI/PT/LWF and FI posting.', status: 'LIVE', moduleKey: 'payroll' },
      { name: 'GMP & SOP Training', description: 'Role-mapped SOP reading, assessments, and retraining alerts.', status: 'LIVE', moduleKey: 'training' },
      { name: 'Profile & Settings', description: 'User rights overview, MFA enrollment, theme, and language settings.', status: 'LIVE', moduleKey: 'my_rights' },
      { name: 'Admin RBAC & Audit', description: 'Tenant users, 6-flag privilege matrix, password approvals, and audit log.', status: 'LIVE', moduleKey: 'admin' },
      { name: 'System Purge Console', description: 'Restricted administrative cleanup console with strict governance.', status: 'LIVE', moduleKey: 'purge' },
    ],
  },
  {
    id: 'security_it',
    title: 'Security, Identity & IT',
    subtitle: 'Access lifecycle, privileged vault registry, and IT operations',
    modules: [
      { name: 'AMS — Access Management', description: 'Access requests, privileged reviews, and Maker-Checker approvals.', status: 'LIVE', moduleKey: 'suite_ams' },
      { name: 'PAM360 — Password Vault', description: 'Masked credential alias registry and check-out/check-in workflow.', status: 'LIVE', moduleKey: 'suite_pam360' },
      { name: 'Active Directory Audit', description: 'Authentication events, 3-hour lockouts, and escalation tracking.', status: 'LIVE', moduleKey: 'suite_ad_audit' },
      { name: 'ManageEngine (ITSM)', description: 'IT incident tickets, asset tags, SLAs, and patch tracking.', status: 'LIVE', moduleKey: 'suite_manage_engine' },
      { name: 'Citrix (Virtual Apps)', description: 'Published remote app registry; external Citrix gateway optional.', status: 'CONFIG_REQUIRED', moduleKey: 'suite_citrix' },
      { name: 'Screen Sharing', description: 'Audited support session codes and consent log registry.', status: 'LIVE', moduleKey: 'suite_screen_share' },
    ],
  },
  {
    id: 'docs_workspace',
    title: 'Document & Digital Workspace',
    subtitle: 'Structured authoring, controlled repositories, and secure sharing',
    modules: [
      { name: 'DMS — Document Management', description: 'Business document repository with folders, tags, and versioning.', status: 'LIVE', moduleKey: 'suite_dms' },
      { name: 'EDMS — Controlled Documents', description: 'SOP/STP/BMR controlled lifecycle with e-signatures and approvals.', status: 'LIVE', moduleKey: 'suite_edms' },
      { name: 'Drive', description: 'Workspace and department file metadata organizer.', status: 'LIVE', moduleKey: 'suite_drive' },
      { name: 'File Management (File AGO)', description: 'Tracked transfer packages with expiry and download limits.', status: 'LIVE', moduleKey: 'suite_file_ago' },
      { name: 'E-Room', description: 'Watermarked virtual inspection and audit room records.', status: 'LIVE', moduleKey: 'suite_eroom' },
      { name: 'E-Leaflet', description: 'Electronic product inserts, artwork codes, and QR metadata.', status: 'LIVE', moduleKey: 'suite_eleaflet' },
    ],
  },
  {
    id: 'comms_collab',
    title: 'Communication & Collaboration',
    subtitle: 'Internal webmail, compliance archives, and cross-team coordination',
    modules: [
      { name: 'Enterprise Email', description: 'Threaded webmail inbox, drafts, replies, signatures, and ERP links.', status: 'LIVE', moduleKey: 'suite_email' },
      { name: 'Email Archive', description: 'Searchable archive register with retention periods and legal holds.', status: 'LIVE', moduleKey: 'suite_email_archive' },
      { name: 'VCONNECT', description: 'Department channels, internal updates, and meeting coordination.', status: 'LIVE', moduleKey: 'suite_vconnect' },
      { name: 'Internal Notifications', description: 'Centralized permission-filtered bell alerts and action links.', status: 'LIVE', moduleKey: 'dashboard' },
      { name: 'Team Collaboration', description: 'Cross-module handoffs, comments, and workflow escalations.', status: 'LIVE', moduleKey: 'suite_project_tracker' },
    ],
  },
  {
    id: 'bi_ai_knowledge',
    title: 'BI, AI & Knowledge',
    subtitle: 'Operational visibility, anomaly monitoring, and guided support',
    modules: [
      { name: 'Executive Analytics', description: 'Health index gauge, QC release bars, risk matrix, and yield trends.', status: 'LIVE', moduleKey: 'dashboard' },
      { name: 'Business Intelligence', description: 'Domain KPI dashboards and Excel/PDF MIS report generation.', status: 'LIVE', moduleKey: 'suite_bi' },
      { name: 'AI Assistant (Sahayak)', description: 'Context-aware helper scoped to tenant and user permissions.', status: 'LIVE', moduleKey: 'suite_gpt' },
      { name: 'Workflow Automation', description: 'Cross-module approval queues and Maker-Checker escalation rules.', status: 'LIVE', moduleKey: 'e2e' },
      { name: 'Knowledge Management', description: 'Searchable FAQ and module troubleshooting knowledge base.', status: 'LIVE', moduleKey: 'suite_faq' },
      { name: 'Predictive Insights', description: 'Anomaly alerts based on live records; ML forecasting planned.', status: 'PLANNED', moduleKey: 'suite_insight' },
    ],
  },
];

export interface IndustrySolutionCard {
  id: string;
  name: string;
  category: 'Life Sciences & Process' | 'Manufacturing & Engineering' | 'Commerce & Logistics' | 'Services & Regulated';
  summary: string;
  keyProcesses: string[];
  recommendedModules: string[];
  demoPresetKey?: DemoIndustryKey;
}

export const INDUSTRY_SOLUTIONS: IndustrySolutionCard[] = [
  {
    id: 'pharma',
    name: 'Pharmaceuticals, Biotech & Life Sciences',
    category: 'Life Sciences & Process',
    summary: 'Batch genealogy, potency/LOD assays, eBMR/eBPR, controlled SOPs, training impact, and audit-ready QMS.',
    keyProcesses: ['MFR / eBMR / eBPR', 'A.R. No. & CoA release', 'Deviations, CAPA & Change Control', 'Stability & PV tracking'],
    recommendedModules: ['MM', 'WM (FEFO)', 'PP', 'QM & LIMS', 'EDMS', 'LMS', 'Global GRC'],
    demoPresetKey: 'PHARMA',
  },
  {
    id: 'healthcare_hospitals',
    name: 'Healthcare, Hospitals & Diagnostic Chains',
    category: 'Life Sciences & Process',
    summary: 'Medical inventory, lab quality workflows, asset calibration, staff rostering, and compliance governance.',
    keyProcesses: ['Reagent & consumable FEFO stock', 'Equipment calibration logs', 'Staff credentialing & training', 'Vendor & procurement controls'],
    recommendedModules: ['MM', 'WM', 'QM / LIMS', 'PM', 'HCM & Payroll', 'EDMS'],
  },
  {
    id: 'chemicals',
    name: 'Chemicals, Petrochemicals & Agrochemicals',
    category: 'Life Sciences & Process',
    summary: 'Tank/drum lot control, assay-based release, reactor batch recipes, EHS permits, and e-Way bill compliance.',
    keyProcesses: ['Drum lot & CAS tracking', 'Reactor batch formulations', 'Assay QC & CoA dispatch', 'Permit-to-Work & EHS logs'],
    recommendedModules: ['MM', 'WM', 'PP', 'QM', 'ISAFE (EHS)', 'FI & Tax'],
    demoPresetKey: 'CHEMICAL',
  },
  {
    id: 'automotive',
    name: 'Automobile & Automotive Manufacturing',
    category: 'Manufacturing & Engineering',
    summary: 'OEM part numbering, assembly routing, line-side kitting, tooling calibration, and supplier scorecards.',
    keyProcesses: ['Multi-level engineering BOM', 'Line-side kitting & stores', 'Supplier quality & NDT checks', 'Tooling PM & calibration'],
    recommendedModules: ['MM', 'WM', 'PP', 'QM', 'PM', 'PLM', 'SD'],
    demoPresetKey: 'AUTOMOTIVE',
  },
  {
    id: 'discrete_mfg',
    name: 'Discrete Manufacturing & Electronics',
    category: 'Manufacturing & Engineering',
    summary: 'Work orders, heat/serial tracking, BOM revisions, job-work subcontracting, and weighbridge gate control.',
    keyProcesses: ['Work order execution', 'Raw, WIP & tooling stores', 'Dimensional inspection', 'Material gate passes'],
    recommendedModules: ['MM', 'WM', 'PP', 'QM', 'Gate Pass', 'FI/CO'],
    demoPresetKey: 'DISCRETE_MFG',
  },
  {
    id: 'aerospace_heavy',
    name: 'Automotive, Aerospace & Heavy Engineering',
    category: 'Manufacturing & Engineering',
    summary: 'Traceable serial assemblies, engineering change control, CapEx WBS projects, and inspection archives.',
    keyProcesses: ['Controlled drawing revisions', 'Heat/lot traceability', 'Project WBS costing', 'Calibration lockouts'],
    recommendedModules: ['PLM', 'PS', 'PP', 'QM', 'PM', 'EDMS'],
    demoPresetKey: 'DISCRETE_MFG',
  },
  {
    id: 'general_mfg',
    name: 'General Manufacturing',
    category: 'Manufacturing & Engineering',
    summary: 'Integrated procurement-to-dispatch planning, shop floor tracking, maintenance, costing, and statutory payroll.',
    keyProcesses: ['PR to PO automation', 'MRP shortage alerts', 'Yield & scrap visibility', 'Cost center budgets'],
    recommendedModules: ['MM', 'WM', 'PP', 'PM', 'FI/CO', 'HCM'],
    demoPresetKey: 'DISCRETE_MFG',
  },
  {
    id: 'fmcg_food',
    name: 'Food, Beverages & FMCG',
    category: 'Life Sciences & Process',
    summary: 'FEFO expiry management, bottling/processing runs, food safety checks, distributor schemes, and cold storage.',
    keyProcesses: ['Ingredient & FG FEFO stock', 'Hygiene & SOP training', 'Distributor billing & schemes', 'Cold-chain checks'],
    recommendedModules: ['WM', 'PP', 'QM', 'SD', 'LMS', 'FI & GST'],
    demoPresetKey: 'FMCG_FOOD',
  },
  {
    id: 'logistics_3pl',
    name: 'Logistics, Supply Chain & 3PL Warehousing',
    category: 'Commerce & Logistics',
    summary: 'Multi-hub pallet tracking, dock gate passes, consignment freight billing, cold-chain logs, and e-Way bills.',
    keyProcesses: ['Pallet & bin management', 'Dock LR & e-Way control', 'Freight billing & AR', 'Route & temp logs'],
    recommendedModules: ['WM', 'Gate Pass', 'SD / TM', 'Export Freight', 'FI/CO'],
    demoPresetKey: 'LOGISTICS_3PL',
  },
  {
    id: 'retail_ecom',
    name: 'Retail, E-Commerce & Omnichannel Distribution',
    category: 'Commerce & Logistics',
    summary: 'SKU/EAN barcode stock, store replenishment, omnichannel orders, returns inspection, and promotions.',
    keyProcesses: ['SKU/barcode inventory', 'Multi-warehouse fulfillment', 'Returns & inward QA', 'GST invoicing & AR'],
    recommendedModules: ['WM', 'SD', 'MM', 'FI & GST', 'BI Analytics'],
    demoPresetKey: 'RETAIL_ECOM',
  },
  {
    id: 'trading_wholesale',
    name: 'Trading, Wholesale & Import/Export',
    category: 'Commerce & Logistics',
    summary: 'Catalog-based buying and selling, carton/box UoMs, export freight documentation, and dealer credit.',
    keyProcesses: ['RFQ & vendor scoring', 'Carton/box fulfillment', 'Commercial invoice & shipping bill', 'Receivables aging'],
    recommendedModules: ['MM', 'WM', 'SD', 'Export Freight', 'FI/CO'],
    demoPresetKey: 'TRADING_WHOLESALE',
  },
  {
    id: 'construction',
    name: 'Engineering, Construction & Infrastructure',
    category: 'Manufacturing & Engineering',
    summary: 'BOQ/WBS budgets, site store material tracking, weighbridge challans, subcontractor bills, and site payroll.',
    keyProcesses: ['BOQ & WBS tracking', 'Site store receipts', 'Weighbridge & gate pass', 'CapEx budget variance'],
    recommendedModules: ['PS', 'WM', 'MM', 'Gate Pass', 'FI/CO', 'HCM'],
    demoPresetKey: 'CONSTRUCTION',
  },
  {
    id: 'bfsi',
    name: 'Banking, Financial Services & FinTech (BFSI)',
    category: 'Services & Regulated',
    summary: 'Access governance, privileged vault registers, regulatory control tracking, audit trails, and finance ops.',
    keyProcesses: ['RBAC & Maker-Checker approvals', 'Statutory compliance registry', 'Document archival & legal hold', 'Expense & vendor governance'],
    recommendedModules: ['FI/CO', 'Global GRC', 'AMS', 'AD Audit', 'DMS', 'HCM'],
  },
  {
    id: 'agriculture',
    name: 'Agriculture, Agribusiness & Agro-Processing',
    category: 'Life Sciences & Process',
    summary: 'Bulk commodity inward, lot quality grading, processing yields, multi-depot distribution, and farmer/vendor AP.',
    keyProcesses: ['Weighbridge inward & grading', 'Seasonal lot tracking', 'Processing & packing runs', 'Vendor payouts & GST'],
    recommendedModules: ['MM', 'WM', 'Gate Pass', 'PP', 'QM', 'FI/CO'],
    demoPresetKey: 'CHEMICAL',
  },
  {
    id: 'professional_services',
    name: 'Professional Services',
    category: 'Services & Regulated',
    summary: 'Client engagements, SOW deliverables, timesheet governance, invoicing, payroll, and knowledge repositories.',
    keyProcesses: ['Milestone & WBS billing', 'Approval & document workflows', 'Resource & attendance tracking', 'AR collections'],
    recommendedModules: ['PS', 'SD', 'FI/CO', 'HCM & Payroll', 'DMS'],
    demoPresetKey: 'IT_SERVICES',
  },
  {
    id: 'it_saas',
    name: 'IT, Software, SaaS & Consulting Services',
    category: 'Services & Regulated',
    summary: 'Sprint/milestone delivery, IT assets & licenses, SLA reviews, helpdesk tickets, and employee self-service.',
    keyProcesses: ['Project & milestone tracking', 'Cloud license & asset store', 'ITSM ticket workflows', 'Timesheets & retainer billing'],
    recommendedModules: ['PS', 'SD', 'ManageEngine', 'HCM', 'DMS', 'Global GRC'],
    demoPresetKey: 'IT_SERVICES',
  },
];

export interface ConnectedWorkflowFlow {
  id: string;
  title: string;
  subtitle: string;
  steps: Array<{ label: string; module: string; moduleKey?: ModuleKey }>;
}

export const CONNECTED_WORKFLOW_FLOWS: ConnectedWorkflowFlow[] = [
  {
    id: 'pharma_e2e',
    title: 'Procurement → Manufacturing → Release → Finance',
    subtitle: 'Full pharmaceutical & process manufacturing value chain backed by linked ERP records',
    steps: [
      { label: 'Vendor', module: 'MM', moduleKey: 'mm' },
      { label: 'Procurement', module: 'MM', moduleKey: 'mm' },
      { label: 'Purchase Order', module: 'MM', moduleKey: 'mm' },
      { label: 'Security Inward', module: 'Gate', moduleKey: 'gate' },
      { label: 'GRN', module: 'WM', moduleKey: 'wm' },
      { label: 'Quality Inspection', module: 'QM', moduleKey: 'qm' },
      { label: 'Warehouse Stock', module: 'WM', moduleKey: 'wm' },
      { label: 'Production Planning', module: 'PP', moduleKey: 'pp' },
      { label: 'Material Issue', module: 'WM', moduleKey: 'wm' },
      { label: 'Batch Manufacturing', module: 'PP', moduleKey: 'pp' },
      { label: 'QC Testing', module: 'LIMS', moduleKey: 'suite_lims' },
      { label: 'QA Release', module: 'QM', moduleKey: 'qm' },
      { label: 'Finished Goods', module: 'WM', moduleKey: 'wm' },
      { label: 'Sales', module: 'SD', moduleKey: 'sd' },
      { label: 'Invoice', module: 'FI', moduleKey: 'fi' },
      { label: 'GST & Finance', module: 'FI/CO', moduleKey: 'fi' },
    ],
  },
  {
    id: 'sop_training',
    title: 'SOP Approval → Employee Training Compliance',
    subtitle: 'Controlled documentation automatically keeps role-based training requirements aligned',
    steps: [
      { label: 'SOP Author / Upload', module: 'EDMS', moduleKey: 'qm' },
      { label: 'Multi-Stage Approval', module: 'QM', moduleKey: 'qm' },
      { label: 'Controlled Document', module: 'EDMS', moduleKey: 'suite_edms' },
      { label: 'Employee Training', module: 'LMS', moduleKey: 'training' },
      { label: 'Assessment', module: 'LMS', moduleKey: 'training' },
      { label: 'Training Record', module: 'HCM', moduleKey: 'hcm' },
    ],
  },
  {
    id: 'o2c',
    title: 'Customer Order → Dispatch → Receivables',
    subtitle: 'Real-time stock checks trigger manufacturing or immediate fulfillment and GST invoicing',
    steps: [
      { label: 'Customer Order', module: 'SD', moduleKey: 'sd' },
      { label: 'Availability Check', module: 'WM', moduleKey: 'wm' },
      { label: 'Production Planning', module: 'PP', moduleKey: 'pp' },
      { label: 'Dispatch & Gate Pass', module: 'Gate', moduleKey: 'gate' },
      { label: 'GST Invoice', module: 'FI', moduleKey: 'fi' },
      { label: 'Receivables (AR)', module: 'FI', moduleKey: 'fi' },
    ],
  },
  {
    id: 'equipment_ready',
    title: 'Maintenance → Calibration → Production Readiness',
    subtitle: 'Failed calibrations lock equipment usage to protect manufacturing and quality records',
    steps: [
      { label: 'Equipment Maintenance', module: 'PM', moduleKey: 'pm' },
      { label: 'Calibration Check', module: 'PM', moduleKey: 'pm' },
      { label: 'Production Readiness', module: 'PP', moduleKey: 'pp' },
      { label: 'Quality Records', module: 'QM', moduleKey: 'qm' },
    ],
  },
];

export const SECURITY_CONTROLS = [
  { title: 'Role-Based Access Control', detail: '6-flag privilege matrix (View, Add, Edit, Delete, Print, Approve) per module.' },
  { title: 'Multi-Tenant Data Isolation', detail: 'Every query and write strictly scoped to Organisation_ID.' },
  { title: 'Multi-Factor Authentication', detail: 'TOTP Authenticator MFA and recovery codes for privileged access.' },
  { title: 'Secure Session Management', detail: 'HttpOnly signed session cookies, rotation, and 3-attempt lockout policy.' },
  { title: 'Electronic Signatures', detail: 'Password-verified sign-off metadata on controlled approvals.' },
  { title: 'Immutable Audit Trails', detail: 'SHA-256 hash-chained records detecting tampering or broken links.' },
  { title: 'Maker-Checker Approval', detail: 'Separation of duties prevents self-approval of sensitive records.' },
  { title: 'Data Encryption', detail: 'AES-256-GCM encryption for stored secrets and backup artifacts.' },
  { title: 'Backup & Recovery', detail: 'Automated snapshots and integrity verification for operational continuity.' },
  { title: 'API Security', detail: 'Rate limiting, input validation, CSRF protection, and safe error envelopes.' },
  { title: 'Document Version Control', detail: 'Controlled revisions, effective dates, and superseded archive trails.' },
  { title: 'Access Monitoring', detail: 'Security event tracking for lockouts, role changes, and escalations.' },
];

export const REGULATORY_REFERENCE_FRAMEWORKS = [
  'ISO 9001',
  'ISO 27001',
  'ISO 14001',
  'ISO 45001',
  'GDPR',
  'India DPDP Act',
  'ICH Guidelines',
  'WHO GMP',
  'PIC/S GMP',
  'FDA 21 CFR Part 11',
  'EU GMP Annex 11',
];

export const WHY_ADVANTAGES = [
  { title: 'Unified Enterprise Architecture', detail: 'Replace disconnected spreadsheets and siloed apps with a single data model.' },
  { title: 'Multi-Industry Flexibility', detail: 'Adapt labels, units, workflows, and compliance packs to your operating sector.' },
  { title: 'Centralised Master Data', detail: 'Maintain synchronized materials, vendors, customers, employees, and equipment.' },
  { title: 'Integrated Workflows', detail: 'Carry references forward across PR, PO, GRN, QC, BMR, sales orders, and GL.' },
  { title: 'Real-Time Visibility', detail: 'Inspect authorized operational status instantly from the Executive Cockpit.' },
  { title: 'Configurable Approval Processes', detail: 'Multi-tier departmental reviews enforced on the server.' },
  { title: 'Role-Based Access', detail: 'Each user only sees authorized modules, actions, and tenant data.' },
  { title: 'Auditability & Traceability', detail: 'Follow every lot, document, and approval back to its source transaction.' },
  { title: 'Scalable Architecture', detail: 'PostgreSQL-ready backend designed for multi-organisation cloud deployments.' },
  { title: 'AI-Ready Automation', detail: 'Structured APIs and permission-aware helpers accelerate daily workflows.' },
];

export interface ResourceDocEntry {
  id: string;
  category: 'Docs' | 'Support' | 'Legal';
  title: string;
  summary: string;
  body: string[];
}

export const RESOURCE_ENTRIES: ResourceDocEntry[] = [
  {
    id: 'docs',
    category: 'Docs',
    title: 'Product Documentation',
    summary: 'Architecture overview covering multi-tenancy, module groups, and API readiness.',
    body: [
      'Dharmendra App organizes enterprise operations into core ERP modules (MM, WM, PP, SD, FI, CO, QM, PM, PLM, PS, Gate, HCM, Payroll, Training, eLog) and 32 extended Enterprise Suite workspaces.',
      'All authenticated requests enforce Organisation_ID tenant isolation and the 6-flag Privilege Matrix server-side.',
      'Production deployments connect to PostgreSQL (Supabase compatible) with server-validated secrets and fail-closed readiness checks.',
    ],
  },
  {
    id: 'guides',
    category: 'Docs',
    title: 'User Guides',
    summary: 'Quick-start checklists for procurement, warehouse, QA/QC, SOPs, and HR admins.',
    body: [
      'New staff can explore read-only sample workflows using Guest Demo (ORG-DEMO) and switch across configured industry presets.',
      'Organisation Admins manage user approvals, activation tokens, roles, password reset requests, and module rights inside Admin RBAC & Audit.',
      'Controlled SOPs support both structured in-ERP authoring and document upload, followed by multi-stage review and employee training.',
    ],
  },
  {
    id: 'help',
    category: 'Support',
    title: 'Help Centre',
    summary: 'Common sign-in, lockout, password reset, and workspace navigation guidance.',
    body: [
      'Accounts automatically lock for 3 hours after 3 consecutive incorrect password attempts. Submit a hierarchical Forgot Password request so your Manager and Organisation Admin can approve a reset and clear the lockout.',
      'First-time staff accounts redeem a single-use activation token provided by their Organisation Admin.',
      'Inside the workspace, use the built-in FAQ knowledge base or Sahayak assistant for permission-scoped guidance.',
    ],
  },
  {
    id: 'training',
    category: 'Docs',
    title: 'Training Resources',
    summary: 'Structured onboarding for SOP reading, quiz assessments, and role matrices.',
    body: [
      'The GMP & SOP Training module maps effective documents to department roles, tracks assessment attempts, and surfaces overdue retraining alerts.',
      'Training records link directly into employee compliance status on the Executive Cockpit and Quality Management screens.',
    ],
  },
  {
    id: 'release_notes',
    category: 'Docs',
    title: 'Release Notes',
    summary: 'Summary of recent platform upgrades and visual enhancements.',
    body: [
      'Added unified Public Homepage with server-verified integration statuses, interactive industry explorer, connected workflow diagrams, and dedicated onboarding paths.',
      'Upgraded Executive Cockpit with live radial health gauge, QC disposition bars, deviation/risk matrix, alert stack, coverage ring, and yield trend chart.',
      'Enhanced Enterprise Email Inbox and Global Regulatory Compliance & Software Governance Framework.',
    ],
  },
  {
    id: 'security_info',
    category: 'Support',
    title: 'Security Information',
    summary: 'How tenant isolation, encryption, audit chaining, and access controls work.',
    body: [
      'Sessions use signed HttpOnly cookies; privileged root access supports TOTP MFA and single-use backup recovery codes.',
      'Regulatory frameworks (ISO 9001/27001/14001/45001, GDPR, DPDP Act, ICH, WHO/PIC/S GMP, 21 CFR Part 11, EU Annex 11) are provided as applicability-dependent control references—formal certification requires independent external assessment.',
    ],
  },
  {
    id: 'privacy',
    category: 'Legal',
    title: 'Privacy Policy',
    summary: 'Data isolation, tenant ownership, and operational telemetry principles.',
    body: [
      'Organisation operational records remain scoped to each tenant’s Organisation_ID and are not exposed to other organisations.',
      'Public homepage connectivity checks only return non-sensitive boolean/enum status indicators and never expose secrets or customer records.',
    ],
  },
  {
    id: 'terms',
    category: 'Legal',
    title: 'Terms of Service',
    summary: 'Usage expectations for Demo Sandbox and authorised organisation workspaces.',
    body: [
      'Guest Demo (ORG-DEMO) is provided strictly for read-only evaluation using clearly labelled sample data and must not be used for live business or regulatory submissions.',
      'Production deployment and statutory compliance remain the responsibility of the operating organisation following independent validation.',
    ],
  },
  {
    id: 'cookies',
    category: 'Legal',
    title: 'Cookie Policy',
    summary: 'Essential session cookies and local UI preferences only.',
    body: [
      'Essential cookies are used strictly for authenticated session management and security verification.',
      'Local browser storage is used only for non-sensitive UI preferences such as light/dark theme and sidebar state.',
    ],
  },
  {
    id: 'accessibility',
    category: 'Legal',
    title: 'Accessibility Statement',
    summary: 'Keyboard navigation, contrast, semantic landmarks, and reduced-motion support.',
    body: [
      'The platform uses semantic headings, visible keyboard focus indicators, high-contrast WCAG-conscious typography, icon-plus-text status labels, and prefers-reduced-motion guards.',
    ],
  },
];
