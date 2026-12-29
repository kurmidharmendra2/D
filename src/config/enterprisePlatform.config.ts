// Shared types, catalogs, and validation helpers for:
// - E-Way Bill Professional Printing & Verification
// - Mandatory GRN Preparation Checklist (Sections A-E)
// - Bulk Master Data Import/Export Hub (20 Masters)
// - Super-Super Admin Centralized Integration Management (16 Categories)
// - SCADA Temperature & RH Configuration & Monitoring
// - Automobile Manufacturing Multi-Tenant Registry

export type IntegrationStatus =
  | 'NOT_CONFIGURED'
  | 'PENDING_VERIFICATION'
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'ERROR';

export type IntegrationGroupId =
  | 'CORE_PLATFORM'
  | 'AI_AUTOMATION'
  | 'HARDWARE_PLANT'
  | 'GOOGLE_WORKSPACE'
  | 'MESSAGING'
  | 'TAX_COMPLIANCE'
  | 'EXTERNAL_ERP';

export const INTEGRATION_GROUPS: Array<{ id: IntegrationGroupId; code: string; label: string; description: string }> = [
  { id: 'CORE_PLATFORM', code: 'A', label: 'Core Platform', description: 'App, Database, Auth, Backup & Monitoring' },
  { id: 'AI_AUTOMATION', code: 'B', label: 'AI & Automation', description: 'Gemini/LLM Providers, Agents & Webhooks' },
  { id: 'HARDWARE_PLANT', code: 'C', label: 'Hardware & Plant', description: 'Scanners, Scales, Printers, SCADA, IoT & Biometrics' },
  { id: 'GOOGLE_WORKSPACE', code: 'D', label: 'Google Workspace', description: 'Gmail, Drive, Sheets, Docs, Calendar & OAuth' },
  { id: 'MESSAGING', code: 'E', label: 'Messaging', description: 'Email, SMS/MSG91, WhatsApp & Push Alerts' },
  { id: 'TAX_COMPLIANCE', code: 'F', label: 'Tax & Compliance', description: 'GSTN, E-Way Bill, E-Invoice & Licensed DSC/eSign' },
  { id: 'EXTERNAL_ERP', code: 'G', label: 'External ERP', description: 'SAP, Tally, Third-Party APIs & External DB' },
];

export interface IntegrationCatalogEntry {
  id: string;
  groupId?: IntegrationGroupId;
  category: string;
  name: string;
  description: string;
  supportsHttpProbe: boolean;
  defaultEndpointHint: string;
  credentialFields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string }>;
  envKeyHint?: string;
}

