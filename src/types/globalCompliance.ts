import type { ModuleKey } from './erp.ts';

export type ComplianceLayer = 'GLOBAL_CORE' | 'INDUSTRY' | 'COUNTRY';

export type IndustrySectorKey =
  | 'ALL_ENTERPRISE'
  | 'PHARMA_BIOTECH'
  | 'MEDICAL_DEVICES'
  | 'AUTOMOTIVE'
  | 'AEROSPACE'
  | 'MANUFACTURING'
  | 'FOOD_BEVERAGE_FMCG'
  | 'AGRICULTURE_AGROCHEM'
  | 'BFSI_FINTECH'
  | 'HEALTHCARE_CLINICAL'
  | 'IT_SAAS_CLOUD'
  | 'TELECOM'
  | 'LOGISTICS_SUPPLY_CHAIN'
  | 'CONSTRUCTION_INFRA';

export type JurisdictionKey =
  | 'GLOBAL'
  | 'INDIA'
  | 'INDIA_STATE'
  | 'EU'
  | 'UK'
  | 'USA';

export type RegulatoryClassification =
  | 'MANDATORY_LEGAL'
  | 'CONDITIONALLY_APPLICABLE_LEGAL'
  | 'REGULATORY_GUIDANCE'
  | 'INDUSTRY_STANDARD'
  | 'CERTIFICATION_REQUIREMENT'
  | 'CONTRACTUAL_REQUIREMENT'
  | 'RECOMMENDED_BEST_PRACTICE'
  | 'NOT_APPLICABLE'
  | 'PENDING_EXPERT_REVIEW';

export type ComplianceAssessmentStatus =
  | 'COMPLIANT'
  | 'PARTIALLY_COMPLIANT'
  | 'NON_COMPLIANT'
  | 'NOT_ASSESSED'
  | 'NOT_APPLICABLE'
  | 'PENDING_VERIFICATION';

export type DataCategoryKey =
  | 'EMPLOYEE_PII'
  | 'CUSTOMER_PII'
  | 'PATIENT_PHI'
  | 'PAYMENT_CARD_DATA'
  | 'FINANCIAL_STATUTORY'
  | 'GXP_BATCH_LAB_RECORDS'
  | 'OT_SCADA_TELEMETRY'
  | 'FOOD_TRACEABILITY'
  | 'INTELLECTUAL_PROPERTY';

export type SoftwareCategoryKey =
  | 'ERP'
  | 'ACCOUNTING'
  | 'CRM'
  | 'HCM_HRMS'
  | 'PAYROLL'
  | 'EDMS'
  | 'LIMS'
  | 'QMS'
  | 'MES_EBMR'
  | 'WMS_TMS'
  | 'SCADA_OT'
  | 'PLM'
  | 'PAYMENT_FINTECH'
  | 'EHR_CLINICAL'
  | 'BI_ANALYTICS'
  | 'IAM_PAM'
  | 'ITSM_CLOUD';

export interface RegulatoryControlTemplate {
  controlId: string;
  title: string;
  description: string;
  controlType: 'TECHNICAL' | 'PROCEDURAL' | 'BOTH';
  mandatoryEvidence: string;
  mappedModules: ModuleKey[];
  isMandatoryForCompliance: boolean;
  automatedSignal?:
    | 'AUDIT_CHAIN_INTACT'
    | 'ESIGN_KEY_CONFIGURED'
    | 'BACKUP_EXISTS'
    | 'RBAC_ACTIVE'
    | 'ALCOA_EVALUATED'
    | 'GSTIN_VALIDATED'
    | 'MFA_OR_SESSION_SECURITY';
}

export interface RegulatoryEntry {
  id: string;
  layer: ComplianceLayer;
  authority: string;
  name: string;
  identifier: string;
  jurisdictions: JurisdictionKey[];
  stateNotes?: string;
  industrySectors: IndustrySectorKey[];
  applicableSoftwareCategories: SoftwareCategoryKey[];
  applicableBusinessProcesses: string[];
  applicableModules: ModuleKey[];
  scope: string;
  mandatoryClassification: 'MANDATORY' | 'CONDITIONAL' | 'VOLUNTARY';
  defaultStatusClassification: RegulatoryClassification;
  effectiveDate: string;
  lastAmendmentDate: string;
  currentVersion: string;
  supersededVersion?: string;
  requirementsSummary: string[];
  requiredDataCategories?: DataCategoryKey[];
  requiresCardData?: boolean;
  requiresMedicalDevices?: boolean;
  requiresOtScada?: boolean;
  requiresEmployeesInJurisdiction?: JurisdictionKey[];
  requiresCustomersInJurisdiction?: JurisdictionKey[];
  technicalControls: string[];
  proceduralControls: string[];
  requiredEvidence: string[];
  assessmentMethodology: string;
  defaultComplianceOwnerRole: string;
  reviewFrequency: 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'ON_AMENDMENT';
  officialSourceUrl: string;
  copyrightNote: string;
  controls: RegulatoryControlTemplate[];
}

