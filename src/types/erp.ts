import type { RoleLevelId } from '../config/rbac.config.ts';
import type { GranularAction, GranularPrivilegeOverrides } from '../config/granularRbac.config.ts';
import type { SuiteModuleKey } from '../config/enterpriseSuite.config.ts';
import type {
  AutomobileTenantRegistration,
  BulkMasterImportLog,
  EwayBillRecord,
  GrnChecklistRecord,
  IntegrationAdminDelegation,
  IntegrationAuditLog,
  IntegrationCatalogEntry,
  IntegrationServiceConfig,
  ScadaReadingEntry,
  ScadaZoneConfig,
} from '../config/enterprisePlatform.config.ts';
import type { ESignRecord } from '../config/esign.config.ts';
import type { WorkflowPolicyRule } from '../config/enterpriseIntelligence.config.ts';
import type { RootConfigVersion, RootControlConfig } from '../config/rootControl.config.ts';
import type { VivaProeStoreState } from './vivaProe.ts';
import type { EnterpriseEmailStoreState } from './enterpriseEmail.ts';
import type { GlobalComplianceStoreState } from './globalCompliance.ts';
import type { PricingState } from '../config/pricing.config.ts';

export type { GranularAction, GranularPrivilegeOverrides, SuiteModuleKey };

export type ModuleKey =
  | 'dashboard'
  | 'e2e'
  | 'mm'
  | 'wm'
  | 'pp'
  | 'sd'
  | 'fi'
  | 'co'
  | 'qm'
  | 'viva_proe'
  | 'pm'
  | 'plm'
  | 'ps'
  | 'gate'
  | 'hcm'
  | 'payroll'
  | 'training'
  | 'elog'
  | 'industry_ops'
  | 'my_rights'
  | 'admin'
  | 'purge'
  | 'root_control'
  | SuiteModuleKey;

export type ActionPrivilege = 'view' | 'add' | 'edit' | 'delete' | 'approve';

export type ModulePrivileges = Record<ActionPrivilege, boolean> & { print?: boolean };
export type UserPrivilegeMatrix = Record<ModuleKey, ModulePrivileges>;

export type UserStatus =
  | 'ACTIVE'
  | 'PENDING_APPROVAL'
  | 'PENDING_ADMIN_APPROVAL'
  | 'REJECTED'
  | 'SUSPENDED';

export const INDUSTRY_PRESETS = [
  'Manufacturing & Industrial',
  'Pharmaceuticals & Healthcare',
  'Trading, Wholesale & Distribution',
  'Retail & E-Commerce',
  'FMCG & Food Processing',
  'Services, IT & Consulting',
  'Construction, Real Estate & Infrastructure',
  'Logistics, Supply Chain & Warehousing',
  'Automotive & Engineering',
  'Agriculture & Agro-Processing',
  'Hospitality, Education & Non-Profit',
  'Other / Multi-Industry',
] as const;

export type IndustryPreset = (typeof INDUSTRY_PRESETS)[number];

export type DemoIndustryKey =
  | 'PHARMA'
  | 'CHEMICAL'
  | 'DISCRETE_MFG'
  | 'AUTOMOTIVE'
  | 'FMCG_FOOD'
  | 'RETAIL_ECOM'
  | 'TRADING_WHOLESALE'
  | 'CONSTRUCTION'
  | 'LOGISTICS_3PL'
  | 'IT_SERVICES';

export type RoleTemplate =
  | 'SUPER_SUPER_DEVELOPER'
  | 'SUPER_ADMIN'
  | 'GUEST_VIEWER'
  | 'DEPARTMENT_MANAGER'
  | 'AUDITOR_QA'
  | 'QA_QC_LEAD'
  | 'PRODUCTION_LEAD'
  | 'WAREHOUSE_OFFICER'
  | 'FINANCE_CONTROLLER'
  | 'HR_PAYROLL_ADMIN'
  | 'STANDARD_OPERATOR';

export interface OrganisationSchemaConfig {
  presetKey?:
    | 'PHARMA'
    | 'MANUFACTURING'
    | 'TRADING_FMCG'
    | 'IT_SERVICES'
    | 'CONSTRUCTION'
    | 'LOGISTICS_COLD_CHAIN';
  moduleLabels?: Partial<Record<ModuleKey, string>>;
  fieldLabels?: Record<string, string>;
  columnLabels?: Record<string, string>;
  hiddenFields?: string[];
  hiddenColumns?: Record<string, string[]>;
  columnOrder?: Record<string, string[]>;
  dropdownOptions?: Record<string, string[]>;
  featureFlags?: {
    showPotencyLodAr: boolean;
    showMfrBmr: boolean;
    showGmpTraining: boolean;
    showSkuBarcodes: boolean;
    showMultiWarehouse: boolean;
    showTimesheets: boolean;
    showJobWork: boolean;
    showColdChain: boolean;
    showPosSchemes: boolean;
    showSiteBoq: boolean;
    requireWeighingBalance?: boolean;
    showEwayBill?: boolean;
  };
  specializedModuleTitle?: string;
  specializedModuleMode?:
    | 'PHARMA_STABILITY_PV'
    | 'MFG_PM_CALIBRATION'
    | 'CONSTRUCTION_BOQ_SITE'
    | 'LOGISTICS_FLEET_COLDCHAIN'
    | 'IT_SPRINT_SLA'
    | 'RETAIL_POS_DEALER';
  updatedAt?: string;
  updatedBy?: string;
}

export interface Organisation {
  organisation_id: string;
  name: string;
  industry: string;
  gstin: string;
  city: string;
  enabledModules?: ModuleKey[];
  schemaConfig?: OrganisationSchemaConfig;
  createdAt: string;
  createdByUserId: string;
}

export interface ErpUser {
  id: string;
  organisation_id: string;
  name: string;
  email?: string;
  mobile?: string;
  department: string;
  roleTitle: string;
  roleTemplate: RoleTemplate;
  roleLevelId?: RoleLevelId;
  status: UserStatus;
  isGuest?: boolean;
  isSuperAdmin?: boolean;
  isSuperDeveloper?: boolean;
  passwordHash?: string;
  mustChangePassword?: boolean;
  passwordLastChangedAt?: string;
  passwordExpired?: boolean;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  lastFailedLoginAt?: string | null;
  lastSuccessfulLoginAt?: string | null;
  mfaEnabled?: boolean;
  passwordHistory?: string[];
  requestedByUserId?: string;
  requestedByName?: string;
  requestedModules?: ModuleKey[];
  reportingManager?: string;
  linkedEmployeeCode?: string;
  privileges: UserPrivilegeMatrix;
  granularPrivileges?: GranularPrivilegeOverrides;
  createdAt: string;
}

export type GuestSandboxRole = 'OFFICER' | 'SUPERVISOR' | 'MANAGER' | 'VIEWER';

export type WorkflowStage = 'DRAFT' | 'SUBMITTED' | 'CHECKED_REVIEWED' | 'APPROVED' | 'REJECTED';

export interface WorkflowAuditFields {
  workflowStage?: WorkflowStage;
  pendingReviewerRole?: string;
  createdByUserId?: string;
  createdByName?: string;
  lastModifiedByUserId?: string;
  lastModifiedByName?: string;
  checkedByUserId?: string;
  checkedByName?: string;
  checkedAt?: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
}

export interface PasswordResetTicket {
  id: string;
  organisation_id: string;
  userId: string;
  userName: string;
  userIdentifier: string;
  department: string;
  newPasswordHash: string;
  status: 'PENDING_MANAGER_REVIEW' | 'PENDING_ADMIN_APPROVAL' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
  managerReviewedBy?: string;
  managerReviewedAt?: string;
  managerNote?: string;
  adminDecidedBy?: string;
  adminDecidedAt?: string;
  adminNote?: string;
}

export interface ActivationTokenRecord {
  id: string;
  userId: string;
  organisation_id: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
  createdByUserId: string;
  purpose: 'ACCOUNT_ACTIVATION' | 'PASSWORD_SETUP';
}

export interface AuditLogEntry {
  id: string;
  organisation_id: string;
  userId: string;
  userName: string;
  userRole: string;
  timestamp: string;
  module: string;
  action:
    | 'CREATE'
    | 'UPDATE'
    | 'DELETE'
    | 'APPROVE'
    | 'REJECT'
    | 'LOGIN'
    | 'LOGOUT'
    | 'LOGIN_LOCKOUT'
    | 'PASSWORD_RESET'
    | 'BACKUP_EXPORT'
    | 'BACKUP_VERIFY'
    | 'BACKUP_RESTORE'
    | 'PERMISSION_CHANGE'
    | 'CONFIGURATION_CHANGE'
    | 'E_SIGN'
    | 'AUTOMATION'
    | 'PAYROLL_RUN'
    | 'PASSWORD_CHANGE'
    | 'EXIT_SETTLEMENT'
    | 'SYSTEM_PURGE'
    | 'SUPER_ADMIN_OVERRIDE'
    | 'SUPER_SUPER_ADMIN_OVERRIDE'
    | 'EXPORT_HISTORY'
    | 'ACCESS_DENIED'
    | 'VIEW';
  recordRef: string;
  oldValue: string;
  newValue: string;
  reasonForChange?: string;
  ipOrDeviceInfo?: string;
  createdByUserId?: string;
  createdByName?: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
  OVERRIDE_ACTION?: boolean;
  User_ID?: string;
  Role?: string;
  Module?: string;
  Record_ID?: string;
  Bypassed_Rule?: string;
  Before_Value?: string;
  After_Value?: string;
  Server_Timestamp?: string;
  roleLevelId?: RoleLevelId;
  roleTier?: number;
  cfrPart11Meaning?: string;
  makerUserId?: string;
  checkerUserId?: string;
  serverTimestampUtc?: string;
  prevHash?: string;
  entryHash?: string;
}

// ---------------- SAP MM ----------------
export interface Vendor {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  category: 'API / Raw Material' | 'Packaging Material' | 'Engineering' | 'Services';
  gstin: string;
  email: string;
  phone: string;
  rating: number; // 1-100
  onTimePct: number;
  qualityScorePct: number;
  paymentTerms: string;
  status: 'APPROVED' | 'PROBATION' | 'BLOCKED';
}

export interface PurchaseRequisition extends WorkflowAuditFields {
  id: string;
  organisation_id: string;
  prNumber: string;
  materialCode: string;
  materialName: string;
  qty: number;
  uom: string;
  estimatedUnitCost: number;
  requiredDate: string;
  department: string;
  sourceTrigger: 'MANUAL' | 'WM_REORDER_AUTO' | 'PP_MRP_AUTO';
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'RFQ_ISSUED' | 'CONVERTED_TO_PO' | 'REJECTED';
  createdAt: string;
}

export interface RfqRecord {
  id: string;
  organisation_id: string;
  rfqNumber: string;
  prNumber: string;
  materialCode: string;
  materialName: string;
  qty: number;
  uom: string;
  vendorId: string;
  vendorName: string;
  quotedUnitPrice: number;
  deliveryDays: number;
  status: 'SENT' | 'QUOTED' | 'AWARDED' | 'CLOSED';
}

export interface PurchaseOrder extends WorkflowAuditFields {
  id: string;
  organisation_id: string;
  poNumber: string;
  prNumber?: string;
  vendorId: string;
  vendorName: string;
  materialCode: string;
  materialName: string;
  qty: number;
  uom: string;
  unitPrice: number;
  gstPct: number;
  totalAmount: number;
  expectedDate: string;
  rfqNumber?: string;
  overDeliveryTolPct?: number;
  receivedQty?: number;
  invoicedQty?: number;
  documentType?: 'STANDARD' | 'SERVICE' | 'ASSET' | 'SUBCONTRACTING' | 'CONSIGNMENT' | 'STO' | 'FRAMEWORK' | 'RETURN';
  acctAssignmentCat?: 'K' | 'A' | 'P' | 'F';
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'GATE_NOTIFIED' | 'PARTIAL_GRN' | 'GRN_POSTED' | 'CLOSED';
  createdAt: string;
}

// ---------------- SAP WM / EWM ----------------
export type BatchQcStatus = 'UNRESTRICTED_USE' | 'QUALITY_HOLD' | 'REJECTED' | 'BLOCKED';

export type StoreType =
  | 'RM_STORE'
  | 'PM_STORE'
  | 'QUARANTINE'
  | 'APPROVED_STORE'
  | 'REJECTED_STORE'
  | 'FG_STORE'
  | 'ENG_SPARES'
  | 'COLD_STORAGE'
  | 'SOLVENT_HAZ';