export const INTEGRATION_CATALOG: IntegrationCatalogEntry[] = [
  // A. Core Platform
  {
    id: 'DATABASE_SERVICES',
    groupId: 'CORE_PLATFORM',
    category: 'Database Services',
    name: 'Centralized ERP Database & Replication',
    description: 'Authoritative PostgreSQL / atomic ERP persistence with health checks and retention settings.',
    supportsHttpProbe: false,
    defaultEndpointHint: 'Primary ERP Database Store',
    credentialFields: [
      { key: 'storageMode', label: 'Storage Mode (PostgreSQL / Atomic Local)', placeholder: 'Auto-detected by server' },
      { key: 'poolMax', label: 'Max Pool Connections', placeholder: '10' },
      { key: 'maintenanceWindow', label: 'Maintenance Window (UTC)', placeholder: '02:00-03:00' },
    ],
  },
  {
    id: 'AUTH_SERVICES',
    groupId: 'CORE_PLATFORM',
    category: 'Authentication Services',
    name: 'Enterprise Password & RBAC Session Guard',
    description: 'Server-side password hashing, lockout protection, MFA policies, and signed session tokens.',
    supportsHttpProbe: false,
    defaultEndpointHint: 'Built-in Server Auth',
    credentialFields: [
      { key: 'sessionTtlHours', label: 'Session Timeout (Hours)', placeholder: '12' },
      { key: 'maxFailedAttempts', label: 'Lockout Failed Attempts', placeholder: '5' },
    ],
  },
  {
    id: 'BACKUP_SERVICES',
    groupId: 'CORE_PLATFORM',
    category: 'Backup Services',
    name: 'Rolling Backups & Snapshot Retention',
    description: 'Automated previous-state backup verification and configurable retention policies.',
    supportsHttpProbe: false,
    defaultEndpointHint: 'Built-in Rolling Backup',
    credentialFields: [
      { key: 'scheduleCron', label: 'Backup Frequency', placeholder: 'Every write + daily 02:00' },
      { key: 'retentionDays', label: 'Retention Period (Days)', placeholder: '90' },
      { key: 'offsitePrefix', label: 'Off-site Archive Prefix', placeholder: 'backups/erp/' },
    ],
  },
  {
    id: 'ENTERPRISE_EMAIL_SECURITY',
    groupId: 'CORE_PLATFORM',
    category: 'Enterprise Email & Security',
    name: 'Enterprise Email & Security Gateway',
    description: 'SPF/DKIM/DMARC domain enforcement, attachment scanning policy, TLS relay, and sender allow-list rules.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://mail-security.example.com/health',
    credentialFields: [
      { key: 'allowedDomain', label: 'Verified Organisation Domain', placeholder: 'company.com' },
      { key: 'tlsPolicy', label: 'TLS Policy (STRICT / STARTTLS)', placeholder: 'STRICT' },
      { key: 'dmarcPolicy', label: 'DMARC Mode (reject / quarantine)', placeholder: 'quarantine' },
      { key: 'maxAttachmentMb', label: 'Max Attachment Size (MB)', placeholder: '25' },
      { key: 'apiKey', label: 'Gateway API Key / Signing Secret', secret: true },
    ],
  },
  {
    id: 'CLOUD_STORAGE',
    groupId: 'CORE_PLATFORM',
    category: 'Cloud Storage',
    name: 'External Cloud Object Storage (GCS / S3)',
    description: 'Off-site encrypted object storage for EDMS SOPs, CoAs, email attachments, and GRN documents.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://storage.googleapis.com',
    credentialFields: [
      { key: 'provider', label: 'Provider (GCS / S3 / Azure Blob)', placeholder: 'GCS' },
      { key: 'bucket', label: 'Bucket Name', placeholder: 'erp-docs-prod' },
      { key: 'region', label: 'Region', placeholder: 'asia-south1' },
      { key: 'apiKey', label: 'Access Key / Service Token', secret: true },
    ],
  },
  // B. AI & Automation
  {
    id: 'AI_SERVICES',
    groupId: 'AI_AUTOMATION',
    category: 'AI Services',
    name: 'AI Enterprise Assistant "Sahayak" & TTS',
    description: 'Role-aware enterprise copilot with text-to-speech playback and strict non-approval governance guardrails.',
    supportsHttpProbe: false,
    defaultEndpointHint: 'Server GEMINI_API_KEY',
    credentialFields: [
      { key: 'modelAlias', label: 'Assistant Model Profile', placeholder: 'gemini-2.5-flash' },
      { key: 'ttsEnabled', label: 'TTS Voice Playback (true / false)', placeholder: 'true' },
      { key: 'ttsVoice', label: 'TTS Voice Name / Locale', placeholder: 'en-IN / Kore' },
      { key: 'maxPromptChars', label: 'Max Prompt Length (Chars)', placeholder: '4000' },
      { key: 'apiKey', label: 'Override AI Provider Key (Optional)', secret: true },
    ],
    envKeyHint: 'GEMINI_API_KEY',
  },
  {
    id: 'AUTOMATION_WEBHOOKS',
    groupId: 'AI_AUTOMATION',
    category: 'Automation & Webhooks',
    name: 'Workflow Triggers & Outbound Webhooks',
    description: 'Event-driven webhook dispatcher for approvals, GRN postings, and SLA escalations.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://hooks.example.com/erp-events',
    credentialFields: [
      { key: 'signingAlgo', label: 'HMAC Algorithm', placeholder: 'HMAC-SHA256' },
      { key: 'apiKey', label: 'Webhook Signing Secret', secret: true },
    ],
  },
  // C. Hardware & Plant
  {
    id: 'BARCODE_QR_SERVICE',
    groupId: 'HARDWARE_PLANT',
    category: 'Barcode & QR Services',
    name: 'QR / Barcode Scanners (Camera & HID Wedge)',
    description: 'Camera scanning, USB/Bluetooth HID keyboard wedge capture, SVG QR generation, and ZPL/ESC-POS thermal printing.',
    supportsHttpProbe: false,
    defaultEndpointHint: 'Built-in Camera & HID Wedge Engine',
    credentialFields: [
      { key: 'scanMode', label: 'Default Mode (CAMERA / HID_WEDGE / BOTH)', placeholder: 'BOTH' },
      { key: 'cameraFacing', label: 'Camera Facing (environment / user)', placeholder: 'environment' },
      { key: 'wedgeTerminator', label: 'HID Wedge Suffix (ENTER / TAB)', placeholder: 'ENTER' },
      { key: 'printFormat', label: 'Label Print Format (ZPL / SVG / ESC_POS)', placeholder: 'ZPL' },
    ],
  },
  {
    id: 'WEIGHING_BALANCE_SERIAL',
    groupId: 'HARDWARE_PLANT',
    category: 'Weighing Balance Capture',
    name: 'Weighing Balance Capture (Web Serial & Manual)',
    description: 'Direct RS-232/USB Web Serial weight capture for dispensing booths with governed manual entry fallback.',
    supportsHttpProbe: false,
    defaultEndpointHint: 'Web Serial API / Manual Mode',
    credentialFields: [
      { key: 'captureMode', label: 'Mode (WEB_SERIAL / MANUAL / HYBRID)', placeholder: 'HYBRID' },
      { key: 'baudRate', label: 'Serial Baud Rate', placeholder: '9600' },
      { key: 'dataBits', label: 'Data Bits / Parity', placeholder: '8N1' },
      { key: 'stabilityToleranceG', label: 'Stability Tolerance (g)', placeholder: '0.01' },
      { key: 'requireSupervisorOnManual', label: 'Manual Override Approval (true / false)', placeholder: 'true' },
    ],
  },
  {
    id: 'LIMS_INSTRUMENT_BRIDGE',
    groupId: 'HARDWARE_PLANT',
    category: 'LIMS Instrument Interfaces',
    name: 'LIMS Direct Instrument Interfaces',
    description: 'Direct data acquisition bridge for HPLC, GC, UV-Vis, dissolution, and Karl Fischer QC lab instruments.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://lims-bridge.example.com/health',
    credentialFields: [
      { key: 'protocol', label: 'Interface Protocol (REST / ASTM / HL7 / FILE_WATCH)', placeholder: 'REST' },
      { key: 'instrumentGroup', label: 'Instrument Group / Lab Block', placeholder: 'QC-LAB-01' },
      { key: 'checksumVerification', label: 'Checksum Verification (true / false)', placeholder: 'true' },
      { key: 'apiKey', label: 'Instrument Bridge API Token', secret: true },
    ],
  },
  {
    id: 'SCADA_IIOT',
    groupId: 'HARDWARE_PLANT',
    category: 'SCADA Integration',
    name: 'SCADA Warehouse Temp & RH Gateway',
    description: 'Modbus TCP/RTU & OPC UA telemetry bridge for cold rooms and GMP warehouses.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://scada-gateway.example.com/health',
    credentialFields: [
      { key: 'protocol', label: 'Protocol (OPC_UA / MODBUS_TCP / HTTP)', placeholder: 'HTTP' },
      { key: 'apiKey', label: 'Gateway API Token', secret: true },
    ],
  },
  {
    id: 'IOT_DEVICES',
    groupId: 'HARDWARE_PLANT',
    category: 'IoT Devices',
    name: 'Industrial IoT Sensor Hub (MQTT / REST)',
    description: 'Energy meters, differential pressure, and cleanroom particle counters.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://iot-hub.example.com/status',
    credentialFields: [
      { key: 'broker', label: 'Broker / Endpoint URL' },
      { key: 'apiKey', label: 'Device Bridge Token', secret: true },
    ],
  },
  {
    id: 'BIOMETRIC_DEVICES',
    groupId: 'HARDWARE_PLANT',
    category: 'Biometric Devices',
    name: 'Biometric Attendance Terminal Sync',
    description: 'Push/pull attendance punches from factory gate biometric controllers to HRMS.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://biometric.example.com/api/health',
    credentialFields: [
      { key: 'deviceGroup', label: 'Terminal Group / Plant Code' },
      { key: 'apiKey', label: 'Sync Secret Token', secret: true },
    ],
  },
  // D. Google Workspace
  {
    id: 'GOOGLE_WORKSPACE',
    groupId: 'GOOGLE_WORKSPACE',
    category: 'Google Workspace',
    name: 'Google Drive, Sheets, Gmail & Calendar',
    description: 'OAuth-based Workspace sync for SOP exports, MIS spreadsheets, and training calendars.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://www.googleapis.com/discovery/v1/apis',
    credentialFields: [
      { key: 'clientId', label: 'OAuth Client ID' },
      { key: 'apiKey', label: 'Server Refresh Token', secret: true },
    ],
  },
  // E. Messaging
  {
    id: 'EMAIL_GMAIL_SMTP',
    groupId: 'MESSAGING',
    category: 'Email Services',
    name: 'Gmail / SMTP / Outlook Email Relay',
    description: 'Outbound transactional email relay for controlled notifications and document sharing.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://smtp-relay.example.com/health',
    credentialFields: [
      { key: 'provider', label: 'Provider (Gmail/SMTP/Outlook)', placeholder: 'SMTP' },
      { key: 'host', label: 'SMTP Host / Gateway URL', placeholder: 'smtp.office365.com' },
      { key: 'port', label: 'Port', placeholder: '587' },
      { key: 'apiKey', label: 'App Password / Relay Key', secret: true },
    ],
  },
  {
    id: 'SMS_MSG91',
    groupId: 'MESSAGING',
    category: 'SMS Gateway',
    name: 'MSG91 / Enterprise SMS Gateway',
    description: 'High-priority SMS alert dispatch for gate entry, breakdowns, and approvals.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://control.msg91.com/api/v5',
    credentialFields: [
      { key: 'senderId', label: 'Sender ID', placeholder: 'DHMERP' },
      { key: 'apiKey', label: 'Provider Auth Key', secret: true },
    ],
  },
  {
    id: 'WHATSAPP_BUSINESS',
    groupId: 'MESSAGING',
    category: 'WhatsApp Business API',
    name: 'WhatsApp Business Cloud API',
    description: 'Template-driven dispatch, E-Way Bill, and shift alert notifications.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://graph.facebook.com/v20.0',
    credentialFields: [
      { key: 'phoneNumberId', label: 'Phone Number ID', placeholder: '100...' },
      { key: 'apiKey', label: 'Permanent Access Token', secret: true },
    ],
  },
  // F. Tax & Compliance
  {
    id: 'GST_EWAY_SERVICES',
    groupId: 'TAX_COMPLIANCE',
    category: 'GST & E-Way Bill Services',
    name: 'GSTN / NIC E-Way Bill & IRP E-Invoice API',
    description: 'Authorized GSP connector for real E-Way Bill generation, validation, and cancellation.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://api.mastergst.com/ewaybillapi/v1.03',
    credentialFields: [
      { key: 'gspClientId', label: 'GSP Client ID' },
      { key: 'gstin', label: 'Registered GSTIN', placeholder: '23AABCA9812K1Z5' },
      { key: 'apiKey', label: 'GSP Client Secret / Password', secret: true },
    ],
  },
  {
    id: 'DSC_ESIGN_SERVICE',
    groupId: 'TAX_COMPLIANCE',
    category: 'Digital Signature (DSC / eSign)',
    name: 'Licensed CA eSign / DSC Gateway',
    description: 'Optional certificate-based legal digital signature integration (Aadhaar eSign / USB Token / HSM).',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://esign-gateway.example.com/health',
    credentialFields: [
      { key: 'aspId', label: 'ASP / CA Provider ID' },
      { key: 'apiKey', label: 'Provider Signing Key', secret: true },
    ],
  },
  {
    id: 'PAYMENT_GATEWAY',
    groupId: 'TAX_COMPLIANCE',
    category: 'Payment Gateway',
    name: 'Payment Gateway (Razorpay / Stripe)',
    description: 'Vendor settlement verification and customer AR collection webhooks.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://api.razorpay.com/v1',
    credentialFields: [
      { key: 'merchantId', label: 'Key ID / Merchant ID', placeholder: 'rzp_live_...' },
      { key: 'apiKey', label: 'Secret Key', secret: true },
    ],
  },
  // G. External ERP
  {
    id: 'THIRD_PARTY_APIS',
    groupId: 'EXTERNAL_ERP',
    category: 'Third-party APIs',
    name: 'External ERP / Supplier Portal REST Bridge',
    description: 'Outbound webhooks & REST connectors for OEM EDI and 3PL carriers.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://api.partner.example.com/health',
    credentialFields: [
      { key: 'authScheme', label: 'Auth Header Scheme (Bearer/ApiKey)', placeholder: 'Bearer' },
      { key: 'apiKey', label: 'API Secret / Token', secret: true },
    ],
  },
  {
    id: 'SAP_ERP_CONNECTOR',
    groupId: 'EXTERNAL_ERP',
    category: 'SAP S/4HANA Integration',
    name: 'SAP OData / RFC Integration Bridge',
    description: 'Sync MM POs, GRNs, FI postings, and material masters with external SAP systems.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://sap-gw.example.com/sap/opu/odata/sap',
    credentialFields: [
      { key: 'client', label: 'SAP Client (Mandt)', placeholder: '100' },
      { key: 'apiKey', label: 'Service User Secret / OAuth Token', secret: true },
    ],
  },
  {
    id: 'TALLY_ERP_CONNECTOR',
    groupId: 'EXTERNAL_ERP',
    category: 'Tally Prime Integration',
    name: 'Tally XML / REST Voucher Bridge',
    description: 'Export statutory ledgers, GST vouchers, and trial balance to Tally Prime.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://tally-bridge.example.com/health',
    credentialFields: [
      { key: 'companyName', label: 'Tally Company Name' },
      { key: 'apiKey', label: 'Bridge Auth Token', secret: true },
    ],
  },
  {
    id: 'SHOPIFY_SYNC',
    groupId: 'EXTERNAL_ERP',
    category: 'E-Commerce Sync',
    name: 'Shopify Store Sync',
    description: 'Two-way sync for products, inventory levels, sales orders, and fulfillment statuses with Shopify.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://your-store.myshopify.com/admin/api/2025-01/shop.json',
    credentialFields: [
      { key: 'shopDomain', label: 'Shopify Store Domain', placeholder: 'your-store.myshopify.com' },
      { key: 'apiVersion', label: 'API Version', placeholder: '2025-01' },
      { key: 'syncIntervalMin', label: 'Sync Interval (Minutes)', placeholder: '15' },
      { key: 'apiKey', label: 'Admin API Access Token', secret: true },
    ],
  },
  {
    id: 'QUICKBOOKS_SYNC',
    groupId: 'EXTERNAL_ERP',
    category: 'Accounting Sync',
    name: 'QuickBooks Online Sync',
    description: 'Export invoices, bills, vendor payments, and chart-of-accounts entries to QuickBooks Online.',
    supportsHttpProbe: true,
    defaultEndpointHint: 'https://quickbooks.api.intuit.com/v3/company',
    credentialFields: [
      { key: 'realmId', label: 'Company ID (Realm ID)', placeholder: '1234567890' },
      { key: 'environment', label: 'Environment (sandbox / production)', placeholder: 'production' },
      { key: 'clientId', label: 'OAuth Client ID' },
      { key: 'apiKey', label: 'OAuth Client Secret / Refresh Token', secret: true },
    ],
  },
];

