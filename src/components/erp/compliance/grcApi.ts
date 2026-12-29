import type { ModuleKey } from '../../../types/erp';
import type {
  ApplicabilityMatrixRow,
  ComplianceAssessmentStatus,
  ComplianceAuditFinding,
  ComplianceAuditPlan,
  ComplianceControlAssessment,
  ComplianceDimensionScore,
  ComplianceEvidenceItem,
  ComplianceTestEvidence,
  ComplianceValidationRecord,
  DataCategoryKey,
  IndustrySectorKey,
  JurisdictionKey,
  OrgComplianceProfile,
  OtScadaSecurityAsset,
  PrivacyBreachRecord,
  PrivacyDataAsset,
  PrivacySubjectRequest,
  RegulatoryChangeRecord,
  RegulatoryEntry,
  ThirdPartyComplianceRecord,
} from '../../../types/globalCompliance';
import { parseApiResponse, toSafeErrorText } from '../../../utils/safeFetchJson';

export interface GrcOptionItem<K extends string = string> {
  key: K;
  label: string;
}

export interface GrcSummary {
  totalLibraryEntries: number;
  applicableCount: number;
  notApplicableCount: number;
  byLayer: {
    GLOBAL_CORE: number;
    INDUSTRY: number;
    COUNTRY: number;
  };
  openFindingsCount: number;
  criticalFindingsCount: number;
  expiredEvidenceCount: number;
  openDsrCount: number;
  pendingRegulatoryChangesCount: number;
  criticalOtExposures: number;
  validationArtifactsCount: number;
  testEvidenceCount: number;
}

export interface GrcOverviewResponse {
  ok: true;
  organisationId: string;
  viewerRole: string;
  canManage: boolean;
  canApprove: boolean;
  profile: OrgComplianceProfile;
  summary: GrcSummary;
  matrix: ApplicabilityMatrixRow[];
  dimensions: ComplianceDimensionScore[];
  liveTechnicalSignals: Record<string, boolean | string | number>;
  disclaimer: string;
  sectors: Array<GrcOptionItem<IndustrySectorKey>>;
  jurisdictions: Array<GrcOptionItem<JurisdictionKey>>;
}

export interface GrcLibraryResponse {
  ok: true;
  total: number;
  entries: RegulatoryEntry[];
}

export interface GrcControlsResponse {
  ok: true;
  assessments: ComplianceControlAssessment[];
  evidence: ComplianceEvidenceItem[];
}

export interface GrcPrivacyResponse {
  ok: true;
  assets: PrivacyDataAsset[];
  requests: PrivacySubjectRequest[];
  breaches: PrivacyBreachRecord[];
}

export interface GrcAuditsResponse {
  ok: true;
  plans: ComplianceAuditPlan[];
  findings: ComplianceAuditFinding[];
}

export interface GrcThirdPartyOtResponse {
  ok: true;
  thirdParties: ThirdPartyComplianceRecord[];
  otAssets: OtScadaSecurityAsset[];
}

export interface GrcApiError extends Error {
  status?: number;
  code?: string;
}

export async function grcFetch<T>(
  path: string,
  options: {
    method?: string;
    token: string | null;
    body?: unknown;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = await parseApiResponse<Record<string, unknown>>(res);
  if (!res.ok || payload.ok === false) {
    const err = new Error(
      toSafeErrorText(payload, `Compliance request failed (HTTP ${res.status}).`)
    ) as GrcApiError;
    err.status = res.status;
    err.code = typeof payload.code === 'string' ? payload.code : undefined;
    throw err;
  }
  return payload as unknown as T;
}

export function safeExternalHref(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // ignore invalid URLs
  }
  return 'https://www.iso.org/';
}

export const DATA_CATEGORY_OPTIONS: Array<GrcOptionItem<DataCategoryKey>> = [
  { key: 'EMPLOYEE_PII', label: 'Employee PII' },
  { key: 'CUSTOMER_PII', label: 'Customer PII' },
  { key: 'PATIENT_PHI', label: 'Patient PHI / Health' },
  { key: 'PAYMENT_CARD_DATA', label: 'Payment Card Data (PAN/SAD)' },
  { key: 'FINANCIAL_STATUTORY', label: 'Financial / Statutory Tax' },
  { key: 'GXP_BATCH_LAB_RECORDS', label: 'GxP Batch / Lab Records' },
  { key: 'OT_SCADA_TELEMETRY', label: 'OT / SCADA Telemetry' },
  { key: 'FOOD_TRACEABILITY', label: 'Food Traceability' },
  { key: 'INTELLECTUAL_PROPERTY', label: 'Intellectual Property' },
];

export const STATUS_BADGE_CLASSES: Record<ComplianceAssessmentStatus, string> = {
  COMPLIANT: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  PARTIALLY_COMPLIANT: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  NON_COMPLIANT: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  PENDING_VERIFICATION: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  NOT_ASSESSED: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  NOT_APPLICABLE: 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800',
};

export function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

export type {
  ApplicabilityMatrixRow,
  ComplianceAssessmentStatus,
  ComplianceAuditFinding,
  ComplianceAuditPlan,
  ComplianceControlAssessment,
  ComplianceDimensionScore,
  ComplianceEvidenceItem,
  ComplianceTestEvidence,
  ComplianceValidationRecord,
  DataCategoryKey,
  IndustrySectorKey,
  JurisdictionKey,
  ModuleKey,
  OrgComplianceProfile,
  OtScadaSecurityAsset,
  PrivacyBreachRecord,
  PrivacyDataAsset,
  PrivacySubjectRequest,
  RegulatoryChangeRecord,
  RegulatoryEntry,
  ThirdPartyComplianceRecord,
};
