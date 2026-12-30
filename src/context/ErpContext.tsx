import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { buildPrivilegesForRole } from '../data/erpConstants';
import { setDemoWatermarkActive } from '../utils/demoWatermarkState';
import { parseApiResponse, toSafeErrorText } from '../utils/safeFetchJson';
import { createPdfBlobUrlFromBytes } from '../utils/pdfBlob';
import {
  hasRbacPermission,
  mapModuleKeyToRbacId,
  resolveRoleLevel,
} from '../config/rbac.config';
import {
  resolveGranularPermission,
  type GranularAction,
  type GranularPermissionQuery,
  type GranularPrivilegeOverrides,
} from '../config/granularRbac.config';
import type { PublicRootUiConfig } from '../config/rootControl.config';
import type {
  ActionPrivilege,
  ApInvoice,
  ArInvoice,
  AttendanceLog,
  AuditLogEntry,
  BankAccountRecord,
  BomComponent,
  BomFormula,
  BmrRecord,
  BprRecord,
  BreakdownTicket,
  CalibrationRecord,
  CalibrationTestPoint,
  CapaRecord,
  CapexProject,
  ChangeControlRecord,
  CostCenter,
  Customer,
  DeviationRecord,
  DispatchChallan,
  DocumentAttachment,
  DocumentAuditEntry,
  E2EFlowTrace,
  ELogEntry,
  ELogTemplate,
  Employee,
  EmployeeLedgerEntry,
  EmployeeTrainingRecord,
  EquipmentAsset,
  ErpUser,
  ExitClearanceCase,
  ExitDepartmentKey,
  FixedAsset,
  GlJournalEntry,
  GoodsReceiptNote,
  GuestSandboxRole,
  HrLetterRecord,
  HrLetterType,
  IndustryOpsRecord,
  InternalOrder,
  JobRequisition,
  LeaveRequest,
  LmsCourse,
  SahayakDraftAction,
  MarketComplaintRecord,
  MarketingCampaign,
  MaterialDispensing,
  MaterialGatePass,
  ModuleKey,
  Organisation,
  OrganisationSchemaConfig,
  PasswordResetTicket,
  PayrollRunRecord,
  PayslipRecord,
  PlmFormula,
  PlmTrialBatch,
  PmMaintenanceSchedule,
  ProductionIngredientLine,
  ProductionOrder,
  ProfitCenter,
  PurchaseOrder,
  PurchaseRequisition,
  QcInspectionLot,
  QcTestParameter,
  QualificationStageKey,
  Quotation,
  RfqRecord,
  RoleTemplate,
  SalesOrder,
  ScanAuditLogEntry,
  ScanDeviceType,
  ScanEntityType,
  ServiceTicket,
  SopDocument,
  StabilityStudy,
  StockCountRecord,
  StoreTransferRecord,
  StoreType,
  TaxComplianceEntry,
  TransportShipment,
  TreasuryTransferRecord,
  UserPrivilegeMatrix,
  UserStatus,
  UtilityLog,
  VehicleLog,
  Vendor,
  VisitorPass,
  DispensingWeightAuditLog,
  SopQuestionItem,
  TrainingAssessmentAuditLog,
  TrainingAssessmentSummary,
  TrainingEscalationAlert,
  WarehouseStockBatch,
  WbsTask,
  WeighingBalanceConfig,
  LabelTemplateConfig,
  MaterialDocumentEntry,
  ObycAccountRule,
  ObycTransactionKey,
  P2pDocumentLink,
  PoHistoryEntry,
  StockLedgerEntry,
  VendorPaymentRecord,
  WarehouseStorageType,
  WarehouseBin,
  StorageUnit,
  WarehouseTask,
  DispensingBooth,
  BoothLineClearance,
  PartialDrumRecord,
  TempRhReading,
  BatchRecallRecord,
  ElectronicSignatureRecord,
  WmExceptionEvent,
  WmPutawayStrategy,
  WmTaskType,
  WmWorkflowMode,
  PpWorkCenter,
  PpMasterRecipe,
  PpProductionVersion,
  PpPlannedOrder,
  PpMrnRecord,
  PpPhaseConfirmation,
  PpIpqcCheckRecord,
  PpFgHandoverRecord,
  PpOrderCostingRecord,
  PpDeviationRecord,
  PpPotencyCalcMethod,
  PpProcessOrderLifecycleStatus,
  SdEnterpriseArea,
  SdPricingCondition,
  SdInquiryRecord,
  SdContractRecord,
  SdDeliveryRecord,
  SdCustomerPaymentRecord,
  SdReturnOrderRecord,
  SdExportDocRecord,
  SdGstEinvoiceLogRecord,
  SdCreditReleaseRecord,
  DemoIndustryKey,
  SuiteModuleKey,
  SuiteRecord,
} from '../types/erp';
import { getIndustryProfile, type IndustryProfile } from '../utils/industryProfile';

export type SafePasswordResetTicket = Omit<PasswordResetTicket, 'newPasswordHash'>;

export interface ChatAttachmentInput {
  name: string;
  mimeType: string;
  dataBase64: string;
  sizeBytes?: number;
}

export interface LoginAttemptResult {
  ok: boolean;
  error?: string;
  lockedUntil?: string | null;
  remainingMs?: number;
  remainingAttempts?: number;
  code?: string;
  requiresMfa?: boolean;
  mfaChallengeToken?: string;
  mfaEnrollmentRecommended?: boolean;
}

export interface BulkImportOutcome {
  ok: boolean;
  inserted?: number;
  updated?: number;
  skipped?: number;
  rowErrors?: string[];
  message?: string;
  error?: string;
}

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface SelfRightsPayload {
  userId: string;
  name: string;
  organisation_id: string;
  department: string;
  roleTitle: string;
  roleTemplate: RoleTemplate;
  isGuest: boolean;
  isSuperDeveloper: boolean;
  passwordExpired: boolean;
  passwordLastChangedAt: string | null;
  privileges: UserPrivilegeMatrix;
}

interface ScopedWorkspaceData {
  organisations: Organisation[];
  orgUsers: ErpUser[];
  passwordResetTickets: SafePasswordResetTicket[];
  auditLogs: AuditLogEntry[];
  vendors: Vendor[];
  purchaseRequisitions: PurchaseRequisition[];
  rfqs: RfqRecord[];
  purchaseOrders: PurchaseOrder[];
  stockBatches: WarehouseStockBatch[];
  grns: GoodsReceiptNote[];
  dispensings: MaterialDispensing[];
  stockLedger: StockLedgerEntry[];
  stockCounts: StockCountRecord[];
  boms: BomFormula[];
  productionOrders: ProductionOrder[];
  bmrs: BmrRecord[];
  bprs: BprRecord[];
  campaigns: MarketingCampaign[];
  customers: Customer[];
  quotations: Quotation[];
  salesOrders: SalesOrder[];
  dispatches: DispatchChallan[];
  transportShipments: TransportShipment[];
  serviceTickets: ServiceTicket[];
  glEntries: GlJournalEntry[];
  apInvoices: ApInvoice[];
  arInvoices: ArInvoice[];
  fixedAssets: FixedAsset[];
  taxEntries: TaxComplianceEntry[];
  bankAccounts: BankAccountRecord[];
  treasuryTransfers: TreasuryTransferRecord[];
  costCenters: CostCenter[];
  profitCenters: ProfitCenter[];
  internalOrders: InternalOrder[];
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
  jobRequisitions: JobRequisition[];
  lmsCourses: LmsCourse[];
  payrollRuns: PayrollRunRecord[];
  payslips: PayslipRecord[];
  exitClearances: ExitClearanceCase[];
  trainingRecords: EmployeeTrainingRecord[];
  industryOpsRecords: IndustryOpsRecord[];
  documents: DocumentAttachment[];
  documentAuditLogs: DocumentAuditEntry[];
  roleMatrices: Record<string, UserPrivilegeMatrix>;
  e2eTraces: E2EFlowTrace[];
  suiteRecords?: SuiteRecord[];
  storeTransfers: StoreTransferRecord[];
  pmSchedules: PmMaintenanceSchedule[];
  calibrationRecords: CalibrationRecord[];
  marketComplaints: MarketComplaintRecord[];
  hrLetters: HrLetterRecord[];
  employeeLedgers: EmployeeLedgerEntry[];
  eLogTemplates: ELogTemplate[];
  eLogEntries: ELogEntry[];
  scanAuditLogs: ScanAuditLogEntry[];
  weighingBalances: WeighingBalanceConfig[];
  dispensingAuditLogs: DispensingWeightAuditLog[];
  sopQuestions: SopQuestionItem[];
  trainingAuditLogs: TrainingAssessmentAuditLog[];
  trainingEscalationAlerts: TrainingEscalationAlert[];
  labelTemplates: LabelTemplateConfig[];
  obycAccountRules: ObycAccountRule[];
  materialDocuments: MaterialDocumentEntry[];
  poHistory: PoHistoryEntry[];
  vendorPayments: VendorPaymentRecord[];
  p2pDocumentLinks: P2pDocumentLink[];
  wmStorageTypes: WarehouseStorageType[];
  wmBins: WarehouseBin[];
  storageUnits: StorageUnit[];
  warehouseTasks: WarehouseTask[];
  dispensingBooths: DispensingBooth[];
  boothLineClearances: BoothLineClearance[];
  partialDrumRecords: PartialDrumRecord[];
  tempRhLogs: TempRhReading[];
  batchRecalls: BatchRecallRecord[];
  electronicSignatures: ElectronicSignatureRecord[];
  wmExceptions: WmExceptionEvent[];
  ppWorkCenters: PpWorkCenter[];
  ppMasterRecipes: PpMasterRecipe[];
  ppProductionVersions: PpProductionVersion[];
  ppPlannedOrders: PpPlannedOrder[];
  ppMrns: PpMrnRecord[];
  ppPhaseConfirmations: PpPhaseConfirmation[];
  ppIpqcChecks: PpIpqcCheckRecord[];
  ppFgHandovers: PpFgHandoverRecord[];
  ppOrderCostings: PpOrderCostingRecord[];
  ppDeviations: PpDeviationRecord[];
  sdEnterpriseAreas: SdEnterpriseArea[];
  sdPricingConditions: SdPricingCondition[];
  sdInquiries: SdInquiryRecord[];
  sdContracts: SdContractRecord[];
  sdDeliveries: SdDeliveryRecord[];
  sdCustomerPayments: SdCustomerPaymentRecord[];
  sdReturnOrders: SdReturnOrderRecord[];
  sdExportDocs: SdExportDocRecord[];
  sdGstEinvoiceLogs: SdGstEinvoiceLogRecord[];
  sdCreditReleases: SdCreditReleaseRecord[];
}

const EMPTY_WORKSPACE: ScopedWorkspaceData = {
  organisations: [],
  orgUsers: [],
  passwordResetTickets: [],
  auditLogs: [],
  vendors: [],
  purchaseRequisitions: [],
  rfqs: [],
  purchaseOrders: [],
  stockBatches: [],
  grns: [],
  dispensings: [],
  stockLedger: [],
  stockCounts: [],
  boms: [],
  productionOrders: [],
  bmrs: [],
  bprs: [],
  campaigns: [],
  customers: [],
  quotations: [],
  salesOrders: [],
  dispatches: [],
  transportShipments: [],
  serviceTickets: [],
  glEntries: [],
  apInvoices: [],
  arInvoices: [],
  fixedAssets: [],
  taxEntries: [],
  bankAccounts: [],
  treasuryTransfers: [],
  costCenters: [],
  profitCenters: [],
  internalOrders: [],
  qcLots: [],
  sops: [],
  deviations: [],
  capas: [],
  changeControls: [],
  equipment: [],
  utilityLogs: [],
  breakdownTickets: [],
  plmFormulas: [],
  plmTrials: [],
  stabilityStudies: [],
  capexProjects: [],
  wbsTasks: [],
  visitorPasses: [],
  vehicleLogs: [],
  materialGatePasses: [],
  employees: [],
  attendanceLogs: [],
  leaveRequests: [],
  jobRequisitions: [],
  lmsCourses: [],
  payrollRuns: [],
  payslips: [],
  exitClearances: [],
  trainingRecords: [],
  industryOpsRecords: [],
  documents: [],
  documentAuditLogs: [],
  roleMatrices: {},
  e2eTraces: [],
  suiteRecords: [],
  storeTransfers: [],
  pmSchedules: [],
  calibrationRecords: [],
  marketComplaints: [],
  hrLetters: [],
  employeeLedgers: [],
  eLogTemplates: [],
  eLogEntries: [],
  scanAuditLogs: [],
  weighingBalances: [],
  dispensingAuditLogs: [],
  sopQuestions: [],
  trainingAuditLogs: [],
  trainingEscalationAlerts: [],
  labelTemplates: [],
  obycAccountRules: [],
  materialDocuments: [],
  poHistory: [],
  vendorPayments: [],
  p2pDocumentLinks: [],
  wmStorageTypes: [],
  wmBins: [],
  storageUnits: [],
  warehouseTasks: [],
  dispensingBooths: [],
  boothLineClearances: [],
  partialDrumRecords: [],
  tempRhLogs: [],
  batchRecalls: [],
  electronicSignatures: [],
  wmExceptions: [],
  ppWorkCenters: [],
  ppMasterRecipes: [],
  ppProductionVersions: [],
  ppPlannedOrders: [],
  ppMrns: [],
  ppPhaseConfirmations: [],
  ppIpqcChecks: [],
  ppFgHandovers: [],
  ppOrderCostings: [],
  ppDeviations: [],
  sdEnterpriseAreas: [],
  sdPricingConditions: [],
  sdInquiries: [],
  sdContracts: [],
  sdDeliveries: [],
  sdCustomerPayments: [],
  sdReturnOrders: [],
  sdExportDocs: [],
  sdGstEinvoiceLogs: [],
  sdCreditReleases: [],
};

interface ErpContextValue {
  activeUser: ErpUser | null;
  activeOrganisation: Organisation | null;
  activeOrgId: string;
  industryProfile: IndustryProfile;
  isGuestMode: boolean;
  isSuperSuperAdmin: boolean;
  guestRole: GuestSandboxRole;
  guestIndustry: DemoIndustryKey;
  authToken: string | null;
  isBusy: boolean;
  knownOrganisations: Array<{
    organisation_id: string;
    name: string;
    industry: string;
    city: string;
    enabledModules?: ModuleKey[];
  }>;
  selfRights: SelfRightsPayload | null;
  toast: ToastState | null;
  clearToast: () => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;

  // Privilege, Schema Customizer & Tenant Switch Helpers
  can: (module: ModuleKey, action: ActionPrivilege | GranularAction) => boolean;
  canGranular: (query: GranularPermissionQuery, action: GranularAction) => boolean;
  getModuleLabel: (module: ModuleKey, fallback: string) => string;
  getFieldLabel: (fieldKey: string, fallback: string) => string;
  isFieldHidden: (fieldKey: string) => boolean;
  switchOrganisation: (orgId: string) => Promise<void>;
  refreshMyRights: () => Promise<void>;
  publishedRootUi: PublicRootUiConfig | null;
  applyPublishedRootUi: (ui: PublicRootUiConfig) => void;
  refreshPublishedRootUi: () => Promise<void>;