export interface IntegrationDelegationRights {
  canView: boolean;
  canConfigure: boolean;
  canTest: boolean;
}

export interface IntegrationAdminDelegation {
  userId: string;
  organisation_id: string;
  servicePermissions: Record<string, IntegrationDelegationRights>;
  grantedByUserId: string;
  grantedByName: string;
  updatedAt: string;
}

export interface IntegrationServiceConfig {
  serviceId: string;
  enabled: boolean;
  endpointUrl: string;
  webhookUrl: string;
  timeoutMs: number;
  retryCount: number;
  nonSecretParams: Record<string, string>;
  encryptedSecret?: string; // Server-side AES-256-GCM ciphertext ONLY — NEVER sent to client
  hasSecret?: boolean; // Derived boolean sent to client
  status: IntegrationStatus;
  lastTestedAt?: string;
  lastConnectedAt?: string;
  lastSyncAt?: string;
  lastMessage?: string;
  updatedByUserId?: string;
  updatedByName?: string;
  updatedAt?: string;
}

export interface IntegrationAuditLog {
  id: string;
  serviceId: string;
  action: 'CONFIG_UPDATE' | 'ENABLE' | 'DISABLE' | 'TEST_CONNECTION' | 'ERROR' | 'DELEGATION_UPDATE';
  status: IntegrationStatus;
  message: string;
  actorUserId: string;
  actorName: string;
  timestamp: string;
}

