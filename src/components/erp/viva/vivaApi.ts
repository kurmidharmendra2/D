import { parseApiResponse } from '../../../utils/safeFetchJson';
import type {
  VivaAnalyzer,
  VivaAssayMaster,
  VivaAuditEvent,
  VivaCalibration,
  VivaDashboardSummary,
  VivaIntegrationConfig,
  VivaLabReport,
  VivaMaintenanceLog,
  VivaProcessingQueueItem,
  VivaQcRun,
  VivaReagentConsumption,
  VivaReagentLot,
  VivaResultReview,
  VivaSampleRegistration,
  VivaSpecimenTrackingEvent,
  VivaTestRequest,
  VivaTestResult,
  VivaInstrumentMessage,
} from '../../../types/vivaProe';

export interface VivaBootstrapPayload {
  ok: boolean;
  organisationId: string;
  modelReference: {
    modelLabel: string;
    samplePositions: number;
    auxiliaryPositions: number;
    openChannels: number;
    disclaimer: string;
  };
  config: VivaIntegrationConfig;
  dashboard: VivaDashboardSummary;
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
  auditIntegrity: { valid: boolean; checkedCount: number; brokenAtId: string | null };
  erpLinks: {
    purchaseOrders: Array<{ id: string; poNumber: string; vendorName: string; status: string }>;
    grns: Array<{ id: string; grnNumber: string; materialName: string; batchNumber: string }>;
    sops: Array<{ id: string; sopNumber: string; title: string; status: string }>;
    deviations: Array<{ id: string; deviationNo: string; title: string; status: string }>;
    capas: Array<{ id: string; capaNo: string; status: string }>;
    equipment: Array<{ id: string; assetCode: string; name: string; status: string }>;
  };
}

export async function vivaRequest<T>(
  url: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers, credentials: 'include' });
  const parsed = await parseApiResponse<T>(res);
  if (!parsed.ok) {
    throw new Error(parsed.error || `Request failed (${res.status})`);
  }
  return (parsed.data ?? parsed) as T;
}

export const INPUT_CLS =
  'w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100';
export const LABEL_CLS =
  'block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1';
export const CARD_CLS =
  'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs';
export const BTN_PRIMARY_CLS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 transition-colors cursor-pointer';
export const BTN_SECONDARY_CLS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors cursor-pointer';
export const TH_CLS =
  'text-left px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap';
export const TD_CLS =
  'px-3 py-2 text-xs text-slate-800 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800/70 align-top';

export function statusTone(status: string): string {
  const s = status.toUpperCase();
  if (['APPROVED', 'RELEASED', 'VALIDATED', 'ACTIVE', 'PASS', 'IN_CONTROL', 'ACCEPTED', 'VALID', 'COMPLETED', 'QUALIFIED'].includes(s)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
  }
  if (['REJECTED', 'OUT_OF_CONTROL', 'EXPIRED', 'BLOCKED', 'ERROR', 'DOWN', 'DISPOSED'].includes(s)) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
  }
  if (['WARNING', 'HOLD', 'PENDING', 'PENDING_REVIEW', 'QUARANTINED', 'DUE', 'NOT_VALIDATED', 'FLAGGED', 'UNDER_REVIEW', 'DRAFT', 'RECOLLECTION_REQUESTED', 'CORRECTED'].includes(s)) {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
}
