import type { ModuleKey } from '../types/erp.ts';

export type SuiteModuleKey =
  // A. Security, Identity & IT Infrastructure
  | 'suite_ams'
  | 'suite_pam360'
  | 'suite_ad_audit'
  | 'suite_manage_engine'
  | 'suite_citrix'
  | 'suite_screen_share'
  // B. Document Management, Storage & Digital Workspace
  | 'suite_dms'
  | 'suite_edms'
  | 'suite_drive'
  | 'suite_file_ago'
  | 'suite_eroom'
  | 'suite_eleaflet'
  // C. Communication & Collaboration
  | 'suite_email'
  | 'suite_email_archive'
  | 'suite_vconnect'
  // D. Quality, Regulatory, Lab & Safety Compliance
  | 'suite_lims'
  | 'suite_trackwise'
  | 'suite_komrisk'
  | 'suite_isafe'
  | 'suite_rfxcel'
  // E. Project, Operations & Supply Chain Execution
  | 'suite_project_tracker'
  | 'suite_pms'
  | 'suite_export_freight'
  | 'suite_master_sheet'
  // F. HR, Workforce & Learning
  | 'suite_attendance'
  | 'suite_my_setu'
  | 'suite_elearning'
  | 'suite_goal_mgmt'
  // G. Business Intelligence, AI & Knowledge
  | 'suite_bi'
  | 'suite_insight'
  | 'suite_gpt'
  | 'suite_faq';

export type SuiteCategory =
  | 'Security, Identity & IT'
  | 'Document & Digital Workspace'
  | 'Communication & Collaboration'
  | 'Quality, Lab & Safety'
  | 'Project, Ops & Supply Chain'
  | 'HR, Workforce & Learning'
  | 'BI, AI & Knowledge';

export type SuiteFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'decimal'
  | 'currency'
  | 'date'
  | 'select'
  | 'secret';