// ---------------- E-Way Bill Professional Printing ----------------
export interface EwayBillLineItem {
  description: string;
  hsnCode: string;
  qty: number;
  uom: string;
  taxableValue: number;
  cgstPct: number;
  sgstPct: number;
  igstPct: number;
}

export interface EwayBillPrintLog {
  printedAt: string;
  printedByUserId: string;
  printedByName: string;
  mode: 'PRINT' | 'PDF_DOWNLOAD' | 'BATCH_PRINT';
}

export interface EwayBillRecord {
  id: string;
  organisation_id: string;
  ewayBillNo: string; // Empty string if UNVERIFIED_DRAFT — never fabricate!
  verificationStatus: 'UNVERIFIED_DRAFT' | 'PORTAL_VERIFIED';
  lifecycleStatus?: 'GENERATED' | 'ACTIVE' | 'CANCELLED' | 'EXPIRED' | 'UPDATED';
  generatedDate: string;
  validityDate: string;
  documentType: 'TAX_INVOICE' | 'DELIVERY_CHALLAN' | 'BILL_OF_SUPPLY' | 'JOB_WORK';
  documentNumber: string;
  documentDate: string;
  transactionType: 'REGULAR' | 'BILL_TO_SHIP_TO' | 'BILL_FROM_DISPATCH_FROM' | 'COMBINATION';
  supplyType: 'OUTWARD' | 'INWARD';
  subSupplyType: string;
  fromName: string;
  fromGstin: string;
  fromAddress: string;
  fromState: string;
  fromPincode: string;
  toName: string;
  toGstin: string;
  toAddress: string;
  toState: string;
  toPincode: string;
  transporterName: string;
  transporterId: string;
  transportMode: 'ROAD' | 'RAIL' | 'AIR' | 'SHIP';
  vehicleNumber: string;
  distanceKm: number;
  transportDocNo: string;
  transportDocDate: string;
  items: EwayBillLineItem[];
  totalTaxableValue: number;
  totalGstAmount: number;
  totalInvoiceValue: number;
  qrPayload?: string;
  linkedTaxRef?: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  printHistory: EwayBillPrintLog[];
}

