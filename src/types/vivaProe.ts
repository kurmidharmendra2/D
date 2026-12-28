// Complete TypeScript schema for VIVA-ProE | Drug Testing, Toxicology & TDM Laboratory Module

export type VivaSubmoduleKey =
  | 'dashboard'
  | 'registration'
  | 'accessioning'
  | 'test_requests'
  | 'assays'
  | 'doa_tox'
  | 'tdm'
  | 'isd'
  | 'svt'
  | 'reagents'
  | 'calibration'
  | 'qc'
  | 'analyzers'
  | 'queue'
  | 'results'
  | 'review_approval'
  | 'reports'
  | 'maintenance'
  | 'audit'
  | 'config';

export type VivaAssayCategory =
  | 'DOA_TOXICOLOGY'
  | 'TDM'
  | 'ISD'
  | 'SERUM_TOXICOLOGY'
  | 'SPECIMEN_VALIDITY';

export type VivaTestingPurpose = 'SCREENING' | 'CONFIRMATORY' | 'QUANTITATIVE' | 'VALIDITY';
export type VivaAssayAvailability = 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'RETIRED';
export type VivaValidationStatus = 'NOT_VALIDATED' | 'IN_VALIDATION' | 'VALIDATED' | 'EXPIRED';

export interface VivaAssayRevisionEntry {
  revision: number;
  changedBy: string;
  changedAt: string;
  reason: string;
  validationStatus: VivaValidationStatus;
  cutoffValue: number | null;
}