export const STORE_TYPES: ReadonlyArray<{ key: StoreType; label: string; shortLabel: string }> = [
  { key: 'RM_STORE', label: 'Raw Material (RM) Store', shortLabel: 'RM Store' },
  { key: 'PM_STORE', label: 'Packing Material (PM) Store', shortLabel: 'PM Store' },
  { key: 'QUARANTINE', label: 'Quarantine Area', shortLabel: 'Quarantine' },
  { key: 'APPROVED_STORE', label: 'Approved Store', shortLabel: 'Approved' },
  { key: 'REJECTED_STORE', label: 'Rejected Store', shortLabel: 'Rejected' },
  { key: 'FG_STORE', label: 'Finished Goods (FG) Store', shortLabel: 'FG Store' },
  { key: 'ENG_SPARES', label: 'Engineering / Spares Store', shortLabel: 'Eng Spares' },
  { key: 'COLD_STORAGE', label: 'Cold Storage (2–8°C)', shortLabel: 'Cold Storage' },
  { key: 'SOLVENT_HAZ', label: 'Solvent / Hazardous Store', shortLabel: 'Solvent / Haz' },
];

export interface StoreTransferRecord {
  id: string;
  organisation_id: string;
  transferNo: string;
  batchId: string;
  batchNumber: string;
  materialCode: string;
  materialName: string;
  fromStore: StoreType;
  toStore: StoreType;
  fromBin: string;
  toBin: string;
  qty: number;
  uom: string;
  reason: string;
  transferredBy: string;
  transferredAt: string;
}

export interface WarehouseStockBatch {
  id: string;
  organisation_id: string;
  batchNumber: string;
  materialCode: string;
  materialName: string;
  materialType: 'RM' | 'PM' | 'FG';
  storeType?: StoreType;
  binLocation: string;
  rackZone: string;
  qty: number;
  uom: string;
  reorderLevel: number;
  unitCost: number;
  receivedDate: string;
  mfgDate: string;
  expiryDate: string;
  qcStatus: BatchQcStatus;
  poNumber?: string;
  arNumber?: string;
  potencyPct?: number;
  lodPct?: number;
  containerCount?: number;
}

export const INVENTORY_IMPORT_COLUMNS = [
  'Organisation_ID',
  'batchNumber',
  'materialCode',
  'materialName',
  'materialType',
  'binLocation',
  'rackZone',
  'qty',
  'uom',
  'reorderLevel',
  'unitCost',
  'receivedDate',
  'mfgDate',
  'expiryDate',
  'qcStatus',
  'poNumber',
] as const;

export interface GoodsReceiptNote {
  id: string;
  organisation_id: string;
  grnNumber: string;
  poNumber: string;
  vendorName: string;
  materialCode: string;
  materialName: string;
  materialType: 'RM' | 'PM' | 'FG';
  storeType?: StoreType;
  batchNumber: string;
  binLocation: string;
  qtyReceived: number;
  uom: string;
  unitCost: number;
  mfgDate?: string;
  expiryDate: string;
  arNumber?: string;
  containerCount?: number;
  qcLotNumber: string;
  securityGatePassNo?: string;
  matDocNumber?: string;
  movementType?: string;
  fiDocNumber?: string;
  idempotencyKey?: string;
  status: 'POSTED_QC_HOLD' | 'QC_RELEASED' | 'QC_REJECTED';
  postedAt: string;
}

export interface MaterialDispensing {
  id: string;
  organisation_id: string;
  dispenseNumber: string;
  batchNumber: string;
  materialCode: string;
  materialName: string;
  qtyIssued: number;
  uom: string;
  productionOrderNo: string;
  issuedBy: string;
  issuedAt: string;
  balanceId?: string;
  calibrationDueDate?: string;
  rawBalanceReading?: string;
  rawBalanceUnit?: string;
  grossWeight?: number;
  tareWeight?: number;
  netWeight?: number;
  targetWeight?: number;
  toleranceStatus?: 'WITHIN_TOLERANCE' | 'OUT_OF_TOLERANCE';
  captureMode?: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE' | 'MANUAL_NON_BALANCE';
  Capture_Mode?: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE' | 'MANUAL_NON_BALANCE';
  Overridden_By_User_ID?: string;
  Overridden_By_Role?: string;
  Server_Timestamp?: string;
  fromLocationId?: string;
}

export type BalanceConnectionType =
  | 'WEB_SERIAL_RS232'
  | 'TCP_IP_BRIDGE'
  | 'WEBSOCKET_BRIDGE'
  | 'USB_HID';

export type BalancePresetKey =
  | 'METTLER_TOLEDO_SICS'
  | 'SARTORIUS_SBI'
  | 'OHAUS_STANDARD'
  | 'ESSAE_STANDARD'
  | 'AVERY_WEIGH_TRONIX'
  | 'CUSTOM_GENERIC';