export function validateEwayBillFields(bill: Partial<EwayBillRecord>): string[] {
  const errors: string[] = [];
  const gstinRegex = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
  if (!bill.documentNumber?.trim()) errors.push('Document Number is required.');
  if (!bill.documentDate?.trim()) errors.push('Document Date is required.');
  if (!bill.fromName?.trim()) errors.push('Consignor (From) Name is required.');
  if (!bill.fromGstin?.trim() || !gstinRegex.test(bill.fromGstin.trim().toUpperCase())) {
    errors.push('Valid 15-character From GSTIN is required.');
  }
  if (!bill.toName?.trim()) errors.push('Consignee (To) Name is required.');
  if (!bill.toGstin?.trim() || !gstinRegex.test(bill.toGstin.trim().toUpperCase())) {
    errors.push('Valid 15-character To GSTIN is required.');
  }
  if (!bill.distanceKm || bill.distanceKm <= 0) errors.push('Approximate Distance (km) must be greater than 0.');
  if (bill.transportMode === 'ROAD' && !bill.vehicleNumber?.trim()) {
    errors.push('Vehicle Number is required for Road transport.');
  }
  if (!bill.items || bill.items.length === 0) {
    errors.push('At least one line item is required.');
  } else {
    bill.items.forEach((it, idx) => {
      if (!it.description?.trim()) errors.push(`Item #${idx + 1} description missing.`);
      if (!it.hsnCode?.trim() || !/^\d{4,8}$/.test(it.hsnCode.trim())) {
        errors.push(`Item #${idx + 1} requires a valid 4–8 digit HSN code.`);
      }
      if (!it.qty || it.qty <= 0) errors.push(`Item #${idx + 1} quantity must be > 0.`);
    });
  }
  return errors;
}

// ---------------- GRN Preparation Checklist (Sections A-E) ----------------
export type GrnCheckAnswer = 'YES' | 'NO' | 'NA' | '';

export interface GrnChecklistItem {
  id: string;
  section: 'A' | 'B' | 'C' | 'D' | 'E';
  sectionTitle: string;
  label: string;
  mandatory: boolean;
  answer: GrnCheckAnswer;
  remarks: string;
}

export interface GrnChecklistRecord {
  id: string;
  organisation_id: string;
  checklistNo: string;
  materialCategory: 'RM' | 'PM' | 'FG' | 'AUTO_COMPONENT' | 'CONSUMABLE';
  securityInwardRef?: string;
  poId?: string;
  poNumber: string;
  vendorName: string;
  materialCode: string;
  materialName: string;
  batchNumber: string;
  vehicleNumber: string;
  challanNo: string;
  invoiceNo: string;
  receivedQty: number;
  uom: string;
  grossWeight?: number;
  netWeight?: number;
  items: GrnChecklistItem[];
  completionPct: number;
  mandatoryFailedCount: number;
  status: 'DRAFT' | 'READY_FOR_GRN' | 'BLOCKED' | 'EXCEPTION_APPROVED' | 'GRN_COMPLETED';
  attachmentNote?: string;
  exceptionReason?: string;
  preparedByUserId: string;
  preparedByName: string;
  preparedAt: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
  eSignatureText?: string;
  printCount: number;
}

