import type {
  EmailAttachmentMeta,
  EmailAuditEvent,
  EmailDraftRecord,
  EmailFolder,
  EmailMessageRecord,
  EmailNotificationRule,
  EmailProviderDiagnostics,
  EmailRecipient,
  EmailScheduledJob,
  EmailSenderIdentity,
  EmailSignatureRecord,
  EmailSyncCheckpoint,
  EmailTemplateCategory,
  EmailTemplateRecord,
} from '../../../types/enterpriseEmail';
import { parseApiResponse, toSafeErrorText } from '../../../utils/safeFetchJson';

export interface EmailAnalytics {
  receivedTotal: number;
  sentTotal: number;
  inboxUnread: number;
  draftsTotal: number;
  failedTotal: number;
  pendingTotal: number;
  scheduledTotal: number;
  lastSyncAt: string | null;
  lastSyncStatus: 'OK' | 'PARTIAL' | 'ERROR' | 'NOT_CONFIGURED';
  lastSyncError: string | null;
  provider: EmailProviderDiagnostics;
}

export interface EmailBootstrapResponse {
  ok: true;
  organisationId: string;
  isAdmin: boolean;
  folderCounts: Record<EmailFolder, number>;
  analytics: EmailAnalytics;
  diagnostics: EmailProviderDiagnostics;
  authorizedSenders: EmailSenderIdentity[];
  senderIdentities: EmailSenderIdentity[];
  templates: EmailTemplateRecord[];
  signatures: EmailSignatureRecord[];
  notificationRules: EmailNotificationRule[];
  syncCheckpoints: EmailSyncCheckpoint[];
}

export interface EmailMessagesListResponse {
  ok: true;
  folder: EmailFolder;
  total: number;
  page: number;
  limit: number;
  folderCounts: Record<EmailFolder, number>;
  messages: EmailMessageRecord[];
}

export interface EmailApiError extends Error {
  status?: number;
  code?: string;
  deliveryStatus?: string;
  savedMessage?: EmailMessageRecord;
}

export async function emailFetch<T>(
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
    const err = new Error(toSafeErrorText(payload, `Email request failed (HTTP ${res.status}).`)) as EmailApiError;
    err.status = res.status;
    err.code = typeof payload.code === 'string' ? payload.code : undefined;
    err.deliveryStatus = typeof payload.status === 'string' ? payload.status : undefined;
    if (payload.message && typeof payload.message === 'object') {
      err.savedMessage = payload.message as EmailMessageRecord;
    }
    throw err;
  }
  return payload as unknown as T;
}

export function buildMessagesQuery(params: {
  orgId: string;
  folder: EmailFolder;
  q?: string;
  from?: string;
  to?: string;
  category?: EmailTemplateCategory | '';
  dateFrom?: string;
  dateTo?: string;
  hasAttachment?: boolean;
  unread?: boolean;
  starred?: boolean;
  important?: boolean;
  sort?: 'newest' | 'oldest' | 'sender' | 'subject';
  page?: number;
  limit?: number;
}): string {
  const qs = new URLSearchParams({
    orgId: params.orgId,
    folder: params.folder,
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 30),
    sort: params.sort ?? 'newest',
  });
  if (params.q) qs.set('q', params.q);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.category) qs.set('category', params.category);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);
  if (params.hasAttachment) qs.set('hasAttachment', '1');
  if (params.unread) qs.set('unread', '1');
  if (params.starred) qs.set('starred', '1');
  if (params.important) qs.set('important', '1');
  return `/api/email/messages?${qs.toString()}`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export type {
  EmailAttachmentMeta,
  EmailAuditEvent,
  EmailDraftRecord,
  EmailMessageRecord,
  EmailRecipient,
  EmailScheduledJob,
};
