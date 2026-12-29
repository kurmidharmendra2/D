export type EmailFolder =
  | 'INBOX'
  | 'SENT'
  | 'DRAFTS'
  | 'STARRED'
  | 'IMPORTANT'
  | 'SNOOZED'
  | 'SCHEDULED'
  | 'ARCHIVE'
  | 'SPAM'
  | 'TRASH';

export type EmailDirection = 'INBOUND' | 'OUTBOUND' | 'INTERNAL';

export type EmailDeliveryStatus =
  | 'DRAFT'
  | 'QUEUED'
  | 'SCHEDULED'
  | 'SENDING'
  | 'SENT'
  | 'RECEIVED'
  | 'FAILED'
  | 'CANCELLED'
  | 'PENDING_CONFIG';

export type EmailProviderType = 'GMAIL_API' | 'SMTP' | 'NONE';

export type EmailTemplateCategory =
  | 'GENERAL'
  | 'PROCUREMENT'
  | 'WAREHOUSE'
  | 'QUALITY_ASSURANCE'
  | 'QUALITY_CONTROL'
  | 'HR'
  | 'FINANCE'
  | 'VENDOR'
  | 'CUSTOMER'
  | 'MANAGEMENT_APPROVAL'
  | 'TRAINING'
  | 'DOCUMENT_CONTROL'
  | 'SYSTEM_NOTIFICATION';

export interface EmailRecipient {
  email: string;
  name?: string;
  source?: 'EMPLOYEE' | 'VENDOR' | 'CUSTOMER' | 'CONTACT' | 'MANUAL' | 'RECENT';
  department?: string;
  designation?: string;
  organisationId?: string;
}