export function buildDefaultGrnChecklistItems(
  category: GrnChecklistRecord['materialCategory'] = 'RM'
): GrnChecklistItem[] {
  const isPharmaTemp = category === 'RM' || category === 'PM';
  return [
    { id: 'A1', section: 'A', sectionTitle: 'A. Purchase Order Verification', label: 'PO Number available & legible', mandatory: true, answer: '', remarks: '' },
    { id: 'A2', section: 'A', sectionTitle: 'A. Purchase Order Verification', label: 'PO approved in system (Maker-Checker)', mandatory: true, answer: '', remarks: '' },
    { id: 'A3', section: 'A', sectionTitle: 'A. Purchase Order Verification', label: 'Vendor name & GSTIN matched', mandatory: true, answer: '', remarks: '' },
    { id: 'A4', section: 'A', sectionTitle: 'A. Purchase Order Verification', label: 'Material description & code matched PO', mandatory: true, answer: '', remarks: '' },
    { id: 'A5', section: 'A', sectionTitle: 'A. Purchase Order Verification', label: 'Ordered & open PO quantity verified', mandatory: true, answer: '', remarks: '' },

    { id: 'B1', section: 'B', sectionTitle: 'B. Vehicle & Delivery Verification', label: 'Vehicle number recorded & matched gate pass', mandatory: true, answer: '', remarks: '' },
    { id: 'B2', section: 'B', sectionTitle: 'B. Vehicle & Delivery Verification', label: 'Delivery challan / LR copy available', mandatory: true, answer: '', remarks: '' },
    { id: 'B3', section: 'B', sectionTitle: 'B. Vehicle & Delivery Verification', label: 'Supplier tax invoice available', mandatory: true, answer: '', remarks: '' },
    { id: 'B4', section: 'B', sectionTitle: 'B. Vehicle & Delivery Verification', label: 'Transporter details verified', mandatory: false, answer: '', remarks: '' },
    { id: 'B5', section: 'B', sectionTitle: 'B. Vehicle & Delivery Verification', label: 'Vehicle seal condition intact', mandatory: false, answer: '', remarks: '' },

    { id: 'C1', section: 'C', sectionTitle: 'C. Material Verification', label: 'Material description & code verified on containers', mandatory: true, answer: '', remarks: '' },
    { id: 'C2', section: 'C', sectionTitle: 'C. Material Verification', label: 'Vendor Batch / Lot number checked', mandatory: true, answer: '', remarks: '' },
    { id: 'C3', section: 'C', sectionTitle: 'C. Material Verification', label: 'Manufacturing date checked (where applicable)', mandatory: isPharmaTemp, answer: '', remarks: '' },
    { id: 'C4', section: 'C', sectionTitle: 'C. Material Verification', label: 'Expiry / Retest date verified', mandatory: isPharmaTemp, answer: '', remarks: '' },
    { id: 'C5', section: 'C', sectionTitle: 'C. Material Verification', label: 'Received quantity counted & verified', mandatory: true, answer: '', remarks: '' },
    { id: 'C6', section: 'C', sectionTitle: 'C. Material Verification', label: 'Packaging clean, dry, undamaged & sealed', mandatory: true, answer: '', remarks: '' },
    { id: 'C7', section: 'C', sectionTitle: 'C. Material Verification', label: 'Gross & net weight recorded (if weighable)', mandatory: false, answer: '', remarks: '' },

    { id: 'D1', section: 'D', sectionTitle: 'D. Quality & Warehouse Verification', label: 'Required Certificate of Analysis (CoA) attached', mandatory: isPharmaTemp || category === 'AUTO_COMPONENT', answer: '', remarks: '' },
    { id: 'D2', section: 'D', sectionTitle: 'D. Quality & Warehouse Verification', label: 'MSDS / packing list / supporting docs present', mandatory: false, answer: '', remarks: '' },
    { id: 'D3', section: 'D', sectionTitle: 'D. Quality & Warehouse Verification', label: 'Sampling requirements identified', mandatory: true, answer: '', remarks: '' },
    { id: 'D4', section: 'D', sectionTitle: 'D. Quality & Warehouse Verification', label: 'Quarantine & putaway bin location assigned', mandatory: true, answer: '', remarks: '' },
    { id: 'D5', section: 'D', sectionTitle: 'D. Quality & Warehouse Verification', label: 'Temperature / humidity storage requirement checked', mandatory: isPharmaTemp, answer: '', remarks: '' },

    { id: 'E1', section: 'E', sectionTitle: 'E. Final Verification', label: 'Discrepancies (if any) documented & raised', mandatory: false, answer: '', remarks: '' },
    { id: 'E2', section: 'E', sectionTitle: 'E. Final Verification', label: 'Warehouse supervisor physical sign-off ready', mandatory: true, answer: '', remarks: '' },
    { id: 'E3', section: 'E', sectionTitle: 'E. Final Verification', label: 'Authorized approval / e-signature completed', mandatory: true, answer: '', remarks: '' },
  ];
}

export function evaluateGrnChecklist(items: GrnChecklistItem[]): {
  completionPct: number;
  mandatoryFailedCount: number;
  isBlocked: boolean;
} {
  const total = Math.max(1, items.length);
  const answered = items.filter((i) => i.answer === 'YES' || i.answer === 'NO' || i.answer === 'NA').length;
  const mandatoryFailed = items.filter(
    (i) => i.mandatory && (i.answer === 'NO' || i.answer === '')
  ).length;
  return {
    completionPct: Math.round((answered / total) * 100),
    mandatoryFailedCount: mandatoryFailed,
    isBlocked: mandatoryFailed > 0,
  };
}

// ---------------- Centralized Bulk Master Import / Export (20 Masters) ----------------
export interface BulkMasterDefinition {
  key: string;
  label: string;
  uniqueField: string;
  permissionModule: string;
  columns: string[];
  requiredColumns: string[];
  sampleRow: Record<string, string | number>;
}