export interface SuiteFieldDef {
  key: string;
  label: string;
  type: SuiteFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

export interface SuiteModuleDefinition {
  key: SuiteModuleKey;
  index: number;
  label: string;
  shortLabel: string;
  category: SuiteCategory;
  description: string;
  codePrefix: string;
  requiresMakerChecker: boolean;
  hasAmountField?: boolean;
  hasQtyField?: boolean;
  defaultUnit?: string;
  linkedCoreModule?: ModuleKey;
  statusOptions: string[];
  actionLabel?: string;
  fields: SuiteFieldDef[];
}

export interface SuiteRecordSeed {
  title: string;
  ownerName: string;
  department: string;
  status: string;
  amount?: number;
  quantity?: number;
  unit?: string;
  dueDate?: string;
  version?: string;
  legalHold?: boolean;
  data: Record<string, string | number | boolean>;
}

export const SUITE_CATEGORIES: SuiteCategory[] = [
  'Security, Identity & IT',
  'Document & Digital Workspace',
  'Communication & Collaboration',
  'Quality, Lab & Safety',
  'Project, Ops & Supply Chain',
  'HR, Workforce & Learning',
  'BI, AI & Knowledge',
];

export const ENTERPRISE_SUITE_MODULES: SuiteModuleDefinition[] = [
  // A. Security, Identity & IT Infrastructure (1-6)
  {
    key: 'suite_ams',
    index: 1,
    label: 'AMS (Access Management)',
    shortLabel: 'AMS',
    category: 'Security, Identity & IT',
    description: 'User role provisioning, access requests, privileged access reviews, and Maker-Checker approvals.',
    codePrefix: 'AMS',
    requiresMakerChecker: true,
    linkedCoreModule: 'admin',
    statusOptions: ['REQUESTED', 'IN_REVIEW', 'APPROVED', 'REVOKED', 'EXPIRED'],
    fields: [
      { key: 'targetUser', label: 'Target User / ID', type: 'text', required: true },
      { key: 'requestedRole', label: 'Requested Role / Module', type: 'text', required: true },
      { key: 'accessType', label: 'Access Type', type: 'select', options: ['Standard', 'Privileged', 'Temporary', 'Cross-Dept'] },
      { key: 'justification', label: 'Business Justification', type: 'textarea' },
    ],
  },
  {
    key: 'suite_pam360',
    index: 2,
    label: 'PAM360 (Password Vault)',
    shortLabel: 'PAM360',
    category: 'Security, Identity & IT',
    description: 'Privileged Account & Password Vault with masked secrets, time-bound check-out/check-in, and audit logging.',
    codePrefix: 'PAM',
    requiresMakerChecker: true,
    statusOptions: ['AVAILABLE', 'CHECKOUT_REQUESTED', 'CHECKED_OUT', 'ROTATION_DUE', 'APPROVED'],
    actionLabel: 'Toggle Check-Out / Check-In',
    fields: [
      { key: 'resourceName', label: 'Server / DB / Resource', type: 'text', required: true },
      { key: 'accountName', label: 'Privileged Account', type: 'text', required: true },
      { key: 'vaultSecretRef', label: 'Credential Alias (Masked)', type: 'secret', placeholder: 'e.g., vault://prod-db-root' },
      { key: 'checkoutHours', label: 'Max Check-Out (Hrs)', type: 'number' },
      { key: 'environment', label: 'Environment', type: 'select', options: ['Production', 'Validation', 'DR', 'Staging'] },
    ],
  },
  {
    key: 'suite_ad_audit',
    index: 3,
    label: 'AD Audit Plus',
    shortLabel: 'AD Audit',
    category: 'Security, Identity & IT',
    description: 'Active Directory & authentication audit log viewer tracking logins, 3-hour lockouts, role changes, and escalations.',
    codePrefix: 'ADA',
    requiresMakerChecker: false,
    linkedCoreModule: 'admin',
    statusOptions: ['LOGGED', 'UNDER_INVESTIGATION', 'VERIFIED', 'ESCALATED'],
    fields: [
      { key: 'eventType', label: 'Event Type', type: 'select', options: ['LOGIN_SUCCESS', 'LOGIN_FAILED', 'ACCOUNT_LOCKOUT_3H', 'ROLE_CHANGE', 'PRIVILEGE_ESCALATION'] },
      { key: 'sourceIp', label: 'Source IP / Host', type: 'text' },
      { key: 'severity', label: 'Severity', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
      { key: 'remarks', label: 'Review Notes', type: 'textarea' },
    ],
  },
  {
    key: 'suite_manage_engine',
    index: 4,
    label: 'Manage Engine (ITSM)',
    shortLabel: 'Manage Engine',
    category: 'Security, Identity & IT',
    description: 'IT helpdesk for incident tickets, hardware/software asset inventory, SLA tracking, and change requests.',
    codePrefix: 'ITSM',
    requiresMakerChecker: false,
    statusOptions: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
    fields: [
      { key: 'ticketType', label: 'Ticket Type', type: 'select', options: ['Incident', 'Service Request', 'Asset Change', 'Hardware Issue', 'Software Patch'] },
      { key: 'assetTag', label: 'Asset Tag / Hostname', type: 'text' },
      { key: 'priority', label: 'Priority / SLA', type: 'select', options: ['P1 - 1h', 'P2 - 4h', 'P3 - 24h', 'P4 - 72h'] },
      { key: 'resolution', label: 'Resolution Notes', type: 'textarea' },
    ],
  },
  {
    key: 'suite_citrix',
    index: 5,
    label: 'Citrix (Virtual Apps)',
    shortLabel: 'Citrix',
    category: 'Security, Identity & IT',
    description: 'Virtual application and desktop session launcher with remote workspace gateway status registry.',
    codePrefix: 'CTX',
    requiresMakerChecker: false,
    statusOptions: ['ONLINE', 'ACTIVE_SESSION', 'MAINTENANCE', 'DISCONNECTED'],
    actionLabel: 'Launch / Close Session',
    fields: [
      { key: 'appName', label: 'Published App / Desktop', type: 'text', required: true },
      { key: 'gatewayCluster', label: 'Gateway Cluster', type: 'text' },
      { key: 'maxSessions', label: 'Max Concurrent Sessions', type: 'number' },
      { key: 'protocol', label: 'Protocol', type: 'select', options: ['HDX / ICA', 'Browser HTML5', 'RDP Secure'] },
    ],
  },
  {
    key: 'suite_screen_share',
    index: 6,
    label: 'Screen Sharing',
    shortLabel: 'Screen Share',
    category: 'Security, Identity & IT',
    description: 'Peer-to-peer IT support screen-sharing session trigger with unique session codes and audit logging.',
    codePrefix: 'SCR',
    requiresMakerChecker: false,
    statusOptions: ['READY', 'ACTIVE', 'ENDED', 'REVOKED'],
    actionLabel: 'End Session',
    fields: [
      { key: 'sessionCode', label: 'Session Code', type: 'text' },
      { key: 'supportAgent', label: 'Support Engineer', type: 'text' },
      { key: 'purpose', label: 'Troubleshooting Purpose', type: 'text', required: true },
      { key: 'consentCaptured', label: 'User Consent Captured', type: 'select', options: ['YES', 'PENDING'] },
    ],
  },

  // B. Document Management, Storage & Digital Workspace (7-12)
  {
    key: 'suite_dms',
    index: 7,
    label: 'DMS (Document Mgmt)',
    shortLabel: 'DMS',
    category: 'Document & Digital Workspace',
    description: 'General business document repository with folder hierarchy, check-in/check-out, metadata tags, and versioning.',
    codePrefix: 'DMS',
    requiresMakerChecker: false,
    statusOptions: ['DRAFT', 'CHECKED_OUT', 'PUBLISHED', 'ARCHIVED'],
    fields: [
      { key: 'folderPath', label: 'Folder Hierarchy', type: 'text', required: true },
      { key: 'docCategory', label: 'Category', type: 'select', options: ['Contract', 'Policy', 'Invoice Pack', 'Manual', 'Board Minutes'] },
      { key: 'tags', label: 'Metadata Tags', type: 'text' },
      { key: 'summary', label: 'Document Summary', type: 'textarea' },
    ],
  },
  {
    key: 'suite_edms',
    index: 8,
    label: 'EDMS (Controlled Docs)',
    shortLabel: 'EDMS',
    category: 'Document & Digital Workspace',
    description: '21 CFR Part 11 / Annex 11 controlled document lifecycle (SOP, STP, BMR templates, Policies) with e-signatures.',
    codePrefix: 'EDMS',
    requiresMakerChecker: true,
    linkedCoreModule: 'qm',
    statusOptions: ['DRAFT', 'UNDER_REVIEW', 'QA_APPROVED', 'EFFECTIVE', 'SUPERSEDED'],
    fields: [
      { key: 'docType', label: 'Controlled Doc Type', type: 'select', options: ['SOP', 'STP', 'BMR Template', 'BPR Template', 'Quality Policy', 'URS/IQ/OQ/PQ'] },
      { key: 'effectiveDate', label: 'Effective Date', type: 'date' },
      { key: 'reviewCycleMonths', label: 'Review Cycle (Months)', type: 'number' },
      { key: 'changeReason', label: 'Revision / Change Summary', type: 'textarea' },
    ],
  },
  {
    key: 'suite_drive',
    index: 9,
    label: 'Drive (Cloud Storage)',
    shortLabel: 'Drive',
    category: 'Document & Digital Workspace',
    description: 'Personal and team cloud file storage (My Drive / Shared Organisation Drive) with permission sharing.',
    codePrefix: 'DRV',
    requiresMakerChecker: false,
    hasQtyField: true,
    defaultUnit: 'MB',
    statusOptions: ['PRIVATE', 'SHARED_TEAM', 'SHARED_ORG', 'ARCHIVED'],
    fields: [
      { key: 'driveScope', label: 'Drive Scope', type: 'select', options: ['My Drive', 'Shared Organisation Drive', 'Department Vault'] },
      { key: 'folder', label: 'Folder Path', type: 'text' },
      { key: 'fileType', label: 'File Format', type: 'select', options: ['PDF', 'XLSX', 'DOCX', 'PNG/JPG', 'ZIP'] },
      { key: 'sharedWith', label: 'Shared With', type: 'text' },
    ],
  },
  {
    key: 'suite_file_ago',
    index: 10,
    label: 'File AGO (Secure Transfer)',
    shortLabel: 'File AGO',
    category: 'Document & Digital Workspace',
    description: 'Encrypted large-file transfer portal with expiry links and download audit trails.',
    codePrefix: 'FAG',
    requiresMakerChecker: false,
    hasQtyField: true,
    defaultUnit: 'MB',
    statusOptions: ['ACTIVE_LINK', 'DOWNLOADED', 'EXPIRED', 'REVOKED'],
    fields: [
      { key: 'recipientEmail', label: 'Recipient (External/Internal)', type: 'text', required: true },
      { key: 'encryption', label: 'Encryption Standard', type: 'select', options: ['AES-256-GCM', 'TLS 1.3 + AES-256'] },
      { key: 'downloadLimit', label: 'Max Downloads', type: 'number' },
      { key: 'expiresOn', label: 'Link Expiry Date', type: 'date' },
    ],
  },
  {
    key: 'suite_eroom',
    index: 11,
    label: 'E-Room (Audit Room)',
    shortLabel: 'E-Room',
    category: 'Document & Digital Workspace',
    description: 'Virtual secure deal and regulatory audit room with watermarked view-only access and folder permissions.',
    codePrefix: 'ERM',
    requiresMakerChecker: true,
    statusOptions: ['PREPARING', 'OPEN_WATERMARKED', 'FROZEN', 'CLOSED'],
    fields: [
      { key: 'roomType', label: 'Room Purpose', type: 'select', options: ['FDA / WHO Inspection', 'ISO Audit', 'Investor Due Diligence', 'Vendor Qualification'] },
      { key: 'externalParty', label: 'External Auditor / Agency', type: 'text', required: true },
      { key: 'watermarkText', label: 'Dynamic Watermark', type: 'text' },
      { key: 'accessWindow', label: 'Access Window', type: 'text' },
    ],
  },
  {
    key: 'suite_eleaflet',
    index: 12,
    label: 'E-Leaflet (ePI / Inserts)',
    shortLabel: 'E-Leaflet',
    category: 'Document & Digital Workspace',
    description: 'Electronic Product Information manager for regulatory artwork, patient leaflets, QR inserts, and version approvals.',
    codePrefix: 'EPI',
    requiresMakerChecker: true,
    statusOptions: ['ARTWORK_DRAFT', 'RA_REVIEW', 'APPROVED', 'LIVE_QR', 'RETIRED'],
    fields: [
      { key: 'productName', label: 'Product / SKU', type: 'text', required: true },
      { key: 'marketCountry', label: 'Market / Language', type: 'text', required: true },
      { key: 'artworkCode', label: 'Artwork Code', type: 'text' },
      { key: 'qrSlug', label: 'QR Insert Link ID', type: 'text' },
    ],
  },

  // C. Communication & Collaboration (13-15)
  {
    key: 'suite_email',
    index: 13,
    label: 'Email (Enterprise Inbox)',
    shortLabel: 'Email',
    category: 'Communication & Collaboration',
    description: 'Integrated enterprise webmail inbox linked to organizational workflows and notification triggers.',
    codePrefix: 'EML',
    requiresMakerChecker: false,
    statusOptions: ['UNREAD', 'OPEN', 'SENT', 'ACTION_REQUIRED', 'ARCHIVED'],
    fields: [
      { key: 'fromParty', label: 'From / Sender', type: 'text', required: true },
      { key: 'toParty', label: 'To / Recipients', type: 'text', required: true },
      { key: 'workflowRef', label: 'Linked ERP Ref (PO/CAPA/SO)', type: 'text' },
      { key: 'bodyPreview', label: 'Message Content', type: 'textarea' },
    ],
  },
  {
    key: 'suite_email_archive',
    index: 14,
    label: 'Email Archival',
    shortLabel: 'Email Archive',
    category: 'Communication & Collaboration',
    description: 'Immutable, searchable compliance archive of organizational emails with retention policies and legal hold flags.',
    codePrefix: 'EMA',
    requiresMakerChecker: false,
    statusOptions: ['IMMUTABLE_STORED', 'LEGAL_HOLD', 'AUDIT_EXPORTED'],
    actionLabel: 'Toggle Legal Hold',
    fields: [
      { key: 'sender', label: 'Original Sender', type: 'text', required: true },
      { key: 'recipient', label: 'Original Recipient', type: 'text', required: true },
      { key: 'retentionYears', label: 'Retention Period (Yrs)', type: 'number' },
      { key: 'archiveHash', label: 'Integrity Digest', type: 'text' },
    ],
  },
  {
    key: 'suite_vconnect',
    index: 15,
    label: 'VCONNECT (Hub)',
    shortLabel: 'VCONNECT',
    category: 'Communication & Collaboration',
    description: 'Unified internal communication hub with channels, direct messaging, announcements, and meeting links.',
    codePrefix: 'VCN',
    requiresMakerChecker: false,
    statusOptions: ['LIVE', 'ANNOUNCEMENT', 'SCHEDULED_MEET', 'RESOLVED'],
    fields: [
      { key: 'channel', label: 'Channel / Group', type: 'select', options: ['#plant-ops', '#qa-release', '#supply-chain', '#hr-notices', '#executive-brief'] },
      { key: 'messageType', label: 'Type', type: 'select', options: ['Announcement', 'Team Update', 'Direct Note', 'Meeting Link'] },
      { key: 'meetingUrl', label: 'Meeting Room / Ref', type: 'text' },
      { key: 'content', label: 'Message / Update', type: 'textarea' },
    ],
  },

  // D. Quality, Regulatory, Lab & Safety Compliance (16-20)
  {
    key: 'suite_lims',
    index: 16,
    label: 'LIMS (Lab Mgmt)',
    shortLabel: 'LIMS',
    category: 'Quality, Lab & Safety',
    description: 'Sample registration, AR number generation, QC test execution, calibration checks, OOS alerts, and CoA generation.',
    codePrefix: 'LIMS',
    requiresMakerChecker: true,
    linkedCoreModule: 'qm',
    hasQtyField: true,
    defaultUnit: '%',
    statusOptions: ['REGISTERED', 'IN_ANALYSIS', 'OOS_ALERT', 'PASS_PENDING_QA', 'COA_RELEASED'],
    fields: [
      { key: 'arNumber', label: 'A.R. Number', type: 'text', required: true },
      { key: 'batchNumber', label: 'Batch / Lot No.', type: 'text', required: true },
      { key: 'potencyAssay', label: 'Assay / Potency (%)', type: 'decimal' },
      { key: 'instrumentId', label: 'Instrument / Balance ID', type: 'text' },
      { key: 'testSummary', label: 'Test Results & Spec', type: 'textarea' },
    ],
  },
  {
    key: 'suite_trackwise',
    index: 17,
    label: 'Track Wise (QMS)',
    shortLabel: 'Track Wise',
    category: 'Quality, Lab & Safety',
    description: 'Enterprise QMS for Deviations, CAPAs, Change Controls, Market Complaints, and Audit Observations.',
    codePrefix: 'TWQ',
    requiresMakerChecker: true,
    linkedCoreModule: 'qm',
    statusOptions: ['OPEN', 'INVESTIGATION', 'CAPA_IN_PROGRESS', 'QA_VERIFICATION', 'CLOSED'],
    fields: [
      { key: 'recordType', label: 'QMS Record Type', type: 'select', options: ['Deviation', 'CAPA', 'Change Control', 'Market Complaint', 'Audit Observation'] },
      { key: 'severity', label: 'Criticality', type: 'select', options: ['Minor', 'Major', 'Critical'] },
      { key: 'rootCause', label: 'Root Cause / 5-Why', type: 'textarea' },
      { key: 'linkedBatch', label: 'Linked Batch / Area', type: 'text' },
    ],
  },
  {
    key: 'suite_komrisk',
    index: 18,
    label: 'KOMRISK (Compliance)',
    shortLabel: 'KOMRISK',
    category: 'Quality, Lab & Safety',
    description: 'Statutory, regulatory, and legal compliance tracker for laws, license renewals, filing dates, and risk scores.',
    codePrefix: 'KMR',
    requiresMakerChecker: true,
    statusOptions: ['COMPLIANT', 'DUE_SOON', 'OVERDUE', 'UNDER_FILING', 'RENEWED'],
    fields: [
      { key: 'jurisdiction', label: 'Jurisdiction / Body', type: 'select', options: ['Central (India)', 'State (Pollution/Factory)', 'CDSCO / FDA', 'GST / Income Tax', 'Labour Law', 'International'] },
      { key: 'actName', label: 'Act / License / Filing', type: 'text', required: true },
      { key: 'riskScore', label: 'Risk Score (1-100)', type: 'number' },
      { key: 'evidenceRef', label: 'Filing / Certificate Ref', type: 'text' },
    ],
  },
  {
    key: 'suite_isafe',
    index: 19,
    label: 'ISAFE Tracker (EHS)',
    shortLabel: 'ISAFE',
    category: 'Quality, Lab & Safety',
    description: 'EHS incident reporting, near-miss logs, Permit to Work (PTW), safety inspections, and PPE compliance.',
    codePrefix: 'EHS',
    requiresMakerChecker: true,
    statusOptions: ['REPORTED', 'PTW_ISSUED', 'UNDER_REVIEW', 'CORRECTED', 'CLOSED'],
    fields: [
      { key: 'entryType', label: 'EHS Entry Type', type: 'select', options: ['Near Miss', 'Safety Incident', 'Permit to Work (PTW)', 'Safety Inspection', 'PPE Audit'] },
      { key: 'plantArea', label: 'Plant Zone / Block', type: 'text', required: true },
      { key: 'riskLevel', label: 'Risk Level', type: 'select', options: ['Low', 'Medium', 'High', 'Stop Work'] },
      { key: 'mitigation', label: 'Control Measures / Notes', type: 'textarea' },
    ],
  },
  {
    key: 'suite_rfxcel',
    index: 20,
    label: 'RFXCEL Track & Trace',
    shortLabel: 'RFXCEL',
    category: 'Quality, Lab & Safety',
    description: 'End-to-end serialization and traceability (primary/secondary/tertiary aggregation, EPCIS events, recall genealogy).',
    codePrefix: 'RFX',
    requiresMakerChecker: true,
    statusOptions: ['COMMISSIONED', 'AGGREGATED', 'SHIPPED_EPCIS', 'VERIFIED', 'RECALL_HOLD'],
    hasQtyField: true,
    defaultUnit: 'Packs',
    fields: [
      { key: 'gtin', label: 'GTIN / Product Code', type: 'text', required: true },
      { key: 'batchNumber', label: 'Batch / Lot No.', type: 'text', required: true },
      { key: 'epcisEvent', label: 'EPCIS Event', type: 'select', options: ['Commissioning', 'Aggregation (Case/Pallet)', 'Shipping', 'Decommissioning', 'Recall Trace'] },
      { key: 'serialRange', label: 'Serial Range / SSCC', type: 'text' },
    ],
  },

  // E. Project, Operations & Supply Chain Execution (21-24)
  {
    key: 'suite_project_tracker',
    index: 21,
    label: 'Project Tracker',
    shortLabel: 'Proj Tracker',
    category: 'Project, Ops & Supply Chain',
    description: 'Cross-functional project milestones, task status tracking, resource assignments, and blocker escalation.',
    codePrefix: 'PRJ',
    requiresMakerChecker: false,
    hasQtyField: true,
    defaultUnit: '%',
    statusOptions: ['NOT_STARTED', 'ON_TRACK', 'AT_RISK', 'BLOCKED', 'COMPLETED'],
    fields: [
      { key: 'workstream', label: 'Workstream / Function', type: 'text', required: true },
      { key: 'assignee', label: 'Task Owner', type: 'text' },
      { key: 'milestone', label: 'Milestone Name', type: 'text' },
      { key: 'blocker', label: 'Blocker / Escalation Note', type: 'textarea' },
    ],
  },
  {
    key: 'suite_pms',
    index: 22,
    label: 'PROJECT MANAGMENT SYSTEM',
    shortLabel: 'PMS',
    category: 'Project, Ops & Supply Chain',
    description: 'Enterprise project lifecycle management: Work Breakdown Structure (WBS), budgets, dependencies, and deliverable sign-offs.',
    codePrefix: 'PMS',
    requiresMakerChecker: true,
    linkedCoreModule: 'ps',
    hasAmountField: true,
    statusOptions: ['INITIATION', 'PLANNING', 'EXECUTION', 'SIGN_OFF_PENDING', 'CLOSED'],
    fields: [
      { key: 'wbsCode', label: 'WBS Code', type: 'text', required: true },
      { key: 'phase', label: 'Lifecycle Phase', type: 'select', options: ['Initiation', 'WBS Planning', 'Execution', 'UAT / Commissioning', 'Handover'] },
      { key: 'dependencies', label: 'Predecessor Dependencies', type: 'text' },
      { key: 'deliverable', label: 'Key Deliverable', type: 'textarea' },
    ],
  },
  {
    key: 'suite_export_freight',
    index: 23,
    label: 'Export Freight',
    shortLabel: 'Export Freight',
    category: 'Project, Ops & Supply Chain',
    description: 'International logistics, Commercial Invoices, Packing Lists, Shipping Bills, containers, CHA, and customs/E-Way Bill.',
    codePrefix: 'EXP',
    requiresMakerChecker: true,
    linkedCoreModule: 'sd',
    hasAmountField: true,
    hasQtyField: true,
    defaultUnit: 'KG',
    statusOptions: ['BOOKED', 'STUFFING', 'CUSTOMS_CLEARED', 'IN_TRANSIT', 'DELIVERED'],
    fields: [
      { key: 'containerNo', label: 'Container / AWB No.', type: 'text', required: true },
      { key: 'shippingBillNo', label: 'Shipping Bill / E-Way No.', type: 'text' },
      { key: 'destinationPort', label: 'Destination Port & Country', type: 'text', required: true },
      { key: 'chaAgent', label: 'CHA / Freight Forwarder', type: 'text' },
      { key: 'incoterm', label: 'Incoterm', type: 'select', options: ['FOB', 'CIF', 'DDP', 'EXW', 'CFR'] },
    ],
  },
  {
    key: 'suite_master_sheet',
    index: 24,
    label: 'Master Sheet',
    shortLabel: 'Master Sheet',
    category: 'Project, Ops & Supply Chain',
    description: 'Centralized master data grid consolidating active SKUs/Materials, Vendors, Customers, Equipment, and SOPs.',
    codePrefix: 'MST',
    requiresMakerChecker: true,
    hasAmountField: true,
    statusOptions: ['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'LOCKED'],
    fields: [
      { key: 'entityType', label: 'Master Domain', type: 'select', options: ['SKU / Material', 'Vendor', 'Customer', 'Equipment', 'SOP Control'] },
      { key: 'masterCode', label: 'Master Code', type: 'text', required: true },
      { key: 'uomOrClass', label: 'UOM / Classification', type: 'text' },
      { key: 'notes', label: 'Governance Notes', type: 'textarea' },
    ],
  },

  // F. HR, Workforce & Learning (25-28)
  {
    key: 'suite_attendance',
    index: 25,
    label: 'Attendance',
    shortLabel: 'Attendance',
    category: 'HR, Workforce & Learning',
    description: 'Shift rosters, biometric/geo-tagged punch logs, leave balances, overtime math, and monthly payroll lock.',
    codePrefix: 'ATT',
    requiresMakerChecker: true,
    linkedCoreModule: 'hcm',
    hasQtyField: true,
    defaultUnit: 'Hrs',
    statusOptions: ['PRESENT', 'SHIFT_PLANNED', 'OVERTIME_PENDING', 'LOCKED_PAYROLL', 'REGULARIZED'],
    actionLabel: 'Lock for Payroll',
    fields: [
      { key: 'empCode', label: 'Employee Code', type: 'text', required: true },
      { key: 'shiftName', label: 'Shift Roster', type: 'select', options: ['General (09:00-18:00)', 'Shift A (06:00-14:00)', 'Shift B (14:00-22:00)', 'Shift C (22:00-06:00)'] },
      { key: 'punchSource', label: 'Punch Source', type: 'select', options: ['Biometric', 'Geo-Tagged Mobile', 'Manual Regularized'] },
      { key: 'overtimeHrs', label: 'Overtime Hours', type: 'decimal' },
    ],
  },
  {
    key: 'suite_my_setu',
    index: 26,
    label: 'My Setu (ESS Portal)',
    shortLabel: 'My Setu',
    category: 'HR, Workforce & Learning',
    description: 'Employee Self-Service portal for payslips, tax declarations, leave/travel requests, HR letters, and helpdesk queries.',
    codePrefix: 'STU',
    requiresMakerChecker: false,
    linkedCoreModule: 'hcm',
    hasAmountField: true,
    statusOptions: ['SUBMITTED', 'IN_REVIEW', 'APPROVED', 'COMPLETED', 'REJECTED'],
    fields: [
      { key: 'requestType', label: 'ESS Request Type', type: 'select', options: ['Payslip Download', 'Tax Declaration (80C/HRA)', 'Travel Reimbursement', 'HR Letter', 'Leave Query', 'Helpdesk'] },
      { key: 'empCode', label: 'Employee Code', type: 'text', required: true },
      { key: 'financialYear', label: 'FY / Period', type: 'text' },
      { key: 'details', label: 'Request Details', type: 'textarea' },
    ],
  },
  {
    key: 'suite_elearning',
    index: 27,
    label: 'E-Learning Module',
    shortLabel: 'E-Learning',
    category: 'HR, Workforce & Learning',
    description: 'Time-bound SOP reading, role-based training assignments, quizzes, and training matrix compliance records.',
    codePrefix: 'LRN',
    requiresMakerChecker: false,
    linkedCoreModule: 'training',
    hasQtyField: true,
    defaultUnit: '%',
    statusOptions: ['ASSIGNED', 'IN_PROGRESS', 'ASSESSMENT_PASSED', 'RETRAINING_DUE'],
    fields: [
      { key: 'courseCode', label: 'Course / SOP Code', type: 'text', required: true },
      { key: 'targetRole', label: 'Target Role / Dept', type: 'text' },
      { key: 'passMark', label: 'Pass Score (%)', type: 'number' },
      { key: 'curriculum', label: 'Learning Objectives', type: 'textarea' },
    ],
  },
  {
    key: 'suite_goal_mgmt',
    index: 28,
    label: 'Polymorphic Goal Management',
    shortLabel: 'Goal Mgmt',
    category: 'HR, Workforce & Learning',
    description: 'Dynamic OKR & KPI performance management adapting metrics automatically by department and role tier (Operator to CEO).',
    codePrefix: 'OKR',
    requiresMakerChecker: true,
    hasQtyField: true,
    defaultUnit: '%',
    statusOptions: ['DRAFT', 'ACTIVE', 'SELF_APPRAISED', 'REVIEWED', 'CALIBRATED'],
    fields: [
      { key: 'roleTier', label: 'Role Tier', type: 'select', options: ['L1-L3 Operator/Officer', 'L4-L6 Executive/Manager', 'L7-L9 AGM/DGM', 'L10-L12 VP/CXO/CEO'] },
      { key: 'kpiMetric', label: 'Dynamic KPI / OKR Metric', type: 'text', required: true },
      { key: 'targetValue', label: 'Target Benchmark', type: 'text', required: true },
      { key: 'weightagePct', label: 'Weightage (%)', type: 'decimal' },
    ],
  },

  // G. Business Intelligence, AI & Knowledge (29-32)
  {
    key: 'suite_bi',
    index: 29,
    label: 'BI (Business Intelligence)',
    shortLabel: 'BI Analytics',
    category: 'BI, AI & Knowledge',
    description: 'Interactive executive and departmental KPI dashboards with drill-downs across Finance, QA/QC, Production, HR, and SCM.',
    codePrefix: 'BI',
    requiresMakerChecker: false,
    statusOptions: ['LIVE', 'SCHEDULED', 'PINNED'],
    fields: [
      { key: 'domain', label: 'Analytics Domain', type: 'select', options: ['Executive', 'Finance', 'QA/QC', 'Production', 'Supply Chain', 'HR'] },
      { key: 'chartType', label: 'Visual Type', type: 'select', options: ['KPI Trend', 'Drill-Down Bar', 'Variance Scorecard'] },
      { key: 'metricQuery', label: 'Metric Definition', type: 'textarea' },
    ],
  },
  {
    key: 'suite_insight',
    index: 30,
    label: 'Insight (Anomalies)',
    shortLabel: 'Insight',
    category: 'BI, AI & Knowledge',
    description: 'Operational anomaly detection, trend analytics, and bottleneck alerts (overdue approvals, calibrations, slow stock).',
    codePrefix: 'INS',
    requiresMakerChecker: false,
    statusOptions: ['ACTIVE_ALERT', 'ACKNOWLEDGED', 'RESOLVED'],
    fields: [
      { key: 'anomalyType', label: 'Anomaly Category', type: 'select', options: ['Overdue Approval >48h', 'Low/Slow Stock', 'Calibration Due', 'Expiry Risk', 'Login Security'] },
      { key: 'impact', label: 'Impact Level', type: 'select', options: ['Low', 'Medium', 'High', 'Critical'] },
      { key: 'recommendation', label: 'Recommended Action', type: 'textarea' },
    ],
  },
  {
    key: 'suite_gpt',
    index: 31,
    label: 'GPT (ALL Module)',
    shortLabel: 'GPT Copilot',
    category: 'BI, AI & Knowledge',
    description: 'Context-aware AI Copilot embedded across all 32 modules respecting Organisation_ID and Privilege Matrix.',
    codePrefix: 'GPT',
    requiresMakerChecker: false,
    statusOptions: ['ACTIVE', 'SAVED_PROMPT', 'SHARED'],
    fields: [
      { key: 'targetModule', label: 'Module Scope', type: 'text' },
      { key: 'promptTemplate', label: 'Saved Prompt Template', type: 'textarea', required: true },
    ],
  },
  {
    key: 'suite_faq',
    index: 32,
    label: 'FAQ (Knowledge Base)',
    shortLabel: 'FAQ',
    category: 'BI, AI & Knowledge',
    description: 'Searchable, role-filtered knowledge base and interactive troubleshooting guide covering every module and workflow.',
    codePrefix: 'FAQ',
    requiresMakerChecker: false,
    statusOptions: ['PUBLISHED', 'DRAFT', 'REVIEW_DUE'],
    fields: [
      { key: 'topicCategory', label: 'Topic Category', type: 'select', options: ['Security & IT', 'Docs & EDMS', 'QA/LIMS & QMS', 'Supply Chain', 'HR & Payroll', 'BI & AI'] },
      { key: 'question', label: 'Question / Title', type: 'text', required: true },
      { key: 'answer', label: 'Step-by-Step Solution', type: 'textarea', required: true },
    ],
  },
];

export const SUITE_MODULE_MAP: Record<SuiteModuleKey, SuiteModuleDefinition> =
  ENTERPRISE_SUITE_MODULES.reduce(
    (acc, def) => {
      acc[def.key] = def;
      return acc;
    },
    {} as Record<SuiteModuleKey, SuiteModuleDefinition>
  );

export const SUITE_MODULE_KEYS: SuiteModuleKey[] = ENTERPRISE_SUITE_MODULES.map((m) => m.key);

export function isSuiteModuleKey(key: string): key is SuiteModuleKey {
  return key in SUITE_MODULE_MAP;
}

export const SUITE_FAQ_ENTRIES: Array<{
  id: string;
  category: string;
  question: string;
  answer: string;
  relatedModule: ModuleKey;
}> = [
  {
    id: 'faq-1',
    category: 'Security & IT',
    question: 'How does the 3-attempt password lockout and PAM360 check-out work?',
    answer: 'After 3 consecutive wrong passwords, accounts lock for 3 hours automatically. Use AD Audit Plus to review lockout events, and Admin RBAC to unlock verified users. PAM360 credentials remain masked and require time-bound check-out with Maker-Checker approval.',
    relatedModule: 'suite_pam360',
  },
  {
    id: 'faq-2',
    category: 'Security & IT',
    question: 'How do I start an audited remote Screen Sharing session?',
    answer: 'Open Screen Sharing, click "+ Add Record" or start a session to generate a unique SCR-XXXX-XXXX code, confirm user consent, and share the code with the authorized IT engineer. All start/end events are written to the immutable audit trail.',
    relatedModule: 'suite_screen_share',
  },
  {
    id: 'faq-3',
    category: 'Docs & EDMS',
    question: 'What is the difference between DMS, EDMS, Drive, File AGO, and E-Room?',
    answer: 'DMS stores general business records with version history; EDMS enforces 21 CFR Part 11 / Annex 11 controlled lifecycles (SOPs/STPs/BMR templates) with e-signatures; Drive handles team cloud files; File AGO handles encrypted large external transfers with expiry links; E-Room creates watermarked read-only audit rooms for inspectors.',
    relatedModule: 'suite_edms',
  },
  {
    id: 'faq-4',
    category: 'QA/LIMS & QMS',
    question: 'Why cannot the same user approve an EDMS SOP or Track Wise CAPA they created?',
    answer: 'Maker-Checker Separation of Duties (SoD) strictly prevents any user from approving records they created or last modified. An independent authorized Reviewer/Approver with Approve privilege must sign off.',
    relatedModule: 'suite_trackwise',
  },
  {
    id: 'faq-5',
    category: 'QA/LIMS & QMS',
    question: 'How are OOS alerts and CoAs handled in LIMS and RFXCEL?',
    answer: 'LIMS tracks A.R. numbers, potency/assay decimals, instrument IDs, and OOS alerts linked to QA release. RFXCEL maps GTIN, EPCIS events, and SSCC serial ranges from primary packs to pallets for instant recall genealogy.',
    relatedModule: 'suite_lims',
  },
  {
    id: 'faq-6',
    category: 'Supply Chain',
    question: 'What data appears in the centralized Master Sheet?',
    answer: 'Master Sheet aggregates live Materials/SKUs, Vendors, Customers, Equipment, and SOPs strictly filtered by your Organisation_ID and View privileges. Print/Excel exports honor the Print privilege and carry a DEMO watermark in Guest Mode.',
    relatedModule: 'suite_master_sheet',
  },
  {
    id: 'faq-7',
    category: 'HR & Payroll',
    question: 'How does Polymorphic Goal Management adapt across roles?',
    answer: 'OKR/KPI templates adapt automatically by role tier: Operators track safety/yield/SOP adherence, Managers track SLA/budget/quality metrics, and CXOs track margin, compliance readiness, and strategic milestones.',
    relatedModule: 'suite_goal_mgmt',
  },
  {
    id: 'faq-8',
    category: 'BI & AI',
    question: 'Can GPT (ALL Module) leak data from another organisation or restricted module?',
    answer: 'No. Every GPT/Sahayak query passes through the server-side tenant filter and 6-flag Privilege Matrix (View/Add/Edit/Delete/Print/Approve) before reaching the model, so restricted financials, payroll, or other organisations are never exposed.',
    relatedModule: 'suite_gpt',
  },
];

export function buildSampleSuiteSeeds(orgId: string): Array<{ moduleKey: SuiteModuleKey; seed: SuiteRecordSeed }> {
  const futureDate = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };
  return [
    {
      moduleKey: 'suite_ams',
      seed: {
        title: `Privileged QA Approver Access — ${orgId}`,
        ownerName: 'Rohan Mehta',
        department: 'Quality Assurance',
        status: 'IN_REVIEW',
        dueDate: futureDate(5),
        data: { targetUser: 'ananya.qa', requestedRole: 'QM Approve / Track Wise QA', accessType: 'Privileged', justification: 'Annual backup QA release reviewer assignment.' },
      },
    },
    {
      moduleKey: 'suite_ams',
      seed: {
        title: 'Warehouse Officer Handheld Scanner Role',
        ownerName: 'Suresh Iyer',
        department: 'Warehouse',
        status: 'APPROVED',
        dueDate: futureDate(30),
        data: { targetUser: 'vikram.wh', requestedRole: 'WM + RFXCEL Scan', accessType: 'Standard', justification: 'GRN bin transfer and serialization verification.' },
      },
    },
    {
      moduleKey: 'suite_pam360',
      seed: {
        title: 'Production ERP Database Root Credential',
        ownerName: 'IT SecOps Lead',
        department: 'IT Infrastructure',
        status: 'AVAILABLE',
        dueDate: futureDate(45),
        data: { resourceName: 'erp-prod-db-01', accountName: 'db_admin_vault', vaultSecretRef: 'vault://erp-prod-db-01/root', checkoutHours: 2, environment: 'Production' },
      },
    },
    {
      moduleKey: 'suite_pam360',
      seed: {
        title: 'LIMS Instrument Gateway Admin',
        ownerName: 'IT SecOps Lead',
        department: 'IT Infrastructure',
        status: 'ROTATION_DUE',
        dueDate: futureDate(3),
        data: { resourceName: 'lims-gw-02', accountName: 'svc_lims_admin', vaultSecretRef: 'vault://lims-gw-02/admin', checkoutHours: 1, environment: 'Validation' },
      },
    },
    {
      moduleKey: 'suite_ad_audit',
      seed: {
        title: 'Account Lockout Alert (3 Failed Attempts)',
        ownerName: 'Security Monitor',
        department: 'IT Security',
        status: 'UNDER_INVESTIGATION',
        dueDate: futureDate(1),
        data: { eventType: 'ACCOUNT_LOCKOUT_3H', sourceIp: '10.24.18.42', severity: 'HIGH', remarks: 'User locked for 3 hours after repeated wrong password entry.' },
      },
    },
    {
      moduleKey: 'suite_manage_engine',
      seed: {
        title: 'Zebra ZPL Thermal Printer Ribbon Jam — Line 2',
        ownerName: 'IT Helpdesk',
        department: 'IT Support',
        status: 'IN_PROGRESS',
        dueDate: futureDate(1),
        data: { ticketType: 'Hardware Issue', assetTag: 'PRT-WH-004', priority: 'P2 - 4h', resolution: 'Technician inspecting printhead calibration.' },
      },
    },
    {
      moduleKey: 'suite_manage_engine',
      seed: {
        title: 'Quarterly Security Patch Rollout (Workstations)',
        ownerName: 'IT Infra',
        department: 'IT Infrastructure',
        status: 'OPEN',
        dueDate: futureDate(7),
        data: { ticketType: 'Software Patch', assetTag: 'WS-FLEET-48', priority: 'P3 - 24h', resolution: 'Scheduled during Sunday maintenance window.' },
      },
    },
    {
      moduleKey: 'suite_citrix',
      seed: {
        title: 'Validated ERP Remote Workspace',
        ownerName: 'IT Infra',
        department: 'IT Infrastructure',
        status: 'ONLINE',
        data: { appName: 'Dharmendra ERP Desktop', gatewayCluster: 'CTX-GW-MUM-01', maxSessions: 120, protocol: 'HDX / ICA' },
      },
    },
    {
      moduleKey: 'suite_screen_share',
      seed: {
        title: 'Remote Balance RS-232 Driver Support',
        ownerName: 'IT Support',
        department: 'IT Support',
        status: 'ENDED',
        data: { sessionCode: 'SCR-4821-9034', supportAgent: 'Nikhil Verma', purpose: 'Verify weighing balance serial baud rate on Dispensing Terminal 1', consentCaptured: 'YES' },
      },
    },
    {
      moduleKey: 'suite_dms',
      seed: {
        title: 'Annual Vendor Master Service Agreement',
        ownerName: 'Legal Desk',
        department: 'Procurement',
        status: 'PUBLISHED',
        version: 'v2.1',
        data: { folderPath: '/Legal/Contracts/2026', docCategory: 'Contract', tags: 'MSA, Vendor, Annual', summary: 'Signed renewal covering supply SLA and quality terms.' },
      },
    },
    {
      moduleKey: 'suite_edms',
      seed: {
        title: 'SOP-QA-014 Data Integrity & ALCOA+ Controls',
        ownerName: 'QA Documentation',
        department: 'Quality Assurance',
        status: 'EFFECTIVE',
        version: 'v4.0',
        dueDate: futureDate(180),
        data: { docType: 'SOP', effectiveDate: futureDate(-20), reviewCycleMonths: 24, changeReason: 'Aligned with FDA 21 CFR Part 11 and EU Annex 11 audit hash chaining.' },
      },
    },
    {
      moduleKey: 'suite_edms',
      seed: {
        title: 'STP-QC-089 Analytical Assay Procedure',
        ownerName: 'QC Manager',
        department: 'Quality Control',
        status: 'UNDER_REVIEW',
        version: 'v3.2',
        dueDate: futureDate(14),
        data: { docType: 'STP', effectiveDate: futureDate(14), reviewCycleMonths: 12, changeReason: 'Updated HPLC system suitability criteria per USP monograph.' },
      },
    },
    {
      moduleKey: 'suite_drive',
      seed: {
        title: 'FY26 Plant Capacity Planning Workbook.xlsx',
        ownerName: 'Operations PMO',
        department: 'Production',
        status: 'SHARED_ORG',
        quantity: 4.8,
        unit: 'MB',
        data: { driveScope: 'Shared Organisation Drive', folder: '/Operations/Planning', fileType: 'XLSX', sharedWith: 'Department Heads' },
      },
    },
    {
      moduleKey: 'suite_file_ago',
      seed: {
        title: 'Regulatory Dossier CTD Module 3 Package',
        ownerName: 'Regulatory Affairs',
        department: 'Regulatory',
        status: 'ACTIVE_LINK',
        quantity: 142.5,
        unit: 'MB',
        dueDate: futureDate(10),
        data: { recipientEmail: 'ra-submission@partner.example', encryption: 'AES-256-GCM', downloadLimit: 3, expiresOn: futureDate(10) },
      },
    },
    {
      moduleKey: 'suite_eroom',
      seed: {
        title: 'WHO GMP & ISO 9001 Surveillance Audit Room',
        ownerName: 'QA Head',
        department: 'Quality Assurance',
        status: 'OPEN_WATERMARKED',
        dueDate: futureDate(21),
        data: { roomType: 'ISO Audit', externalParty: 'Lead External Auditor', watermarkText: `CONFIDENTIAL · ${orgId} · VIEW ONLY`, accessWindow: '14 Days' },
      },
    },
    {
      moduleKey: 'suite_eleaflet',
      seed: {
        title: 'Paracetamol 500mg Tablets — Patient e-Leaflet',
        ownerName: 'RA Artwork Lead',
        department: 'Regulatory',
        status: 'LIVE_QR',
        version: 'v5.0',
        data: { productName: 'Paracetamol 500mg IP', marketCountry: 'India (EN / HI)', artworkCode: 'ART-PCM-500-05', qrSlug: 'epi-pcm500-v5' },
      },
    },
    {
      moduleKey: 'suite_email',
      seed: {
        title: 'Vendor Delivery Schedule Confirmation — PO Review',
        ownerName: 'Procurement Desk',
        department: 'Procurement',
        status: 'ACTION_REQUIRED',
        data: { fromParty: 'supply@vendor.example', toParty: 'procurement@erp.local', workflowRef: 'PO-2026-001', bodyPreview: 'Confirming dispatch schedule with CoA and E-Way Bill attached.' },
      },
    },
    {
      moduleKey: 'suite_email_archive',
      seed: {
        title: 'QA Batch Release Decision Archive Record',
        ownerName: 'Compliance Vault',
        department: 'Quality Assurance',
        status: 'LEGAL_HOLD',
        legalHold: true,
        data: { sender: 'qa.head@erp.local', recipient: 'dispatch@erp.local', retentionYears: 10, archiveHash: 'sha256:9f2c...81e4' },
      },
    },
    {
      moduleKey: 'suite_vconnect',
      seed: {
        title: 'Daily Shift Handover & Production Huddle',
        ownerName: 'Plant Head',
        department: 'Production',
        status: 'SCHEDULED_MEET',
        data: { channel: '#plant-ops', messageType: 'Meeting Link', meetingUrl: 'meet://daily-shift-handover', content: 'Review active eBMRs, QC holds, and urgent dispatch priorities at 08:30 AM.' },
      },
    },
    {
      moduleKey: 'suite_lims',
      seed: {
        title: 'API Raw Material Potency & LOD Assay',
        ownerName: 'QC Analyst',
        department: 'Quality Control',
        status: 'PASS_PENDING_QA',
        quantity: 99.62,
        unit: '%',
        dueDate: futureDate(2),
        data: { arNumber: 'AR-2026-1042', batchNumber: 'RM-PCM-882', potencyAssay: 99.62, instrumentId: 'HPLC-01 / BAL-A01', testSummary: 'Assay 99.62% (Spec 99.0–101.0%), LOD 0.24% (NMT 0.5%). Within limits.' },
      },
    },
    {
      moduleKey: 'suite_lims',
      seed: {
        title: 'Purified Water Conductivity Trending',
        ownerName: 'Micro QC Lab',
        department: 'Quality Control',
        status: 'COA_RELEASED',
        quantity: 0.94,
        unit: 'uS/cm',
        data: { arNumber: 'AR-2026-1045', batchNumber: 'PW-LOOP-01', potencyAssay: 0.94, instrumentId: 'COND-METER-02', testSummary: 'Conductivity 0.94 uS/cm at 25°C. Compliant.' },
      },
    },
    {
      moduleKey: 'suite_trackwise',
      seed: {
        title: 'Line 2 Humidity Excursion During Compression',
        ownerName: 'QA Investigator',
        department: 'Quality Assurance',
        status: 'CAPA_IN_PROGRESS',
        dueDate: futureDate(12),
        data: { recordType: 'Deviation', severity: 'Major', rootCause: 'AHU dehumidifier damper valve lag detected during shift change.', linkedBatch: 'BCH-2026-114' },
      },
    },
    {
      moduleKey: 'suite_komrisk',
      seed: {
        title: 'Factory License & SPCB Consent Renewal',
        ownerName: 'Compliance Officer',
        department: 'Legal & Compliance',
        status: 'DUE_SOON',
        dueDate: futureDate(28),
        data: { jurisdiction: 'State (Pollution/Factory)', actName: 'Air & Water Consent Renewal (CTO)', riskScore: 72, evidenceRef: 'CTO-REF-2026-88' },
      },
    },
    {
      moduleKey: 'suite_isafe',
      seed: {
        title: 'Hot Work Permit — Utility Boiler Welding',
        ownerName: 'EHS Officer',
        department: 'EHS & Safety',
        status: 'PTW_ISSUED',
        dueDate: futureDate(1),
        data: { entryType: 'Permit to Work (PTW)', plantArea: 'Utility Block B', riskLevel: 'High', mitigation: 'Fire watch stationed, gas detector active, full PPE verified.' },
      },
    },
    {
      moduleKey: 'suite_rfxcel',
      seed: {
        title: 'Tertiary Pallet Aggregation & EPCIS Dispatch',
        ownerName: 'Serialization Lead',
        department: 'Warehouse',
        status: 'AGGREGATED',
        quantity: 2400,
        unit: 'Packs',
        data: { gtin: '08901234567890', batchNumber: 'FG-2026-409', epcisEvent: 'Aggregation (Case/Pallet)', serialRange: 'SSCC 18901234000010421' },
      },
    },
    {
      moduleKey: 'suite_project_tracker',
      seed: {
        title: 'Line 3 Automated Checkweigher Rollout',
        ownerName: 'Engineering Lead',
        department: 'Engineering',
        status: 'ON_TRACK',
        quantity: 68,
        unit: '%',
        dueDate: futureDate(20),
        data: { workstream: 'Packaging Automation', assignee: 'Ajay Kulkarni', milestone: 'IQ/OQ Protocol Dry Run', blocker: 'None — FAT signed off.' },
      },
    },
    {
      moduleKey: 'suite_pms',
      seed: {
        title: 'Warehouse Cold Room Expansion — WBS 2.1',
        ownerName: 'Project Director',
        department: 'Engineering',
        status: 'EXECUTION',
        amount: 4250000,
        dueDate: futureDate(60),
        data: { wbsCode: 'WBS-CR-2.1', phase: 'Execution', dependencies: 'WBS-CR-1.4 Civil Readiness', deliverable: '2–8°C validated cold chamber with redundant chiller.' },
      },
    },
    {
      moduleKey: 'suite_export_freight',
      seed: {
        title: 'Hamburg Port Sea Export — 40ft Reefer',
        ownerName: 'EXIM Desk',
        department: 'Export Logistics',
        status: 'CUSTOMS_CLEARED',
        amount: 1845000.5,
        quantity: 12450.25,
        unit: 'KG',
        dueDate: futureDate(18),
        data: { containerNo: 'MSKU-948210-4', shippingBillNo: 'SB-7741290', destinationPort: 'Hamburg, Germany', chaAgent: 'Global Maritime CHA', incoterm: 'CIF' },
      },
    },
    {
      moduleKey: 'suite_master_sheet',
      seed: {
        title: 'Standard Packaging Film Governance Record',
        ownerName: 'Master Data Steward',
        department: 'Operations',
        status: 'ACTIVE',
        amount: 245.5,
        data: { entityType: 'SKU / Material', masterCode: 'PM-ALU-250', uomOrClass: 'KG / Primary Pack', notes: 'Approved 25-micron cold-form aluminum blister foil.' },
      },
    },
    {
      moduleKey: 'suite_attendance',
      seed: {
        title: 'Shift A Biometric Roster Summary',
        ownerName: 'HR Time Desk',
        department: 'Human Resources',
        status: 'SHIFT_PLANNED',
        quantity: 8.5,
        unit: 'Hrs',
        data: { empCode: 'EMP-101', shiftName: 'Shift A (06:00-14:00)', punchSource: 'Biometric', overtimeHrs: 0.5 },
      },
    },
    {
      moduleKey: 'suite_my_setu',
      seed: {
        title: 'FY 2026-27 Section 80C Tax Declaration',
        ownerName: 'Employee Self-Service',
        department: 'Human Resources',
        status: 'SUBMITTED',
        amount: 150000,
        data: { requestType: 'Tax Declaration (80C/HRA)', empCode: 'EMP-104', financialYear: 'FY 2026-27', details: 'Provisional PPF and ELSS investment declaration submitted.' },
      },
    },
    {
      moduleKey: 'suite_elearning',
      seed: {
        title: 'Annual cGMP & Data Integrity Refresher',
        ownerName: 'L&D Coordinator',
        department: 'Training',
        status: 'ASSIGNED',
        quantity: 85,
        unit: '%',
        dueDate: futureDate(15),
        data: { courseCode: 'LMS-GMP-2026', targetRole: 'All Plant & QA Staff', passMark: 85, curriculum: 'ALCOA+ principles, electronic signatures, and audit trail integrity.' },
      },
    },
    {
      moduleKey: 'suite_goal_mgmt',
      seed: {
        title: 'Right-First-Time (RFT) Batch Release Target',
        ownerName: 'Department Head',
        department: 'Quality Assurance',
        status: 'ACTIVE',
        quantity: 96.5,
        unit: '%',
        dueDate: futureDate(90),
        data: { roleTier: 'L7-L9 AGM/DGM', kpiMetric: 'Right-First-Time %', targetValue: '>= 98.0%', weightagePct: 30 },
      },
    },
    {
      moduleKey: 'suite_bi',
      seed: {
        title: 'Executive P2P & O2C Margin Scorecard',
        ownerName: 'BI Analytics',
        department: 'Executive',
        status: 'LIVE',
        data: { domain: 'Executive', chartType: 'Variance Scorecard', metricQuery: 'Live revenue, AP/AR ageing, QC pass rate, and inventory turns per Organisation_ID.' },
      },
    },
    {
      moduleKey: 'suite_insight',
      seed: {
        title: 'Overdue Approvals & Calibration Watch',
        ownerName: 'Insight Engine',
        department: 'Operations',
        status: 'ACTIVE_ALERT',
        data: { anomalyType: 'Overdue Approval >48h', impact: 'Medium', recommendation: 'Escalate aged PR/PO/CAPA items to next Maker-Checker tier.' },
      },
    },
    {
      moduleKey: 'suite_gpt',
      seed: {
        title: 'Weekly QA & Compliance Executive Digest Prompt',
        ownerName: 'Sahayak Copilot',
        department: 'Executive',
        status: 'SAVED_PROMPT',
        data: { targetModule: 'ALL Authorized Modules', promptTemplate: 'Summarize my overdue approvals, pending QC lots, open CAPAs, and expiring licenses strictly within my permitted modules.' },
      },
    },
    {
      moduleKey: 'suite_faq',
      seed: {
        title: 'How Maker-Checker Dual Sign-Off Works',
        ownerName: 'Knowledge Base',
        department: 'Governance',
        status: 'PUBLISHED',
        data: { topicCategory: 'QA/LIMS & QMS', question: 'Why is self-approval blocked?', answer: 'Every critical module enforces Maker-Checker separation: the creator or last editor cannot approve their own record.' },
      },
    },
  ];
}