export interface VivaAssayMaster {
  id: string;
  organisation_id: string;
  assayCode: string;
  assayName: string;
  category: VivaAssayCategory;
  testingPurpose: VivaTestingPurpose;
  availabilityStatus: VivaAssayAvailability;
  manufacturer: string;
  approvedReagentCode: string;
  compatibleModels: string[];
  specimenType: string;
  methodology: string;
  units: string;
  cutoffValue: number | null;
  cutoffOperator: '>=' | '>' | '<=' | '<' | '';
  referenceLow: number | null;
  referenceHigh: number | null;
  decisionLimitNote: string;
  calibrationIntervalHrs: number | null;
  qcRequired: boolean;
  qcLevelsRequired: number | null;
  qcMean: number | null;
  qcSd: number | null;
  westgardRules: string[];
  validationStatus: VivaValidationStatus;
  effectiveDate: string;
  revision: number;
  revisionHistory: VivaAssayRevisionEntry[];
  edmsSopRef: string;
  isReferenceTemplate: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type VivaPriority = 'ROUTINE' | 'STAT';
export type VivaAccessionStatus =
  | 'REGISTERED'
  | 'RECEIVED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'RECOLLECTION_REQUESTED'
  | 'TRANSFERRED';
export type VivaDisposalStatus = 'RETAINED' | 'DISPOSAL_REQUESTED' | 'DISPOSED';

export interface VivaSampleRegistration {
  id: string;
  organisation_id: string;
  sampleId: string;
  barcode: string;
  subjectId: string;
  subjectName: string;
  isPseudonymous: boolean;
  dateOfBirth: string;
  gender: string;
  orderingOrganisation: string;
  requestingDepartment: string;
  requestingPhysician: string;
  laboratory: string;
  collectionAt: string;
  receivedAt: string;
  specimenType: string;
  collectionLocation: string;
  containerType: string;
  priority: VivaPriority;
  sampleCondition: string;
  chainOfCustodyStatus: string;
  consentReference: string;
  specialInstructions: string;
  accessionStatus: VivaAccessionStatus;
  rejectionReason: string;
  storageLocation: string;
  retentionUntil: string;
  disposalStatus: VivaDisposalStatus;
  disposalApprovedBy: string;
  disposalApprovedAt: string;
  parentSampleId: string;
  linkedLimsLotRef: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VivaSpecimenTrackingEvent {
  id: string;
  organisation_id: string;
  samplePk: string;
  sampleId: string;
  eventType:
    | 'REGISTERED'
    | 'RECEIVED'
    | 'ACCEPTED'
    | 'REJECTED'
    | 'RECOLLECTION_REQUESTED'
    | 'TRANSFERRED'
    | 'ALIQUOT_CREATED'
    | 'STORAGE_UPDATED'
    | 'DISPOSAL_REQUESTED'
    | 'DISPOSAL_APPROVED';
  fromLocation: string;
  toLocation: string;
  aliquotCode: string;
  conditionNote: string;
  custodyActorId: string;
  custodyActorName: string;
  signatureRef: string;
  eventAt: string;
}

export interface VivaTestRequest {
  id: string;
  organisation_id: string;
  requestNumber: string;
  samplePk: string;
  sampleId: string;
  assayPk: string;
  assayCode: string;
  assayName: string;
  category: VivaAssayCategory;
  priority: VivaPriority;
  status: 'PENDING' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED';
  requestedBy: string;
  requestedAt: string;
  notes: string;
}

export type VivaReagentQaStatus = 'QUARANTINED' | 'RELEASED' | 'REJECTED' | 'EXPIRED';
export type VivaReagentOnboardStatus = 'IN_STORAGE' | 'ONBOARD' | 'DEPLETED' | 'DISCARDED';

export interface VivaReagentLot {
  id: string;
  organisation_id: string;
  reagentCode: string;
  manufacturer: string;
  productName: string;
  lotNumber: string;
  batchNumber: string;
  expiryDate: string;
  receivedQty: number;
  availableQty: number;
  unit: string;
  storageCondition: string;
  tempRequirement: string;
  onboardStatus: VivaReagentOnboardStatus;
  openedDate: string;
  inUseStabilityDays: number | null;
  minStock: number;
  reorderLevel: number;
  supplier: string;
  poReference: string;
  grnReference: string;
  coaReference: string;
  qaReleaseStatus: VivaReagentQaStatus;
  releasedBy: string;
  releasedAt: string;
  exceptionNote: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VivaReagentConsumption {
  id: string;
  organisation_id: string;
  reagentLotPk: string;
  reagentCode: string;
  lotNumber: string;
  movementType: 'RECEIPT' | 'ISSUE' | 'CONSUME' | 'RECONCILIATION' | 'DISCARD';
  quantity: number;
  unit: string;
  sampleId: string;
  assayCode: string;
  analyzerId: string;
  exceptionApprovedBy: string;
  reason: string;
  recordedBy: string;
  recordedAt: string;
}

export type VivaCalibrationStatus = 'REQUESTED' | 'EXECUTED' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface VivaCalibration {
  id: string;
  organisation_id: string;
  calibrationNumber: string;
  assayPk: string;
  assayCode: string;
  analyzerPk: string;
  equipmentId: string;
  calibratorLot: string;
  calibratorExpiry: string;
  reagentLotPk: string;
  status: VivaCalibrationStatus;
  instrumentSourceRef: string;
  resultSummary: string;
  executedBy: string;
  executedAt: string;
  validUntil: string;
  approvedByUserId: string;
  approvedByName: string;
  approvedAt: string;
  signatureRef: string;
  rejectionReason: string;
  createdAt: string;
  updatedAt: string;
}

export type VivaQcEvalStatus = 'PENDING_CONFIG' | 'IN_CONTROL' | 'WARNING' | 'OUT_OF_CONTROL';
export type VivaQcApprovalStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export interface VivaQcRun {
  id: string;
  organisation_id: string;
  qcRunNumber: string;
  qcMaterialName: string;
  qcLotNumber: string;
  qcLevel: string;
  assayPk: string;
  assayCode: string;
  analyzerPk: string;
  equipmentId: string;
  reagentLotPk: string;
  measuredValue: number;
  units: string;
  configuredMean: number | null;
  configuredSd: number | null;
  zScore: number | null;
  westgardFlags: string[];
  evaluationStatus: VivaQcEvalStatus;
  approvalStatus: VivaQcApprovalStatus;
  investigationNote: string;
  linkedDeviationRef: string;
  linkedCapaRef: string;
  recordedByUserId: string;
  recordedByName: string;
  recordedAt: string;
  approvedByUserId: string;
  approvedByName: string;
  approvedAt: string;
  signatureRef: string;
}

export type VivaAnalyzerWorkflowStage =
  | 'START_OF_DAY'
  | 'REAGENT_LOADING'
  | 'CALIBRATION_LOADING'
  | 'QC_LOADING'
  | 'PATIENT_LOADING'
  | 'SAMPLE_UNLOADING'
  | 'END_OF_DAY'
  | 'EVENT'
  | 'TROUBLESHOOTING';

export interface VivaAnalyzerWorkflowLog {
  id: string;
  stage: VivaAnalyzerWorkflowStage;
  note: string;
  status: 'OK' | 'WARNING' | 'ACTION_REQUIRED';
  actorName: string;
  timestamp: string;
}

export interface VivaChannelMapping {
  channel: string;
  assayCode: string;
  notes: string;
}

export interface VivaAnalyzer {
  id: string;
  organisation_id: string;
  equipmentId: string;
  equipmentName: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  assetNumber: string;
  location: string;
  laboratory: string;
  department: string;
  installationDate: string;
  qualificationStatus: 'NOT_QUALIFIED' | 'IQ_OQ_PENDING' | 'QUALIFIED' | 'OUT_OF_SERVICE';
  softwareVersion: string;
  connectivityStatus: 'DISCONNECTED' | 'MANUAL_MODE' | 'PENDING_VENDOR_CONFIRMATION' | 'FILE_IMPORT_ONLY' | 'VERIFIED_INTERFACE';
  lastMaintenanceDate: string;
  nextMaintenanceDate: string;
  calibrationStatus: 'VALID' | 'DUE' | 'EXPIRED';
  serviceProvider: string;
  samplePositions: number | null;
  auxiliaryPositions: number | null;
  openChannels: number | null;
  channelMapping: VivaChannelMapping[];
  workflowLogs: VivaAnalyzerWorkflowLog[];
  linkedSapPmId: string;
  status: 'OFFLINE' | 'MANUAL_READY' | 'MAINTENANCE' | 'DOWN';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VivaProcessingQueueItem {
  id: string;
  organisation_id: string;
  queueNumber: string;
  testRequestPk: string;
  samplePk: string;
  sampleId: string;
  assayPk: string;
  assayCode: string;
  analyzerPk: string;
  equipmentId: string;
  reagentLotPk: string;
  calibrationPk: string;
  qcRunPk: string;
  priority: VivaPriority;
  positionSlot: string;
  dilutionFactor: number | null;
  attemptNumber: number;
  reagentCheckStatus: 'PASS' | 'BLOCKED' | 'PENDING';
  calibrationCheckStatus: 'PASS' | 'BLOCKED' | 'PENDING';
  qcCheckStatus: 'PASS' | 'BLOCKED' | 'PENDING';
  status: 'QUEUED' | 'HOLD' | 'PROCESSING' | 'COMPLETED' | 'ERROR' | 'REPROCESSING' | 'CANCELLED';
  holdReason: string;
  instrumentError: string;
  startedAt: string;
  completedAt: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type VivaMessageProtocol = 'HL7_V2' | 'ASTM_E1394' | 'CSV_IMPORT' | 'JSON_IMPORT';

export interface VivaParsedInstrumentResult {
  instrumentSampleId: string;
  assayCode: string;
  resultValue: string;
  units: string;
  flags: string[];
  instrumentStatus: string;
}

export interface VivaInstrumentMessage {
  id: string;
  organisation_id: string;
  messageId: string;
  messageHash: string;
  protocol: VivaMessageProtocol;
  analyzerPk: string;
  sourceInstrumentId: string;
  instrumentSampleId: string;
  rawPayload: string;
  parsedRecords: VivaParsedInstrumentResult[];
  status: 'RECEIVED' | 'VALIDATED' | 'IMPORTED' | 'REJECTED' | 'DUPLICATE' | 'FAILED_RETRY';
  validationErrors: string[];
  ackCode: 'AA' | 'AE' | 'AR' | '';
  retryCount: number;
  importedAt: string;
  processedAt: string;
}

export type VivaResultStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FLAGGED'
  | 'UNDER_REVIEW'
  | 'REJECTED'
  | 'APPROVED'
  | 'RELEASED'
  | 'CORRECTED'
  | 'CANCELLED';

export interface VivaResultVersionSnapshot {
  revision: number;
  resultValue: string;
  units: string;
  interpretation: string;
  status: VivaResultStatus;
  correctionReason: string;
  recordedBy: string;
  recordedAt: string;
}

export interface VivaTestResult {
  id: string;
  organisation_id: string;
  resultNumber: string;
  samplePk: string;
  sampleId: string;
  subjectId: string;
  testRequestPk: string;
  assayPk: string;
  assayCode: string;
  assayName: string;
  category: VivaAssayCategory;
  testingPurpose: VivaTestingPurpose;
  resultValue: string;
  numericValue: number | null;
  units: string;
  cutoffApplied: number | null;
  interpretation: string;
  flags: string[];
  analyzerPk: string;
  equipmentId: string;
  reagentLotPk: string;
  reagentLotNumber: string;
  calibrationPk: string;
  qcRunPk: string;
  sourceMessagePk: string;
  entryMode: 'MANUAL_CONTROLLED' | 'INSTRUMENT_IMPORT' | 'FILE_IMPORT';
  dilutionFactor: number | null;
  revision: number;
  previousVersions: VivaResultVersionSnapshot[];
  status: VivaResultStatus;
  operatorUserId: string;
  operatorName: string;
  processedAt: string;
  technicalReviewerId: string;
  technicalReviewerName: string;
  technicalReviewedAt: string;
  approvedByUserId: string;
  approvedByName: string;
  approvedAt: string;
  signatureRef: string;
  correctionReason: string;
}

export interface VivaResultReview {
  id: string;
  organisation_id: string;
  resultPk: string;
  stage: 'TECHNICAL_REVIEW' | 'SUPERVISOR_APPROVAL' | 'RELEASE' | 'REJECTION';
  decision: 'APPROVED' | 'RELEASED' | 'REJECTED' | 'FLAGGED';
  reviewerUserId: string;
  reviewerName: string;
  reviewerRole: string;
  remarks: string;
  passwordReverified: boolean;
  signatureRef: string;
  reviewedAt: string;
}

export interface VivaLabReport {
  id: string;
  organisation_id: string;
  reportNumber: string;
  samplePk: string;
  sampleId: string;
  revision: number;
  resultIds: string[];
  containsScreening: boolean;
  containsConfirmatory: boolean;
  verificationHash: string;
  authorizedReviewerName: string;
  signatureRef: string;
  edmsDocRef: string;
  generatedBy: string;
  generatedAt: string;
}

export interface VivaMaintenanceLog {
  id: string;
  organisation_id: string;
  analyzerPk: string;
  equipmentId: string;
  maintenanceType: 'PREVENTIVE' | 'BREAKDOWN' | 'CALIBRATION_SERVICE' | 'SOFTWARE_UPDATE' | 'QUALIFICATION';
  description: string;
  serviceProvider: string;
  downtimeMinutes: number;
  performedBy: string;
  performedAt: string;
  nextDueDate: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED';
  linkedSapPmOrder: string;
  notes: string;
}

export interface VivaAuditEvent {
  id: string;
  organisation_id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  reason: string;
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
  signatureRef: string;
  prevHash: string;
  entryHash: string;
  createdAt: string;
}

export interface VivaIntegrationConfig {
  organisation_id: string;
  enabledProtocols: VivaMessageProtocol[];
  defaultLaboratoryName: string;
  vendorConfirmationNote: string;
  requirePasswordOnApproval: boolean;
  enforceMakerCheckerSoD: boolean;
  blockExpiredReagents: boolean;
  blockUnvalidatedAssays: boolean;
  blockInvalidCalibration: boolean;
  blockFailedQc: boolean;
  assayCodeMappings: Array<{ instrumentCode: string; assayCode: string; unitMapping: string }>;
  updatedBy: string;
  updatedAt: string;
}

export interface VivaProeStoreState {
  analyzers: VivaAnalyzer[];
  assays: VivaAssayMaster[];
  samples: VivaSampleRegistration[];
  trackingEvents: VivaSpecimenTrackingEvent[];
  testRequests: VivaTestRequest[];
  reagentLots: VivaReagentLot[];
  reagentConsumptions: VivaReagentConsumption[];
  calibrations: VivaCalibration[];
  qcRuns: VivaQcRun[];
  processingQueue: VivaProcessingQueueItem[];
  instrumentMessages: VivaInstrumentMessage[];
  testResults: VivaTestResult[];
  resultReviews: VivaResultReview[];
  reports: VivaLabReport[];
  maintenanceLogs: VivaMaintenanceLog[];
  auditEvents: VivaAuditEvent[];
  configs: VivaIntegrationConfig[];
}

export interface VivaDashboardSummary {
  totalRegisteredSamples: number;
  samplesReceivedToday: number;
  pendingTestRequests: number;
  samplesAwaitingProcessing: number;
  samplesCurrentlyProcessing: number;
  completedTests: number;
  pendingQcApproval: number;
  resultsAwaitingReview: number;
  rejectedSamples: number;
  invalidSpecimens: number;
  reagentLowStockCount: number;
  expiringReagentsCount: number;
  calibrationDueCount: number;
  analyzersTotal: number;
  analyzersConfiguredReady: number;
  totalDowntimeMinutes: number;
  avgTurnaroundMinutes: number | null;
  volumeDaily: Array<{ label: string; count: number }>;
  volumeWeekly: Array<{ label: string; count: number }>;
  volumeMonthly: Array<{ label: string; count: number }>;
}