export const BULK_MASTER_CATALOG: BulkMasterDefinition[] = [
  {
    key: 'materials',
    label: 'Material Master',
    uniqueField: 'batchNumber',
    permissionModule: 'wm',
    columns: ['materialCode', 'materialName', 'batchNumber', 'materialType', 'qty', 'uom', 'unitCost', 'reorderLevel', 'binLocation', 'expiryDate'],
    requiredColumns: ['materialCode', 'materialName', 'batchNumber', 'qty', 'uom'],
    sampleRow: { materialCode: 'RM-1001', materialName: 'Paracetamol IP', batchNumber: 'B-2026-101', materialType: 'RM', qty: 100, uom: 'kg', unitCost: 420, reorderLevel: 25, binLocation: 'RM-A1-01', expiryDate: '2028-12-31' },
  },
  {
    key: 'vendors',
    label: 'Vendor Master',
    uniqueField: 'code',
    permissionModule: 'mm',
    columns: ['code', 'name', 'category', 'gstin', 'email', 'phone', 'paymentTerms', 'rating', 'status'],
    requiredColumns: ['code', 'name', 'gstin'],
    sampleRow: { code: 'VND-201', name: 'Apex Chemicals Pvt Ltd', category: 'API / Raw Material', gstin: '27AAACA1234A1Z5', email: 'sales@apexchem.test', phone: '9826012345', paymentTerms: 'Net 30', rating: 92, status: 'APPROVED' },
  },
  {
    key: 'customers',
    label: 'Customer Master',
    uniqueField: 'code',
    permissionModule: 'sd',
    columns: ['code', 'name', 'gstin', 'city', 'email', 'creditLimit', 'status'],
    requiredColumns: ['code', 'name', 'gstin'],
    sampleRow: { code: 'CUS-301', name: 'Deccan Formulations Ltd', gstin: '27AAACD5678B1Z2', city: 'Pune', email: 'ap@deccan.test', creditLimit: 500000, status: 'ACTIVE' },
  },
  {
    key: 'employees',
    label: 'Employee Master',
    uniqueField: 'empCode',
    permissionModule: 'hcm',
    columns: ['empCode', 'name', 'department', 'designation', 'email', 'joiningDate', 'basicSalary', 'hra', 'allowances'],
    requiredColumns: ['empCode', 'name', 'department'],
    sampleRow: { empCode: 'EMP-401', name: 'Rohan Sharma', department: 'Production', designation: 'Executive', email: 'rohan@company.test', joiningDate: '2026-01-15', basicSalary: 28000, hra: 11200, allowances: 5000 },
  },
  {
    key: 'equipment',
    label: 'Equipment Master',
    uniqueField: 'equipmentCode',
    permissionModule: 'pm',
    columns: ['equipmentCode', 'name', 'assetCategory', 'department', 'location', 'calibrationDue', 'operationalStatus'],
    requiredColumns: ['equipmentCode', 'name', 'department'],
    sampleRow: { equipmentCode: 'EQ-501', name: 'Rotary Tablet Press 27-Stn', assetCategory: 'MACHINE', department: 'Production', location: 'Block A - Line 1', calibrationDue: '2027-06-30', operationalStatus: 'AVAILABLE' },
  },
  {
    key: 'sops',
    label: 'SOP Master',
    uniqueField: 'sopNumber',
    permissionModule: 'qm',
    columns: ['sopNumber', 'docCategory', 'title', 'department', 'version', 'effectiveDate', 'nextReviewDate', 'status'],
    requiredColumns: ['sopNumber', 'title', 'department', 'version'],
    sampleRow: { sopNumber: 'SOP-QA-051', docCategory: 'SOP', title: 'Material Sampling & Quarantine', department: 'Quality Assurance', version: '2.0', effectiveDate: '2026-12-01', nextReviewDate: '2028-12-01', status: 'EFFECTIVE' },
  },
  {
    key: 'products',
    label: 'Product Master',
    uniqueField: 'bomCode',
    permissionModule: 'pp',
    columns: ['bomCode', 'productCode', 'productName', 'batchSize', 'uom', 'version', 'status'],
    requiredColumns: ['bomCode', 'productCode', 'productName'],
    sampleRow: { bomCode: 'BOM-FG-01', productCode: 'FG-1001', productName: 'Precision Brake Caliper Assembly', batchSize: 100, uom: 'Nos', version: '1.0', status: 'ACTIVE' },
  },
  {
    key: 'cost_centers',
    label: 'Cost Center / Dept Master',
    uniqueField: 'code',
    permissionModule: 'co',
    columns: ['code', 'name', 'department', 'annualBudget', 'actualSpend'],
    requiredColumns: ['code', 'name'],
    sampleRow: { code: 'CC-PROD', name: 'Main Assembly Line', department: 'Production', annualBudget: 2500000, actualSpend: 1200000 },
  },
  {
    key: 'users',
    label: 'User Master (Export Only / View)',
    uniqueField: 'email',
    permissionModule: 'admin',
    columns: ['id', 'name', 'email', 'department', 'roleTitle', 'roleTemplate', 'status'],
    requiredColumns: ['name', 'department'],
    sampleRow: { id: 'usr-sample', name: 'Sample Officer', email: 'officer@company.test', department: 'Warehouse', roleTitle: 'Officer', roleTemplate: 'WAREHOUSE_OFFICER', status: 'ACTIVE' },
  },
  { key: 'documents', label: 'Document Master', uniqueField: 'recordCode', permissionModule: 'suite_dms', columns: ['recordCode', 'title', 'department', 'version', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'DOC-101', title: 'Controlled Quality Manual', department: 'QA', version: '1.0', status: 'APPROVED' } },
  { key: 'templates', label: 'Template Master', uniqueField: 'recordCode', permissionModule: 'suite_edms', columns: ['recordCode', 'title', 'department', 'version', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'TPL-101', title: 'BMR Cover Sheet Template', department: 'QA', version: '1.0', status: 'EFFECTIVE' } },
  { key: 'departments', label: 'Department Master', uniqueField: 'recordCode', permissionModule: 'admin', columns: ['recordCode', 'title', 'department', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'DEPT-01', title: 'Assembly Operations', department: 'Manufacturing', status: 'ACTIVE' } },
  { key: 'locations', label: 'Location Master', uniqueField: 'recordCode', permissionModule: 'wm', columns: ['recordCode', 'title', 'department', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'LOC-IND-01', title: 'Pithampur Auto Plant 1', department: 'Operations', status: 'ACTIVE' } },
  { key: 'warehouses', label: 'Warehouse Master', uniqueField: 'recordCode', permissionModule: 'wm', columns: ['recordCode', 'title', 'department', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'WH-RM-01', title: 'Raw Material Cold Store', department: 'Warehouse', status: 'ACTIVE' } },
  { key: 'storage_locations', label: 'Storage Location / Bin Master', uniqueField: 'recordCode', permissionModule: 'wm', columns: ['recordCode', 'title', 'department', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'BIN-A01-R2', title: 'Zone A Rack 1 Level 2', department: 'Warehouse', status: 'ACTIVE' } },
  { key: 'manufacturers', label: 'Manufacturer Master', uniqueField: 'recordCode', permissionModule: 'mm', columns: ['recordCode', 'title', 'department', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'MFG-01', title: 'Bharat Precision Forgings', department: 'SCM', status: 'APPROVED' } },
  { key: 'suppliers', label: 'Supplier Master', uniqueField: 'code', permissionModule: 'mm', columns: ['code', 'name', 'category', 'gstin', 'paymentTerms', 'status'], requiredColumns: ['code', 'name'], sampleRow: { code: 'SUP-01', name: 'Tier-1 Auto Fasteners', category: 'Auto Components', gstin: '27AAACT1122K1Z9', paymentTerms: 'Net 45', status: 'APPROVED' } },
  { key: 'machines', label: 'Machine Master', uniqueField: 'equipmentCode', permissionModule: 'pm', columns: ['equipmentCode', 'name', 'department', 'location', 'operationalStatus'], requiredColumns: ['equipmentCode', 'name'], sampleRow: { equipmentCode: 'MCH-CNC-09', name: '5-Axis CNC Machining Center', department: 'Machining', location: 'Shop Floor B', operationalStatus: 'AVAILABLE' } },
  { key: 'instruments', label: 'Instrument Master', uniqueField: 'equipmentCode', permissionModule: 'pm', columns: ['equipmentCode', 'name', 'department', 'calibrationDue', 'operationalStatus'], requiredColumns: ['equipmentCode', 'name'], sampleRow: { equipmentCode: 'INS-HPLC-04', name: 'HPLC Binary Gradient System', department: 'QC Lab', calibrationDue: '2027-04-15', operationalStatus: 'AVAILABLE' } },
  { key: 'training', label: 'Training Master', uniqueField: 'recordCode', permissionModule: 'training', columns: ['recordCode', 'title', 'department', 'version', 'status'], requiredColumns: ['recordCode', 'title'], sampleRow: { recordCode: 'TRN-01', title: 'IATF 16949 & GMP Induction', department: 'HR / L&D', version: '1.0', status: 'ACTIVE' } },
];