  // Strictly RBAC-Filtered & Org-Isolated Data
  orgUsers: ErpUser[];
  passwordResetTickets: SafePasswordResetTicket[];
  pendingUsersCount: number;
  auditLogs: AuditLogEntry[];
  vendors: Vendor[];
  purchaseRequisitions: PurchaseRequisition[];
  rfqs: RfqRecord[];
  purchaseOrders: PurchaseOrder[];
  stockBatches: WarehouseStockBatch[];
  grns: GoodsReceiptNote[];
  dispensings: MaterialDispensing[];
  stockLedger: StockLedgerEntry[];
  stockCounts: StockCountRecord[];
  boms: BomFormula[];
  productionOrders: ProductionOrder[];
  bmrs: BmrRecord[];
  bprs: BprRecord[];
  campaigns: MarketingCampaign[];
  customers: Customer[];
  quotations: Quotation[];
  salesOrders: SalesOrder[];
  dispatches: DispatchChallan[];
  transportShipments: TransportShipment[];
  serviceTickets: ServiceTicket[];
  glEntries: GlJournalEntry[];
  apInvoices: ApInvoice[];
  arInvoices: ArInvoice[];
  fixedAssets: FixedAsset[];
  taxEntries: TaxComplianceEntry[];
  bankAccounts: BankAccountRecord[];
  treasuryTransfers: TreasuryTransferRecord[];
  costCenters: CostCenter[];
  profitCenters: ProfitCenter[];
  internalOrders: InternalOrder[];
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
  jobRequisitions: JobRequisition[];
  lmsCourses: LmsCourse[];
  payrollRuns: PayrollRunRecord[];
  payslips: PayslipRecord[];
  exitClearances: ExitClearanceCase[];
  trainingRecords: EmployeeTrainingRecord[];
  industryOpsRecords: IndustryOpsRecord[];
  documents: DocumentAttachment[];
  documentAuditLogs: DocumentAuditEntry[];
  roleMatrices: Record<string, UserPrivilegeMatrix>;
  e2eTraces: E2EFlowTrace[];
  storeTransfers: StoreTransferRecord[];
  pmSchedules: PmMaintenanceSchedule[];
  calibrationRecords: CalibrationRecord[];
  marketComplaints: MarketComplaintRecord[];
  hrLetters: HrLetterRecord[];
  employeeLedgers: EmployeeLedgerEntry[];
  eLogTemplates: ELogTemplate[];
  eLogEntries: ELogEntry[];
  scanAuditLogs: ScanAuditLogEntry[];
  weighingBalances: WeighingBalanceConfig[];
  dispensingAuditLogs: DispensingWeightAuditLog[];
  sopQuestions: SopQuestionItem[];
  trainingAuditLogs: TrainingAssessmentAuditLog[];
  trainingEscalationAlerts: TrainingEscalationAlert[];
  labelTemplates: LabelTemplateConfig[];
  obycAccountRules: ObycAccountRule[];
  materialDocuments: MaterialDocumentEntry[];
  poHistory: PoHistoryEntry[];
  vendorPayments: VendorPaymentRecord[];
  p2pDocumentLinks: P2pDocumentLink[];
  wmStorageTypes: WarehouseStorageType[];
  wmBins: WarehouseBin[];
  storageUnits: StorageUnit[];
  warehouseTasks: WarehouseTask[];
  dispensingBooths: DispensingBooth[];
  boothLineClearances: BoothLineClearance[];
  partialDrumRecords: PartialDrumRecord[];
  tempRhLogs: TempRhReading[];
  batchRecalls: BatchRecallRecord[];
  electronicSignatures: ElectronicSignatureRecord[];
  wmExceptions: WmExceptionEvent[];
  ppWorkCenters: PpWorkCenter[];
  ppMasterRecipes: PpMasterRecipe[];
  ppProductionVersions: PpProductionVersion[];
  ppPlannedOrders: PpPlannedOrder[];
  ppMrns: PpMrnRecord[];
  ppPhaseConfirmations: PpPhaseConfirmation[];
  ppIpqcChecks: PpIpqcCheckRecord[];
  ppFgHandovers: PpFgHandoverRecord[];
  ppOrderCostings: PpOrderCostingRecord[];
  ppDeviations: PpDeviationRecord[];
  sdEnterpriseAreas: SdEnterpriseArea[];
  sdPricingConditions: SdPricingCondition[];
  sdInquiries: SdInquiryRecord[];
  sdContracts: SdContractRecord[];
  sdDeliveries: SdDeliveryRecord[];
  sdCustomerPayments: SdCustomerPaymentRecord[];
  sdReturnOrders: SdReturnOrderRecord[];
  sdExportDocs: SdExportDocRecord[];
  sdGstEinvoiceLogs: SdGstEinvoiceLogRecord[];
  sdCreditReleases: SdCreditReleaseRecord[];
  suiteRecords?: SuiteRecord[];

  // Enterprise Suite (32 Modules)
  createSuiteRecord: (
    moduleKey: SuiteModuleKey,
    payload: {
      title: string;
      ownerName?: string;
      department?: string;
      status?: string;
      amount?: number;
      quantity?: number;
      unit?: string;
      dueDate?: string;
      version?: string;
      legalHold?: boolean;
      data?: Record<string, string | number | boolean>;
    }
  ) => Promise<boolean>;
  updateSuiteRecord: (
    moduleKey: SuiteModuleKey,
    recordId: string,
    payload: Partial<SuiteRecord>
  ) => Promise<boolean>;
  approveSuiteRecord: (moduleKey: SuiteModuleKey, recordId: string) => Promise<boolean>;
  deleteSuiteRecord: (moduleKey: SuiteModuleKey, recordId: string) => Promise<boolean>;
  runSuiteAction: (moduleKey: SuiteModuleKey, recordId: string) => Promise<boolean>;