export interface EmailMailboxAccount {
  id: string;
  organisation_id: string;
  ownerUserId?: string;
  displayName: string;
  emailAddress: string;
  mailboxType: 'PERSONAL' | 'DEPARTMENT' | 'SHARED' | 'ALIAS';
  department?: string;
  provider: EmailProviderType;
  canSend: boolean;
  canSyncInbox: boolean;
  status: 'ACTIVE' | 'DISABLED' | 'PENDING_CONFIG';
  lastSyncAt?: string;
  lastSyncStatus?: 'OK' | 'PARTIAL' | 'ERROR' | 'NOT_CONFIGURED';
  lastSyncError?: string;
  syncCheckpoint?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailSenderIdentity {
  id: string;
  organisation_id: string;
  emailAddress: string;
  displayName: string;
  identityType: 'PERSONAL' | 'DEPARTMENT' | 'SHARED' | 'ALIAS';
  department?: string;
  authorizedUserIds: string[];
  authorizedRoles: string[];
  isDefaultForOwner?: boolean;
  verified: boolean;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailAttachmentMeta {
  id: string;
  organisation_id: string;
  messageId?: string;
  draftId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageBackend: 'SUPABASE_STORAGE' | 'SERVER_DISK' | 'PROVIDER_REF';
  storagePath: string;
  providerAttachmentId?: string;
  uploadedByUserId: string;
  uploadedByName: string;
  scanStatus: 'VERIFIED' | 'QUARANTINED' | 'PENDING';
  createdAt: string;
}

export interface EmailMessageRecord {
  id: string;
  organisation_id: string;
  threadId: string;
  mailboxAccountId?: string;
  folder: EmailFolder;
  previousFolder?: EmailFolder;
  direction: EmailDirection;
  deliveryStatus: EmailDeliveryStatus;
  fromAddress: string;
  fromName: string;
  authorizedSenderUserId?: string;
  toRecipients: EmailRecipient[];
  ccRecipients: EmailRecipient[];
  bccRecipients: EmailRecipient[];
  replyTo?: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  snippet: string;
  providerMessageId?: string;
  rfcMessageId: string;
  inReplyTo?: string;
  referencesHeaders: string[];
  providerThreadId?: string;
  providerUsed?: EmailProviderType;
  idempotencyKey?: string;
  errorCode?: string;
  errorMessage?: string;
  retryCount: number;
  isRead: boolean;
  isStarred: boolean;
  isImportant: boolean;
  hasAttachments: boolean;
  attachments: EmailAttachmentMeta[];
  labels: string[];
  category?: EmailTemplateCategory;
  linkedModule?: string;
  linkedDocRef?: string;
  snoozedUntil?: string;
  scheduledFor?: string;
  sentAt?: string;
  receivedAt?: string;
  trashedAt?: string;
  securityFlags?: {
    hasExternalLinks?: boolean;
    suspiciousLinkCount?: number;
    sanitizedHtml?: boolean;
    spfStatus?: 'PASS' | 'FAIL' | 'UNKNOWN' | 'UNVERIFIED';
    dkimStatus?: 'PASS' | 'FAIL' | 'UNKNOWN' | 'UNVERIFIED';
    dmarcStatus?: 'PASS' | 'FAIL' | 'UNKNOWN' | 'UNVERIFIED';
  };
  ownerUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailDraftRecord {
  id: string;
  organisation_id: string;
  ownerUserId: string;
  ownerEmail: string;
  threadId?: string;
  replyMode?: 'NEW' | 'REPLY' | 'REPLY_ALL' | 'FORWARD';
  replyToMessageId?: string;
  inReplyTo?: string;
  referencesHeaders: string[];
  fromAddress: string;
  fromName: string;
  toRecipients: EmailRecipient[];
  ccRecipients: EmailRecipient[];
  bccRecipients: EmailRecipient[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  signatureId?: string;
  templateId?: string;
  attachmentIds: string[];
  linkedModule?: string;
  linkedDocRef?: string;
  scheduledFor?: string;
  idempotencyKey: string;
  autosaveVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface EmailTemplateRecord {
  id: string;
  organisation_id: string;
  name: string;
  category: EmailTemplateCategory;
  subjectTemplate: string;
  bodyHtmlTemplate: string;
  bodyTextTemplate: string;
  variables: string[];
  isSystemDefault: boolean;
  active: boolean;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailSignatureRecord {
  id: string;
  organisation_id: string;
  ownerUserId?: string;
  name: string;
  scope: 'PERSONAL' | 'DEPARTMENT' | 'ORGANISATION';
  department?: string;
  employeeName: string;
  designation: string;
  officialEmail: string;
  contactNumber?: string;
  organisationName: string;
  logoUrl?: string;
  website?: string;
  address?: string;
  disclaimer?: string;
  includePhoneOnExternal: boolean;
  renderedHtml: string;
  renderedText: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailSavedContact {
  id: string;
  organisation_id: string;
  ownerUserId: string;
  name: string;
  email: string;
  designation?: string;
  department?: string;
  company?: string;
  category: 'CONTACT' | 'RECENT';
  lastUsedAt: string;
  useCount: number;
  createdAt: string;
}

export interface EmailScheduledJob {
  id: string;
  organisation_id: string;
  ownerUserId: string;
  messageId: string;
  draftId?: string;
  scheduledFor: string;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'CANCELLED';
  attemptCount: number;
  maxAttempts: number;
  lastError?: string;
  idempotencyKey: string;
  processedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailNotificationRule {
  id: string;
  organisation_id: string;
  moduleKey: 'mm' | 'wm' | 'pp' | 'qm' | 'edms' | 'lms' | 'hcm' | 'fi' | 'sd' | 'system';
  eventKey: string;
  eventLabel: string;
  enabled: boolean;
  templateId?: string;
  senderIdentityAddress?: string;
  recipientRoles: string[];
  recipientEmails: string[];
  includeRecordOwner: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface EmailSyncCheckpoint {
  id: string;
  organisation_id: string;
  mailboxAccountId: string;
  provider: EmailProviderType;
  historyIdOrCursor?: string;
  pageToken?: string;
  lastSyncedAt?: string;
  syncedCount: number;
  lastStatus: 'OK' | 'PARTIAL' | 'ERROR' | 'NOT_CONFIGURED';
  lastError?: string;
  updatedAt: string;
}

export interface EmailAuditEvent {
  id: string;
  organisation_id: string;
  actorUserId: string;
  actorName: string;
  actorEmail?: string;
  action:
    | 'EMAIL_SENT'
    | 'EMAIL_SEND_FAILED'
    | 'EMAIL_SCHEDULED'
    | 'EMAIL_SCHEDULE_CANCELLED'
    | 'EMAIL_RECEIVED_SYNC'
    | 'EMAIL_SYNC_ERROR'
    | 'EMAIL_DRAFT_SAVED'
    | 'EMAIL_FOLDER_MOVED'
    | 'EMAIL_BULK_ACTION'
    | 'EMAIL_ATTACHMENT_UPLOADED'
    | 'EMAIL_ATTACHMENT_DOWNLOADED'
    | 'EMAIL_ATTACHMENT_DELETED'
    | 'EMAIL_SENDER_DENIED'
    | 'EMAIL_IDENTITY_UPDATED'
    | 'EMAIL_TEMPLATE_SAVED'
    | 'EMAIL_SIGNATURE_SAVED'
    | 'EMAIL_RULE_UPDATED'
    | 'EMAIL_WORKFLOW_TRIGGERED';
  targetId?: string;
  summary: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface EmailProviderDiagnostics {
  configured: boolean;
  sendConfigured: boolean;
  inboxSyncConfigured: boolean;
  activeProvider: EmailProviderType;
  smtp: {
    configured: boolean;
    hostMasked: string | null;
    port: number;
    secure: boolean;
    fromEmailMasked: string | null;
    fromName: string;
    supportsSend: boolean;
    supportsInboxSync: false;
  };
  gmailApi: {
    configured: boolean;
    canSend: boolean;
    canReadInbox: boolean;
    scopesHint: string;
    userEmailMasked: string | null;
  };
  supabaseStorage: {
    configured: boolean;
    bucket: string | null;
  };
  domainAuth: {
    spf: 'UNVERIFIED';
    dkim: 'UNVERIFIED';
    dmarc: 'UNVERIFIED';
    guidance: string;
  };
  limitationNote: string | null;
}

export interface EnterpriseEmailStoreState {
  mailboxes: EmailMailboxAccount[];
  senderIdentities: EmailSenderIdentity[];
  messages: EmailMessageRecord[];
  drafts: EmailDraftRecord[];
  attachments: EmailAttachmentMeta[];
  templates: EmailTemplateRecord[];
  signatures: EmailSignatureRecord[];
  contacts: EmailSavedContact[];
  scheduledJobs: EmailScheduledJob[];
  notificationRules: EmailNotificationRule[];
  syncCheckpoints: EmailSyncCheckpoint[];
  auditEvents: EmailAuditEvent[];
}