export interface BulkMasterImportLog {
  id: string;
  organisation_id: string;
  masterKey: string;
  masterLabel: string;
  mode: 'IMPORT' | 'EXPORT' | 'ROLLBACK';
  fileName: string;
  totalRows: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  actorUserId: string;
  actorName: string;
  timestamp: string;
  errorSamples?: string[];
  snapshotNote?: string;
}

// ---------------- SCADA Temperature & Relative Humidity ----------------
export type ScadaProtocol = 'MODBUS_TCP' | 'MODBUS_RTU' | 'OPC_UA' | 'MQTT' | 'HTTP_GATEWAY';

export interface ScadaZoneConfig {
  id: string;
  organisation_id: string;
  zoneCode: string;
  zoneName: string;
  warehouseLocation: string;
  sensorId: string;
  protocol: ScadaProtocol;
  serverHost: string;
  port: number;
  deviceTagTemp: string;
  deviceTagRh: string;
  pollIntervalSec: number;
  timeoutMs: number;
  tempMinC: number;
  tempMaxC: number;
  rhMinPct: number;
  rhMaxPct: number;
  calibrationRef: string;
  calibrationDueDate: string;
  enabled: boolean;
  connectionStatus: 'NOT_CONFIGURED' | 'PENDING_VERIFICATION' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  lastVerifiedAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface ScadaReadingEntry {
  id: string;
  organisation_id: string;
  zoneId: string;
  sensorId: string;
  temperatureC: number;
  humidityPct: number;
  alarmState: 'NORMAL' | 'TEMP_HIGH' | 'TEMP_LOW' | 'RH_HIGH' | 'RH_LOW' | 'MULTI_ALARM';
  source: 'VERIFIED_GATEWAY' | 'AUTHORIZED_MANUAL_LOG';
  recordedAt: string;
}

// ---------------- Automobile Manufacturing Multi-Tenant Registry ----------------
export interface AutomobileTenantRegistration {
  id: string;
  organisation_id: string;
  companyName: string;
  plantCity: string;
  registrationNo: string; // CIN / Plant Reg No.
  gstin: string;
  oemSegment: 'PASSENGER_EV' | 'COMMERCIAL_VEHICLES' | 'TWO_WHEELER' | 'TIER1_COMPONENT' | 'POWERTRAIN';
  adminName: string;
  adminEmail: string;
  logoUrl?: string;
  brandAccentHex: string;
  accessType: 'TEMPORARY' | 'PERMANENT';
  accessExpiresAt?: string;
  guestLoginEmail: string;
  guestPasswordHash?: string; // Server-side bcrypt hash ONLY — NEVER returned to client!
  allowedModules: string[];
  approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  active: boolean;
  createdByUserId: string;
  createdAt: string;
  approvedByName?: string;
  approvedAt?: string;
  lastGuestLoginAt?: string;
}