export interface WeighingBalanceConfig {
  id: string;
  organisation_id: string;
  balanceCode: string;
  equipmentId?: string;
  name: string;
  presetKey: BalancePresetKey;
  brand: string;
  connectionType: BalanceConnectionType;
  baudRate: number;
  dataBits: 7 | 8;
  parity: 'none' | 'even' | 'odd';
  stopBits: 1 | 2;
  lineEnding: string;
  pollCommand: string;
  sampleFrame: string;
  unstableIndicator: string;
  regexPattern: string;
  bridgeUrl?: string;
  defaultUnit: 'mg' | 'g' | 'kg';
  toleranceMode: 'PERCENT' | 'ABSOLUTE';
  toleranceValue: number;
  active: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface DispensingWeightAuditLog {
  id: string;
  organisation_id: string;
  dispensing_id: string;
  dispenseNumber: string;
  batchNumber: string;
  materialCode: string;
  materialName: string;
  materialType: 'RM' | 'PM' | 'FG';
  productionOrderNo: string;
  balance_id: string;
  calibration_due_date: string;
  daily_verification_status: 'PASSED' | 'PENDING' | 'FAILED' | 'OVERRIDE';
  operator_id: string;
  operator_name: string;
  raw_balance_reading: string;
  raw_balance_unit: string;
  captured_gross_weight: number;
  captured_tare_weight: number;
  captured_net_weight: number;
  unit: string;
  target_weight: number;
  tolerance_mode: 'PERCENT' | 'ABSOLUTE';
  tolerance_value: number;
  tolerance_min: number;
  tolerance_max: number;
  tolerance_status: 'WITHIN_TOLERANCE' | 'OUT_OF_TOLERANCE';
  capture_mode: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE';
  Capture_Mode?: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE';
  Overridden_By_User_ID?: string;
  Overridden_By_Role?: string;
  Server_Timestamp?: string;
  server_timestamp: string;
}

export interface StockLedgerEntry {
  id: string;
  organisation_id: string;
  action: 'DISPENSING_ISSUE';
  Production_Batch_No: string;
  Dispensing_ID: string;
  dispenseNumber: string;
  Material_Code: string;
  materialName: string;
  Material_Batch_No: string;
  From_Location_ID: string;
  Deducted_Qty: number;
  uom: string;
  Remaining_Batch_Balance: number;
  Capture_Mode?: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE' | 'MANUAL_NON_BALANCE';
  Overridden_By_User_ID?: string;
  Overridden_By_Role?: string;
  issuedBy: string;
  Server_Timestamp: string;
}

// ---------------- SAP PP ----------------
export interface BomComponent {
  materialCode: string;
  materialName: string;
  materialType: 'RM' | 'PM';
  qtyPerBatch: number;
  uom: string;
  overagePct?: number;
  stageName?: string;
  isApi?: boolean;
  potencyLodRequired?: boolean;
  defaultPotencyPct?: number;
  defaultLodPct?: number;
}

export interface BomRevisionEntry {
  version: string;
  changedBy: string;
  changedAt: string;
  reason: string;
}

export interface BomFormula {
  id: string;
  organisation_id: string;
  bomCode: string;
  mfrCode?: string;
  productCode: string;
  productName: string;
  batchSize: number;
  uom: string;
  version: string;
  effectiveDate?: string;
  status?: 'DRAFT' | 'EFFECTIVE' | 'SUPERSEDED';
  origin: 'PRODUCTION' | 'PLM_PROMOTED';
  components: BomComponent[];
  revisionHistory?: BomRevisionEntry[];
}

export interface ProductionIngredientLine {
  materialCode: string;
  materialName: string;
  materialType: 'RM' | 'PM';
  isApi: boolean;
  standardQty: number;
  uom: string;
  potencyPct: number;
  lodPct: number;
  actualDispensedQty: number;
  batchNumber?: string;
  arNumber?: string;
}

export interface ProductionOrder {
  id: string;
  organisation_id: string;
  orderNumber: string;
  productCode: string;
  productName: string;
  bomCode: string;
  mfrCode?: string;
  issueSlipNo?: string;
  plannedQty: number;
  uom: string;
  batchNumber: string;
  equipmentId: string;
  equipmentName: string;
  linkedSalesOrderNo?: string;
  sourceTrigger: 'MANUAL' | 'SD_SHORTAGE_AUTO';
  status: 'PLANNED' | 'IN_PRODUCTION' | 'PACKING' | 'COMPLETED_FG_HOLD' | 'QC_RELEASED';
  yieldPct: number;
  scheduledDate: string;
  ingredientDispensing?: ProductionIngredientLine[];
  lifecycleStatus?: PpProcessOrderLifecycleStatus;
  productionVersionCode?: string;
  recipeCode?: string;
  workCenterCode?: string;
  plannedOrderNo?: string;
  qualityHoldActive?: boolean;
  qualityHoldReason?: string;
  tecoAt?: string;
  closedAt?: string;
}

export interface BmrStep {
  stepNo: number;
  key: string;
  title: string;
  stage: 'LINE_CLEARANCE' | 'DISPENSING' | 'PROCESSING' | 'IPC' | 'YIELD' | 'QA_RELEASE';
  requiredParameterLabel: string;
  expectedRange?: string;
  enteredValue?: string;
  remarks?: string;
  operatorBy?: string;
  operatorAt?: string;
  supervisorBy?: string;
  supervisorAt?: string;
  qaVerifiedBy?: string;
  qaVerifiedAt?: string;
  status: 'PENDING' | 'COMPLETED';
}

export interface BmrRecord {
  id: string;
  organisation_id: string;
  bmrNumber: string;
  productionOrderNo: string;
  productName: string;
  batchNumber: string;
  equipmentId: string;
  lineCleared: boolean;
  lineClearanceBy: string;
  theoreticalYield: number;
  actualYield: number;
  yieldPct: number;
  status: 'IN_PROGRESS' | 'COMPLETED';
  completedAt?: string;
  steps?: BmrStep[];
}

export interface BprRecord {
  id: string;
  organisation_id: string;
  bprNumber: string;
  productionOrderNo: string;
  productName: string;
  batchNumber: string;
  packSize: string;
  packedUnits: number;
  qrPayload: string;
  mfgDate: string;
  expDate: string;
  status: 'PACKING' | 'COMPLETED_FG_HOLD';
}

// ---------------- SAP SD ----------------
export interface MarketingCampaign {
  id: string;
  organisation_id: string;
  campaignCode: string;
  name: string;
  channel: 'B2B Trade Show' | 'Field Sales' | 'Digital Portal' | 'Distributor Meet';
  budget: number;
  leadsGenerated: number;
  conversions: number;
  status: 'ACTIVE' | 'PLANNED' | 'COMPLETED';
}

export interface Customer {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  gstin: string;
  city: string;
  email: string;
  creditLimit: number;
  status: 'ACTIVE' | 'CREDIT_HOLD';
  customerType?: 'DOMESTIC' | 'EXPORT' | 'SEZ';
  stateCode?: string;
  pan?: string;
  cin?: string;
  paymentTermsDays?: number;
  priceGroup?: string;
  riskCategory?: 'LOW' | 'MEDIUM' | 'HIGH';
  phone?: string;
  billingAddress?: string;
  shippingAddress?: string;
  blockedReason?: string;
  approvedBy?: string;
}

export interface Quotation {
  id: string;
  organisation_id: string;
  quoteNumber: string;
  customerId: string;
  customerName: string;
  productCode: string;
  productName: string;
  qty: number;
  uom: string;
  unitPrice: number;
  validUntil: string;
  status: 'OPEN' | 'CONVERTED_TO_SO' | 'EXPIRED';
}

export interface SalesOrder {
  id: string;
  organisation_id: string;
  soNumber: string;
  customerId: string;
  customerName: string;
  productCode: string;
  productName: string;
  qty: number;
  uom: string;
  unitPrice: number;
  totalAmount: number;
  stockCheckResult: 'SUFFICIENT_STOCK' | 'PRODUCTION_TRIGGERED';
  linkedProductionOrderNo?: string;
  status: 'CONFIRMED' | 'AWAITING_PRODUCTION' | 'READY_TO_DISPATCH' | 'DISPATCHED';
  orderDate: string;
  orderType?: 'STANDARD' | 'CASH' | 'RUSH' | 'EXPORT' | 'SAMPLE' | 'FREE_OF_CHARGE' | 'RETURN' | 'REPLACEMENT' | 'CONTRACT';
  customerPoNumber?: string;
  requestedDeliveryDate?: string;
  discountPct?: number;
  gstRatePct?: number;
  gstType?: 'INTRA_STATE' | 'INTER_STATE' | 'EXPORT_LUT' | 'EXEMPT';
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  freightAmount?: number;
  creditBlocked?: boolean;
  creditBlockReason?: string;
  creditReleasedBy?: string;
  deliveredQty?: number;
  billedQty?: number;
  pricingBreakdown?: Array<{ code: string; label: string; amount: number }>;
}

export interface DispatchChallan {
  id: string;
  organisation_id: string;
  challanNumber: string;
  soNumber: string;
  customerName: string;
  productName: string;
  batchNumber: string;
  qtyDispatched: number;
  uom: string;
  vehicleNumber: string;
  gatePassNo: string;
  invoiceNumber: string;
  dispatchedAt: string;
}

// ---------------- SAP FI & CO ----------------
export interface GlJournalEntry {
  id: string;
  organisation_id: string;
  entryNumber: string;
  postingDate: string;
  accountCode: string;
  accountName: string;
  costCenterCode: string;
  debit: number;
  credit: number;
  narration: string;
  sourceModule: 'FI' | 'MM' | 'WM' | 'PP' | 'SD' | 'PS' | 'PAYROLL';
}

export interface ApInvoice extends WorkflowAuditFields {
  id: string;
  organisation_id: string;
  billNumber: string;
  poNumber: string;
  grnNumber?: string;
  vendorName: string;
  amount: number;
  gstAmount: number;
  totalPayable: number;
  dueDate: string;
  vendorInvoiceNo?: string;
  matDocNumber?: string;
  fiDocNumber?: string;
  threeWayMatchStatus?: 'PENDING_INVOICE' | 'MATCHED' | 'BLOCKED_PRICE' | 'BLOCKED_QTY' | 'BLOCKED_TAX' | 'BLOCKED_QC_REJECT' | 'RELEASED';
  paymentBlocked?: boolean;
  blockReason?: string;
  paidAmount?: number;
  paymentMethod?: 'NEFT' | 'RTGS' | 'IMPS' | 'BANK_TRANSFER' | 'CHEQUE';
  utrNumber?: string;
  bankReference?: string;
  paymentDate?: string;
  status: 'OPEN' | 'APPROVED' | 'PARTIAL_PAID' | 'PAID';
}

// ---------------- SAP S/4HANA MM / P2P Document Chain Backbone ----------------
export type ObycTransactionKey =
  | 'BSX'
  | 'WRX'
  | 'GBB'
  | 'PRD'
  | 'FRE'
  | 'KON'
  | 'VST'
  | 'VENDOR_RECON'
  | 'BANK_CLEARING';

export interface ObycAccountRule {
  id: string;
  organisation_id: string;
  companyCode: string;
  valuationGroupCode: string;
  valuationClass: string;
  transactionKey: ObycTransactionKey;
  movementType: string;
  glAccountCode: string;
  glAccountName: string;
  active: boolean;
  updatedByName?: string;
  updatedAt: string;
}

export interface MaterialDocumentEntry {
  id: string;
  organisation_id: string;
  matDocNumber: string;
  matDocYear: number;
  itemNo: number;
  movementType: string;
  stockCategory: 'UNRESTRICTED' | 'QUALITY_INSPECTION' | 'BLOCKED' | 'REJECTED' | 'CONSIGNMENT' | 'SUBCONTRACT' | 'IN_TRANSIT';
  materialCode: string;
  materialName: string;
  batchNumber?: string;
  poNumber?: string;
  grnNumber?: string;
  securityGatePassNo?: string;
  qcLotNumber?: string;
  fiDocNumber?: string;
  qtySigned: number;
  uom: string;
  unitCost: number;
  amountLocal: number;
  postingDate: string;
  reasonText?: string;
  actorUserId?: string;
  actorName?: string;
  createdAt: string;
}

export interface PoHistoryEntry {
  id: string;
  organisation_id: string;
  poNumber: string;
  category: 'E_GR' | 'Q_IR' | 'L_QC' | 'R_RETURN' | 'P_PAY' | 'S_SES';
  movementType?: string;
  referenceDocNo: string;
  qty: number;
  amount: number;
  debitCredit: 'S' | 'H';
  postingDate: string;
  note?: string;
  actorName?: string;
  createdAt: string;
}

export interface VendorPaymentRecord {
  id: string;
  organisation_id: string;
  paymentDocNo: string;
  poNumber?: string;
  billNumber: string;
  vendorName: string;
  paymentMethod: 'NEFT' | 'RTGS' | 'IMPS' | 'BANK_TRANSFER' | 'CHEQUE';
  bankReference?: string;
  utrNumber: string;
  paymentDate: string;
  amount: number;
  fiDocNumber: string;
  status: 'APPROVED' | 'BANK_CLEARED';
  approvedByUserId?: string;
  approvedByName?: string;
  createdAt: string;
}

export type P2pChainStage =
  | 'PR'
  | 'RFQ'
  | 'PO'
  | 'SECURITY_INWARD'
  | 'GRN'
  | 'QC_LOT'
  | 'MATDOC'
  | 'INVOICE'
  | 'PAYMENT';

export interface P2pDocumentLink {
  id: string;
  organisation_id: string;
  chainRootDoc: string;
  stage: P2pChainStage;
  docNumber: string;
  parentStage?: P2pChainStage;
  parentDocNumber?: string;
  status: string;
  amount?: number;
  qty?: number;
  actorName?: string;
  createdAt: string;
}

export interface ArInvoice {
  id: string;
  organisation_id: string;
  invoiceNumber: string;
  soNumber: string;
  challanNumber: string;
  customerName: string;
  customerGstin: string;
  taxableAmount: number;
  gstAmount: number;
  totalReceivable: number;
  dueDate: string;
  status: 'UNPAID' | 'COLLECTED';
}

export interface CostCenter {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  department: string;
  annualBudget: number;
  actualSpend: number;
  ownerName: string;
}

export interface ProfitCenter {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  segment: string;
  targetRevenue: number;
  actualRevenue: number;
  targetMarginPct: number;
  actualMarginPct: number;
  ownerName: string;
}

export interface InternalOrder {
  id: string;
  organisation_id: string;
  orderCode: string;
  title: string;
  orderType: 'R&D Initiative' | 'Marketing Event' | 'CapEx Audit' | 'Maintenance Job';
  costCenterCode: string;
  budgetAmount: number;
  actualCost: number;
  status: 'RELEASED' | 'CLOSED';
}

export interface FixedAsset {
  id: string;
  organisation_id: string;
  assetCode: string;
  name: string;
  assetClass: 'Plant & Machinery' | 'QC Analytical Lab' | 'IT Infrastructure' | 'Building & HVAC' | 'Vehicles';
  location: string;
  purchaseDate: string;
  acquisitionCost: number;
  depreciationRatePct: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  usefulLifeYears: number;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'RETIRED';
}

export interface TaxComplianceEntry {
  id: string;
  organisation_id: string;
  taxRefNo: string;
  taxType: 'GST_OUTPUT' | 'GST_INPUT' | 'TDS' | 'TCS' | 'VAT';
  linkedDocNo: string;
  partyName: string;
  partyTaxId: string;
  taxableAmount: number;
  taxRatePct: number;
  taxAmount: number;
  ewayBillNo?: string;
  irnNumber?: string;
  filingPeriod: string;
  status: 'LOGGED' | 'EWAY_GENERATED' | 'FILED';
}

export interface BankAccountRecord {
  id: string;
  organisation_id: string;
  accountCode: string;
  bankName: string;
  accountNumberMasked: string;
  ifscCode: string;
  accountType: 'CURRENT' | 'OD_CC' | 'ESCROW';
  bookBalance: number;
  bankStatementBalance: number;
  lastReconciledDate: string;
}

export interface TreasuryTransferRecord {
  id: string;
  organisation_id: string;
  transferNo: string;
  fromAccountCode: string;
  toAccountCode: string;
  amount: number;
  purpose: string;
  executedBy: string;
  executedAt: string;
  fiJournalEntryNo: string;
}

// ---------------- SCM EXTENSIONS (TM & CYCLE COUNT) ----------------
export interface TransportShipment {
  id: string;
  organisation_id: string;
  shipmentNo: string;
  linkedChallanNo: string;
  carrierName: string;
  routeOrigin: string;
  routeDestination: string;
  vehicleNumber: string;
  freightCost: number;
  estimatedDeliveryDate: string;
  status: 'ASSIGNED' | 'IN_TRANSIT' | 'DELIVERED';
}

export interface StockCountRecord {
  id: string;
  organisation_id: string;
  countNo: string;
  batchNumber: string;
  materialName: string;
  binLocation: string;
  bookQty: number;
  countedQty: number;
  varianceQty: number;
  uom: string;
  countedBy: string;
  countedAt: string;
  status: 'MATCHED' | 'VARIANCE_ADJUSTED';
}

export interface ServiceTicket {
  id: string;
  organisation_id: string;
  ticketNo: string;
  customerName: string;
  linkedInvoiceNo?: string;
  subject: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  assignedTo: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  createdAt: string;
}

// ---------------- TALENT MANAGEMENT & LMS ----------------
export interface JobRequisition {
  id: string;
  organisation_id: string;
  reqCode: string;
  title: string;
  department: string;
  openings: number;
  hiredCount: number;
  hiringManager: string;
  status: 'OPEN' | 'INTERVIEWING' | 'CLOSED';
}

export interface LmsCourse {
  id: string;
  organisation_id: string;
  courseCode: string;
  title: string;
  category: 'GMP & Compliance' | 'Safety & EHS' | 'SAP Operations' | 'Leadership';
  mandatory: boolean;
  assignedEmployees: number;
  completedEmployees: number;
  dueDate: string;
}

// ---------------- SAP QM ----------------
export interface QcTestParameter {
  name: string;
  specMin: number;
  specMax: number;
  unit: string;
  observed: number | null;
  passed: boolean | null;
}

export interface QcInspectionLot {
  id: string;
  organisation_id: string;
  lotNumber: string;
  sourceType: 'WM_GRN' | 'PP_FG_BMR';
  sourceRef: string;
  materialCode: string;
  materialName: string;
  batchNumber: string;
  sampleQty: string;
  status: 'PENDING_SAMPLING' | 'IN_TESTING' | 'RELEASED' | 'REJECTED';
  parameters: QcTestParameter[];
  analystName?: string;
  lastTestedByUserId?: string;
  coaNumber?: string;
  arNumber?: string;
  potencyPct?: number;
  lodPct?: number;
  decidedAt?: string;
}

export type SopWorkflowStage =
  | 'DRAFT'
  | 'DEPT_TECH_CHECK'
  | 'DEPT_HEAD_APPROVAL'
  | 'QA_REVIEW'
  | 'FINAL_QA_APPROVED'
  | 'REVIEW_DUE'
  | 'SUPERSEDED'
  | 'WITHDRAWN'
  | 'REJECTED';

export interface SopApprovalAuditEntry {
  stage: SopWorkflowStage | 'REVISION_INITIATED';
  action: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED' | 'WITHDRAWN' | 'REVIEW_DUE';
  actorUserId: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  remarks: string;
}

export interface SopAnnexureItem {
  id: string;
  annexureNo: string;
  title: string;
  docId?: string;
  fileName?: string;
  checksum?: string;
  uploadedAt?: string;
}

export interface SopAuthoredContent {
  purpose?: string;
  scope?: string;
  responsibilities?: string;
  precautions?: string;
  materialsEquipment?: string;
  procedure?: string;
  references?: string;
  annexuresSummary?: string;
  revisionHistory?: string;
  lastEditedBy?: string;
  lastEditedAt?: string;
}

export interface SopDocument {
  id: string;
  organisation_id: string;
  sopNumber: string;
  docCategory?: 'SOP' | 'STP' | 'BMR_TEMPLATE' | 'POLICY';
  creationMode?: 'AUTHORED' | 'UPLOADED';
  authoredContent?: SopAuthoredContent;
  title: string;
  department: string;
  version: string;
  effectiveDate: string;
  nextReviewDate: string;
  trainingRequired?: boolean;
  controlledCopyNo?: string;
  status:
    | 'DRAFT'
    | 'IN_REVIEW'
    | 'EFFECTIVE'
    | 'UNDER_REVISION'
    | 'REVIEW_DUE'
    | 'SUPERSEDED'
    | 'WITHDRAWN'
    | 'OBSOLETE'
    | 'REJECTED';
  workflowStage?: SopWorkflowStage;
  sopDocxId?: string;
  sopDocxName?: string;
  sopDocumentChecksum?: string;
  supersedesSopId?: string;
  supersededBySopId?: string;
  linkedChangeControlId?: string;
  linkedChangeControlNo?: string;
  withdrawalReason?: string;
  retrainingImpactNote?: string;
  annexures?: SopAnnexureItem[];
  allowTraineeDownload?: boolean;
  preparedByUserId?: string;
  preparedByName?: string;
  preparedAt?: string;
  deptTechCheckedByUserId?: string;
  deptTechCheckedByName?: string;
  deptTechCheckedAt?: string;
  deptHeadApprovedByUserId?: string;
  deptHeadApprovedByName?: string;
  deptHeadApprovedAt?: string;
  qaReviewedByUserId?: string;
  qaReviewedByName?: string;
  qaReviewedAt?: string;
  qaFinalApprovedByUserId?: string;
  qaFinalApprovedByName?: string;
  qaFinalApprovedAt?: string;
  approvalTrail?: SopApprovalAuditEntry[];
  minReadingSeconds?: number;
  passingScorePercent?: number;
  assessmentTimeLimitSeconds?: number;
  maxAllowedAttempts?: number;
}

export type SopQuestionType = 'MCQ' | 'TRUE_FALSE' | 'SCENARIO';

export interface SopQuestionItem {
  id: string;
  organisation_id: string;
  sopId: string;
  sopNumber: string;
  annexureId?: string;
  clauseRef: string;
  questionType: SopQuestionType;
  questionText: string;
  options: string[];
  /** Stripped by server when sent to trainees without QA/HR/Admin edit/approve rights. */
  correctOptionIndex?: number;
  createdBy: string;
  createdAt: string;
}

export interface TrainingAssessmentSummary {
  totalQuestions: number;
  attemptedCount: number;
  correctCount: number;
  incorrectCount: number;
  scorePercent: number;
  passingScorePercent: number;
  passFailStatus: 'PASS' | 'FAIL';
  missedClauses: string[];
  attemptNumber: number;
  maxAllowedAttempts: number;
  retrainingLocked: boolean;
  escalated: boolean;
  autoSubmittedByTimer?: boolean;
  serverTimestamp: string;
}

export interface TrainingAssessmentAuditLog {
  id: string;
  organisation_id: string;
  user_id: string;
  employee_code: string;
  employee_name: string;
  training_id: string;
  training_no: string;
  sop_id: string;
  sop_number: string;
  sop_version: string;
  annexure_ids: string[];
  actual_reading_duration_seconds: number;
  attempt_number: number;
  total_questions: number;
  attempted_count: number;
  correct_count: number;
  incorrect_count: number;
  score_percent: number;
  passing_score_percent: number;
  pass_fail_status: 'PASS' | 'FAIL';
  missed_clauses: string[];
  auto_submitted_by_timer?: boolean;
  server_timestamp: string;
}

export interface TrainingEscalationAlert {
  id: string;
  organisation_id: string;
  trainingId: string;
  trainingNo: string;
  empCode: string;
  empName: string;
  department: string;
  sopNumber: string;
  attemptNumber: number;
  maxAllowedAttempts: number;
  scorePercent: number;
  recipients: string[];
  status: 'OPEN' | 'RESOLVED';
  createdAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

// ---------------- Electronic Logbook (eLog) Module ----------------
export interface ELogFieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean' | 'datetime';
  required?: boolean;
  options?: string[];
  unit?: string;
}

export interface ELogTemplate {
  id: string;
  organisation_id: string;
  templateCode: string;
  title: string;
  category:
    | 'EQUIPMENT_USAGE'
    | 'AREA_CLEANING'
    | 'CALIBRATION_BALANCE'
    | 'LINE_CLEARANCE'
    | 'TEMP_RH'
    | 'CUSTOM';
  department: string;
  description?: string;
  fields: ELogFieldDef[];
  active: boolean;
  version?: string;
  status?: 'PENDING_QA_APPROVAL' | 'ACTIVE' | 'REJECTED';
  qaApprovedByUserId?: string;
  qaApprovedByName?: string;
  qaApprovedAt?: string;
  qaRemarks?: string;
  updatedByName?: string;
  updatedAt?: string;
  createdByName: string;
  createdAt: string;
}

export type ELogStatus = 'SUBMITTED' | 'CHECKED' | 'QA_APPROVED' | 'REJECTED';

export interface ELogEntry {
  id: string;
  organisation_id: string;
  entryNo: string;
  templateId: string;
  templateCode: string;
  templateTitle: string;
  category: ELogTemplate['category'];
  department: string;
  equipmentOrAreaRef: string;
  activityDate: string;
  values: Record<string, string | number | boolean>;
  status: ELogStatus;
  initiatedByUserId: string;
  initiatedByName: string;
  initiatedByRole: string;
  initiatedAt: string;
  initiatorRemarks?: string;
  checkedByUserId?: string;
  checkedByName?: string;
  checkedByRole?: string;
  checkedAt?: string;
  checkerRemarks?: string;
  qaApprovedByUserId?: string;
  qaApprovedByName?: string;
  qaApprovedByRole?: string;
  qaApprovedAt?: string;
  qaRemarks?: string;
  rejectedByName?: string;
  rejectedAt?: string;
  rejectedRemarks?: string;
  auditTrail: Array<{
    stage: 'INITIATED' | 'CHECKED' | 'QA_APPROVED' | 'REJECTED';
    userId: string;
    userName: string;
    userRole: string;
    timestamp: string;
    remarks: string;
  }>;
}

export interface DeviationRecord {
  id: string;
  organisation_id: string;
  devNumber: string;
  department: string;
  batchOrRef: string;
  severity: 'MINOR' | 'MAJOR' | 'CRITICAL';
  description: string;
  rootCause?: string;
  createdByUserId?: string;
  createdByName?: string;
  qaClosedBy?: string;
  qaClosedAt?: string;
  status: 'OPEN' | 'INVESTIGATING' | 'CLOSED';
  reportedDate: string;
}

export interface CapaRecord {
  id: string;
  organisation_id: string;
  capaNumber: string;
  linkedDeviationNo: string;
  actionPlan: string;
  rootCause?: string;
  effectivenessCheck?: string;
  ownerName: string;
  dueDate: string;
  createdByUserId?: string;
  createdByName?: string;
  qaClosedBy?: string;
  qaClosedAt?: string;
  status: 'OPEN' | 'IMPLEMENTED' | 'VERIFIED_CLOSED';
}

export interface ChangeControlCftMember {
  employeeId?: string;
  empCode?: string;
  name: string;
  department: string;
  role: string;
  comment?: string;
  reviewedAt?: string;
}

export interface ChangeControlRecord {
  id: string;
  organisation_id: string;
  ccfNumber: string;
  title: string;
  category: 'Process' | 'Equipment' | 'Specification' | 'Document';
  impactSummary: string;
  requestedBy: string;
  createdByUserId?: string;
  createdByName?: string;
  cftMembers?: ChangeControlCftMember[];
  impactAssessment?: string;
  impactAssessedBy?: string;
  impactAssessedAt?: string;
  linkedSopId?: string;
  linkedSopNumber?: string;
  linkedTrainingNos?: string[];
  implementationSummary?: string;
  implementedBy?: string;
  implementedAt?: string;
  effectivenessVerification?: string;
  effectivenessVerifiedBy?: string;
  effectivenessVerifiedAt?: string;
  qaApprovedBy?: string;
  qaApprovedAt?: string;
  closedBy?: string;
  closedAt?: string;
  status:
    | 'PROPOSED'
    | 'CFT_ASSIGNED'
    | 'IMPACT_ASSESSED'
    | 'QA_APPROVED'
    | 'IMPLEMENTED'
    | 'EFFECTIVENESS_VERIFIED'
    | 'CLOSED'
    | 'REJECTED';
}

export interface MarketComplaintRecord {
  id: string;
  organisation_id: string;
  complaintNo: string;
  customerName: string;
  productName: string;
  batchNumber: string;
  category: 'Quality' | 'Packaging' | 'Labelling' | 'Adverse Event';
  severity: 'MINOR' | 'MAJOR' | 'CRITICAL';
  description: string;
  rootCause?: string;
  linkedCapaNo?: string;
  qaClosedBy?: string;
  qaClosedAt?: string;
  reportedDate: string;
  status: 'OPEN' | 'INVESTIGATING' | 'CLOSED';
}

// ---------------- SAP PM ----------------
export type QualificationStageKey = 'URS' | 'DQ' | 'FAT' | 'SAT' | 'IQ' | 'OQ' | 'PQ';

export const QUALIFICATION_STAGE_ORDER: QualificationStageKey[] = [
  'URS',
  'DQ',
  'FAT',
  'SAT',
  'IQ',
  'OQ',
  'PQ',
];

export interface QualificationStageRecord {
  stage: QualificationStageKey;
  status: 'PENDING' | 'PASSED' | 'FAILED';
  protocolNo?: string;
  executionDate?: string;
  executedBy?: string;
  qaApprovedBy?: string;
  qaApprovedAt?: string;
  documentRef?: string;
  remarks?: string;
}

export interface EquipmentAsset {
  id: string;
  organisation_id: string;
  equipmentCode: string;
  name: string;
  assetCategory?: 'MACHINE' | 'WEIGHING_BALANCE' | 'INSTRUMENT' | 'UTILITY';
  department: string;
  location: string;
  ursStatus?: 'PASSED' | 'PENDING';
  dqStatus: 'PASSED' | 'PENDING';
  fatStatus?: 'PASSED' | 'PENDING';
  satStatus?: 'PASSED' | 'PENDING';
  iqStatus: 'PASSED' | 'PENDING';
  oqStatus: 'PASSED' | 'PENDING';
  pqStatus: 'PASSED' | 'PENDING';
  qualificationStages?: QualificationStageRecord[];
  qualificationDue: string;
  calibrationDue: string;
  calibrationStatus: 'VALID' | 'DUE_SOON' | 'OVERDUE';
  pmFrequencyDays: number;
  nextPmDate: string;
  lastPmDate?: string;
  lastPmDoneBy?: string;
  operationalStatus: 'AVAILABLE' | 'BREAKDOWN' | 'MAINTENANCE';
}

export interface PmMaintenanceSchedule {
  id: string;
  organisation_id: string;
  scheduleCode: string;
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  checklistItems: Array<{ label: string; done: boolean }>;
  lastDoneDate?: string;
  nextDueDate: string;
  doneBy?: string;
  status: 'DUE' | 'OVERDUE' | 'COMPLETED';
  remarks?: string;
}

export interface CalibrationTestPoint {
  parameter: string;
  standardWeightOrRef: string;
  nominalValue: number;
  toleranceMin: number;
  toleranceMax: number;
  actualReading: number;
  unit: string;
  passed: boolean;
}

export interface CalibrationAuditEntry {
  timestamp: string;
  userId: string;
  userName: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
}

export interface CalibrationRecord {
  id: string;
  organisation_id: string;
  calibrationNo: string;
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  category?: 'WEIGHING_BALANCE' | 'MACHINE_EQUIPMENT' | 'MATERIAL_PRODUCT';
  standardTag?: 'USP_41_1251' | 'WHO_GMP' | 'FDA_21_CFR_PART_11';
  recordType: 'CALIBRATION' | 'DAILY_VERIFICATION';
  calibrationDate: string;
  nextDueDate: string;
  testPoints: CalibrationTestPoint[];
  overallResult: 'PASS' | 'FAIL';
  autoLocked?: boolean;
  iqOqPqStatus?: string;
  repeatabilitySd?: number;
  minWeightUsp41?: number;
  certificateRef?: string;
  calibratedBy: string;
  checkedBy?: string;
  checkedAt?: string;
  qaVerifiedBy?: string;
  qaVerifiedAt?: string;
  remarks?: string;
  part11AuditTrail?: CalibrationAuditEntry[];
}

export interface UtilityLog {
  id: string;
  organisation_id: string;
  timestamp: string;
  areaName: string;
  hvacDpPa: number;
  tempCelsius: number;
  humidityPct: number;
  waterConductivityUs: number;
  recordedBy: string;
  status: 'WITHIN_LIMIT' | 'ALERT';
}

export interface BreakdownTicket {
  id: string;
  organisation_id: string;
  ticketNumber: string;
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  issueSummary: string;
  priority: 'HIGH' | 'CRITICAL' | 'MEDIUM';
  reportedBy: string;
  reportedAt: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  resolutionNote?: string;
}

// ---------------- SAP PLM ----------------
export interface PlmFormula {
  id: string;
  organisation_id: string;
  formulaCode: string;
  productName: string;
  therapeuticOrUse: string;
  version: string;
  batchSize: number;
  uom: string;
  status: 'R&D_DRAFT' | 'STABILITY_TESTING' | 'APPROVED' | 'PROMOTED_TO_BOM';
  promotedBomCode?: string;
  components: BomComponent[];
}

export interface PlmTrialBatch {
  id: string;
  organisation_id: string;
  trialCode: string;
  formulaCode: string;
  productName: string;
  trialDate: string;
  yieldPct: number;
  observations: string;
  outcome: 'PASS' | 'REFORMULATE';
}

export interface StabilityStudy {
  id: string;
  organisation_id: string;
  studyCode: string;
  formulaCode: string;
  batchNo: string;
  condition: '25°C / 60% RH' | '30°C / 65% RH' | '40°C / 75% RH';
  timepoint: 'Initial' | '3M' | '6M' | '12M';
  assayPct: number;
  nextPullDate: string;
  status: 'COMPLIANT' | 'OUT_OF_TREND';
}

// ---------------- SAP PS ----------------
export interface CapexProject {
  id: string;
  organisation_id: string;
  projectCode: string;
  name: string;
  costCenterCode: string;
  managerName: string;
  totalBudget: number;
  spentAmount: number;
  progressPct: number;
  targetEndDate: string;
  status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
}

export interface WbsTask {
  id: string;
  organisation_id: string;
  projectCode: string;
  wbsCode: string;
  title: string;
  ownerName: string;
  budgetAllocated: number;
  actualCost: number;
  milestoneDate: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
}

// ---------------- Security & Gate Management ----------------
export interface VisitorPass {
  id: string;
  organisation_id: string;
  passNo: string;
  visitorName: string;
  mobile?: string;
  company: string;
  hostEmployee: string;
  hostDepartment?: string;
  purpose: string;
  idProofType?: string;
  idProofNumber?: string;
  carryInAssets?: string;
  photoDataUrl?: string;
  checkInTime: string;
  checkOutTime?: string;
  hostSignOffBy?: string;
  securityOfficer?: string;
  status: 'INSIDE_PREMISES' | 'CHECKED_OUT';
}

export interface VehicleLog {
  id: string;
  organisation_id: string;
  logNo: string;
  slipNo?: string;
  vehicleNumber: string;
  transporterName?: string;
  driverName: string;
  driverLicenseNo?: string;
  driverMobile?: string;
  movementType: 'INWARD' | 'OUTWARD';
  linkedRefNo: string;
  gatePassRef?: string;
  poInvoiceEwayNo?: string;
  materialDescription?: string;
  grossWeightKg: number;
  tareWeightKg?: number;
  netWeightKg?: number;
  weighbridgeOperator?: string;
  securitySignOffBy?: string;
  qaSignOffBy?: string;
  qaSignOffStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  entryTime: string;
  weighOutTime?: string;
  exitTime?: string;
  status: 'AT_GATE' | 'INSIDE' | 'EXITED';
}

export interface GatePassLineItem {
  description: string;
  qty: string;
  uom: string;
  remarks?: string;
}

export interface MaterialGatePass {
  id: string;
  organisation_id: string;
  gatePassNo: string;
  passType?: 'RGP' | 'NRGP' | 'SCRAP' | 'JOB_WORK' | 'VISITOR';
  direction: 'INWARD_PO' | 'OUTWARD_DISPATCH';
  linkedDocNo: string; // PO, SO/Challan, or Maintenance ref
  partyName: string;
  materialSummary: string;
  qtyText: string;
  vehicleNumber: string;
  ewayBillNo?: string;
  ewayBillValidUntil?: string;
  transporterName?: string;
  transporterGstin?: string;
  lrDocketNo?: string;
  driverName?: string;
  driverMobile?: string;
  sealNumber?: string;
  securityCheckOutAt?: string;
  securityReturnAt?: string;
  returnDueDate?: string;
  approvedBy?: string;
  lineItems?: GatePassLineItem[];
  status: 'EXPECTED' | 'AT_GATE_VERIFIED' | 'RECEIVED_IN_WM' | 'DISPATCHED_OUT' | 'RETURNED_CLOSED';
  timestamp: string;
}

// ---------------- SAP HCM, Time Office & Payroll ----------------
export interface Employee {
  id: string;
  organisation_id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  plantCode?: string;
  reportingManager: string;
  email: string;
  joiningDate: string;
  shiftName: 'Shift A (06:00-14:00)' | 'Shift B (14:00-22:00)' | 'General (09:00-18:00)';
  basicSalary: number;
  hra: number;
  allowances: number;
  pfDeductionPct: number;
  esiDeductionPct: number;
  taxDeduction: number;
  appraisalRating: number; // 1-5
  appraisalNote: string;
  onboardingCompleted: number;
  onboardingTotal: number;
  onboardingChecklist?: Array<{ id: string; label: string; completed: boolean; completedAt?: string }>;
  provisionUserAccount?: boolean;
  status: 'ACTIVE' | 'ON_NOTICE' | 'OFFBOARDED';
  photoDataUrl?: string;
  phone?: string;
  personalEmail?: string;
  address?: string;
  probationStatus?: 'PROBATION' | 'CONFIRMED' | 'NOTICE' | 'EXITED';
  confirmationDate?: string;
  uan?: string;
  esicNo?: string;
  pan?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  ctcHistory?: Array<{
    effectiveDate: string;
    basicSalary: number;
    hra: number;
    allowances: number;
    annualCtc: number;
    reason: string;
  }>;
}

export interface EmployeeLedgerEntry {
  id: string;
  organisation_id: string;
  entryNo: string;
  empId: string;
  empCode: string;
  empName: string;
  date: string;
  type: 'ADVANCE' | 'LOAN' | 'REIMBURSEMENT' | 'DEDUCTION' | 'SETTLEMENT';
  description: string;
  debit: number;
  credit: number;
  refNo?: string;
  recordedBy: string;
  createdAt: string;
}

export interface AttendanceLog {
  id: string;
  organisation_id: string;
  empCode: string;
  empName: string;
  department: string;
  date: string;
  shiftName: string;
  checkInTime: string;
  outTime?: string;
  lateMark?: boolean;
  earlyOutMark?: boolean;
  geoTag: string;
  overtimeHours: number;
  status: 'PRESENT' | 'LATE' | 'ABSENT' | 'HALF_DAY' | 'LEAVE' | 'OD';
}

export interface LeaveRequest extends WorkflowAuditFields {
  id: string;
  organisation_id: string;
  leaveNo: string;
  empCode: string;
  empName: string;
  department: string;
  leaveType: 'PAID_EARNED' | 'CASUAL_PAID' | 'SICK_PAID' | 'UNPAID';
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface PayslipRecord {
  id: string;
  organisation_id: string;
  payslipNo: string;
  payrollRunId: string;
  month: string;
  empCode: string;
  empName: string;
  department: string;
  workingDays: number;
  presentDays: number;
  paidLeaveDays: number;
  overtimeHours: number;
  grossEarnings: number;
  overtimePay: number;
  pfDeduction: number;
  esiDeduction: number;
  ptDeduction?: number;
  lwfDeduction?: number;
  taxDeduction: number;
  netPayable: number;
  generatedAt: string;
}

export interface PayrollRunRecord {
  id: string;
  organisation_id: string;
  runCode: string;
  month: string;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNetPayable: number;
  fiJournalEntryNo: string;
  runBy: string;
  runAt: string;
}

// ---------------- E2E Workflow Tracker ----------------
export type PipelineStageKey =
  | 'sales_order'
  | 'mrp'
  | 'purchase'
  | 'gate'
  | 'grn'
  | 'qc'
  | 'bmr'
  | 'bpr'
  | 'dispatch'
  | 'finance';

export interface PipelineStageState {
  key: PipelineStageKey;
  label: string;
  module: ModuleKey;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING';
  docRef: string;
  detail: string;
  updatedAt: string;
}

export interface E2EFlowTrace {
  id: string;
  organisation_id: string;
  traceCode: string;
  flowType: 'O2C' | 'P2P';
  title: string;
  partyName: string;
  productOrMaterial: string;
  stages: PipelineStageState[];
}

export type ExitDepartmentKey =
  | 'WAREHOUSE'
  | 'IT_ADMIN'
  | 'SECURITY_GATE'
  | 'TIME_OFFICE'
  | 'FINANCE'
  | 'QA'
  | 'HR';

export interface DepartmentNoDuesItem {
  departmentKey: ExitDepartmentKey;
  departmentLabel: string;
  status: 'PENDING' | 'CLEARED';
  recoveryAmount: number;
  clearedBy?: string;
  clearedAt?: string;
  remarks?: string;
}

export interface FnfSettlementRecord {
  settlementNo: string;
  payableDays: number;
  salaryPayable: number;
  leaveEncashmentDays: number;
  leaveEncashmentAmount: number;
  statutoryDeductions: number;
  recoveryDeductions: number;
  netFnfPayable: number;
  fiJournalEntryNo: string;
  settledBy: string;
  settledAt: string;
}

export interface ExitClearanceCase {
  id: string;
  organisation_id: string;
  exitNo: string;
  empId: string;
  empCode: string;
  empName: string;
  department: string;
  designation: string;
  exitType: 'RESIGNATION' | 'RETIREMENT' | 'CONTRACT_END' | 'TERMINATION';
  resignationDate?: string;
  noticePeriodDays?: number;
  initiatedDate: string;
  lastWorkingDay: string;
  reason: string;
  status: 'IN_CLEARANCE' | 'READY_FOR_FNF' | 'SETTLED';
  clearances: DepartmentNoDuesItem[];
  fnfSettlement?: FnfSettlementRecord;
}

// ---------------- Dedicated Employee Training Module (GMP / Pharma) ----------------
export interface EmployeeTrainingRecord {
  id: string;
  organisation_id: string;
  trainingNo: string;
  empCode: string;
  empName: string;
  department: string;
  category: 'SOP' | 'GMP' | 'SAFETY' | 'ROLE_SPECIFIC';
  trainingType: 'INDUCTION' | 'ANNUAL_REFRESHER' | 'SOP_REVISION' | 'ON_THE_JOB';
  topicTitle: string;
  sopRef?: string;
  trainerName: string;
  scheduledDate: string;
  dueDate: string;
  completionDate?: string;
  assessmentScore?: number;
  passScorePct?: number;
  result: 'PENDING' | 'PASS' | 'FAIL';
  mandatory: boolean;
  certificateDocRef?: string;
  minReadMinutes?: number;
  loggedReadSeconds?: number;
  sopScrolledCompleted?: boolean;
  sopAcknowledgedAt?: string;
  digitalSignatureBy?: string;
  retrainingDueDate?: string;
  quizScorePct?: number;
  remarks?: string;
  sopId?: string;
  sopVersion?: string;
  statusLabel?: string;
  minReadingSeconds?: number;
  assessmentTimeLimitSeconds?: number;
  maxAllowedAttempts?: number;
  attemptCount?: number;
  requiresMandatoryReRead?: boolean;
  retrainingLocked?: boolean;
  retrainingLockReason?: string;
  lastMissedClauses?: string[];
  lastAttemptSummary?: TrainingAssessmentSummary;
  employeeId?: string;
  plantCode?: string;
  designation?: string;
  courseCode?: string;
  sopDocumentId?: string;
  sopChecksum?: string;
  qualifiedAt?: string;
  qualifiedByTrainerId?: string;
  qualifiedByTrainerName?: string;
  effectivenessNote?: string;
  retrainingTriggeredBySopId?: string;
  isHistoricalRevision?: boolean;
}

// ---------------- HR Letters & Certificates Repository ----------------
export type HrLetterType =
  | 'OFFER_LETTER'
  | 'APPOINTMENT_LETTER'
  | 'CONFIRMATION_LETTER'
  | 'INCREMENT_APPRAISAL'
  | 'TRANSFER_PROMOTION'
  | 'WARNING_SHOW_CAUSE'
  | 'EXPERIENCE_CERTIFICATE'
  | 'RELIEVING_LETTER';

export interface HrLetterRecord {
  id: string;
  organisation_id: string;
  letterNo: string;
  letterType: HrLetterType;
  empId: string;
  empCode: string;
  empName: string;
  department: string;
  designation: string;
  subject: string;
  bodyText: string;
  effectiveDate: string;
  isExternalCandidate?: boolean;
  candidateEmail?: string;
  candidateMobile?: string;
  candidateAddress?: string;
  proposedMonthlyGross?: number;
  status: 'DRAFT' | 'HR_VERIFIED' | 'APPROVED' | 'ISSUED';
  createdByUserId?: string;
  createdByName?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  approvedByName?: string;
  approvedAt?: string;
  issuedAt?: string;
  createdAt: string;
}

// ---------------- Universal Document Attachment & Immutable Audit Trail ----------------
export interface DocumentAttachment {
  id: string;
  organisation_id: string;
  module: string;
  recordRef: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  storageKey: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: string;
  uploadedAt: string;
  remarks: string;
  status: 'ACTIVE' | 'REPLACED' | 'DELETED';
  sha256Checksum?: string;
  fileSignatureValid?: boolean;
}

export interface DocumentAuditEntry {
  id: string;
  organisation_id: string;
  documentId: string;
  module: string;
  recordRef: string;
  documentName: string;
  version: number;
  action: 'UPLOADED' | 'VIEWED_DOWNLOADED' | 'REPLACED' | 'DELETED';
  actorUserId: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  remarks: string;
}

// ---------------- Auto-Generated Dynamic Industry Modules ----------------
export interface IndustryOpsRecord {
  id: string;
  organisation_id: string;
  recordCode: string;
  mode:
    | 'PHARMA_STABILITY_PV'
    | 'MFG_PM_CALIBRATION'
    | 'CONSTRUCTION_BOQ_SITE'
    | 'LOGISTICS_FLEET_COLDCHAIN'
    | 'IT_SPRINT_SLA'
    | 'RETAIL_POS_DEALER';
  title: string;
  category: string;
  refCode: string;
  ownerName: string;
  metricLabel: string;
  metricValue: string;
  secondaryValue?: string;
  targetDate: string;
  status: 'ACTIVE' | 'IN_PROGRESS' | 'COMPLETED' | 'ALERT';
  notes?: string;
  createdAt: string;
}

// ---------------- Super-Super Admin Approved Guest Demo Requests ----------------
export type GuestDemoRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';

export interface GuestDemoRequestRecord {
  id: string;
  fullName: string;
  organisation: string;
  email: string;
  roleTitle?: string;
  industryKey: DemoIndustryKey;
  purpose?: string;
  status: GuestDemoRequestStatus;
  requestedAt: string;
  updatedAt: string;
  reviewedAt?: string;
  reviewedById?: string;
  reviewedByName?: string;
  rejectionReason?: string;
  accessCodeHash?: string;
  expiresAt?: string;
  maxUses?: number;
  usedCount: number;
  lastUsedAt?: string;
}

// ---------------- Master Persisted Store ----------------
export interface ErpDatabaseState {
  organisations: Organisation[];
  users: ErpUser[];
  guestDemoRequests?: GuestDemoRequestRecord[];
  pricingState?: PricingState;
  passwordResetTickets?: PasswordResetTicket[];
  activationTokens?: ActivationTokenRecord[];
  auditLogs: AuditLogEntry[];
  vendors: Vendor[];
  purchaseRequisitions: PurchaseRequisition[];
  rfqs: RfqRecord[];
  purchaseOrders: PurchaseOrder[];
  stockBatches: WarehouseStockBatch[];
  grns: GoodsReceiptNote[];
  dispensings: MaterialDispensing[];
  boms: BomFormula[];
  productionOrders: ProductionOrder[];
  bmrs: BmrRecord[];
  bprs: BprRecord[];
  campaigns: MarketingCampaign[];
  customers: Customer[];
  quotations: Quotation[];
  salesOrders: SalesOrder[];
  dispatches: DispatchChallan[];
  glEntries: GlJournalEntry[];
  apInvoices: ApInvoice[];
  arInvoices: ArInvoice[];
  costCenters: CostCenter[];
  profitCenters: ProfitCenter[];
  internalOrders: InternalOrder[];
  fixedAssets: FixedAsset[];
  taxEntries: TaxComplianceEntry[];
  bankAccounts: BankAccountRecord[];
  treasuryTransfers: TreasuryTransferRecord[];
  transportShipments: TransportShipment[];
  stockCounts: StockCountRecord[];
  serviceTickets: ServiceTicket[];
  jobRequisitions: JobRequisition[];
  lmsCourses: LmsCourse[];
  qcLots: QcInspectionLot[];
  sops: SopDocument[];
  deviations: DeviationRecord[];
  capas: CapaRecord[];
  changeControls: ChangeControlRecord[];
  equipment: EquipmentAsset[];
  utilityLogs: UtilityLog[];
  breakdownTickets: BreakdownTicket[];
  plmFormulas: PlmFormula[];
  plmTrials: PlmTrialBatch[];
  stabilityStudies: StabilityStudy[];
  capexProjects: CapexProject[];
  wbsTasks: WbsTask[];
  visitorPasses: VisitorPass[];
  vehicleLogs: VehicleLog[];
  materialGatePasses: MaterialGatePass[];
  employees: Employee[];
  attendanceLogs: AttendanceLog[];
  leaveRequests: LeaveRequest[];
  payrollRuns: PayrollRunRecord[];
  payslips: PayslipRecord[];
  exitClearances: ExitClearanceCase[];
  e2eTraces: E2EFlowTrace[];
  trainingRecords?: EmployeeTrainingRecord[];
  roleMatrices?: Record<string, UserPrivilegeMatrix>;
  documents?: DocumentAttachment[];
  documentBlobs?: Record<string, string>;
  documentAuditLogs?: DocumentAuditEntry[];
  industryOpsRecords?: IndustryOpsRecord[];
  storeTransfers?: StoreTransferRecord[];
  pmSchedules?: PmMaintenanceSchedule[];
  calibrationRecords?: CalibrationRecord[];
  marketComplaints?: MarketComplaintRecord[];
  importLogs?: ImportLogEntry[];
  hrLetters?: HrLetterRecord[];
  employeeLedgers?: EmployeeLedgerEntry[];
  eLogTemplates?: ELogTemplate[];
  eLogEntries?: ELogEntry[];
  scanAuditLogs?: ScanAuditLogEntry[];
  weighingBalances?: WeighingBalanceConfig[];
  dispensingAuditLogs?: DispensingWeightAuditLog[];
  sopQuestions?: SopQuestionItem[];
  trainingAuditLogs?: TrainingAssessmentAuditLog[];
  trainingEscalationAlerts?: TrainingEscalationAlert[];
  labelTemplates?: LabelTemplateConfig[];
  stockLedger?: StockLedgerEntry[];
  suiteRecords?: SuiteRecord[];
  ewayBills?: EwayBillRecord[];
  grnChecklists?: GrnChecklistRecord[];
  scadaZones?: ScadaZoneConfig[];
  scadaReadings?: ScadaReadingEntry[];
  integrationConfigs?: IntegrationServiceConfig[];
  integrationLogs?: IntegrationAuditLog[];
  integrationDelegations?: IntegrationAdminDelegation[];
  obycAccountRules?: ObycAccountRule[];
  materialDocuments?: MaterialDocumentEntry[];
  poHistory?: PoHistoryEntry[];
  vendorPayments?: VendorPaymentRecord[];
  p2pDocumentLinks?: P2pDocumentLink[];
  wmStorageTypes?: WarehouseStorageType[];
  wmBins?: WarehouseBin[];
  storageUnits?: StorageUnit[];
  warehouseTasks?: WarehouseTask[];
  dispensingBooths?: DispensingBooth[];
  boothLineClearances?: BoothLineClearance[];
  partialDrumRecords?: PartialDrumRecord[];
  tempRhLogs?: TempRhReading[];
  batchRecalls?: BatchRecallRecord[];
  electronicSignatures?: ElectronicSignatureRecord[];
  wmExceptions?: WmExceptionEvent[];
  ppWorkCenters?: PpWorkCenter[];
  ppMasterRecipes?: PpMasterRecipe[];
  ppProductionVersions?: PpProductionVersion[];
  ppPlannedOrders?: PpPlannedOrder[];
  ppMrns?: PpMrnRecord[];
  ppPhaseConfirmations?: PpPhaseConfirmation[];
  ppIpqcChecks?: PpIpqcCheckRecord[];
  ppFgHandovers?: PpFgHandoverRecord[];
  ppOrderCostings?: PpOrderCostingRecord[];
  ppDeviations?: PpDeviationRecord[];
  vivaProe?: VivaProeStoreState;
  enterpriseEmail?: EnterpriseEmailStoreState;
  globalCompliance?: GlobalComplianceStoreState;
  sdEnterpriseAreas?: SdEnterpriseArea[];
  sdPricingConditions?: SdPricingCondition[];
  sdInquiries?: SdInquiryRecord[];
  sdContracts?: SdContractRecord[];
  sdDeliveries?: SdDeliveryRecord[];
  sdCustomerPayments?: SdCustomerPaymentRecord[];
  sdReturnOrders?: SdReturnOrderRecord[];
  sdExportDocs?: SdExportDocRecord[];
  sdGstEinvoiceLogs?: SdGstEinvoiceLogRecord[];
  sdCreditReleases?: SdCreditReleaseRecord[];
  tenantNumberSequences?: TenantNumberSequence[];
  integrationOutbox?: IntegrationOutboxEvent[];
  foundationApprovals?: FoundationApprovalRecord[];
  foundationConfigs?: FoundationConfigRecord[];
  rootSecurityState?: RootSecurityProfileState;
  rootSecurityEvents?: RootSecurityEvent[];
  customIntegrations?: IntegrationCatalogEntry[];
  bulkMasterHistory?: BulkMasterImportLog[];
  esignRecords?: ESignRecord[];
  workflowPolicies?: Record<string, WorkflowPolicyRule[]>;
  rootControlConfig?: RootControlConfig;
  rootConfigHistory?: RootConfigVersion[];
  revokedSessionIds?: string[];
  activeSessions?: Array<{
    sid: string;
    userId: string;
    organisation_id: string;
    createdAt: string;
    expiresAt: string;
    revokedAt?: string;
    lastActiveAt?: string;
    mfaVerified?: boolean;
    deviceInfo?: string;
    ipOrDevice?: string;
  }>;
  autoTenantRegistry?: AutomobileTenantRegistration[];
}

export interface SuiteRecord {
  id: string;
  organisation_id: string;
  moduleKey: SuiteModuleKey;
  recordCode: string;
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
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  lastModifiedByUserId?: string;
  lastModifiedByName?: string;
  updatedAt?: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export type PrintPaperPresetKey =
  | 'LABEL_50x25'
  | 'LABEL_75x50'
  | 'LABEL_100x50'
  | 'LABEL_100x150'
  | 'THERMAL_80MM'
  | 'A4_PORTRAIT'
  | 'A5_SLIP';

export type LabelTemplateSizeKey =
  | 'LABEL_50x25'
  | 'LABEL_75x50'
  | 'LABEL_100x50'
  | 'LABEL_100x150';

export type LabelCategory =
  | 'MATERIAL_STATUS'
  | 'DISPENSING'
  | 'FINISHED_GOODS'
  | 'SHIPPING'
  | 'ASSET_EQUIPMENT';

export type LabelFieldKey =
  | 'Company_Name'
  | 'Item_Code'
  | 'Item_Name'
  | 'Batch_Lot_No'
  | 'AR_No'
  | 'Status_Badge'
  | 'Mfg_Date'
  | 'Expiry_Retest_Date'
  | 'Gross_Weight'
  | 'Tare_Weight'
  | 'Net_Weight'
  | 'Potency_LOD'
  | 'Container_X_of_Y'
  | 'Customer_Vendor_Name'
  | 'PO_SO_Number'
  | 'Verified_By'
  | 'Print_Timestamp'
  | 'BARCODE_1D'
  | 'QR_2D';

export interface LabelTemplateConfig {
  id: string;
  organisation_id: string;
  sizeKey: LabelTemplateSizeKey;
  category: LabelCategory;
  name: string;
  dpi: 203 | 300;
  fontSize: 'SMALL' | 'MEDIUM' | 'LARGE';
  qrMagnification: number; // 1..10
  barcodeHeightMm: number;
  showBorder: boolean;
  orderedFields: LabelFieldKey[];
  enabledFields: LabelFieldKey[];
  customZplOverride?: string;
  updatedByUserId?: string;
  updatedByName?: string;
  updatedAt?: string;
}

export type ScanDeviceType = 'MOBILE' | 'TABLET' | 'HANDHELD_SCANNER' | 'DESKTOP';
export type ScanEntityType = 'MATERIAL' | 'PRODUCT' | 'MACHINE' | 'EQUIPMENT';

export interface ScanAuditLogEntry {
  id: string;
  organisation_id: string;
  user_id: string;
  userName: string;
  userRole: string;
  device_type: ScanDeviceType;
  entity_type: ScanEntityType;
  entity_id: string;
  scanned_code: string;
  action_taken: string;
  status: 'RESOLVED' | 'REJECTED_CROSS_TENANT' | 'NOT_FOUND' | 'ACTION_EXECUTED';
  timestamp: string;
}

export interface ImportLogEntry {
  id: string;
  organisation_id: string;
  entityType: 'INVENTORY_OPENING_STOCK' | 'EMPLOYEE_ONBOARDING';
  fileName: string;
  totalRows: number;
  validRows: number;
  excludedRows: number;
  errorRows: number;
  importedCount: number;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  errorSummary?: string;
  importedByUserId: string;
  importedByName: string;
  createdAt: string;
}

export interface SahayakDraftAction {
  type: 'DRAFT_PR' | 'DRAFT_LEAVE' | 'DRAFT_ISSUE';
  title: string;
  summary: string;
  data: Record<string, string | number>;
}

// ============================================================================
// SAP WM / EWM Inspired Pharmaceutical GMP Types (Additive)
// ============================================================================

export type WmWorkflowMode = 'TRANSFER_ORDER' | 'WAREHOUSE_TASK';
export type WmPutawayStrategy =
  | 'FIXED_BIN'
  | 'NEXT_EMPTY_BIN'
  | 'OPEN_STORAGE'
  | 'ADDITION_TO_EXISTING'
  | 'BULK_STORAGE'
  | 'CAPACITY_BASED'
  | 'TEMP_MATCH';

export type WmTaskType =
  | 'PUTAWAY'
  | 'PICKING'
  | 'BIN_TO_BIN'
  | 'REPLENISHMENT'
  | 'PARTIAL_DRUM_RETURN'
  | 'DISPENSING_STAGE'
  | 'PHYSICAL_INVENTORY'
  | 'RECALL_QUARANTINE';

export interface WarehouseStorageType {
  id: string;
  organisation_id: string;
  warehouseCode: string;
  code: string; // 902, Q01, S01, RM1, PM1, DSP, DSP-IN, PSA, REJ, 916, 999
  name: string;
  gmpClass: 'RECEIVING' | 'QUARANTINE' | 'SAMPLING' | 'CONTROLLED' | 'DISPENSING' | 'STAGING' | 'REJECTED' | 'DISPATCH' | 'DIFF';
  allowedQcStatuses: BatchQcStatus[];
  tempMinC: number;
  tempMaxC: number;
  rhMinPct: number;
  rhMaxPct: number;
  hazmatAllowed: boolean;
  putawayStrategy: WmPutawayStrategy;
  active: boolean;
  updatedByName?: string;
  updatedAt: string;
}

export interface WarehouseBin {
  id: string;
  organisation_id: string;
  warehouseCode: string;
  storageTypeCode: string;
  sectionCode: string;
  binCode: string;
  aisle: string;
  rack: string;
  level: string;
  position: string;
  maxWeightKg: number;
  maxVolumeCbm: number;
  maxPallets: number;
  occupiedWeightKg: number;
  occupiedVolumeCbm: number;
  occupiedPallets: number;
  putawayBlocked: boolean;
  pickingBlocked: boolean;
  inventoryBlocked: boolean;
  blockReason?: string;
  minStockQty?: number;
  maxStockQty?: number;
  active: boolean;
  updatedAt: string;
}

export interface StorageUnit {
  id: string;
  organisation_id: string;
  lenum: string; // Unique pallet / drum barcode
  parentLenum?: string; // Parent drum for partial drum genealogy
  warehouseCode: string;
  storageTypeCode: string;
  binCode: string;
  materialCode: string;
  materialName: string;
  batchNumber: string;
  vendorBatch?: string;
  containerType: 'PALLET' | 'DRUM' | 'FIBC' | 'CARTON' | 'PARTIAL_DRUM';
  grossWeightKg: number;
  tareWeightKg: number;
  netWeightKg: number;
  uom: string;
  qcStatus: BatchQcStatus;
  isSealed: boolean;
  status: 'ACTIVE' | 'IN_PROCESS' | 'EMPTY' | 'QUARANTINED' | 'RECALLED';
  createdAt: string;
}

export interface WarehouseTask {
  id: string;
  organisation_id: string;
  taskNo: string; // TO-YYYY-XXXXX or WT-YYYY-XXXXX
  warehouseOrderNo?: string; // WO-YYYY-XXXXX (EWM grouping)
  docMode: WmWorkflowMode;
  taskType: WmTaskType;
  referenceDoc?: string;
  materialCode: string;
  materialName: string;
  batchNumber: string;
  lenum?: string;
  sourceStorageType: string;
  sourceBinCode: string;
  destStorageType: string;
  destBinCode: string;
  qty: number;
  uom: string;
  weightKg: number;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'IN_PROGRESS' | 'CONFIRMED' | 'CANCELLED' | 'EXCEPTION';
  assignedTo?: string;
  idempotencyKey?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface DispensingBooth {
  id: string;
  organisation_id: string;
  boothCode: string;
  boothName: string;
  warehouseCode: string;
  tempMinC: number;
  tempMaxC: number;
  rhMinPct: number;
  rhMaxPct: number;
  rlafStatus: 'OK' | 'ALERT' | 'MAINTENANCE';
  cleaningStatus: 'CLEANED' | 'DIRTY' | 'IN_CLEANING';
  calibrationStatus: 'VALID' | 'DUE_SOON' | 'OVERDUE';
  previousMaterial?: string;
  currentMaterial?: string;
  currentProcessOrder?: string;
  lineClearanceStatus: 'PENDING' | 'CLEARED' | 'BLOCKED';
  status: 'AVAILABLE' | 'IN_USE' | 'BLOCKED';
  updatedAt: string;
}

export interface BoothLineClearance {
  id: string;
  organisation_id: string;
  boothCode: string;
  processOrderNo: string;
  previousMaterialCleared: boolean;
  equipmentCleaned: boolean;
  envWithinLimits: boolean;
  balanceCalibrated: boolean;
  tempC?: number;
  rhPct?: number;
  operatorName: string;
  supervisorName?: string;
  status: 'CLEARED' | 'BLOCKED';
  remarks?: string;
  createdAt: string;
}

export interface PartialDrumRecord {
  id: string;
  organisation_id: string;
  parentLenum: string;
  childLenum: string;
  materialCode: string;
  materialName: string;
  batchNumber: string;
  issuedQty: number;
  remainingQty: number;
  uom: string;
  resealed: boolean;
  containerCondition: 'GOOD' | 'MINOR_DENT' | 'DAMAGED_HOLD';
  returnBinCode: string;
  returnTaskNo?: string;
  actorName: string;
  createdAt: string;
}

export interface TempRhReading {
  id: string;
  organisation_id: string;
  storageTypeCode: string;
  tempC: number;
  rhPct: number;
  isExcursion: boolean;
  excursionDetail?: string;
  holdApplied: boolean;
  recordedBy: string;
  recordedAt: string;
}

export interface BatchRecallRecord {
  id: string;
  organisation_id: string;
  recallNo: string;
  materialCode: string;
  batchNumber: string;
  reason: string;
  severity: 'CLASS_I' | 'CLASS_II' | 'CLASS_III';
  status: 'ACTIVE_HOLD' | 'INVESTIGATING' | 'CLOSED';
  blockedBatches: number;
  blockedQty: number;
  initiatedBy: string;
  signatureId?: string;
  createdAt: string;
}

export interface ElectronicSignatureRecord {
  id: string;
  signatureId: string;
  organisation_id: string;
  moduleKey: string;
  recordId: string;
  recordRef: string;
  meaning: 'REVIEWED' | 'APPROVED' | 'REJECTED' | 'RETURNED_FOR_CORRECTION' | 'QA_RELEASED' | 'HOLD';
  reason?: string;
  signerUserId: string;
  signerName: string;
  signerRole: string;
  documentHashSha256: string;
  signatureDigest: string;
  signingKeyRef: string;
  signedAt: string;
}

export interface WmExceptionEvent {
  id: string;
  organisation_id: string;
  exceptionType:
    | 'EXPIRED_MATERIAL'
    | 'RETEST_DUE'
    | 'QUARANTINE_BLOCK'
    | 'BIN_CAPACITY_EXCEEDED'
    | 'TEMP_RH_EXCURSION'
    | 'CALIBRATION_OVERDUE'
    | 'BATCH_RECALL'
    | 'VARIANCE_HOLD';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  referenceDoc: string;
  materialCode?: string;
  batchNumber?: string;
  message: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  createdAt: string;
}

// ---------------- SAP PP / PP-PI (Production Planning & Process Industry) ----------------
export type PpMaterialType = 'ROH' | 'HALB' | 'FERT' | 'VERP';

export type PpPotencyCalcMethod = 'STANDARD_BOTH' | 'ASSAY_ONLY' | 'LOD_ONLY' | 'AS_IS';

export type PpProcessOrderLifecycleStatus =
  | 'CRTD'
  | 'PREL'
  | 'REL'
  | 'PCNF'
  | 'CNF'
  | 'DLV'
  | 'TECO'
  | 'CLSD';

export interface PpWorkCenter {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  plantCode: string;
  category:
    | 'REACTOR'
    | 'GRANULATION'
    | 'DRYING'
    | 'BLENDING'
    | 'COMPRESSION'
    | 'COATING'
    | 'PACKING'
    | 'DISPENSING'
    | 'UTILITY';
  equipmentId?: string;
  capacityPerShift: number;
  capacityUom: string;
  shiftsPerDay: number;
  machineRatePerHr: number;
  laborRatePerHr: number;
  overheadRatePerHr: number;
  areaClass: 'GRADE_A' | 'GRADE_B' | 'GRADE_C' | 'GRADE_D' | 'CNC';
  status: 'ACTIVE' | 'MAINTENANCE' | 'LOCKED' | 'INACTIVE';
  updatedAt: string;
}

export interface PpRecipePhase {
  phaseNo: string; // e.g. '0010', '0020'
  phaseName: string;
  workCenterCode: string;
  stdDurationMin: number;
  stdLaborMin: number;
  targetParams: string; // e.g. 'Temp 22-25C, dP 10-25 Pa'
  ipqcRequired: boolean;
  requiresQaSignoff: boolean;
}

export interface PpMasterRecipe {
  id: string;
  organisation_id: string;
  recipeCode: string;
  productCode: string;
  productName: string;
  version: string;
  stdBatchSize: number;
  uom: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'DRAFT' | 'PENDING_QA' | 'APPROVED' | 'OBSOLETE';
  phases: PpRecipePhase[];
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface PpProductionVersion {
  id: string;
  organisation_id: string;
  versionCode: string;
  productCode: string;
  productName: string;
  bomId: string;
  bomCode: string;
  bomAlternative: string;
  recipeId: string;
  recipeCode: string;
  minLotSize: number;
  maxLotSize: number;
  validFrom: string;
  validTo?: string;
  status: 'ACTIVE' | 'LOCKED' | 'OBSOLETE';
  createdAt: string;
}

export interface PpPlannedOrder {
  id: string;
  organisation_id: string;
  plannedOrderNo: string;
  productCode: string;
  productName: string;
  materialType: PpMaterialType;
  bomId: string;
  productionVersionCode?: string;
  sourceType: 'PIR_FORECAST' | 'MRP_SHORTAGE' | 'SALES_ORDER' | 'MANUAL';
  sourceRef?: string;
  plannedQty: number;
  uom: string;
  requiredDate: string;
  status: 'OPEN' | 'FIRM' | 'CONVERTED' | 'CANCELLED';
  convertedOrderNo?: string;
  shortagePrRefs?: string[];
  createdBy: string;
  createdAt: string;
}

export interface PpMrnItem {
  materialCode: string;
  materialName: string;
  batchNumber: string;
  isApi: boolean;
  standardQty: number;
  potencyPct: number;
  lodPct: number;
  adjustedQty: number;
  issuedQty: number;
  uom: string;
  unitCost: number;
}

export interface PpMrnRecord {
  id: string;
  organisation_id: string;
  mrnNumber: string;
  productionOrderNo: string;
  batchNumber: string;
  movementType: '311' | '261' | '262';
  potencyMethod: PpPotencyCalcMethod;
  items: PpMrnItem[];
  status: 'DRAFT' | 'ISSUED' | 'REVERSED' | 'CANCELLED';
  matDocNumber?: string;
  requestedBy: string;
  issuedBy?: string;
  issuedAt?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface PpPhaseConfirmation {
  id: string;
  organisation_id: string;
  confirmationNo: string;
  productionOrderNo: string;
  batchNumber: string;
  phaseNo: string;
  phaseName: string;
  workCenterCode: string;
  yieldQty: number;
  scrapQty: number;
  machineMin: number;
  laborMin: number;
  utilityKwh: number;
  observedParams: string;
  exceptionOverride: boolean;
  exceptionReason?: string;
  confirmedBy: string;
  confirmedAt: string;
  esignRef?: string;
}

export interface PpIpqcCheckRecord {
  id: string;
  organisation_id: string;
  checkNo: string;
  productionOrderNo: string;
  batchNumber: string;
  phaseNo: string;
  parameterName: string;
  specMin: number;
  specMax: number;
  observedValue: number;
  uom: string;
  isCritical: boolean;
  result: 'PASS' | 'FAIL' | 'OOS_HOLD';
  triggeredHold: boolean;
  deviationNo?: string;
  inspectedBy: string;
  inspectedAt: string;
}

export interface PpFgHandoverRecord {
  id: string;
  organisation_id: string;
  handoverNo: string;
  productionOrderNo: string;
  productCode: string;
  productName: string;
  batchNumber: string;
  bprNumber: string;
  bmrNumber?: string;
  packSize: string;
  qtyHandedOver: number;
  uom: string;
  storageUnitId?: string;
  destinationBin: string;
  mfgDate: string;
  expDate: string;
  matDoc101: string;
  productionSignBy: string;
  warehouseSignBy?: string;
  status: 'PENDING_WM' | 'RECEIVED_QI' | 'RELEASED';
  createdAt: string;
}

export interface PpOrderCostingRecord {
  id: string;
  organisation_id: string;
  costingNo: string;
  productionOrderNo: string;
  plannedMaterialCost: number;
  actualMaterialCost: number;
  plannedConversionCost: number;
  actualMachineCost: number;
  actualLaborCost: number;
  actualUtilityCost: number;
  actualOverheadCost: number;
  wipAmount: number;
  totalPlannedCost: number;
  totalActualCost: number;
  varianceAmount: number;
  variancePct: number;
  settlementDocNo?: string;
  glDebitTotal: number;
  glCreditTotal: number;
  status: 'CALCULATED' | 'SETTLED' | 'CLOSED';
  settledBy?: string;
  settledAt?: string;
  createdAt: string;
}

export interface PpDeviationRecord {
  id: string;
  organisation_id: string;
  deviationNo: string;
  productionOrderNo: string;
  batchNumber: string;
  phaseNo?: string;
  severity: 'MINOR' | 'MAJOR' | 'CRITICAL';
  title: string;
  description: string;
  rootCause?: string;
  capaRef?: string;
  status: 'OPEN' | 'INVESTIGATING' | 'PENDING_QA' | 'CLOSED';
  reportedBy: string;
  qaApprovedBy?: string;
  qaApprovedAt?: string;
  createdAt: string;
}

// ---------------- SAP SD Enterprise Order-to-Cash (O2C) ----------------
export interface SdEnterpriseArea {
  id: string;
  organisation_id: string;
  companyCode: string;
  salesOrg: string;
  distributionChannel: string;
  division: string;
  salesOffice?: string;
  salesGroup?: string;
  plantCode: string;
  shippingPoint: string;
  loadingPoint: string;
  storageLocation: string;
  creditControlArea: string;
  transportPlanPoint: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export type SdConditionType =
  | 'PR00'
  | 'K004'
  | 'K005'
  | 'K007'
  | 'RA00'
  | 'KF00'
  | 'INSU'
  | 'PACK'
  | 'ZSUR'
  | 'REBATE';

export interface SdPricingCondition {
  id: string;
  organisation_id: string;
  conditionType: SdConditionType;
  description: string;
  customerId?: string;
  materialCode?: string;
  minQty: number;
  valueType: 'FIXED_PRICE' | 'PERCENT_DISCOUNT' | 'PERCENT_SURCHARGE' | 'FIXED_AMOUNT';
  value: number;
  currency: string;
  minSellingPrice?: number;
  maxDiscountPct?: number;
  validFrom: string;
  validTo?: string;
  status: 'ACTIVE' | 'LOCKED' | 'EXPIRED';
  createdAt: string;
}

export interface SdInquiryRecord {
  id: string;
  organisation_id: string;
  inquiryNo: string;
  customerId: string;
  customerName: string;
  customerRef?: string;
  materialCode: string;
  materialName: string;
  requestedQty: number;
  uom: string;
  targetDeliveryDate: string;
  salesEmployee?: string;
  followUpDate?: string;
  status: 'OPEN' | 'CONVERTED' | 'CLOSED' | 'LOST';
  convertedQuoteNo?: string;
  createdBy: string;
  createdAt: string;
}

export interface SdContractRecord {
  id: string;
  organisation_id: string;
  contractNo: string;
  customerId: string;
  customerName: string;
  materialCode: string;
  materialName: string;
  targetQty: number;
  releasedQty: number;
  contractRate: number;
  targetValue: number;
  rebatePct: number;
  rebateAccrued: number;
  validFrom: string;
  validTo: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CLOSED';
  createdAt: string;
}

export interface SdDeliveryRecord {
  id: string;
  organisation_id: string;
  deliveryNo: string;
  soId: string;
  soNumber: string;
  customerId: string;
  customerName: string;
  materialCode: string;
  materialName: string;
  batchNumber?: string;
  expiryDate?: string;
  deliveryQty: number;
  pickedQty: number;
  uom: string;
  plantCode: string;
  shippingPoint: string;
  storageLocation: string;
  handlingUnitId?: string;
  grossWeightKg?: number;
  netWeightKg?: number;
  pickingStatus: 'OPEN' | 'PICKED' | 'SHORT_PICK';
  packingStatus: 'OPEN' | 'PACKED';
  pgiStatus: 'PENDING' | 'POSTED' | 'REVERSED';
  pgiMatDocNo?: string;
  pgiReversalDocNo?: string;
  billingStatus: 'PENDING' | 'BILLED' | 'CANCELLED';
  invoiceNumber?: string;
  vehicleNumber?: string;
  transporterName?: string;
  lrNumber?: string;
  podStatus: 'PENDING' | 'IN_TRANSIT' | 'DELIVERED' | 'DELAYED';
  podSignedBy?: string;
  podDate?: string;
  promisedDate: string;
  deliveryBlock: boolean;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SdCustomerPaymentRecord {
  id: string;
  organisation_id: string;
  paymentNo: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  amount: number;
  paymentMode: 'NEFT' | 'RTGS' | 'IMPS' | 'CHEQUE' | 'LC' | 'CASH' | 'SWIFT';
  bankRef?: string;
  glDocNo: string;
  paymentDate: string;
  recordedBy: string;
  createdAt: string;
}

export interface SdReturnOrderRecord {
  id: string;
  organisation_id: string;
  returnNo: string;
  invoiceNumber: string;
  soNumber?: string;
  customerId: string;
  customerName: string;
  materialCode: string;
  materialName: string;
  batchNumber: string;
  returnQty: number;
  uom: string;
  reason: string;
  complaintRef?: string;
  disposition: 'QUALITY_INSPECTION' | 'UNRESTRICTED' | 'BLOCKED' | 'REWORK' | 'REJECTED' | 'DESTRUCTION';
  qaApprovedBy?: string;
  qaApprovedAt?: string;
  creditNoteNo?: string;
  creditNoteAmount: number;
  matDocNo?: string;
  status: 'OPEN' | 'RECEIVED_QI' | 'DISPOSED' | 'CREDITED';
  createdAt: string;
}

export interface SdExportDocRecord {
  id: string;
  organisation_id: string;
  exportDocNo: string;
  soNumber: string;
  invoiceNumber?: string;
  customerName: string;
  currency: string;
  exchangeRate: number;
  foreignAmount: number;
  inrAmount: number;
  incoterms: string;
  lcNumber?: string;
  lutBondRef?: string;
  shippingBillNo?: string;
  billOfLadingNo?: string;
  countryOfOrigin: string;
  destinationCountry: string;
  gstTreatment: 'ZERO_RATED_LUT' | 'IGST_PAID_REFUND' | 'SEZ_SUPPLY';
  forexRealizedAmount: number;
  status: 'DRAFT' | 'CUSTOMS_FILED' | 'SHIPPED' | 'REALIZED';
  createdAt: string;
}

export interface SdGstEinvoiceLogRecord {
  id: string;
  organisation_id: string;
  invoiceNumber: string;
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  integrationMode: 'NOT_CONFIGURED' | 'SANDBOX_ADAPTER' | 'LIVE_IRP';
  status: 'PENDING_EXTERNAL_API' | 'SANDBOX_GENERATED' | 'VERIFIED_LIVE' | 'ERROR' | 'CANCELLED';
  idempotencyKey: string;
  payloadJson: Record<string, unknown>;
  errorMessage?: string;
  createdAt: string;
}

export interface SdCreditReleaseRecord {
  id: string;
  organisation_id: string;
  releaseNo: string;
  soNumber: string;
  customerId: string;
  customerName: string;
  exposureAmount: number;
  creditLimit: number;
  overrideReason: string;
  approvedBy: string;
  approvedAt: string;
}

// ---------------- Five Core Enterprise Technical Foundations ----------------
export interface TenantNumberSequence {
  id: string;
  organisation_id: string;
  docType: string;
  fiscalYear: number;
  prefix: string;
  lastNumber: number;
  padLength: number;
  rowVersion: number;
  updatedAt: string;
}

export interface IntegrationOutboxEvent {
  id: string;
  organisation_id: string;
  eventId: string;
  correlationId: string;
  idempotencyKey: string;
  sourceModule: string;
  targetModule: string;
  eventType: string;
  sourceDocRef: string;
  targetDocRef?: string;
  status: 'PENDING' | 'DELIVERED' | 'RETRYING' | 'FAILED' | 'DEAD_LETTER';
  attemptCount: number;
  maxAttempts: number;
  lastError?: string;
  payloadJson: Record<string, unknown>;
  createdById: string;
  createdByName: string;
  nextRetryAt?: string;
  deliveredAt?: string;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface FoundationApprovalRecord {
  id: string;
  organisation_id: string;
  workflowId: string;
  moduleKey: ModuleKey;
  recordId: string;
  recordRef: string;
  stage: 'MAKER_SUBMIT' | 'CHECKER_REVIEW' | 'TECH_REVIEW' | 'FINAL_APPROVAL' | 'REJECTED' | 'RETURNED';
  decision: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'RETURNED';
  makerUserId: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  reason: string;
  amountInr?: number;
  signatureId?: string;
  serverTimestamp: string;
}

export interface FoundationConfigRecord {
  id: string;
  organisation_id: string;
  configKey: string;
  category:
    | 'FEATURE_FLAG'
    | 'APPROVAL_MATRIX'
    | 'VALIDATION_RULE'
    | 'NUMBERING_POLICY'
    | 'LAYOUT_OVERRIDE'
    | 'INTEGRATION_POLICY';
  configValueJson: Record<string, unknown>;
  enabled: boolean;
  reasonForChange: string;
  updatedById: string;
  updatedByName: string;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

// ---------------- Super-Super Admin Security, MFA & Recovery ----------------
export interface RootRecoveryCodeRecord {
  id: string;
  codeHash: string;
  usedAt?: string;
  createdAt: string;
}

export interface RootRecoveryTokenRecord {
  id: string;
  channel: 'EMAIL' | 'MOBILE' | 'RECOVERY_LINK';
  tokenHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  usedAt?: string;
  requestedIp?: string;
  createdAt: string;
}

export interface RootSecurityEvent {
  id: string;
  userId: string;
  organisation_id: string;
  eventType: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'ALERT';
  summary: string;
  ipAddress?: string;
  sessionId?: string;
  deviceInfo?: string;
  serverTimestamp: string;
}

export interface RootSecurityProfileState {
  bootstrapCompleted: boolean;
  bootstrapSource?: 'ENV_BOOTSTRAP' | 'FIRST_RUN_CLAIM' | 'EXISTING_ACCOUNT';
  bootstrapCompletedAt?: string;
  mfaEnabled: boolean;
  encryptedTotpSecret?: string;
  pendingEncryptedTotpSecret?: string;
  mfaKeyVersion?: string;
  lastUsedTotpStep?: number;
  mfaEnrolledAt?: string;
  lastMfaVerifiedAt?: string;
  recoveryCodes: RootRecoveryCodeRecord[];
  recoveryTokens: RootRecoveryTokenRecord[];
  passwordHistoryHashes: string[];
  recoveryHint?: string;
  recoveryEmail?: string;
  recoveryEmailVerified: boolean;
  recoveryMobile?: string;
  recoveryMobileVerified: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyCodeHash?: string;
  emergencyCodeExpiresAt?: string;
  emergencyCodeUsedAt?: string;
  usedMfaChallengeIds: string[];
}