export interface OrgComplianceProfile {
  organisation_id: string;
  primaryCountry: JurisdictionKey;
  operatingJurisdictions: JurisdictionKey[];
  operatingStates: string[];
  industrySectors: IndustrySectorKey[];
  organisationType: string;
  businessActivities: string;
  productsOrServices: string;
  softwareCategoriesInUse: SoftwareCategoryKey[];
  modulesInUse: ModuleKey[];
  dataCategoriesProcessed: DataCategoryKey[];
  customerLocations: JurisdictionKey[];
  employeeLocations: JurisdictionKey[];
  handlesPaymentCardData: boolean;
  handlesMedicalDevices: boolean;
  operatesOtScada: boolean;
  requiresGxpValidation: boolean;
  contractualFrameworks: string[];
  complianceOfficerName: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ApplicabilityMatrixRow {
  regulationId: string;
  identifier: string;
  name: string;
  authority: string;
  layer: ComplianceLayer;
  jurisdictions: JurisdictionKey[];
  industrySectors: IndustrySectorKey[];
  applicable: boolean;
  classification: RegulatoryClassification;
  rationale: string;
  requiredControlsCount: number;
  mappedModules: ModuleKey[];
  officialSourceUrl: string;
  reviewFrequency: string;
  assessmentStatus: ComplianceAssessmentStatus;
  controlsVerified: number;
  controlsTotal: number;
}

export interface ComplianceControlAssessment {
  id: string;
  organisation_id: string;
  regulationId: string;
  controlId: string;
  status: ComplianceAssessmentStatus;
  ownerName: string;
  justification?: string;
  evidenceIds: string[];
  lastReviewedAt?: string;
  nextReviewDate?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ComplianceEvidenceItem {
  id: string;
  organisation_id: string;
  regulationId: string;
  controlId?: string;
  title: string;
  evidenceType: 'DOCUMENT' | 'TEST_REPORT' | 'CONFIG_SNAPSHOT' | 'AUDIT_REPORT' | 'CERTIFICATE' | 'TRAINING_RECORD' | 'ESIGN_PROOF';
  referenceCode: string;
  storageRef?: string;
  validUntil?: string;
  sha256?: string;
  uploadedByUserId: string;
  uploadedByName: string;
  verified: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
}

export type ValidationArtifactStage =
  | 'URS'
  | 'FS'
  | 'DS'
  | 'RISK_ASSESSMENT'
  | 'CONFIG_SPEC'
  | 'RTM'
  | 'IQ'
  | 'OQ'
  | 'PQ'
  | 'TEST_PROTOCOL'
  | 'DEVIATION'
  | 'VSR'
  | 'PERIODIC_REVIEW'
  | 'REVALIDATION';

export interface ComplianceValidationRecord {
  id: string;
  organisation_id: string;
  systemName: string;
  moduleKey: ModuleKey;
  gampCategory: 'CAT_1' | 'CAT_3' | 'CAT_4' | 'CAT_5' | 'NON_GXP_ASSURANCE';
  softwareVersion: string;
  stage: ValidationArtifactStage;
  artifactRef: string;
  title: string;
  linkedRequirementId?: string;
  summary: string;
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'SUPERSEDED';
  createdByUserId: string;
  createdByName: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
  signatureId?: string;
  nextReviewDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyDataAsset {
  id: string;
  organisation_id: string;
  assetName: string;
  moduleKey: ModuleKey;
  dataCategory: DataCategoryKey;
  classification: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED_PII' | 'SPECIAL_SENSITIVE';
  lawfulBasis: string;
  purpose: string;
  retentionDays: number;
  crossBorderTransfer: boolean;
  transferMechanism?: string;
  encryptionAtRest: boolean;
  encryptionInTransit: boolean;
  consentRequired: boolean;
  dpiaStatus: 'NOT_REQUIRED' | 'PENDING' | 'COMPLETED';
  ownerName: string;
  updatedAt: string;
}

export interface PrivacySubjectRequest {
  id: string;
  organisation_id: string;
  requestType: 'ACCESS' | 'CORRECTION' | 'ERASURE' | 'PORTABILITY' | 'CONSENT_WITHDRAWAL' | 'GRIEVANCE';
  framework: 'DPDP_2023' | 'GDPR' | 'UK_GDPR' | 'CCPA_CPRA' | 'OTHER';
  subjectRef: string;
  summary: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED_LEGAL_HOLD';
  dueDate: string;
  resolutionNotes?: string;
  handledBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyBreachRecord {
  id: string;
  organisation_id: string;
  incidentRef: string;
  title: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  dataCategoriesAffected: DataCategoryKey[];
  estimatedIndividualsAffected: number;
  detectedAt: string;
  regulatorNotificationRequired: boolean;
  regulatorNotifiedAt?: string;
  containmentSummary: string;
  status: 'DETECTED' | 'CONTAINED' | 'REPORTED' | 'CLOSED';
  reportedBy: string;
  updatedAt: string;
}

export interface ComplianceAuditPlan {
  id: string;
  organisation_id: string;
  auditRef: string;
  title: string;
  auditType: 'INTERNAL' | 'REGULATORY' | 'SUPPLIER' | 'ISMS' | 'GXP';
  scopeRegulationIds: string[];
  leadAuditorUserId: string;
  leadAuditorName: string;
  scheduledDate: string;
  status: 'PLANNED' | 'IN_PROGRESS' | 'REPORTED' | 'CLOSED';
  summary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComplianceAuditFinding {
  id: string;
  organisation_id: string;
  auditId: string;
  findingRef: string;
  regulationId: string;
  controlId?: string;
  severity: 'CRITICAL' | 'MAJOR' | 'MINOR' | 'OBSERVATION';
  title: string;
  description: string;
  rootCause?: string;
  correctiveAction?: string;
  preventiveAction?: string;
  effectivenessCheck?: string;
  ownerName: string;
  dueDate: string;
  status: 'OPEN' | 'CAPA_IN_PROGRESS' | 'PENDING_CLOSURE' | 'CLOSED';
  createdByUserId: string;
  closedByUserId?: string;
  closedByName?: string;
  closedAt?: string;
  signatureId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegulatoryChangeRecord {
  id: string;
  organisation_id: string;
  regulationId: string;
  changeRef: string;
  title: string;
  authority: string;
  sourceUrl: string;
  changeType: 'NEW_REGULATION' | 'AMENDMENT' | 'REVISION' | 'WITHDRAWAL' | 'GUIDANCE_UPDATE';
  effectiveDate: string;
  impactSummary: string;
  affectedModules: ModuleKey[];
  status: 'DETECTED' | 'IMPACT_ASSESSED' | 'TASKS_ASSIGNED' | 'VERIFIED' | 'APPROVED_CLOSED' | 'NOT_APPLICABLE';
  humanReviewRequired: true;
  assignedOwner?: string;
  sopUpdateRef?: string;
  validationUpdateRef?: string;
  approvedByUserId?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ThirdPartyComplianceRecord {
  id: string;
  organisation_id: string;
  vendorName: string;
  serviceCategory: 'CLOUD' | 'EMAIL' | 'PAYMENT' | 'SMS' | 'IDENTITY' | 'LAB_INSTRUMENT' | 'SCADA' | 'GOVT_API' | 'STORAGE' | 'ERP_INTEGRATION';
  dataShared: string;
  dpaSigned: boolean;
  riskTier: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  claimedCertifications: string;
  independentVerificationStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'NOT_ASSESSED' | 'GAP_IDENTIFIED';
  encryptionStandard: string;
  incidentSla: string;
  lastReviewedAt?: string;
  nextReviewDate?: string;
  notes?: string;
  updatedAt: string;
}

export interface OtScadaSecurityAsset {
  id: string;
  organisation_id: string;
  assetCode: string;
  assetName: string;
  assetType: 'PLC' | 'SCADA_SERVER' | 'HMI' | 'RTU' | 'LAB_INSTRUMENT' | 'HISTORIAN' | 'GATEWAY';
  plantZone: string;
  networkSegment: string;
  publicInternetExposed: boolean;
  isolatedFromCorporateErp: boolean;
  firmwareVersion: string;
  lastPatchReviewDate?: string;
  backupVerified: boolean;
  standardRef: string;
  riskStatus: 'CONTROLLED' | 'REVIEW_REQUIRED' | 'CRITICAL_EXPOSURE';
  updatedAt: string;
}

export interface ComplianceTestEvidence {
  id: string;
  organisation_id: string;
  testId: string;
  requirementId: string;
  regulationId: string;
  description: string;
  environment: string;
  testDataRef: string;
  expectedResult: string;
  actualResult: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT_EXECUTED';
  executedAt: string;
  testerUserId: string;
  testerName: string;
  defectRef?: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface ComplianceDimensionScore {
  dimension:
    | 'LEGAL_APPLICABILITY'
    | 'REGULATORY_IMPLEMENTATION'
    | 'TECHNICAL_CONTROLS'
    | 'OPERATIONAL_PROCEDURES'
    | 'DOCUMENTATION'
    | 'TESTING'
    | 'VALIDATION'
    | 'EVIDENCE_COMPLETENESS'
    | 'AUDIT_FINDINGS'
    | 'PERIODIC_REVIEW';
  label: string;
  scorePercent: number | null;
  status: ComplianceAssessmentStatus;
  summary: string;
  missingItems: string[];
}

export interface GlobalComplianceStoreState {
  orgProfiles: OrgComplianceProfile[];
  controlAssessments: ComplianceControlAssessment[];
  evidenceItems: ComplianceEvidenceItem[];
  validationRecords: ComplianceValidationRecord[];
  privacyAssets: PrivacyDataAsset[];
  privacyRequests: PrivacySubjectRequest[];
  privacyBreaches: PrivacyBreachRecord[];
  auditPlans: ComplianceAuditPlan[];
  auditFindings: ComplianceAuditFinding[];
  regulatoryChanges: RegulatoryChangeRecord[];
  thirdPartyAssessments: ThirdPartyComplianceRecord[];
  otAssets: OtScadaSecurityAsset[];
  testEvidence: ComplianceTestEvidence[];
}