  // Password-Only Auth, Lockout, Hierarchical Approval & Super Admin Console
  loginWithPassword: (input: {
    organisationId: string;
    identifier: string;
    password: string;
    isRootPortal?: boolean;
  }) => Promise<LoginAttemptResult>;
  completeExternalLogin: (token: string, user: ErpUser, message?: string) => Promise<void>;
  submitForgotPasswordRequest: (input: {
    organisationId: string;
    identifier: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; message?: string; ticketId?: string; status?: string; error?: string }>;
  activateAccountWithToken: (input: {
    token: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  askHelpingBot: (input: {
    question: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    currentModule?: string;
    attachments?: ChatAttachmentInput[];
    personaOverride?: string;
  }) => Promise<{
    ok: boolean;
    reply?: string;
    draftAction?: SahayakDraftAction;
    activePersona?: string;
    activePersonaLabel?: string;
    personaShortLabel?: string;
    personaCategory?: string;
    personaStyleGroup?: string;
    personaBadgeTone?: string;
    routingSource?: 'auto' | 'manual';
    personaReason?: string;
    error?: string;
  }>;
  synthesizeHelpingBotVoice: (input: {
    text: string;
    voice?: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
    language?: string;
  }) => Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }>;
  changePassword: (newPassword: string) => Promise<boolean>;
  loginAsGuestDemo: (accessCode: string, industryKey?: DemoIndustryKey) => Promise<{ ok: boolean; error?: string }>;
  switchGuestRole: (role: GuestSandboxRole) => Promise<void>;
  switchGuestIndustry: (industryKey: DemoIndustryKey) => Promise<void>;
  resetGuestSandbox: () => Promise<void>;
  signOut: () => void;
  refreshActiveUserStatus: () => Promise<void>;
  directCreateUser: (input: {
    name: string;
    email?: string;
    mobile?: string;
    department: string;
    roleTemplate: RoleTemplate;
    password?: string;
  }) => Promise<{ ok: boolean; activationToken?: string; activationExpiresAt?: string }>;
  submitUserRegistrationRequest: (input: {
    name: string;
    email?: string;
    mobile?: string;
    department: string;
    requestedModules: ModuleKey[];
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  approvePendingUser: (
    userId: string,
    department: string,
    roleTemplate: RoleTemplate
  ) => Promise<{ ok: boolean; activationToken?: string; activationExpiresAt?: string }>;
  rejectPendingUser: (userId: string) => Promise<void>;
  unlockUserAccount: (userId: string) => Promise<void>;
  updateUserPrivileges: (
    userId: string,
    department: string,
    roleTitle: string,
    privileges: UserPrivilegeMatrix,
    status: UserStatus,
    granularPrivileges?: GranularPrivilegeOverrides
  ) => Promise<void>;
  toggleArchiveUser: (userId: string) => Promise<void>;
  managerApproveResetTicket: (ticketId: string, note?: string) => Promise<void>;
  adminApproveResetTicket: (ticketId: string, note?: string) => Promise<void>;
  rejectResetTicket: (ticketId: string, note?: string) => Promise<void>;
  createOrganisation: (input: {
    organisation_id: string;
    name: string;
    industry: string;
    city: string;
    gstin: string;
    enabledModules: ModuleKey[];
    adminName: string;
    adminEmail?: string;
    adminMobile?: string;
    adminPassword: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  bulkImportInventory: (input: {
    columns: string[];
    rows: Array<Record<string, unknown>>;
    fileName?: string;
    excludedRows?: number;
  }) => Promise<BulkImportOutcome>;
  bulkImportEmployees: (input: {
    rows: Array<Record<string, unknown>>;
    fileName?: string;
    excludedRows?: number;
  }) => Promise<BulkImportOutcome>;

  // Role Matrix Templates, Schema Customizer & Universal Document Vault
  saveRoleMatrix: (input: {
    department: string;
    designation: string;
    matrix: UserPrivilegeMatrix;
    applyToExisting: boolean;
  }) => Promise<boolean>;
  saveOrganisationSchema: (input: {
    orgId?: string;
    presetKey?: OrganisationSchemaConfig['presetKey'];
    enabledModules?: ModuleKey[];
    schemaConfig?: OrganisationSchemaConfig;
  }) => Promise<boolean>;
  uploadDocument: (input: {
    module: string;
    recordRef: string;
    fileName: string;
    mimeType: string;
    base64Data: string;
    remarks: string;
    replaceDocId?: string;
    docxOnly?: boolean;
  }) => Promise<boolean>;
  uploadSopDocxFile: (input: {
    recordRef: string;
    fileName: string;
    mimeType: string;
    base64Data: string;
    remarks: string;
  }) => Promise<DocumentAttachment | null>;
  downloadSopTemplate: (kind: 'sop' | 'annexure') => Promise<void>;
  logHistoricalExport: (input: {
    module: ModuleKey;
    format: 'XLSX' | 'CSV' | 'PDF';
    rowCount: number;
    dateFrom?: string;
    dateTo?: string;
    statusFilter?: string;
    deptFilter?: string;
  }) => Promise<boolean>;
  resolveScanCode: (input: {
    code: string;
    deviceType: ScanDeviceType;
    preferredType?: ScanEntityType;
  }) => Promise<{
    ok: boolean;
    crossTenant?: boolean;
    error?: string;
    entityType?: ScanEntityType;
    entity?: unknown;
    guardrails?: Record<string, boolean | number | null | undefined>;
    extras?: Record<string, unknown>;
    scanAuditLog?: ScanAuditLogEntry;
  }>;
  logScanAction: (input: {
    deviceType: ScanDeviceType;
    entityType: ScanEntityType;
    entityId: string;
    scannedCode: string;
    actionTaken: string;
  }) => Promise<void>;
  downloadDocument: (docId: string, fileName: string) => Promise<void>;
  deleteDocument: (docId: string, remarks: string) => Promise<boolean>;

  // Password-Verified System Purge (SUPER_SUPER_DEVELOPER exclusive)
  executeSystemPurge: (params: {
    password: string;
    scope: 'RESET_ORG_DEMO' | 'PURGE_TENANT';
    targetOrgId: string;
    confirmed: boolean;
  }) => Promise<boolean>;

  // Phase 2 MM
  createVendor: (input: Omit<Vendor, 'id' | 'organisation_id'>) => void;
  createPr: (input: {
    materialCode: string;
    materialName: string;
    qty: number;
    uom: string;
    estimatedUnitCost: number;
    requiredDate: string;
    department: string;
  }) => void;
  reviewPr: (prId: string) => void;
  approvePr: (prId: string) => void;
  createRfqFromPr: (prId: string, vendorId: string, quotedPrice: number, deliveryDays: number) => void;
  createPo: (input: {
    prNumber?: string;
    rfqNumber?: string;
    vendorId: string;
    materialCode: string;
    materialName: string;
    qty: number;
    uom: string;
    unitPrice: number;
    gstPct: number;
    expectedDate: string;
    overDeliveryTolPct?: number;
  }) => Promise<PurchaseOrder | null>;
  reviewPo: (poId: string) => void;
  approvePo: (poId: string) => void;

  // Phase 2 WM & Cycle Count
  postGrn: (input: {
    poId: string;
    batchNumber: string;
    binLocation: string;
    rackZone: string;
    qtyReceived: number;
    materialType: 'RM' | 'PM' | 'FG';
    expiryDate: string;
    reorderLevel: number;
    storeType?: StoreType;
    mfgDate?: string;
    arNumber?: string;
    containerCount?: number;
  }) => Promise<GoodsReceiptNote | null>;
  transferStockStore: (input: {
    batchId: string;
    toStore: StoreType;
    toBin: string;
    qty: number;
    reason: string;
  }) => Promise<StoreTransferRecord | null>;
  dispenseMaterial: (
    batchId: string,
    qtyIssued: number,
    productionOrderNo: string,
    balanceCapture?: {
      balanceId: string;
      rawBalanceReading: string;
      rawBalanceUnit: string;
      grossWeight: number;
      tareWeight: number;
      netWeight: number;
      targetWeight: number;
      toleranceValue?: number;
      captureMode: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE';
      overrideConfirmed?: boolean;
      Overridden_By_User_ID?: string;
      Overridden_By_Role?: string;
    }
  ) => Promise<MaterialDispensing | null>;
  postBomDispensing: (input: {
    productionOrderNo: string;
    bomId?: string;
    productCode?: string;
    lines: Array<{
      batchId: string;
      materialCode: string;
      materialName: string;
      materialType: 'RM' | 'PM';
      targetQty: number;
      grossWeight: number;
      tareWeight: number;
      netWeight: number;
      balanceId?: string;
      rawBalanceReading?: string;
      rawBalanceUnit?: string;
      toleranceValue?: number;
      captureMode?: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE' | 'MANUAL_NON_BALANCE';
      overrideConfirmed?: boolean;
      Overridden_By_User_ID?: string;
      Overridden_By_Role?: string;
    }>;
  }) => Promise<{ dispensings: MaterialDispensing[]; stockLedger: StockLedgerEntry[]; autoPrs: PurchaseRequisition[] } | null>;
  saveWeighingBalanceConfig: (
    input: Partial<WeighingBalanceConfig> & { balanceCode: string; name: string }
  ) => Promise<WeighingBalanceConfig | null>;
  deleteWeighingBalanceConfig: (id: string) => Promise<boolean>;
  saveLabelTemplate: (
    input: Partial<LabelTemplateConfig> & {
      sizeKey: LabelTemplateConfig['sizeKey'];
      category: LabelTemplateConfig['category'];
    }
  ) => Promise<LabelTemplateConfig | null>;
  resetLabelTemplate: (
    sizeKey: LabelTemplateConfig['sizeKey'],
    category: LabelTemplateConfig['category']
  ) => Promise<boolean>;
  addStockBatch: (input: Omit<WarehouseStockBatch, 'id' | 'organisation_id'>) => void;
  recordStockCount: (batchId: string, countedQty: number) => void;

  // Phase 2 PP
  createBom: (input: Omit<BomFormula, 'id' | 'organisation_id'>) => void;
  updateBom: (input: {
    bomId: string;
    mfrCode?: string;
    productName?: string;
    batchSize?: number;
    uom?: string;
    version: string;
    effectiveDate?: string;
    status?: BomFormula['status'];
    reason: string;
    components: BomComponent[];
  }) => Promise<BomFormula | null>;
  executeBmrStep: (input: {
    bmrId: string;
    stepNo: number;
    enteredValue: string;
    remarks?: string;
    signRole?: 'OPERATOR' | 'SUPERVISOR' | 'QA';
  }) => Promise<BmrRecord | null>;
  runMrpCheck: (bomId: string, targetBatches: number) => Promise<{ shortages: number; createdPrs: string[] }>;
  createProductionOrder: (input: {
    bomId: string;
    plannedQty: number;
    batchNumber: string;
    equipmentId: string;
    scheduledDate: string;
    linkedSalesOrderNo?: string;
    mfrCode?: string;
    ingredientOverrides?: Array<Partial<ProductionIngredientLine>>;
  }) => Promise<boolean>;
  completeProductionOrder: (prodOrderId: string, actualYield: number, packSize: string) => void;

  // Phase 2 SD, TM & CRM
  createCampaign: (input: Omit<MarketingCampaign, 'id' | 'organisation_id'>) => void;
  createCustomer: (input: Omit<Customer, 'id' | 'organisation_id'>) => void;
  createQuotation: (input: Omit<Quotation, 'id' | 'organisation_id' | 'quoteNumber' | 'status'>) => void;
  createSalesOrder: (input: {
    customerId: string;
    productCode: string;
    productName: string;
    qty: number;
    uom: string;
    unitPrice: number;
    quotationId?: string;
  }) => void;
  dispatchSalesOrder: (soId: string, vehicleNumber: string) => void;
  createTransportShipment: (input: Omit<TransportShipment, 'id' | 'organisation_id' | 'shipmentNo' | 'status'>) => void;
  advanceShipmentStatus: (shipmentId: string) => void;
  createServiceTicket: (input: Omit<ServiceTicket, 'id' | 'organisation_id' | 'ticketNo' | 'status' | 'createdAt'>) => void;
  resolveServiceTicket: (ticketId: string) => void;

  // Phase 2 FI, CO, Asset Accounting, Taxation & Treasury
  createGlEntry: (input: Omit<GlJournalEntry, 'id' | 'organisation_id' | 'entryNumber'>) => void;
  createCostCenter: (input: Omit<CostCenter, 'id' | 'organisation_id'>) => void;
  createProfitCenter: (input: Omit<ProfitCenter, 'id' | 'organisation_id'>) => void;
  createInternalOrder: (input: Omit<InternalOrder, 'id' | 'organisation_id' | 'status'>) => void;
  createFixedAsset: (input: Omit<FixedAsset, 'id' | 'organisation_id' | 'accumulatedDepreciation' | 'netBookValue' | 'status'>) => void;
  runDepreciation: () => void;
  createTaxEntry: (input: Omit<TaxComplianceEntry, 'id' | 'organisation_id' | 'taxRefNo' | 'taxAmount' | 'status'>) => void;
  generateEwayEinvoice: (taxId: string) => void;
  createBankAccount: (input: Omit<BankAccountRecord, 'id' | 'organisation_id' | 'lastReconciledDate'>) => void;
  reconcileBankAccount: (bankId: string) => void;
  executeTreasuryTransfer: (input: { fromAccountCode: string; toAccountCode: string; amount: number; purpose: string }) => void;
  markApPaid: (apId: string) => void;
  verifyMiroInvoice: (input: {
    apId: string;
    vendorInvoiceNo: string;
    billedQty: number;
    billedUnitPrice: number;
    billedGst?: number;
    priceTolerancePct?: number;
  }) => Promise<ApInvoice | null>;
  recordVendorPayment: (input: {
    apId: string;
    paymentAmount?: number;
    paymentMethod?: VendorPaymentRecord['paymentMethod'];
    utrNumber?: string;
    bankReference?: string;
    paymentDate?: string;
    bankCleared?: boolean;
  }) => Promise<VendorPaymentRecord | null>;
  upsertObycRule: (input: {
    companyCode?: string;
    valuationGroupCode?: string;
    valuationClass?: string;
    transactionKey: ObycTransactionKey;
    movementType?: string;
    glAccountCode: string;
    glAccountName: string;
    active?: boolean;
  }) => Promise<ObycAccountRule | null>;
  upsertWmStorageType: (input: {
    code: string;
    name: string;
    gmpClass?: WarehouseStorageType['gmpClass'];
    tempMinC?: number;
    tempMaxC?: number;
    rhMinPct?: number;
    rhMaxPct?: number;
    putawayStrategy?: WmPutawayStrategy;
    hazmatAllowed?: boolean;
  }) => Promise<WarehouseStorageType | null>;
  upsertWmBin: (input: {
    binCode: string;
    storageTypeCode: string;
    sectionCode?: string;
    maxWeightKg: number;
    maxVolumeCbm?: number;
    maxPallets?: number;
    minStockQty?: number;
    maxStockQty?: number;
  }) => Promise<WarehouseBin | null>;
  setWmBinBlock: (input: {
    binId: string;
    putawayBlocked?: boolean;
    pickingBlocked?: boolean;
    inventoryBlocked?: boolean;
    blockReason?: string;
  }) => Promise<WarehouseBin | null>;
  createStorageUnit: (input: {
    lenum?: string;
    materialCode: string;
    materialName?: string;
    batchNumber: string;
    vendorBatch?: string;
    binCode: string;
    containerType?: StorageUnit['containerType'];
    netWeightKg: number;
    tareWeightKg?: number;
  }) => Promise<StorageUnit | null>;
  splitOrReturnPartialDrum: (input: {
    parentLenum: string;
    issuedQty: number;
    returnBinCode?: string;
    boothCode?: string;
    resealed?: boolean;
    containerCondition?: PartialDrumRecord['containerCondition'];
  }) => Promise<unknown>;
  createWarehouseTask: (input: {
    docMode: WmWorkflowMode;
    taskType: WmTaskType;
    batchNumber: string;
    qty: number;
    sourceBinCode?: string;
    destStorageType?: string;
    destBinCode?: string;
    lenum?: string;
    referenceDoc?: string;
    priority?: WarehouseTask['priority'];
  }) => Promise<WarehouseTask | null>;
  confirmWarehouseTask: (taskId: string) => Promise<WarehouseTask | null>;
  triggerWmReplenishmentTasks: () => Promise<WarehouseTask[] | null>;
  recordBoothLineClearance: (input: {
    boothCode: string;
    processOrderNo: string;
    previousMaterialCleared: boolean;
    equipmentCleaned: boolean;
    envWithinLimits: boolean;
    balanceCalibrated: boolean;
    tempC?: number;
    rhPct?: number;
    remarks?: string;
  }) => Promise<BoothLineClearance | null>;
  logTempRhReading: (input: {
    storageTypeCode: string;
    tempC: number;
    rhPct: number;
    applyHoldOnExcursion?: boolean;
  }) => Promise<TempRhReading | null>;
  initiateBatchRecall: (input: {
    batchNumber: string;
    reason: string;
    severity: BatchRecallRecord['severity'];
    signatureId?: string;
  }) => Promise<BatchRecallRecord | null>;
  signGmpRecord: (input: {
    password: string;
    recordId: string;
    recordRef: string;
    moduleKey?: string;
    meaning: ElectronicSignatureRecord['meaning'];
    reason: string;
    documentSnapshot?: unknown;
  }) => Promise<ElectronicSignatureRecord | null>;
  // SAP PP / PP-PI
  upsertPpWorkCenter: (input: Partial<PpWorkCenter> & { code: string; name: string }) => Promise<PpWorkCenter | null>;
  upsertPpMasterRecipe: (input: Partial<PpMasterRecipe> & { recipeCode: string; productCode: string; productName: string }) => Promise<PpMasterRecipe | null>;
  approvePpMasterRecipe: (recipeId: string) => Promise<PpMasterRecipe | null>;
  upsertPpProductionVersion: (input: {
    versionCode: string;
    bomId: string;
    recipeId: string;
    bomAlternative?: string;
    minLotSize?: number;
    maxLotSize?: number;
    validFrom?: string;
    status?: PpProductionVersion['status'];
  }) => Promise<PpProductionVersion | null>;
  runPpMrpEngine: (input: { bomId: string; targetBatches: number; generatePrs?: boolean; sourceType?: string }) => Promise<unknown>;
  convertPlannedOrderToProcessOrder: (input: {
    plannedOrderId: string;
    equipmentId?: string;
    batchNumber?: string;
    workCenterCode?: string;
    potencyMethod?: PpPotencyCalcMethod;
  }) => Promise<unknown>;
  advanceProcessOrderStatus: (input: {
    orderId: string;
    targetStatus: PpProcessOrderLifecycleStatus;
    skipAvailabilityCheck?: boolean;
  }) => Promise<ProductionOrder | null>;
  createPpMrn: (input: {
    productionOrderNo: string;
    movementType: '311' | '261' | '262';
    potencyMethod?: PpPotencyCalcMethod;
    idempotencyKey?: string;
  }) => Promise<PpMrnRecord | null>;
  issuePpMrn: (input: { mrnId: string; idempotencyKey?: string }) => Promise<PpMrnRecord | null>;
  confirmPpPhase: (input: {
    productionOrderNo: string;
    phaseNo: string;
    yieldQty?: number;
    scrapQty?: number;
    machineMin?: number;
    laborMin?: number;
    utilityKwh?: number;
    observedParams?: string;
    exceptionOverride?: boolean;
    exceptionReason?: string;
  }) => Promise<PpPhaseConfirmation | null>;
  recordPpIpqcCheck: (input: {
    productionOrderNo: string;
    phaseNo: string;
    parameterName: string;
    specMin: number;
    specMax: number;
    observedValue: number;
    uom: string;
    isCritical: boolean;
  }) => Promise<PpIpqcCheckRecord | null>;
  postFgGoodsReceiptAndHandover: (input: {
    productionOrderNo: string;
    actualQty: number;
    packSize: string;
    destinationBin?: string;
    storageUnitId?: string;
    warehouseSignBy?: string;
  }) => Promise<PpFgHandoverRecord | null>;
  calculateAndSettlePpOrderCost: (productionOrderNo: string) => Promise<PpOrderCostingRecord | null>;
  recordPpDeviation: (input: {
    productionOrderNo: string;
    batchNumber: string;
    phaseNo?: string;
    severity: PpDeviationRecord['severity'];
    title: string;
    description: string;
  }) => Promise<PpDeviationRecord | null>;
  closePpDeviation: (input: {
    deviationId: string;
    rootCause: string;
    capaRef?: string;
  }) => Promise<PpDeviationRecord | null>;
  // SAP SD Enterprise O2C
  updateCustomerStatusOrCredit: (input: {
    customerId: string;
    status?: Customer['status'];
    creditLimit?: number;
    riskCategory?: 'LOW' | 'MEDIUM' | 'HIGH';
    reason?: string;
  }) => Promise<Customer | null>;
  upsertSdPricingCondition: (input: Partial<SdPricingCondition> & { conditionType: SdPricingCondition['conditionType']; value: number }) => Promise<SdPricingCondition | null>;
  createSdInquiry: (input: { customerId: string; materialCode: string; materialName: string; requestedQty: number; uom?: string; targetDeliveryDate?: string }) => Promise<SdInquiryRecord | null>;
  convertInquiryToQuotation: (input: { inquiryId: string; unitPrice?: number }) => Promise<Quotation | null>;
  createSdSalesContract: (input: { customerId: string; materialCode: string; materialName: string; targetQty: number; contractRate: number; rebatePct?: number }) => Promise<SdContractRecord | null>;
  approveSdCreditRelease: (input: { soId: string; overrideReason: string }) => Promise<SdCreditReleaseRecord | null>;
  createSdDelivery: (input: { soId: string; deliveryQty?: number; promisedDate?: string }) => Promise<SdDeliveryRecord | null>;
  completeSdPickingAndPacking: (input: { deliveryId: string; pickedQty?: number; batchNumber?: string; handlingUnitId?: string }) => Promise<SdDeliveryRecord | null>;
  postSdPgiAndBilling: (input: { deliveryId: string; vehicleNumber?: string; transporterName?: string; lrNumber?: string; idempotencyKey?: string }) => Promise<unknown>;
  reverseSdPgi: (deliveryId: string) => Promise<SdDeliveryRecord | null>;
  updateSdShipmentPod: (input: { deliveryId: string; podStatus: SdDeliveryRecord['podStatus']; transporterName?: string; vehicleNumber?: string; lrNumber?: string; podSignedBy?: string }) => Promise<SdDeliveryRecord | null>;
  recordSdCustomerPayment: (input: { invoiceNumber: string; amount: number; paymentMode?: SdCustomerPaymentRecord['paymentMode']; bankRef?: string }) => Promise<SdCustomerPaymentRecord | null>;
  createSdReturnOrder: (input: { customerId: string; invoiceNumber: string; materialCode: string; materialName: string; batchNumber: string; returnQty: number; uom?: string; reason: string; creditNoteAmount?: number }) => Promise<SdReturnOrderRecord | null>;
  processSdReturnDisposition: (input: { returnId: string; disposition: SdReturnOrderRecord['disposition']; creditNoteAmount?: number }) => Promise<SdReturnOrderRecord | null>;
  createSdExportDoc: (input: { soNumber: string; customerName: string; currency: string; exchangeRate: number; foreignAmount: number; incoterms?: string; lcNumber?: string; lutBondRef?: string; shippingBillNo?: string; billOfLadingNo?: string; destinationCountry: string; gstTreatment?: SdExportDocRecord['gstTreatment'] }) => Promise<SdExportDocRecord | null>;
  markArCollected: (arId: string) => void;

  // Phase 3 QM, LIMS, EDMS & TrackWise
  recordQcResults: (
    lotId: string,
    parameters: QcTestParameter[],
    analystName: string,
    meta?: { arNumber?: string; potencyPct?: number; lodPct?: number }
  ) => void;
  loginLimsSample: (input: {
    sourceType: 'WM_GRN' | 'PP_FG_BMR';
    sourceRef: string;
    materialCode: string;
    materialName: string;
    batchNumber: string;
    sampleQty: string;
    parameters?: QcTestParameter[];
  }) => Promise<QcInspectionLot | null>;
  decideQcLot: (lotId: string, decision: 'RELEASED' | 'REJECTED') => void;
  createSop: (input: Omit<SopDocument, 'id' | 'organisation_id'>) => Promise<SopDocument | null>;
  updateSopDraftContent: (input: {
    sopId: string;
    title?: string;
    department?: string;
    authoredContent: NonNullable<SopDocument['authoredContent']>;
  }) => Promise<SopDocument | null>;
  reviseSop: (input: {
    sopId: string;
    newVersion?: string;
    reason: string;
    changeControlId?: string;
    retrainingImpactNote?: string;
  }) => Promise<SopDocument | null>;
  transitionSopLifecycle: (input: {
    sopId: string;
    status: 'REVIEW_DUE' | 'WITHDRAWN';
    reason: string;
  }) => Promise<SopDocument | null>;
  attachSopDocx: (input: {
    sopId: string;
    docId: string;
    fileName: string;
    isAnnexure?: boolean;
    annexureNo?: string;
    title?: string;
  }) => Promise<SopDocument | null>;
  advanceSopApproval: (input: {
    sopId: string;
    decision: 'APPROVE' | 'REJECT';
    remarks?: string;
  }) => Promise<SopDocument | null>;
  toggleSopTraineeDownload: (sopId: string, allowTraineeDownload: boolean) => Promise<boolean>;
  createELogTemplate: (input: Omit<ELogTemplate, 'id' | 'organisation_id' | 'createdByName' | 'createdAt' | 'active'>) => Promise<ELogTemplate | null>;
  updateELogTemplate: (input: {
    templateId: string;
    title?: string;
    category?: ELogTemplate['category'];
    department?: string;
    description?: string;
    fields?: ELogTemplate['fields'];
  }) => Promise<ELogTemplate | null>;
  approveELogTemplate: (templateId: string, remarks?: string) => Promise<ELogTemplate | null>;
  rejectELogTemplate: (templateId: string, remarks?: string) => Promise<ELogTemplate | null>;
  createELogEntry: (input: {
    templateId: string;
    department?: string;
    equipmentOrAreaRef: string;
    activityDate: string;
    values: Record<string, string | number | boolean>;
    remarks?: string;
  }) => Promise<ELogEntry | null>;
  checkELogEntry: (entryId: string, remarks?: string) => Promise<ELogEntry | null>;
  approveELogEntry: (entryId: string, remarks?: string) => Promise<ELogEntry | null>;
  rejectELogEntry: (entryId: string, remarks?: string) => Promise<ELogEntry | null>;
  createDeviation: (input: Omit<DeviationRecord, 'id' | 'organisation_id' | 'devNumber'>) => void;
  createCapa: (input: Omit<CapaRecord, 'id' | 'organisation_id' | 'capaNumber'>) => void;
  closeCapa: (capaId: string) => void;
  createChangeControl: (input: Omit<ChangeControlRecord, 'id' | 'organisation_id' | 'ccfNumber' | 'status'>) => void;
  approveChangeControl: (ccfId: string) => void;
  advanceChangeControl: (input: {
    ccfId: string;
    nextStatus: ChangeControlRecord['status'];
    cftMembers?: ChangeControlRecord['cftMembers'];
    impactAssessment?: string;
    implementationSummary?: string;
    linkedSopId?: string;
    linkedTrainingNos?: string[];
    effectivenessVerification?: string;
  }) => Promise<ChangeControlRecord | null>;
  createMarketComplaint: (input: Omit<MarketComplaintRecord, 'id' | 'organisation_id' | 'complaintNo' | 'status'>) => Promise<MarketComplaintRecord | null>;
  updateQmsRecord: (input: {
    entity: 'deviation' | 'complaint';
    recordId: string;
    rootCause?: string;
    linkedCapaNo?: string;
    status?: 'OPEN' | 'INVESTIGATING' | 'CLOSED';
  }) => void;

  // Phase 3 PM, Qualification (URS->PQ), Scheduler & Calibration
  createEquipment: (input: Omit<EquipmentAsset, 'id' | 'organisation_id'>) => void;
  updateEquipmentQualification: (
    eqpId: string,
    patch: Partial<Pick<EquipmentAsset, 'dqStatus' | 'iqStatus' | 'oqStatus' | 'pqStatus' | 'calibrationStatus' | 'calibrationDue' | 'nextPmDate'>>
  ) => void;
  updateEquipmentQualificationStage: (input: {
    eqpId: string;
    stage: QualificationStageKey;
    status: 'PENDING' | 'PASSED' | 'FAILED';
    protocolNo?: string;
    executionDate?: string;
    executedBy?: string;
    qaApprove?: boolean;
    documentRef?: string;
    remarks?: string;
  }) => Promise<EquipmentAsset | null>;
  createPmSchedule: (input: {
    equipmentId: string;
    frequency: PmMaintenanceSchedule['frequency'];
    nextDueDate: string;
    checklistLabels: string[];
    remarks?: string;
  }) => Promise<PmMaintenanceSchedule | null>;
  completePmSchedule: (input: {
    scheduleId: string;
    lastDoneDate?: string;
    doneBy?: string;
    checklistItems?: Array<{ label: string; done: boolean }>;
    remarks?: string;
  }) => Promise<PmMaintenanceSchedule | null>;
  createCalibrationRecord: (input: {
    equipmentId: string;
    recordType: CalibrationRecord['recordType'];
    category?: CalibrationRecord['category'];
    standardTag?: CalibrationRecord['standardTag'];
    iqOqPqStatus?: string;
    repeatabilitySd?: number;
    minWeightUsp41?: number;
    reasonForEntry?: string;
    calibrationDate: string;
    nextDueDate: string;
    certificateRef?: string;
    calibratedBy?: string;
    remarks?: string;
    testPoints: Array<Omit<CalibrationTestPoint, 'passed'>>;
  }) => Promise<CalibrationRecord | null>;
  checkCalibrationRecord: (calibrationId: string, reason?: string) => Promise<CalibrationRecord | null>;
  qaVerifyCalibration: (calibrationId: string, reason?: string) => Promise<CalibrationRecord | null>;
  logUtility: (input: Omit<UtilityLog, 'id' | 'organisation_id' | 'timestamp'>) => void;
  createBreakdownTicket: (equipmentId: string, issueSummary: string, priority: BreakdownTicket['priority']) => void;
  resolveBreakdownTicket: (ticketId: string, resolutionNote: string) => void;

  // Super-Super Admin Master Override
  superAdminOverrideUpdate: (input: {
    collection: string;
    recordId: string;
    patch: Record<string, unknown>;
    reason: string;
  }) => Promise<boolean>;
  superAdminOverrideDelete: (input: {
    collection: string;
    recordId: string;
    reason: string;
  }) => Promise<boolean>;

  // Phase 3 PLM & PS
  createPlmFormula: (input: Omit<PlmFormula, 'id' | 'organisation_id'>) => void;
  addPlmTrial: (input: Omit<PlmTrialBatch, 'id' | 'organisation_id' | 'trialCode'>) => void;
  addStabilityStudy: (input: Omit<StabilityStudy, 'id' | 'organisation_id' | 'studyCode'>) => void;
  promotePlmToBom: (plmId: string) => void;
  createCapexProject: (input: Omit<CapexProject, 'id' | 'organisation_id'>) => void;
  createWbsTask: (input: Omit<WbsTask, 'id' | 'organisation_id'>) => void;
  recordCapexSpend: (wbsId: string, spendAmount: number, narration: string) => void;

  // Phase 3 Security & Gate
  createVisitorPass: (input: Omit<VisitorPass, 'id' | 'organisation_id' | 'passNo' | 'checkInTime' | 'status'>) => void;
  checkoutVisitor: (passId: string, hostSignOffBy?: string) => void;
  createVehicleLog: (input: Omit<VehicleLog, 'id' | 'organisation_id' | 'logNo' | 'entryTime' | 'status'>) => void;
  updateVehicleWeighbridge: (input: {
    logId: string;
    transporterName?: string;
    driverLicenseNo?: string;
    driverMobile?: string;
    gatePassRef?: string;
    poInvoiceEwayNo?: string;
    materialDescription?: string;
    grossWeightKg?: number;
    tareWeightKg?: number;
    weighbridgeOperator?: string;
    securitySignOffBy?: string;
    qaSignOffBy?: string;
    qaSignOffStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  }) => Promise<VehicleLog | null>;
  exitVehicle: (logId: string, tareWeightKg?: number) => void;
  verifyMaterialGatePass: (gatePassId: string) => void;
  createMaterialGatePass: (input: Partial<MaterialGatePass>) => void;
  returnMaterialGatePass: (gatePassId: string) => void;

  // Phase 4 HCM, Time Office, Payroll, Talent, LMS, Training, Industry Ops & Exit
  createEmployee: (input: Omit<Employee, 'id' | 'organisation_id'>) => void;
  updateEmployeeProfile: (input: {
    empId: string;
    phone?: string;
    personalEmail?: string;
    address?: string;
    photoDataUrl?: string;
    probationStatus?: Employee['probationStatus'];
    confirmationDate?: string;
    uan?: string;
    esicNo?: string;
    pan?: string;
    bankName?: string;
    bankAccountNo?: string;
    bankIfsc?: string;
    basicSalary?: number;
    hra?: number;
    allowances?: number;
    effectiveDate?: string;
    ctcReason?: string;
  }) => Promise<Employee | null>;
  createEmployeeLedgerEntry: (input: {
    empId: string;
    empCode: string;
    date?: string;
    type: EmployeeLedgerEntry['type'];
    description: string;
    amount: number;
    refNo?: string;
  }) => Promise<EmployeeLedgerEntry | null>;
  advanceOnboarding: (empId: string) => void;
  toggleOnboardingChecklistItem: (empId: string, itemId: string) => void;
  submitAppraisal: (empId: string, rating: number, note: string) => void;
  biometricCheckIn: (
    empId: string,
    overtimeHours: number,
    details?: Partial<Pick<AttendanceLog, 'date' | 'shiftName' | 'checkInTime' | 'outTime' | 'lateMark' | 'earlyOutMark' | 'status' | 'geoTag'>>
  ) => void;
  createLeaveRequest: (input: Omit<LeaveRequest, 'id' | 'organisation_id' | 'leaveNo' | 'status'>) => void;
  decideLeaveRequest: (leaveId: string, status: 'APPROVED' | 'REJECTED') => void;
  createJobRequisition: (input: Omit<JobRequisition, 'id' | 'organisation_id' | 'reqCode' | 'hiredCount' | 'status'>) => void;
  createLmsCourse: (input: Omit<LmsCourse, 'id' | 'organisation_id'>) => void;
  incrementLmsCompletion: (courseId: string) => void;
  runMonthlyPayroll: (month: string) => Promise<PayrollRunRecord | null>;
  initiateEmployeeExit: (input: {
    empId: string;
    exitType: ExitClearanceCase['exitType'];
    lastWorkingDay: string;
    reason: string;
    resignationDate?: string;
    noticePeriodDays?: number;
  }) => void;
  clearDepartmentNoDues: (input: { exitId: string; departmentKey: ExitDepartmentKey; recoveryAmount: number; remarks: string }) => void;
  generateFnfSettlement: (input: { exitId: string; payableDays: number; leaveEncashmentDays: number }) => void;
  createTrainingRecord: (input: Partial<EmployeeTrainingRecord> & { trainerEmployeeId?: string }) => Promise<EmployeeTrainingRecord | null>;
  bulkAssignTraining: (input: {
    employeeIds: string[];
    category: EmployeeTrainingRecord['category'];
    trainingType: EmployeeTrainingRecord['trainingType'];
    sopId?: string;
    topicTitle?: string;
    trainerName?: string;
    scheduledDate?: string;
    dueDate?: string;
    passScorePct?: number;
    mandatory?: boolean;
  }) => Promise<{ assignedCount: number; rejected: Array<{ employeeId: string; reason: string }> } | null>;
  completeTrainingRecord: (input: {
    trainingId: string;
    assessmentScore: number;
    quizScorePct?: number;
    completionDate?: string;
    certificateDocRef?: string;
    loggedReadSeconds?: number;
    sopScrolledCompleted?: boolean;
    sopAcknowledgedAt?: string;
    digitalSignatureBy?: string;
    retrainingDueDate?: string;
    trainerVerified?: boolean;
    remarks?: string;
  }) => Promise<boolean>;
  saveSopAssessmentConfig: (input: {
    sopId: string;
    minReadingSeconds: number;
    passingScorePercent: number;
    assessmentTimeLimitSeconds: number;
    maxAllowedAttempts: number;
  }) => Promise<SopDocument | null>;
  saveSopQuestion: (input: {
    id?: string;
    sopId: string;
    annexureId?: string;
    clauseRef: string;
    questionType: 'MCQ' | 'TRUE_FALSE' | 'SCENARIO';
    questionText: string;
    options: string[];
    correctOptionIndex: number;
  }) => Promise<SopQuestionItem | null>;
  importSopQuestions: (input: {
    sopId: string;
    questions: Array<{
      annexureId?: string;
      clauseRef: string;
      questionType: 'MCQ' | 'TRUE_FALSE' | 'SCENARIO';
      questionText: string;
      options: string[];
      correctOptionIndex: number;
    }>;
  }) => Promise<{ count: number } | null>;
  deleteSopQuestion: (id: string) => Promise<boolean>;
  submitControlledAssessment: (input: {
    trainingId: string;
    actualReadingDurationSeconds: number;
    allDocumentsFullyViewed: boolean;
    answers: Array<{ questionId: string; selectedOptionText: string }>;
    digitalSignatureBy: string;
    autoSubmittedByTimer?: boolean;
  }) => Promise<{ summary: TrainingAssessmentSummary; auditRecord: TrainingAssessmentAuditLog } | null>;
  unlockTrainingRetraining: (trainingId: string) => Promise<boolean>;
  fetchControlledReaderContent: (docId: string) => Promise<{
    ok: boolean;
    kind?: 'PDF' | 'DOCX_HTML' | 'DOCX_TEXT' | 'TEXT' | 'UNSUPPORTED';
    fileName?: string;
    mimeType?: string;
    version?: string;
    sha256Checksum?: string;
    uploadedAt?: string;
    htmlContent?: string;
    revisionMeta?: {
      sopNumber: string;
      sopVersion: string;
      sopStatus: string;
      effectiveDate: string;
      controlledCopyNo: string;
      isEffectiveRevision: boolean;
      isSuperseded: boolean;
      isWithdrawn: boolean;
    } | null;
    pages?: string[];
    error?: string;
  }>;
  fetchControlledPdfBlobUrl: (docId: string) => Promise<string | null>;
  createHrLetter: (input: {
    empId?: string;
    isExternalCandidate?: boolean;
    candidateName?: string;
    candidateEmail?: string;
    candidateMobile?: string;
    candidateAddress?: string;
    department?: string;
    designation?: string;
    proposedMonthlyGross?: number;
    letterType: HrLetterType;
    subject: string;
    bodyText: string;
    effectiveDate: string;
  }) => Promise<HrLetterRecord | null>;
  advanceHrLetterStatus: (letterId: string, nextStatus: HrLetterRecord['status']) => Promise<HrLetterRecord | null>;
  createIndustryOpsRecord: (input: Partial<IndustryOpsRecord>) => void;
  updateIndustryOpsStatus: (recordId: string, status: IndustryOpsRecord['status'], secondaryValue?: string) => void;
  deleteRecord: (module: ModuleKey, collection: string, recordId: string) => void;
}

const ErpContext = createContext<ErpContextValue | null>(null);

async function apiJson<T>(url: string, options: RequestInit & { token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(url, { ...options, headers, credentials: 'include' });
  const json = await parseApiResponse<T>(res);
  if (!res.ok || json.ok === false || json.success === false) {
    throw new Error(toSafeErrorText(json, `Request failed (HTTP ${res.status}).`));
  }
  return json as T;
}

export const ErpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // In-memory auth session token (never written to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [activeUser, setActiveUser] = useState<ErpUser | null>(null);
  const [guestRole, setGuestRole] = useState<GuestSandboxRole>('OFFICER');
  const [guestIndustry, setGuestIndustry] = useState<DemoIndustryKey>('PHARMA');
  const [selectedOrgId, setSelectedOrgId] = useState<string>('ORG-DEMO');
  const [workspace, setWorkspace] = useState<ScopedWorkspaceData>(EMPTY_WORKSPACE);
  const [knownOrganisations, setKnownOrganisations] = useState<
    Array<{
      organisation_id: string;
      name: string;
      industry: string;
      city: string;
      enabledModules?: ModuleKey[];
    }>
  >([]);
  const [selfRights, setSelfRights] = useState<SelfRightsPayload | null>(null);
  const [publishedRootUi, setPublishedRootUi] = useState<PublicRootUiConfig | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: unknown, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ id: Date.now(), message: toSafeErrorText(message, 'Operation completed.'), tone });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadKnownOrganisations = useCallback(async () => {
    try {
      const res = await apiJson<{
        ok: true;
        knownOrganisations: Array<{
          organisation_id: string;
          name: string;
          industry: string;
          city: string;
          enabledModules?: ModuleKey[];
        }>;
      }>('/api/auth/organisations');
      setKnownOrganisations(res.knownOrganisations);
    } catch {
      // Initial startup tolerance
    }
  }, []);

  useEffect(() => {
    if (!activeUser) return;
    void loadKnownOrganisations();
  }, [activeUser?.id, loadKnownOrganisations]);

  const loadWorkspaceAndRights = useCallback(
    async (token: string, user: ErpUser, orgOverride?: string) => {
      const canLoadWorkspace =
        user.status === 'ACTIVE' && (user.isGuest || (!user.mustChangePassword && !user.passwordExpired));
      const targetOrg = orgOverride ?? (user.isSuperDeveloper ? selectedOrgId : user.organisation_id);

      const rightsPromise = apiJson<{ ok: true; selfRights: SelfRightsPayload }>('/api/erp/my-rights', {
        token,
      }).catch(() => null);

      const wsPromise = canLoadWorkspace
        ? apiJson<{
            ok: true;
            activeOrgId: string;
            user: ErpUser;
            data: ScopedWorkspaceData;
          }>(`/api/erp/workspace?orgId=${encodeURIComponent(targetOrg)}`, { token })
        : Promise.resolve(null);

      try {
        const [rightsRes, wsRes] = await Promise.all([rightsPromise, wsPromise]);
        if (rightsRes) setSelfRights(rightsRes.selfRights);
        if (!canLoadWorkspace) {
          setWorkspace(EMPTY_WORKSPACE);
          return;
        }
        if (!wsRes) return;
        setActiveUser(wsRes.user);
        setSelectedOrgId(wsRes.activeOrgId);
        setWorkspace({
          ...EMPTY_WORKSPACE,
          ...wsRes.data,
          passwordResetTickets: wsRes.data.passwordResetTickets ?? [],
          storeTransfers: wsRes.data.storeTransfers ?? [],
          pmSchedules: wsRes.data.pmSchedules ?? [],
          calibrationRecords: wsRes.data.calibrationRecords ?? [],
          marketComplaints: wsRes.data.marketComplaints ?? [],
          weighingBalances: wsRes.data.weighingBalances ?? [],
          dispensingAuditLogs: wsRes.data.dispensingAuditLogs ?? [],
          sopQuestions: wsRes.data.sopQuestions ?? [],
          trainingAuditLogs: wsRes.data.trainingAuditLogs ?? [],
          trainingEscalationAlerts: wsRes.data.trainingEscalationAlerts ?? [],
          labelTemplates: wsRes.data.labelTemplates ?? [],
          stockLedger: wsRes.data.stockLedger ?? [],
          obycAccountRules: wsRes.data.obycAccountRules ?? [],
          materialDocuments: wsRes.data.materialDocuments ?? [],
          poHistory: wsRes.data.poHistory ?? [],
          vendorPayments: wsRes.data.vendorPayments ?? [],
          p2pDocumentLinks: wsRes.data.p2pDocumentLinks ?? [],
          wmStorageTypes: wsRes.data.wmStorageTypes ?? [],
          wmBins: wsRes.data.wmBins ?? [],
          storageUnits: wsRes.data.storageUnits ?? [],
          warehouseTasks: wsRes.data.warehouseTasks ?? [],
          dispensingBooths: wsRes.data.dispensingBooths ?? [],
          boothLineClearances: wsRes.data.boothLineClearances ?? [],
          partialDrumRecords: wsRes.data.partialDrumRecords ?? [],
          tempRhLogs: wsRes.data.tempRhLogs ?? [],
          batchRecalls: wsRes.data.batchRecalls ?? [],
          electronicSignatures: wsRes.data.electronicSignatures ?? [],
          wmExceptions: wsRes.data.wmExceptions ?? [],
          ppWorkCenters: wsRes.data.ppWorkCenters ?? [],
          ppMasterRecipes: wsRes.data.ppMasterRecipes ?? [],
          ppProductionVersions: wsRes.data.ppProductionVersions ?? [],
          ppPlannedOrders: wsRes.data.ppPlannedOrders ?? [],
          ppMrns: wsRes.data.ppMrns ?? [],
          ppPhaseConfirmations: wsRes.data.ppPhaseConfirmations ?? [],
          ppIpqcChecks: wsRes.data.ppIpqcChecks ?? [],
          ppFgHandovers: wsRes.data.ppFgHandovers ?? [],
          ppOrderCostings: wsRes.data.ppOrderCostings ?? [],
          ppDeviations: wsRes.data.ppDeviations ?? [],
          sdEnterpriseAreas: wsRes.data.sdEnterpriseAreas ?? [],
          sdPricingConditions: wsRes.data.sdPricingConditions ?? [],
          sdInquiries: wsRes.data.sdInquiries ?? [],
          sdContracts: wsRes.data.sdContracts ?? [],
          sdDeliveries: wsRes.data.sdDeliveries ?? [],
          sdCustomerPayments: wsRes.data.sdCustomerPayments ?? [],
          sdReturnOrders: wsRes.data.sdReturnOrders ?? [],
          sdExportDocs: wsRes.data.sdExportDocs ?? [],
          sdGstEinvoiceLogs: wsRes.data.sdGstEinvoiceLogs ?? [],
          sdCreditReleases: wsRes.data.sdCreditReleases ?? [],
        });
        try {
          const uiRes = await apiJson<{ ok: true; publicUi: PublicRootUiConfig }>(
            '/api/root-control/public-ui',
            { token }
          );
          if (uiRes.publicUi) setPublishedRootUi(uiRes.publicUi);
        } catch {
          // Non-fatal fallback to built-in layout defaults
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('password')) {
          setWorkspace(EMPTY_WORKSPACE);
        }
      }
    },
    [selectedOrgId]
  );

  const isGuestMode = Boolean(activeUser?.isGuest || activeUser?.roleTemplate === 'GUEST_VIEWER');
  const isSuperSuperAdmin = Boolean(
    activeUser &&
      activeUser.status === 'ACTIVE' &&
      !isGuestMode &&
      activeUser.isSuperDeveloper &&
      activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );
  const activeOrgId = isSuperSuperAdmin
    ? selectedOrgId
    : activeUser?.organisation_id ?? '__NONE__';

  const activeOrganisation = useMemo(() => {
    if (!activeUser) return null;
    return (
      workspace.organisations.find((o) => o.organisation_id === activeOrgId) ??
      workspace.organisations[0] ??
      null
    );
  }, [activeUser, workspace.organisations, activeOrgId]);

  const industryProfile = useMemo(
    () => getIndustryProfile(activeOrganisation?.industry),
    [activeOrganisation?.industry]
  );

  const can = useCallback(
    (module: ModuleKey, action: ActionPrivilege | GranularAction): boolean => {
      if (!activeUser || activeUser.status !== 'ACTIVE') return false;
      // Unrestricted Super-Super Admin bypass across every module, workflow, and action
      if (isSuperSuperAdmin || resolveRoleLevel(activeUser) === 'L13_SUPER_SUPER_ADMIN') return true;
      const rbacModuleId = mapModuleKeyToRbacId(module);
      if (module === 'purge' || rbacModuleId === 'PLATFORM_SYSTEM') return false;
      // Enforce organisation-enabled modules (completely hide disabled modules for non-root users)
      const orgEnabled = activeOrganisation?.enabledModules;
      if (
        orgEnabled &&
        orgEnabled.length > 0 &&
        module !== 'my_rights' &&
        module !== 'admin' &&
        !orgEnabled.includes(module)
      ) {
        return false;
      }
      // Respect Level-1 granular override when configured
      const l1Override = activeUser.granularPrivileges?.[module]?.[action];
      if (typeof l1Override === 'boolean') {
        if (action === 'delete' && module === 'admin') return false;
        return l1Override;
      }
      if (isGuestMode) {
        if (module === 'admin') return false;
        if (action === 'delete') return false;
        if (action === 'print') {
          const pFlag = activeUser.privileges[module]?.print;
          return typeof pFlag === 'boolean' ? pFlag : Boolean(activeUser.privileges[module]?.view);
        }
        return Boolean(activeUser.privileges[module]?.[action]);
      }
      if (activeUser.isSuperAdmin || activeUser.roleTemplate === 'SUPER_ADMIN') {
        if (action === 'delete') return Boolean(activeUser.privileges[module]?.delete);
        if (action === 'print' && typeof activeUser.privileges[module]?.print === 'boolean') {
          return Boolean(activeUser.privileges[module]?.print);
        }
        return true;
      }
      if (module === 'my_rights') return action === 'view' || action === 'print';
      if (module === 'admin') {
        if (activeUser.roleTemplate === 'AUDITOR_QA' && (action === 'view' || action === 'print')) {
          const canViewAdmin = Boolean(activeUser.privileges.admin?.view);
          return action === 'view'
            ? canViewAdmin
            : typeof activeUser.privileges.admin?.print === 'boolean'
              ? Boolean(activeUser.privileges.admin?.print)
              : canViewAdmin;
        }
        return false;
      }
      const matrixEntry = activeUser.privileges[module];
      if (action === 'print') {
        if (matrixEntry && typeof matrixEntry.print === 'boolean') {
          return matrixEntry.print;
        }
        return Boolean(matrixEntry?.view);
      }
      if (matrixEntry && typeof matrixEntry[action] === 'boolean') {
        return matrixEntry[action];
      }
      return hasRbacPermission(activeUser, module, action);
    },
    [activeUser, isGuestMode, isSuperSuperAdmin, activeOrganisation]
  );

  const canGranular = useCallback(
    (query: GranularPermissionQuery, action: GranularAction): boolean => {
      if (!activeUser || activeUser.status !== 'ACTIVE') return false;
      if (isSuperSuperAdmin || resolveRoleLevel(activeUser) === 'L13_SUPER_SUPER_ADMIN') return true;
      const orgEnabled = activeOrganisation?.enabledModules;
      if (
        orgEnabled &&
        orgEnabled.length > 0 &&
        query.module !== 'my_rights' &&
        query.module !== 'admin' &&
        !orgEnabled.includes(query.module)
      ) {
        return false;
      }
      return resolveGranularPermission(activeUser, query, action).allowed;
    },
    [activeUser, isSuperSuperAdmin, activeOrganisation]
  );

  const applyPublishedRootUi = useCallback((ui: PublicRootUiConfig) => {
    setPublishedRootUi(ui);
  }, []);

  const refreshPublishedRootUi = useCallback(async () => {
    if (!authToken) return;
    try {
      const uiRes = await apiJson<{ ok: true; publicUi: PublicRootUiConfig }>(
        '/api/root-control/public-ui',
        { token: authToken }
      );
      if (uiRes.publicUi) setPublishedRootUi(uiRes.publicUi);
    } catch {
      // Ignore transient UI refresh errors
    }
  }, [authToken]);

  const getModuleLabel = useCallback(
    (module: ModuleKey, fallback: string): string => {
      const rootMod = publishedRootUi?.modules.find((m) => m.key === module && !m.deleted);
      if (rootMod?.label) return rootMod.label;
      return activeOrganisation?.schemaConfig?.moduleLabels?.[module] || fallback;
    },
    [activeOrganisation, publishedRootUi]
  );

  const getFieldLabel = useCallback(
    (fieldKey: string, fallback: string): string =>
      activeOrganisation?.schemaConfig?.fieldLabels?.[fieldKey] || fallback,
    [activeOrganisation]
  );

  const isFieldHidden = useCallback(
    (fieldKey: string): boolean =>
      Boolean(activeOrganisation?.schemaConfig?.hiddenFields?.includes(fieldKey)),
    [activeOrganisation]
  );

  const runMutation = useCallback(
    async <R = unknown>(actionName: string, payload: unknown): Promise<R | null> => {
      if (!authToken) {
        notify('Please sign in first.', 'error');
        return null;
      }
      try {
        setIsBusy(true);
        const res = await apiJson<{
          ok: true;
          message: string;
          result?: R;
          data: ScopedWorkspaceData;
        }>(`/api/erp/mutations/${encodeURIComponent(actionName)}`, {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId, payload }),
        });
        setWorkspace(res.data);
        if (res.message) notify(res.message, 'success');
        return (res.result ?? null) as R | null;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Transaction failed.', 'error');
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    [authToken, isGuestMode, activeOrgId, notify]
  );

  // ---------------- PASSWORD-ONLY AUTHENTICATION & LOCKOUT GOVERNANCE ----------------
  const loginWithPassword = async (input: {
    organisationId: string;
    identifier: string;
    password: string;
    isRootPortal?: boolean;
  }): Promise<LoginAttemptResult> => {
    try {
      setIsBusy(true);
      const res = await fetch('/api/auth/login-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(input),
      });
      const json = (await parseApiResponse(res)) as {
        ok?: boolean;
        success?: boolean;
        token?: string;
        user?: ErpUser;
        error?: string;
        code?: string;
        lockedUntil?: string | null;
        remainingMs?: number;
        remainingAttempts?: number;
        requiresMfa?: boolean;
        mfaChallengeToken?: string;
        mfaEnrollmentRecommended?: boolean;
      };
      if (res.ok && json.ok && json.requiresMfa && json.mfaChallengeToken) {
        return {
          ok: true,
          requiresMfa: true,
          mfaChallengeToken: json.mfaChallengeToken,
        };
      }
      if (!res.ok || !json.ok || !json.token || !json.user) {
        const msg = toSafeErrorText(json, 'Invalid credentials.');
        notify(msg, 'error');
        return {
          ok: false,
          error: msg,
          code: json.code,
          lockedUntil: json.lockedUntil ?? null,
          remainingMs: json.remainingMs,
          remainingAttempts: json.remainingAttempts,
        };
      }
      setAuthToken(json.token);
      setActiveUser(json.user);
      setSelectedOrgId(json.user.organisation_id);
      await loadWorkspaceAndRights(json.token, json.user, json.user.organisation_id);
      notify(
        json.mfaEnrollmentRecommended
          ? `Signed in as ${json.user.name}. Enroll Authenticator MFA in Profile -> Security immediately.`
          : `Signed in as ${json.user.name} (${json.user.organisation_id})`,
        json.mfaEnrollmentRecommended ? 'info' : 'success'
      );
      return { ok: true, mfaEnrollmentRecommended: Boolean(json.mfaEnrollmentRecommended) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach authentication server.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const completeExternalLogin = async (token: string, user: ErpUser, message?: string) => {
    setAuthToken(token);
    setActiveUser(user);
    setSelectedOrgId(user.organisation_id);
    await loadWorkspaceAndRights(token, user, user.organisation_id);
    notify(message || `Signed in as ${user.name}`, 'success');
  };

  const activateAccountWithToken = async (input: {
    token: string;
    newPassword: string;
  }): Promise<{ ok: boolean; message?: string; error?: string }> => {
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>('/api/auth/activate', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      notify(res.message, 'success');
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Account activation failed.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const submitForgotPasswordRequest = async (input: {
    organisationId: string;
    identifier: string;
    newPassword: string;
  }): Promise<{ ok: boolean; message?: string; ticketId?: string; status?: string; error?: string }> => {
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string; ticketId: string; status: string }>(
        '/api/auth/forgot-password-request',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      notify(res.message, 'success');
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit password reset ticket.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const askHelpingBot = async (input: {
    question: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    currentModule?: string;
    attachments?: ChatAttachmentInput[];
    personaOverride?: string;
  }): Promise<{
    ok: boolean;
    reply?: string;
    draftAction?: SahayakDraftAction;
    activePersona?: string;
    activePersonaLabel?: string;
    personaShortLabel?: string;
    personaCategory?: string;
    personaStyleGroup?: string;
    personaBadgeTone?: string;
    routingSource?: 'auto' | 'manual';
    personaReason?: string;
    error?: string;
  }> => {
    try {
      const res = await apiJson<{
        ok: true;
        reply: string;
        draftAction?: SahayakDraftAction;
        activePersona?: string;
        activePersonaLabel?: string;
        personaShortLabel?: string;
        personaCategory?: string;
        personaStyleGroup?: string;
        personaBadgeTone?: string;
        routingSource?: 'auto' | 'manual';
        personaReason?: string;
      }>('/api/assistant/ask', {
        method: 'POST',
        token: authToken ?? undefined,
        body: JSON.stringify({
          question: input.question,
          history: input.history ?? [],
          currentModule: input.currentModule ?? 'home',
          attachments: input.attachments ?? [],
          personaOverride: input.personaOverride ?? 'AUTO',
          isAuthenticated: Boolean(activeUser),
          roleTitle: activeUser?.roleTitle ?? 'Visitor',
          organisationId: activeOrganisation?.organisation_id ?? activeUser?.organisation_id ?? '',
          industry: activeOrganisation?.industry ?? '',
        }),
      });
      return {
        ok: true,
        reply: res.reply,
        draftAction: res.draftAction,
        activePersona: res.activePersona,
        activePersonaLabel: res.activePersonaLabel,
        personaShortLabel: res.personaShortLabel,
        personaCategory: res.personaCategory,
        personaStyleGroup: res.personaStyleGroup,
        personaBadgeTone: res.personaBadgeTone,
        routingSource: res.routingSource,
        personaReason: res.personaReason,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Sahayak could not reach Gemini service.',
      };
    }
  };

  const synthesizeHelpingBotVoice = async (input: {
    text: string;
    voice?: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
    language?: string;
  }): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }> => {
    try {
      const res = await apiJson<{ ok: true; audioBase64: string; mimeType: string }>('/api/assistant/tts', {
        method: 'POST',
        token: authToken ?? undefined,
        body: JSON.stringify(input),
      });
      return { ok: true, audioBase64: res.audioBase64, mimeType: res.mimeType };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Voice synthesis unavailable.',
      };
    }
  };

  const changePassword = async (newPassword: string): Promise<boolean> => {
    if (!authToken) return false;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; user: ErpUser; message: string }>('/api/auth/change-password', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ newPassword }),
      });
      setActiveUser(res.user);
      await loadWorkspaceAndRights(authToken, res.user, selectedOrgId);
      notify(res.message, 'success');
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Password update failed.', 'error');
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const loginAsGuestDemo = async (
    accessCode: string,
    industryKey: DemoIndustryKey = 'PHARMA'
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanCode = accessCode.trim().toUpperCase();
    if (!cleanCode) {
      const msg = 'Enter the Guest Demo access code approved by Super-Super Admin.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    }
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        token: string;
        user: ErpUser;
        guestRole: GuestSandboxRole;
        guestIndustry?: DemoIndustryKey;
        activeOrgId?: string;
        data?: ScopedWorkspaceData;
      }>('/api/auth/guest', {
        method: 'POST',
        body: JSON.stringify({ role: 'OFFICER', industryKey, accessCode: cleanCode }),
      });
      const orgId = res.activeOrgId || res.user.organisation_id || 'ORG-DEMO';
      setAuthToken(res.token);
      setActiveUser(res.user);
      setGuestRole(res.guestRole ?? 'OFFICER');
      setGuestIndustry(res.guestIndustry ?? industryKey);
      setSelectedOrgId(orgId);
      if (res.data) {
        setWorkspace({ ...EMPTY_WORKSPACE, ...res.data, passwordResetTickets: [] });
      }
      await loadWorkspaceAndRights(res.token, res.user, orgId);
      notify(`Entered Approved Guest Demo (${orgId}) as Officer (Maker).`, 'info');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Guest Demo access requires Super-Super Admin approval.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const switchGuestRole = async (role: GuestSandboxRole) => {
    if (!authToken || !isGuestMode) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        token: string;
        user: ErpUser;
        guestRole: GuestSandboxRole;
        guestIndustry?: DemoIndustryKey;
        activeOrgId?: string;
        data: ScopedWorkspaceData;
        message: string;
      }>('/api/auth/guest/switch-role', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ role }),
      });
      setAuthToken(res.token);
      setActiveUser(res.user);
      setGuestRole(res.guestRole);
      if (res.guestIndustry) setGuestIndustry(res.guestIndustry);
      if (res.activeOrgId) setSelectedOrgId(res.activeOrgId);
      setWorkspace({ ...EMPTY_WORKSPACE, ...res.data, passwordResetTickets: [] });
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not switch sandbox role.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const switchGuestIndustry = async (industryKey: DemoIndustryKey) => {
    if (!authToken || !isGuestMode) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        token: string;
        user: ErpUser;
        guestRole: GuestSandboxRole;
        guestIndustry: DemoIndustryKey;
        activeOrgId: string;
        data: ScopedWorkspaceData;
        message: string;
      }>('/api/auth/guest/switch-industry', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ industryKey }),
      });
      setAuthToken(res.token);
      setActiveUser(res.user);
      setGuestRole(res.guestRole);
      setGuestIndustry(res.guestIndustry);
      setSelectedOrgId(res.activeOrgId);
      setWorkspace({ ...EMPTY_WORKSPACE, ...res.data, passwordResetTickets: [] });
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not switch demo industry.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const resetGuestSandbox = async () => {
    if (!authToken || !isGuestMode) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        activeOrgId?: string;
        guestIndustry?: DemoIndustryKey;
        data: ScopedWorkspaceData;
        message: string;
      }>('/api/auth/guest/reset', {
        method: 'POST',
        token: authToken,
      });
      if (res.activeOrgId) setSelectedOrgId(res.activeOrgId);
      if (res.guestIndustry) setGuestIndustry(res.guestIndustry);
      setWorkspace({ ...EMPTY_WORKSPACE, ...res.data, passwordResetTickets: [] });
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not reset sandbox.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const signOut = () => {
    setAuthToken(null);
    setActiveUser(null);
    setSelfRights(null);
    setWorkspace(EMPTY_WORKSPACE);
    notify('Signed out safely.', 'info');
  };

  const refreshActiveUserStatus = async () => {
    if (!authToken) return;
    try {
      const res = await apiJson<{ ok: true; user: ErpUser }>('/api/erp/me', { token: authToken });
      setActiveUser(res.user);
      if (res.user.status === 'ACTIVE') {
        await loadWorkspaceAndRights(authToken, res.user, res.user.organisation_id);
        notify('Account approved! Entering ERP Workspace.', 'success');
      } else {
        notify(`Current status: ${res.user.status}`, 'info');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to refresh status.', 'error');
    }
  };

  const refreshMyRights = async () => {
    if (!authToken) return;
    try {
      const res = await apiJson<{ ok: true; selfRights: SelfRightsPayload }>('/api/erp/my-rights', {
        token: authToken,
      });
      setSelfRights(res.selfRights);
    } catch {
      // Ignore
    }
  };

  const switchOrganisation = async (orgId: string) => {
    if (!authToken || !activeUser?.isSuperDeveloper) return;
    setSelectedOrgId(orgId);
    await loadWorkspaceAndRights(authToken, activeUser, orgId);
    notify(`Switched Super-Super Developer tenant scope to ${orgId}.`, 'info');
  };

  // ---------------- ADMIN RBAC ACTIONS ----------------
  const approvePendingUser = async (
    userId: string,
    department: string,
    roleTemplate: RoleTemplate
  ): Promise<{ ok: boolean; activationToken?: string; activationExpiresAt?: string }> => {
    if (!authToken) return { ok: false };
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        message: string;
        activationToken?: string;
        activationExpiresAt?: string;
      }>(`/api/erp/users/${encodeURIComponent(userId)}/approve`, {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ orgId: activeOrgId, department, roleTemplate }),
      });
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'success');
      return {
        ok: true,
        activationToken: res.activationToken,
        activationExpiresAt: res.activationExpiresAt,
      };
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Approval failed.', 'error');
      return { ok: false };
    } finally {
      setIsBusy(false);
    }
  };

  const rejectPendingUser = async (userId: string) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/users/${encodeURIComponent(userId)}/reject`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reject failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const updateUserPrivileges = async (
    userId: string,
    department: string,
    roleTitle: string,
    privileges: UserPrivilegeMatrix,
    status: UserStatus,
    granularPrivileges?: GranularPrivilegeOverrides
  ) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/users/${encodeURIComponent(userId)}/privileges`,
        {
          method: 'PUT',
          token: authToken,
          body: JSON.stringify({
            orgId: activeOrgId,
            department,
            roleTitle,
            privileges,
            status,
            ...(granularPrivileges !== undefined ? { granularPrivileges } : {}),
          }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Privilege update failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const toggleArchiveUser = async (userId: string) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/users/${encodeURIComponent(userId)}/archive`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Archive status update failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const directCreateUser = async (input: {
    name: string;
    email?: string;
    mobile?: string;
    department: string;
    roleTemplate: RoleTemplate;
    password?: string;
  }): Promise<{ ok: boolean; activationToken?: string; activationExpiresAt?: string }> => {
    if (!authToken) return { ok: false };
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        message: string;
        activationToken?: string;
        activationExpiresAt?: string;
      }>('/api/erp/users/direct-create', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ orgId: activeOrgId, ...input }),
      });
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'success');
      return {
        ok: true,
        activationToken: res.activationToken,
        activationExpiresAt: res.activationExpiresAt,
      };
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Direct user creation failed.', 'error');
      return { ok: false };
    } finally {
      setIsBusy(false);
    }
  };

  const submitUserRegistrationRequest = async (input: {
    name: string;
    email?: string;
    mobile?: string;
    department: string;
    requestedModules: ModuleKey[];
  }): Promise<{ ok: boolean; message?: string; error?: string }> => {
    if (!authToken) return { ok: false, error: 'Sign in first.' };
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>('/api/erp/user-requests', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ orgId: activeOrgId, ...input }),
      });
      notify(res.message, 'success');
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration request failed.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const unlockUserAccount = async (userId: string) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/users/${encodeURIComponent(userId)}/unlock`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unlock failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const managerApproveResetTicket = async (ticketId: string, note?: string) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/password-reset-tickets/${encodeURIComponent(ticketId)}/manager-approve`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId, note }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Manager approval failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const adminApproveResetTicket = async (ticketId: string, note?: string) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/password-reset-tickets/${encodeURIComponent(ticketId)}/admin-approve`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId, note }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Admin reset approval failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const rejectResetTicket = async (ticketId: string, note?: string) => {
    if (!authToken) return;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/password-reset-tickets/${encodeURIComponent(ticketId)}/reject`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId, note }),
        }
      );
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      notify(res.message, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reject ticket failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const createOrganisation = async (input: {
    organisation_id: string;
    name: string;
    industry: string;
    city: string;
    gstin: string;
    enabledModules: ModuleKey[];
    adminName: string;
    adminEmail?: string;
    adminMobile?: string;
    adminPassword: string;
  }): Promise<{ ok: boolean; message?: string; error?: string }> => {
    if (!authToken) return { ok: false, error: 'Sign in as Super-Super Developer first.' };
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        message: string;
        knownOrganisations: Array<{
          organisation_id: string;
          name: string;
          industry: string;
          city: string;
          enabledModules?: ModuleKey[];
        }>;
        data: ScopedWorkspaceData;
      }>('/api/erp/organisations', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify(input),
      });
      setKnownOrganisations(res.knownOrganisations);
      setSelectedOrgId(input.organisation_id.trim().toUpperCase());
      setWorkspace({
        ...EMPTY_WORKSPACE,
        ...res.data,
        passwordResetTickets: res.data.passwordResetTickets ?? [],
      });
      notify(res.message, 'success');
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Organisation registration failed.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const bulkImportInventory = async (input: {
    columns: string[];
    rows: Array<Record<string, unknown>>;
    fileName?: string;
    excludedRows?: number;
  }): Promise<BulkImportOutcome> => {
    if (!authToken) return { ok: false, error: 'Sign in as Super-Super Developer first.' };
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: true;
        inserted: number;
        updated: number;
        skipped: number;
        rowErrors?: string[];
        message: string;
        data: ScopedWorkspaceData;
      }>('/api/erp/inventory/bulk-import', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ activeOrgId, ...input }),
      });
      setWorkspace({
        ...EMPTY_WORKSPACE,
        ...res.data,
        passwordResetTickets: res.data.passwordResetTickets ?? [],
      });
      notify(res.message, 'success');
      return {
        ok: true,
        inserted: res.inserted,
        updated: res.updated,
        skipped: res.skipped,
        rowErrors: res.rowErrors,
        message: res.message,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk inventory import failed.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  const bulkImportEmployees = async (input: {
    rows: Array<Record<string, unknown>>;
    fileName?: string;
    excludedRows?: number;
  }): Promise<BulkImportOutcome> => {
    if (!authToken) return { ok: false, error: 'Sign in first.' };
    try {
      setIsBusy(true);
      const res = await apiJson<{
        ok: boolean;
        inserted: number;
        updated: number;
        skipped: number;
        rowErrors?: string[];
        message: string;
        data: ScopedWorkspaceData;
      }>('/api/erp/employees/bulk-import', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ activeOrgId, ...input }),
      });
      setWorkspace({
        ...EMPTY_WORKSPACE,
        ...res.data,
        passwordResetTickets: res.data.passwordResetTickets ?? [],
      });
      notify(res.message, res.ok ? 'success' : 'error');
      return {
        ok: res.ok,
        inserted: res.inserted,
        updated: res.updated,
        skipped: res.skipped,
        rowErrors: res.rowErrors,
        message: res.message,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk employee import failed.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      setIsBusy(false);
    }
  };

  // ---------------- PASSWORD-VERIFIED SYSTEM PURGE CONSOLE ----------------
  const executeSystemPurge = async (params: {
    password: string;
    scope: 'RESET_ORG_DEMO' | 'PURGE_TENANT';
    targetOrgId: string;
    confirmed: boolean;
  }): Promise<boolean> => {
    if (!authToken) return false;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string; data: ScopedWorkspaceData }>(
        '/api/purge/execute',
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify(params),
        }
      );
      setWorkspace({
        ...EMPTY_WORKSPACE,
        ...res.data,
        passwordResetTickets: res.data.passwordResetTickets ?? [],
      });
      notify(res.message, 'success');
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'System Purge failed.', 'error');
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  // ---------------- ROLE MATRIX TEMPLATES, SCHEMA CUSTOMIZER & DOCUMENTS ----------------
  const saveRoleMatrix = async (input: {
    department: string;
    designation: string;
    matrix: UserPrivilegeMatrix;
    applyToExisting: boolean;
  }): Promise<boolean> => {
    if (!authToken) return false;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string; data: ScopedWorkspaceData }>(
        '/api/erp/role-matrices',
        {
          method: 'PUT',
          token: authToken,
          body: JSON.stringify({ orgId: activeOrgId, ...input }),
        }
      );
      setWorkspace({ ...EMPTY_WORKSPACE, ...res.data });
      notify(res.message, 'success');
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save role matrix.', 'error');
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const saveOrganisationSchema = async (input: {
    orgId?: string;
    presetKey?: OrganisationSchemaConfig['presetKey'];
    enabledModules?: ModuleKey[];
    schemaConfig?: OrganisationSchemaConfig;
  }): Promise<boolean> => {
    if (!authToken) return false;
    const targetOrg = input.orgId || activeOrgId;
    try {
      setIsBusy(true);
      const res = await apiJson<{ ok: true; message: string; data: ScopedWorkspaceData }>(
        `/api/erp/organisations/${encodeURIComponent(targetOrg)}/schema`,
        {
          method: 'PUT',
          token: authToken,
          body: JSON.stringify(input),
        }
      );
      setWorkspace({ ...EMPTY_WORKSPACE, ...res.data });
      void loadKnownOrganisations();
      notify(res.message, 'success');
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update schema configuration.', 'error');
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const uploadDocument = async (input: {
    module: string;
    recordRef: string;
    fileName: string;
    mimeType: string;
    base64Data: string;
    remarks: string;
    replaceDocId?: string;
    docxOnly?: boolean;
  }): Promise<boolean> => {
    if (!authToken) return false;
    try {
      const res = await apiJson<{ ok: true; message: string }>('/api/erp/documents', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ orgId: activeOrgId, ...input }),
      });
      notify(res.message, 'success');
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Document upload failed.', 'error');
      return false;
    }
  };

  const uploadSopDocxFile = async (input: {
    recordRef: string;
    fileName: string;
    mimeType: string;
    base64Data: string;
    remarks: string;
  }): Promise<DocumentAttachment | null> => {
    if (!authToken) return null;
    try {
      const res = await apiJson<{ ok: true; message: string; document: DocumentAttachment }>('/api/erp/documents', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({
          orgId: activeOrgId,
          module: 'sop_docx',
          sopDocument: true,
          ...input,
        }),
      });
      notify(res.message, 'success');
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      return res.document;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Only authorized PDF (.pdf) or Word (.docx) files are permitted.', 'error');
      return null;
    }
  };

  const downloadSopTemplate = async (kind: 'sop' | 'annexure'): Promise<void> => {
    if (!authToken) return;
    try {
      const res = await fetch(`/api/erp/sop/template/${encodeURIComponent(kind)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const j = await parseApiResponse(res);
        throw new Error(j.error || 'Template download failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        kind === 'annexure'
          ? 'Predefined_SOP_Annexure_Template.docx'
          : 'Predefined_SOP_Document_Template.docx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(`Downloaded predefined ${kind === 'annexure' ? 'Annexure' : 'SOP'} .docx template.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Template download failed.', 'error');
    }
  };

  const logHistoricalExport = async (input: {
    module: ModuleKey;
    format: 'XLSX' | 'CSV' | 'PDF';
    rowCount: number;
    dateFrom?: string;
    dateTo?: string;
    statusFilter?: string;
    deptFilter?: string;
  }): Promise<boolean> => {
    if (!authToken) return false;
    try {
      await apiJson<{ ok: true }>('/api/erp/export/audit', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ orgId: activeOrgId, ...input }),
      });
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export permission denied.', 'error');
      return false;
    }
  };

  const resolveScanCode = async (input: {
    code: string;
    deviceType: ScanDeviceType;
    preferredType?: ScanEntityType;
  }) => {
    if (!authToken) {
      return { ok: false, error: 'Please sign in before scanning.' };
    }
    try {
      const res = await fetch('/api/erp/scan/resolve', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ orgId: activeOrgId, ...input }),
      });
      const data = await parseApiResponse<{
        ok?: boolean;
        crossTenant?: boolean;
        error?: string;
        entityType?: ScanEntityType;
        entity?: unknown;
        guardrails?: Record<string, number | boolean | null | undefined>;
        extras?: Record<string, unknown>;
        scanAuditLog?: ScanAuditLogEntry;
      }>(res);
      if (data.scanAuditLog) {
        setWorkspace((prev) => ({
          ...prev,
          scanAuditLogs: [data.scanAuditLog as ScanAuditLogEntry, ...(prev.scanAuditLogs ?? [])].slice(0, 500),
        }));
      }
      return { ...data, ok: Boolean(data.ok) };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Scan lookup failed.' };
    }
  };

  const logScanAction = async (input: {
    deviceType: ScanDeviceType;
    entityType: ScanEntityType;
    entityId: string;
    scannedCode: string;
    actionTaken: string;
  }): Promise<void> => {
    if (!authToken) return;
    try {
      const data = await apiJson<{ ok: true; scanAuditLog?: ScanAuditLogEntry }>('/api/erp/scan/audit', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ orgId: activeOrgId, ...input }),
      });
      if (data.scanAuditLog) {
        setWorkspace((prev) => ({
          ...prev,
          scanAuditLogs: [data.scanAuditLog!, ...(prev.scanAuditLogs ?? [])].slice(0, 500),
        }));
      }
    } catch {
      // Non-blocking audit log retry avoided on UI
    }
  };

  const downloadDocument = async (docId: string, fileName: string): Promise<void> => {
    if (!authToken) return;
    try {
      const res = await fetch(`/api/erp/documents/${encodeURIComponent(docId)}/download`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const j = await parseApiResponse(res);
        throw new Error(j.error || 'Download failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  const deleteDocument = async (docId: string, remarks: string): Promise<boolean> => {
    if (!authToken) return false;
    try {
      const res = await apiJson<{ ok: true; message: string }>(
        `/api/erp/documents/${encodeURIComponent(docId)}/delete`,
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({ remarks }),
        }
      );
      notify(res.message, 'success');
      if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove document.', 'error');
      return false;
    }
  };

  const pendingUsersCount = useMemo(
    () =>
      workspace.orgUsers.filter(
        (u) => u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_ADMIN_APPROVAL'
      ).length,
    [workspace.orgUsers]
  );

  useEffect(() => {
    setDemoWatermarkActive(isGuestMode);
  }, [isGuestMode]);

  return (
    <ErpContext.Provider
      value={{
        activeUser,
        activeOrganisation,
        activeOrgId,
        industryProfile,
        isGuestMode,
        isSuperSuperAdmin,
        guestRole,
        guestIndustry,
        authToken,
        isBusy,
        knownOrganisations,
        selfRights,
        toast,
        clearToast,
        notify,
        can,
        canGranular,
        getModuleLabel,
        getFieldLabel,
        isFieldHidden,
        switchOrganisation,
        refreshMyRights,
        publishedRootUi,
        applyPublishedRootUi,
        refreshPublishedRootUi,
        ...workspace,
        pendingUsersCount,
        saveRoleMatrix,
        saveOrganisationSchema,
        uploadDocument,
        uploadSopDocxFile,
        downloadSopTemplate,
        logHistoricalExport,
        resolveScanCode,
        logScanAction,
        downloadDocument,
        deleteDocument,

        createSuiteRecord: async (moduleKey, payload) => {
          if (!authToken) return false;
          try {
            setIsBusy(true);
            const res = await apiJson<{ ok: true; message: string }>(
              `/api/erp/suite/${encodeURIComponent(moduleKey)}`,
              {
                method: 'POST',
                token: authToken,
                body: JSON.stringify({ ...payload, orgId: activeOrgId }),
              }
            );
            if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
            notify(res.message, 'success');
            return true;
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Could not create record.', 'error');
            return false;
          } finally {
            setIsBusy(false);
          }
        },
        updateSuiteRecord: async (moduleKey, recordId, payload) => {
          if (!authToken) return false;
          try {
            setIsBusy(true);
            const res = await apiJson<{ ok: true; message: string }>(
              `/api/erp/suite/${encodeURIComponent(moduleKey)}/${encodeURIComponent(recordId)}`,
              {
                method: 'PUT',
                token: authToken,
                body: JSON.stringify({ ...payload, orgId: activeOrgId }),
              }
            );
            if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
            notify(res.message, 'success');
            return true;
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Could not update record.', 'error');
            return false;
          } finally {
            setIsBusy(false);
          }
        },
        approveSuiteRecord: async (moduleKey, recordId) => {
          if (!authToken) return false;
          try {
            setIsBusy(true);
            const res = await apiJson<{ ok: true; message: string }>(
              `/api/erp/suite/${encodeURIComponent(moduleKey)}/${encodeURIComponent(recordId)}/approve`,
              {
                method: 'POST',
                token: authToken,
                body: JSON.stringify({ orgId: activeOrgId }),
              }
            );
            if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
            notify(res.message, 'success');
            return true;
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Approval blocked.', 'error');
            return false;
          } finally {
            setIsBusy(false);
          }
        },
        deleteSuiteRecord: async (moduleKey, recordId) => {
          if (!authToken) return false;
          try {
            setIsBusy(true);
            const res = await apiJson<{ ok: true; message: string }>(
              `/api/erp/suite/${encodeURIComponent(moduleKey)}/${encodeURIComponent(recordId)}/delete`,
              {
                method: 'POST',
                token: authToken,
                body: JSON.stringify({ orgId: activeOrgId }),
              }
            );
            if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
            notify(res.message, 'info');
            return true;
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Delete blocked.', 'error');
            return false;
          } finally {
            setIsBusy(false);
          }
        },
        runSuiteAction: async (moduleKey, recordId) => {
          if (!authToken) return false;
          try {
            setIsBusy(true);
            const res = await apiJson<{ ok: true; message: string }>(
              `/api/erp/suite/${encodeURIComponent(moduleKey)}/${encodeURIComponent(recordId)}/action`,
              {
                method: 'POST',
                token: authToken,
                body: JSON.stringify({ orgId: activeOrgId }),
              }
            );
            if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
            notify(res.message, 'success');
            return true;
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Action failed.', 'error');
            return false;
          } finally {
            setIsBusy(false);
          }
        },

        loginWithPassword,
        completeExternalLogin,
        submitForgotPasswordRequest,
        activateAccountWithToken,
        askHelpingBot,
        synthesizeHelpingBotVoice,
        changePassword,
        loginAsGuestDemo,
        switchGuestRole,
        switchGuestIndustry,
        resetGuestSandbox,
        signOut,
        refreshActiveUserStatus,
        directCreateUser,
        submitUserRegistrationRequest,
        approvePendingUser,
        rejectPendingUser,
        unlockUserAccount,
        updateUserPrivileges,
        toggleArchiveUser,
        managerApproveResetTicket,
        adminApproveResetTicket,
        rejectResetTicket,
        createOrganisation,
        bulkImportInventory,
        bulkImportEmployees,
        executeSystemPurge,

        createVendor: (input) => void runMutation('createVendor', input),
        createPr: (input) => void runMutation('createPr', input),
        reviewPr: (prId) => void runMutation('reviewPr', { prId }),
        approvePr: (prId) => void runMutation('approvePr', { prId }),
        createRfqFromPr: (prId, vendorId, quotedPrice, deliveryDays) =>
          void runMutation('createRfqFromPr', { prId, vendorId, quotedPrice, deliveryDays }),
        createPo: async (input) => await runMutation<PurchaseOrder>('createPo', input),
        reviewPo: (poId) => void runMutation('reviewPo', { poId }),
        approvePo: (poId) => void runMutation('approvePo', { poId }),

        postGrn: async (input) => await runMutation<GoodsReceiptNote>('postGrn', input),
        transferStockStore: async (input) => await runMutation<StoreTransferRecord>('transferStockStore', input),
        dispenseMaterial: async (batchId, qtyIssued, productionOrderNo, balanceCapture) =>
          await runMutation<MaterialDispensing>('dispenseMaterial', {
            batchId,
            qtyIssued,
            productionOrderNo,
            ...(balanceCapture ?? {}),
          }),
        postBomDispensing: async (input) =>
          await runMutation<{
            dispensings: MaterialDispensing[];
            stockLedger: StockLedgerEntry[];
            autoPrs: PurchaseRequisition[];
          }>('postBomDispensing', input),
        saveWeighingBalanceConfig: async (input) =>
          await runMutation<WeighingBalanceConfig>('saveWeighingBalanceConfig', input),
        deleteWeighingBalanceConfig: async (id) => {
          const res = await runMutation('deleteWeighingBalanceConfig', { id });
          return res !== null;
        },
        saveLabelTemplate: async (input) =>
          await runMutation<LabelTemplateConfig>('saveLabelTemplate', input),
        resetLabelTemplate: async (sizeKey, category) => {
          const res = await runMutation('resetLabelTemplate', { sizeKey, category });
          return res !== null;
        },
        addStockBatch: (input) => void runMutation('addStockBatch', input),
        recordStockCount: (batchId, countedQty) =>
          void runMutation('recordStockCount', { batchId, countedQty }),

        createBom: (input) => void runMutation('createBom', input),
        updateBom: async (input) => await runMutation<BomFormula>('updateBom', input),
        executeBmrStep: async (input) => await runMutation<BmrRecord>('executeBmrStep', input),
        runMrpCheck: async (bomId, targetBatches) => {
          const res = await runMutation<{ shortages: number; createdPrs: string[] }>('runMrpCheck', {
            bomId,
            targetBatches,
          });
          return res ?? { shortages: 0, createdPrs: [] };
        },
        createProductionOrder: async (input) => {
          const res = await runMutation('createProductionOrder', input);
          return res !== null;
        },
        completeProductionOrder: (prodOrderId, actualYield, packSize) =>
          void runMutation('completeProductionOrder', { prodOrderId, actualYield, packSize }),

        createCampaign: (input) => void runMutation('createCampaign', input),
        createCustomer: (input) => void runMutation('createCustomer', input),
        createQuotation: (input) => void runMutation('createQuotation', input),
        createSalesOrder: (input) => void runMutation('createSalesOrder', input),
        dispatchSalesOrder: (soId, vehicleNumber) =>
          void runMutation('dispatchSalesOrder', { soId, vehicleNumber }),
        createTransportShipment: (input) => void runMutation('createTransportShipment', input),
        advanceShipmentStatus: (shipmentId) => void runMutation('advanceShipmentStatus', { shipmentId }),
        createServiceTicket: (input) => void runMutation('createServiceTicket', input),
        resolveServiceTicket: (ticketId) => void runMutation('resolveServiceTicket', { ticketId }),

        createGlEntry: (input) => void runMutation('createGlEntry', input),
        createCostCenter: (input) => void runMutation('createCostCenter', input),
        createProfitCenter: (input) => void runMutation('createProfitCenter', input),
        createInternalOrder: (input) => void runMutation('createInternalOrder', input),
        createFixedAsset: (input) => void runMutation('createFixedAsset', input),
        runDepreciation: () => void runMutation('runDepreciation', {}),
        createTaxEntry: (input) => void runMutation('createTaxEntry', input),
        generateEwayEinvoice: (taxId) => void runMutation('generateEwayEinvoice', { taxId }),
        createBankAccount: (input) => void runMutation('createBankAccount', input),
        reconcileBankAccount: (bankId) => void runMutation('reconcileBankAccount', { bankId }),
        executeTreasuryTransfer: (input) => void runMutation('executeTreasuryTransfer', input),
        markApPaid: (apId) => void runMutation('markApPaid', { apId }),
        verifyMiroInvoice: async (input) => await runMutation<ApInvoice>('verifyMiroInvoice', input),
        recordVendorPayment: async (input) => await runMutation<VendorPaymentRecord>('recordVendorPayment', input),
        upsertObycRule: async (input) => await runMutation<ObycAccountRule>('upsertObycRule', input),
        upsertWmStorageType: async (input) => await runMutation<WarehouseStorageType>('upsertWmStorageType', input),
        upsertWmBin: async (input) => await runMutation<WarehouseBin>('upsertWmBin', input),
        setWmBinBlock: async (input) => await runMutation<WarehouseBin>('setWmBinBlock', input),
        createStorageUnit: async (input) => await runMutation<StorageUnit>('createStorageUnit', input),
        splitOrReturnPartialDrum: async (input) => await runMutation('splitOrReturnPartialDrum', input),
        createWarehouseTask: async (input) => await runMutation<WarehouseTask>('createWarehouseTask', input),
        confirmWarehouseTask: async (taskId) => await runMutation<WarehouseTask>('confirmWarehouseTask', { taskId }),
        triggerWmReplenishmentTasks: async () => await runMutation<WarehouseTask[]>('triggerWmReplenishmentTasks', {}),
        recordBoothLineClearance: async (input) => await runMutation<BoothLineClearance>('recordBoothLineClearance', input),
        logTempRhReading: async (input) => await runMutation<TempRhReading>('logTempRhReading', input),
        initiateBatchRecall: async (input) => await runMutation<BatchRecallRecord>('initiateBatchRecall', input),
        signGmpRecord: async (input) => {
          if (!authToken) {
            notify('Sign in required to create an electronic signature.', 'error');
            return null;
          }
          try {
            setIsBusy(true);
            const res = await apiJson<{ ok: true; message: string; signature: ElectronicSignatureRecord }>(
              '/api/wm/esign',
              {
                method: 'POST',
                token: authToken,
                body: JSON.stringify({ ...input, orgId: activeOrgId }),
              }
            );
            if (activeUser) await loadWorkspaceAndRights(authToken, activeUser, activeOrgId);
            notify(res.message, 'success');
            return res.signature;
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Electronic signature failed.', 'error');
            return null;
          } finally {
            setIsBusy(false);
          }
        },
        upsertPpWorkCenter: async (input) => await runMutation<PpWorkCenter>('upsertPpWorkCenter', input),
        upsertPpMasterRecipe: async (input) => await runMutation<PpMasterRecipe>('upsertPpMasterRecipe', input),
        approvePpMasterRecipe: async (recipeId) => await runMutation<PpMasterRecipe>('approvePpMasterRecipe', { recipeId }),
        upsertPpProductionVersion: async (input) => await runMutation<PpProductionVersion>('upsertPpProductionVersion', input),
        runPpMrpEngine: async (input) => await runMutation('runPpMrpEngine', input),
        convertPlannedOrderToProcessOrder: async (input) => await runMutation('convertPlannedOrderToProcessOrder', input),
        advanceProcessOrderStatus: async (input) => await runMutation<ProductionOrder>('advanceProcessOrderStatus', input),
        createPpMrn: async (input) => await runMutation<PpMrnRecord>('createPpMrn', input),
        issuePpMrn: async (input) => await runMutation<PpMrnRecord>('issuePpMrn', input),
        confirmPpPhase: async (input) => await runMutation<PpPhaseConfirmation>('confirmPpPhase', input),
        recordPpIpqcCheck: async (input) => await runMutation<PpIpqcCheckRecord>('recordPpIpqcCheck', input),
        postFgGoodsReceiptAndHandover: async (input) => await runMutation<PpFgHandoverRecord>('postFgGoodsReceiptAndHandover', input),
        calculateAndSettlePpOrderCost: async (productionOrderNo) => await runMutation<PpOrderCostingRecord>('calculateAndSettlePpOrderCost', { productionOrderNo }),
        recordPpDeviation: async (input) => await runMutation<PpDeviationRecord>('recordPpDeviation', input),
        closePpDeviation: async (input) => await runMutation<PpDeviationRecord>('closePpDeviation', input),
        updateCustomerStatusOrCredit: async (input) => await runMutation<Customer>('updateCustomerStatusOrCredit', input),
        upsertSdPricingCondition: async (input) => await runMutation<SdPricingCondition>('upsertSdPricingCondition', input),
        createSdInquiry: async (input) => await runMutation<SdInquiryRecord>('createSdInquiry', input),
        convertInquiryToQuotation: async (input) => await runMutation<Quotation>('convertInquiryToQuotation', input),
        createSdSalesContract: async (input) => await runMutation<SdContractRecord>('createSdSalesContract', input),
        approveSdCreditRelease: async (input) => await runMutation<SdCreditReleaseRecord>('approveSdCreditRelease', input),
        createSdDelivery: async (input) => await runMutation<SdDeliveryRecord>('createSdDelivery', input),
        completeSdPickingAndPacking: async (input) => await runMutation<SdDeliveryRecord>('completeSdPickingAndPacking', input),
        postSdPgiAndBilling: async (input) => await runMutation('postSdPgiAndBilling', input),
        reverseSdPgi: async (deliveryId) => await runMutation<SdDeliveryRecord>('reverseSdPgi', { deliveryId }),
        updateSdShipmentPod: async (input) => await runMutation<SdDeliveryRecord>('updateSdShipmentPod', input),
        recordSdCustomerPayment: async (input) => await runMutation<SdCustomerPaymentRecord>('recordSdCustomerPayment', input),
        createSdReturnOrder: async (input) => await runMutation<SdReturnOrderRecord>('createSdReturnOrder', input),
        processSdReturnDisposition: async (input) => await runMutation<SdReturnOrderRecord>('processSdReturnDisposition', input),
        createSdExportDoc: async (input) => await runMutation<SdExportDocRecord>('createSdExportDoc', input),
        markArCollected: (arId) => void runMutation('markArCollected', { arId }),

        recordQcResults: (lotId, parameters, analystName, meta) =>
          void runMutation('recordQcResults', { lotId, parameters, analystName, ...(meta ?? {}) }),
        loginLimsSample: async (input) => await runMutation<QcInspectionLot>('loginLimsSample', input),
        decideQcLot: (lotId, decision) => void runMutation('decideQcLot', { lotId, decision }),
        createSop: async (input) => await runMutation<SopDocument>('createSop', input),
        updateSopDraftContent: async (input) => await runMutation<SopDocument>('updateSopDraftContent', input),
        reviseSop: async (input) => await runMutation<SopDocument>('reviseSop', input),
        transitionSopLifecycle: async (input) => await runMutation<SopDocument>('transitionSopLifecycle', input),
        attachSopDocx: async (input) => await runMutation<SopDocument>('attachSopDocx', input),
        advanceSopApproval: async (input) => await runMutation<SopDocument>('advanceSopApproval', input),
        toggleSopTraineeDownload: async (sopId, allowTraineeDownload) =>
          Boolean(await runMutation('toggleSopTraineeDownload', { sopId, allowTraineeDownload })),
        createELogTemplate: async (input) => await runMutation<ELogTemplate>('createELogTemplate', input),
        updateELogTemplate: async (input) => await runMutation<ELogTemplate>('updateELogTemplate', input),
        approveELogTemplate: async (templateId, remarks) =>
          await runMutation<ELogTemplate>('approveELogTemplate', { templateId, remarks }),
        rejectELogTemplate: async (templateId, remarks) =>
          await runMutation<ELogTemplate>('rejectELogTemplate', { templateId, remarks }),
        createELogEntry: async (input) => await runMutation<ELogEntry>('createELogEntry', input),
        checkELogEntry: async (entryId, remarks) =>
          await runMutation<ELogEntry>('checkELogEntry', { entryId, remarks }),
        approveELogEntry: async (entryId, remarks) =>
          await runMutation<ELogEntry>('approveELogEntry', { entryId, remarks }),
        rejectELogEntry: async (entryId, remarks) =>
          await runMutation<ELogEntry>('rejectELogEntry', { entryId, remarks }),
        createDeviation: (input) => void runMutation('createDeviation', input),
        createCapa: (input) => void runMutation('createCapa', input),
        closeCapa: (capaId) => void runMutation('closeCapa', { capaId }),
        createChangeControl: (input) => void runMutation('createChangeControl', input),
        approveChangeControl: (ccfId) => void runMutation('approveChangeControl', { ccfId }),
        advanceChangeControl: async (input) => await runMutation<ChangeControlRecord>('advanceChangeControl', input),
        createMarketComplaint: async (input) => await runMutation<MarketComplaintRecord>('createMarketComplaint', input),
        updateQmsRecord: (input) => void runMutation('updateQmsRecord', input),

        createEquipment: (input) => void runMutation('createEquipment', input),
        updateEquipmentQualification: (eqpId, patch) =>
          void runMutation('updateEquipmentQualification', { eqpId, patch }),
        updateEquipmentQualificationStage: async (input) =>
          await runMutation<EquipmentAsset>('updateEquipmentQualificationStage', input),
        createPmSchedule: async (input) => await runMutation<PmMaintenanceSchedule>('createPmSchedule', input),
        completePmSchedule: async (input) => await runMutation<PmMaintenanceSchedule>('completePmSchedule', input),
        createCalibrationRecord: async (input) =>
          await runMutation<CalibrationRecord>('createCalibrationRecord', input),
        checkCalibrationRecord: async (calibrationId, reason) =>
          await runMutation<CalibrationRecord>('checkCalibrationRecord', { calibrationId, reason }),
        qaVerifyCalibration: async (calibrationId, reason) =>
          await runMutation<CalibrationRecord>('qaVerifyCalibration', { calibrationId, reason }),
        logUtility: (input) => void runMutation('logUtility', input),
        createBreakdownTicket: (equipmentId, issueSummary, priority) =>
          void runMutation('createBreakdownTicket', { equipmentId, issueSummary, priority }),
        resolveBreakdownTicket: (ticketId, resolutionNote) =>
          void runMutation('resolveBreakdownTicket', { ticketId, resolutionNote }),
        superAdminOverrideUpdate: async (input) => {
          const res = await runMutation('superAdminOverrideUpdate', input);
          return res !== null;
        },
        superAdminOverrideDelete: async (input) => {
          const res = await runMutation('superAdminOverrideDelete', input);
          return res !== null;
        },

        createPlmFormula: (input) => void runMutation('createPlmFormula', input),
        addPlmTrial: (input) => void runMutation('addPlmTrial', input),
        addStabilityStudy: (input) => void runMutation('addStabilityStudy', input),
        promotePlmToBom: (plmId) => void runMutation('promotePlmToBom', { plmId }),
        createCapexProject: (input) => void runMutation('createCapexProject', input),
        createWbsTask: (input) => void runMutation('createWbsTask', input),
        recordCapexSpend: (wbsId, spendAmount, narration) =>
          void runMutation('recordCapexSpend', { wbsId, spendAmount, narration }),

        createVisitorPass: (input) => void runMutation('createVisitorPass', input),
        checkoutVisitor: (passId, hostSignOffBy) =>
          void runMutation('checkoutVisitor', { passId, hostSignOffBy }),
        createVehicleLog: (input) => void runMutation('createVehicleLog', input),
        updateVehicleWeighbridge: async (input) =>
          await runMutation<VehicleLog>('updateVehicleWeighbridge', input),
        exitVehicle: (logId, tareWeightKg) => void runMutation('exitVehicle', { logId, tareWeightKg }),
        verifyMaterialGatePass: (gatePassId) =>
          void runMutation('verifyMaterialGatePass', { gatePassId }),
        createMaterialGatePass: (input) => void runMutation('createMaterialGatePass', input),
        returnMaterialGatePass: (gatePassId) =>
          void runMutation('returnMaterialGatePass', { gatePassId }),

        createEmployee: (input) => void runMutation('createEmployee', input),
        updateEmployeeProfile: async (input) =>
          await runMutation<Employee>('updateEmployeeProfile', input),
        createEmployeeLedgerEntry: async (input) =>
          await runMutation<EmployeeLedgerEntry>('createEmployeeLedgerEntry', input),
        advanceOnboarding: (empId) => void runMutation('advanceOnboarding', { empId }),
        toggleOnboardingChecklistItem: (empId, itemId) =>
          void runMutation('toggleOnboardingChecklistItem', { empId, itemId }),
        submitAppraisal: (empId, rating, note) =>
          void runMutation('submitAppraisal', { empId, rating, note }),
        biometricCheckIn: (empId, overtimeHours, details) =>
          void runMutation('biometricCheckIn', { empId, overtimeHours, ...(details ?? {}) }),
        createLeaveRequest: (input) => void runMutation('createLeaveRequest', input),
        decideLeaveRequest: (leaveId, status) =>
          void runMutation('decideLeaveRequest', { leaveId, status }),
        createJobRequisition: (input) => void runMutation('createJobRequisition', input),
        createLmsCourse: (input) => void runMutation('createLmsCourse', input),
        incrementLmsCompletion: (courseId) => void runMutation('incrementLmsCompletion', { courseId }),
        runMonthlyPayroll: async (month) => {
          return await runMutation<PayrollRunRecord>('runMonthlyPayroll', { month });
        },
        initiateEmployeeExit: (input) => void runMutation('initiateEmployeeExit', input),
        clearDepartmentNoDues: (input) => void runMutation('clearDepartmentNoDues', input),
        generateFnfSettlement: (input) => void runMutation('generateFnfSettlement', input),
        createTrainingRecord: async (input) => await runMutation<EmployeeTrainingRecord>('createTrainingRecord', input),
        bulkAssignTraining: async (input) =>
          await runMutation<{ assignedCount: number; rejected: Array<{ employeeId: string; reason: string }> }>('bulkAssignTraining', input),
        completeTrainingRecord: async (input) => (await runMutation('completeTrainingRecord', input)) !== null,
        saveSopAssessmentConfig: async (input) =>
          await runMutation<SopDocument>('saveSopAssessmentConfig', input),
        saveSopQuestion: async (input) =>
          await runMutation<SopQuestionItem>('saveSopQuestion', input),
        importSopQuestions: async (input) =>
          await runMutation<{ count: number }>('importSopQuestions', input),
        deleteSopQuestion: async (id) => {
          const res = await runMutation('deleteSopQuestion', { id });
          return res !== null;
        },
        submitControlledAssessment: async (input) =>
          await runMutation<{ summary: TrainingAssessmentSummary; auditRecord: TrainingAssessmentAuditLog }>(
            'submitControlledAssessment',
            input
          ),
        unlockTrainingRetraining: async (trainingId) => {
          const res = await runMutation('unlockTrainingRetraining', { trainingId });
          return res !== null;
        },
        fetchControlledReaderContent: async (docId) => {
          if (!authToken) return { ok: false, error: 'Authentication required.' };
          try {
            const resp = await fetch(`/api/erp/documents/${encodeURIComponent(docId)}/reader-content`, {
              credentials: 'include',
              headers: { Authorization: `Bearer ${authToken}` },
            });
            const json = await parseApiResponse<{
              kind?: 'PDF' | 'DOCX_HTML' | 'DOCX_TEXT' | 'TEXT' | 'UNSUPPORTED';
              fileName?: string;
              mimeType?: string;
              version?: string;
              sha256Checksum?: string;
              uploadedAt?: string;
              htmlContent?: string;
              revisionMeta?: {
                sopNumber: string;
                sopVersion: string;
                sopStatus: string;
                effectiveDate: string;
                controlledCopyNo: string;
                isEffectiveRevision: boolean;
                isSuperseded: boolean;
                isWithdrawn: boolean;
              } | null;
              pages?: string[];
            }>(resp);
            if (!resp.ok || !json.ok) {
              return { ok: false, error: json.error || 'Could not load controlled document.' };
            }
            return { ...json, ok: true };
          } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : 'Network error loading document.' };
          }
        },
        fetchControlledPdfBlobUrl: async (docId) => {
          if (!authToken) return null;
          try {
            const resp = await fetch(`/api/erp/documents/${encodeURIComponent(docId)}/inline`, {
              credentials: 'include',
              headers: { Authorization: `Bearer ${authToken}` },
            });
            if (!resp.ok) return null;
            const bytes = await resp.arrayBuffer();
            return createPdfBlobUrlFromBytes(bytes);
          } catch {
            return null;
          }
        },
        createHrLetter: async (input) => await runMutation<HrLetterRecord>('createHrLetter', input),
        advanceHrLetterStatus: async (letterId, nextStatus) =>
          await runMutation<HrLetterRecord>('advanceHrLetterStatus', { letterId, nextStatus }),
        createIndustryOpsRecord: (input) => void runMutation('createIndustryOpsRecord', input),
        updateIndustryOpsStatus: (recordId, status, secondaryValue) =>
          void runMutation('updateIndustryOpsStatus', { recordId, status, secondaryValue }),
        deleteRecord: (module, collection, recordId) =>
          void runMutation('deleteRecord', { module, collection, recordId }),
      }}
    >
      {children}
    </ErpContext.Provider>
  );
};

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
