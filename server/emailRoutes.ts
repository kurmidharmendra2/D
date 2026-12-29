import crypto from 'node:crypto';
import path from 'node:path';
import type { NextFunction, Request, Response, Router } from 'express';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import type {
  EmailAttachmentMeta,
  EmailDraftRecord,
  EmailFolder,
  EmailMessageRecord,
  EmailNotificationRule,
  EmailScheduledJob,
  EmailSenderIdentity,
  EmailSignatureRecord,
  EmailTemplateCategory,
  EmailTemplateRecord,
} from '../src/types/enterpriseEmail.ts';
import {
  checkUserPrivilege,
  getErpStoreSync,
  isSuperSuperAdmin,
  saveErpStore,
} from './erpStore.ts';
import {
  buildMessageSnippet,
  htmlToPlainText,
  inspectEmailLinks,
  isValidEmailAddress,
  MAX_ATTACHMENT_BYTES,
  normalizeEmailAddress,
  sanitizeEmailHtml,
  stripHeaderInjection,
  validateAttachmentMagicBytes,
  validateAttachmentUpload,
} from './emailSanitizer.ts';
import {
  deleteEmailAttachmentBinary,
  dispatchRealEmail,
  getEmailProviderDiagnostics,
  readEmailAttachmentBinary,
  storeEmailAttachmentBinary,
  syncInboxFromProvider,
} from './emailProvider.ts';
import {
  appendEmailAudit,
  applyTemplateVariables,
  assertAuthorizedSender,
  buildDirectoryContacts,
  EmailGuardError,
  ensureEmailState,
  ensureOrgEmailBootstrap,
  generateEmailId,
  generateRfcMessageId,
  getAuthorizedSendersForUser,
  renderSignatureHtmlAndText,
  triggerErpWorkflowEmail,
  validateAndDeduplicateRecipients,
} from './emailEngine.ts';
import { mirrorEmailRowToPostgres } from './emailPgSync.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
}

export interface EmailRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  resolveEffectiveOrg: (actor: ErpUser, requestedOrgId?: string) => string;
}

const VALID_FOLDERS: EmailFolder[] = [
  'INBOX',
  'SENT',
  'DRAFTS',
  'STARRED',
  'IMPORTANT',
  'SNOOZED',
  'SCHEDULED',
  'ARCHIVE',
  'SPAM',
  'TRASH',
];

const VALID_TEMPLATE_CATEGORIES = new Set<EmailTemplateCategory>([
  'GENERAL',
  'PROCUREMENT',
  'WAREHOUSE',
  'QUALITY_ASSURANCE',
  'QUALITY_CONTROL',
  'HR',
  'FINANCE',
  'VENDOR',
  'CUSTOMER',
  'MANAGEMENT_APPROVAL',
  'TRAINING',
  'DOCUMENT_CONTROL',
  'SYSTEM_NOTIFICATION',
]);

function canAccessEmailModule(actor: ErpUser, action: 'view' | 'create' | 'edit' | 'delete' = 'view'): boolean {
  if (isSuperSuperAdmin(actor) || actor.isSuperAdmin || actor.isSuperDeveloper) return true;
  const privAction = action === 'create' ? 'add' : action;
  if (checkUserPrivilege(actor, 'suite_email', privAction)) return true;
  // Standard active employees with a verified org mailbox can view/compose their own email
  if (actor.status === 'ACTIVE' && (action === 'view' || action === 'create' || action === 'edit')) {
    return true;
  }
  return false;
}

function isEmailAdmin(actor: ErpUser): boolean {
  return Boolean(
    isSuperSuperAdmin(actor) ||
      actor.isSuperAdmin ||
      actor.isSuperDeveloper ||
      actor.roleTemplate === 'SUPER_ADMIN'
  );
}

function handleEmailError(res: Response, err: unknown): void {
  if (err instanceof EmailGuardError) {
    res.status(err.statusCode).json({
      ok: false,
      code: err.code,
      error: err.message,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected email service error.';
  res.status(500).json({
    ok: false,
    code: 'EMAIL_INTERNAL_ERROR',
    error: msg.slice(0, 260),
  });
}

function mirrorMessageSnapshot(msg: EmailMessageRecord): void {
  void mirrorEmailRowToPostgres(
    'email_threads',
    {
      id: msg.threadId,
      organisation_id: msg.organisation_id,
      subject: msg.subject,
      provider_thread_id: msg.providerThreadId ?? null,
      last_message_at: msg.sentAt || msg.receivedAt || msg.updatedAt,
      message_count: 1,
      updated_at: msg.updatedAt,
    },
    'id'
  );
  void mirrorEmailRowToPostgres(
    'email_messages',
    {
      id: msg.id,
      organisation_id: msg.organisation_id,
      thread_id: msg.threadId,
      mailbox_account_id: msg.mailboxAccountId ?? null,
      folder: msg.folder,
      previous_folder: msg.previousFolder ?? null,
      direction: msg.direction,
      delivery_status: msg.deliveryStatus,
      from_address: msg.fromAddress,
      from_name: msg.fromName,
      authorized_sender_user_id: msg.authorizedSenderUserId ?? null,
      to_recipients: msg.toRecipients,
      cc_recipients: msg.ccRecipients,
      bcc_recipients: msg.bccRecipients,
      reply_to: msg.replyTo ?? null,
      subject: msg.subject,
      body_html: msg.bodyHtml,
      body_text: msg.bodyText,
      snippet: msg.snippet,
      provider_message_id: msg.providerMessageId ?? null,
      rfc_message_id: msg.rfcMessageId,
      in_reply_to: msg.inReplyTo ?? null,
      references_headers: msg.referencesHeaders,
      provider_thread_id: msg.providerThreadId ?? null,
      provider_used: msg.providerUsed ?? null,
      idempotency_key: msg.idempotencyKey ?? null,
      error_code: msg.errorCode ?? null,
      error_message: msg.errorMessage ?? null,
      retry_count: msg.retryCount,
      is_read: msg.isRead,
      is_starred: msg.isStarred,
      is_important: msg.isImportant,
      has_attachments: msg.hasAttachments,
      labels: msg.labels,
      category: msg.category ?? null,
      linked_module: msg.linkedModule ?? null,
      linked_doc_ref: msg.linkedDocRef ?? null,
      snoozed_until: msg.snoozedUntil ?? null,
      scheduled_for: msg.scheduledFor ?? null,
      sent_at: msg.sentAt ?? null,
      received_at: msg.receivedAt ?? null,
      trashed_at: msg.trashedAt ?? null,
      security_flags: msg.securityFlags ?? {},
      owner_user_id: msg.ownerUserId ?? null,
      created_at: msg.createdAt,
      updated_at: msg.updatedAt,
    },
    'id'
  );
}

function mirrorScheduledJob(job: EmailScheduledJob): void {
  void mirrorEmailRowToPostgres(
    'email_scheduled_jobs',
    {
      id: job.id,
      organisation_id: job.organisation_id,
      owner_user_id: job.ownerUserId,
      message_id: job.messageId,
      draft_id: job.draftId ?? null,
      scheduled_for: job.scheduledFor,
      status: job.status,
      attempt_count: job.attemptCount,
      max_attempts: job.maxAttempts,
      last_error: job.lastError ?? null,
      idempotency_key: job.idempotencyKey,
      processed_at: job.processedAt ?? null,
      created_at: job.createdAt,
      updated_at: job.updatedAt,
    },
    'id'
  );
}

function surfaceExpiredSnoozedMessages(db: ErpDatabaseState, orgId: string): boolean {
  const state = ensureEmailState(db);
  const nowMs = Date.now();
  let changed = false;
  for (const m of state.messages) {
    if (
      m.organisation_id === orgId &&
      m.folder === 'SNOOZED' &&
      m.snoozedUntil &&
      new Date(m.snoozedUntil).getTime() <= nowMs
    ) {
      m.folder = m.previousFolder && m.previousFolder !== 'SNOOZED' ? m.previousFolder : 'INBOX';
      m.snoozedUntil = undefined;
      m.isRead = false;
      m.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  return changed;
}

function computeFolderCountsAndAnalytics(db: ErpDatabaseState, orgId: string, userId: string) {
  const state = ensureEmailState(db);
  const orgMsgs = state.messages.filter((m) => m.organisation_id === orgId);
  const orgDrafts = state.drafts.filter(
    (d) => d.organisation_id === orgId && d.ownerUserId === userId
  );
  const orgScheduled = state.scheduledJobs.filter(
    (j) => j.organisation_id === orgId && j.status === 'PENDING'
  );
  const checkpoints = state.syncCheckpoints
    .filter((c) => c.organisation_id === orgId)
    .sort((a, b) => (b.lastSyncedAt || '').localeCompare(a.lastSyncedAt || ''));

  const counts: Record<EmailFolder, number> = {
    INBOX: 0,
    SENT: 0,
    DRAFTS: orgDrafts.length,
    STARRED: 0,
    IMPORTANT: 0,
    SNOOZED: 0,
    SCHEDULED: 0,
    ARCHIVE: 0,
    SPAM: 0,
    TRASH: 0,
  };
  let inboxUnread = 0;
  let receivedTotal = 0;
  let sentTotal = 0;
  let failedTotal = 0;
  let pendingConfigTotal = 0;

  for (const m of orgMsgs) {
    if (m.folder === 'INBOX') {
      counts.INBOX++;
      if (!m.isRead) inboxUnread++;
    } else if (m.folder === 'SENT') {
      counts.SENT++;
    } else if (m.folder === 'DRAFTS') {
      counts.DRAFTS++;
    } else if (m.folder === 'SNOOZED') {
      counts.SNOOZED++;
    } else if (m.folder === 'SCHEDULED') {
      counts.SCHEDULED++;
    } else if (m.folder === 'ARCHIVE') {
      counts.ARCHIVE++;
    } else if (m.folder === 'SPAM') {
      counts.SPAM++;
    } else if (m.folder === 'TRASH') {
      counts.TRASH++;
    }

    if (m.folder !== 'TRASH' && m.folder !== 'SPAM') {
      if (m.isStarred) counts.STARRED++;
      if (m.isImportant) counts.IMPORTANT++;
    }

    if (m.direction === 'INBOUND' && m.deliveryStatus === 'RECEIVED') receivedTotal++;
    if (m.direction === 'OUTBOUND' && m.deliveryStatus === 'SENT') sentTotal++;
    if (m.deliveryStatus === 'FAILED') failedTotal++;
    if (m.deliveryStatus === 'PENDING_CONFIG') pendingConfigTotal++;
  }

  return {
    counts,
    analytics: {
      receivedTotal,
      sentTotal,
      inboxUnread,
      draftsTotal: counts.DRAFTS,
      failedTotal,
      pendingTotal: pendingConfigTotal,
      scheduledTotal: orgScheduled.length,
      lastSyncAt: checkpoints[0]?.lastSyncedAt || null,
      lastSyncStatus: checkpoints[0]?.lastStatus || 'NOT_CONFIGURED',
      lastSyncError: checkpoints[0]?.lastError || null,
      provider: getEmailProviderDiagnostics(),
    },
  };
}

function upsertRecentContacts(
  db: ErpDatabaseState,
  orgId: string,
  userId: string,
  recipients: Array<{ email: string; name?: string; department?: string; designation?: string }>
): void {
  const state = ensureEmailState(db);
  const now = new Date().toISOString();
  for (const r of recipients) {
    const email = normalizeEmailAddress(r.email);
    if (!email || !isValidEmailAddress(email)) continue;
    const existing = state.contacts.find(
      (c) => c.organisation_id === orgId && c.ownerUserId === userId && c.email === email
    );
    if (existing) {
      existing.lastUsedAt = now;
      existing.useCount += 1;
      if (r.name && !existing.name) existing.name = r.name;
    } else {
      state.contacts.push({
        id: generateEmailId('emct'),
        organisation_id: orgId,
        ownerUserId: userId,
        name: (r.name || email.split('@')[0]).slice(0, 120),
        email,
        designation: r.designation,
        department: r.department,
        category: 'RECENT',
        lastUsedAt: now,
        useCount: 1,
        createdAt: now,
      });
    }
  }
}

export async function processDueScheduledEmails(
  db: ErpDatabaseState,
  orgIdFilter?: string
): Promise<{ processed: number; sent: number; failed: number; pendingConfig: number }> {
  const state = ensureEmailState(db);
  const nowMs = Date.now();
  let processed = 0;
  let sent = 0;
  let failed = 0;
  let pendingConfig = 0;

  for (const job of state.scheduledJobs) {
    if (job.status !== 'PENDING') continue;
    if (orgIdFilter && job.organisation_id !== orgIdFilter) continue;
    if (new Date(job.scheduledFor).getTime() > nowMs) continue;

    const msg = state.messages.find(
      (m) => m.id === job.messageId && m.organisation_id === job.organisation_id
    );
    if (!msg) {
      job.status = 'CANCELLED';
      job.lastError = 'Referenced scheduled message was removed.';
      job.updatedAt = new Date().toISOString();
      mirrorScheduledJob(job);
      continue;
    }

    job.status = 'PROCESSING';
    job.attemptCount += 1;
    job.updatedAt = new Date().toISOString();
    processed++;

    const attachmentPayloads: Array<{ fileName: string; mimeType: string; content: Buffer }> = [];
    for (const attMeta of msg.attachments || []) {
      const bin = await readEmailAttachmentBinary(attMeta, msg.providerMessageId);
      if (bin) {
        attachmentPayloads.push({
          fileName: attMeta.fileName,
          mimeType: attMeta.mimeType,
          content: bin,
        });
      }
    }

    const dispatch = await dispatchRealEmail({
      fromName: msg.fromName,
      fromAddress: msg.fromAddress,
      to: msg.toRecipients,
      cc: msg.ccRecipients,
      bcc: msg.bccRecipients,
      replyTo: msg.replyTo,
      subject: msg.subject,
      bodyHtml: msg.bodyHtml,
      bodyText: msg.bodyText,
      rfcMessageId: msg.rfcMessageId,
      inReplyTo: msg.inReplyTo,
      references: msg.referencesHeaders,
      attachments: attachmentPayloads,
    });

    const now = new Date().toISOString();
    job.processedAt = now;
    job.updatedAt = now;

    if (dispatch.ok && dispatch.providerMessageId) {
      job.status = 'SENT';
      job.lastError = undefined;
      msg.folder = 'SENT';
      msg.deliveryStatus = 'SENT';
      msg.providerUsed = dispatch.provider;
      msg.providerMessageId = dispatch.providerMessageId;
      msg.providerThreadId = dispatch.providerThreadId || msg.providerThreadId;
      msg.sentAt = now;
      msg.errorCode = undefined;
      msg.errorMessage = undefined;
      msg.updatedAt = now;
      sent++;
      appendEmailAudit(db, {
        orgId: msg.organisation_id,
        actor: { id: job.ownerUserId, name: msg.fromName, email: msg.fromAddress },
        action: 'EMAIL_SENT',
        targetId: msg.id,
        summary: `Scheduled email delivered via ${dispatch.provider}: ${msg.subject}`,
      });
    } else if (dispatch.status === 'PENDING_CONFIG') {
      job.status = 'FAILED';
      job.lastError = dispatch.errorMessage;
      msg.deliveryStatus = 'PENDING_CONFIG';
      msg.errorCode = dispatch.errorCode;
      msg.errorMessage = dispatch.errorMessage;
      msg.updatedAt = now;
      pendingConfig++;
    } else {
      job.status = job.attemptCount >= job.maxAttempts ? 'FAILED' : 'PENDING';
      job.lastError = dispatch.errorMessage;
      msg.deliveryStatus = 'FAILED';
      msg.retryCount += 1;
      msg.errorCode = dispatch.errorCode;
      msg.errorMessage = dispatch.errorMessage;
      msg.updatedAt = now;
      failed++;
    }

    mirrorScheduledJob(job);
    mirrorMessageSnapshot(msg);
  }

  return { processed, sent, failed, pendingConfig };
}

export function mountEmailRoutes(router: Router, deps: EmailRouteDeps): void {
  const { requireAuth, resolveEffectiveOrg } = deps;

  // Bootstrap endpoint: real counts, templates, signatures, authorized senders, diagnostics, rules
  router.get('/email/bootstrap', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canAccessEmailModule(actor, 'view')) {
        res.status(403).json({ ok: false, code: 'FORBIDDEN', error: 'Email module access denied.' });
        return;
      }
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      surfaceExpiredSnoozedMessages(db, orgId);
      saveErpStore(db);

      const state = ensureEmailState(db);
      const { counts, analytics } = computeFolderCountsAndAnalytics(db, orgId, actor.id);
      const authorizedSenders = getAuthorizedSendersForUser(db, orgId, actor);
      const templates = state.templates.filter((t) => t.organisation_id === orgId && t.active);
      const signatures = state.signatures.filter(
        (s) =>
          s.organisation_id === orgId &&
          (s.scope === 'ORGANISATION' ||
            s.scope === 'DEPARTMENT' ||
            s.ownerUserId === actor.id ||
            isEmailAdmin(actor))
      );
      const notificationRules = state.notificationRules.filter(
        (r) => r.organisation_id === orgId
      );
      const syncCheckpoints = state.syncCheckpoints.filter((c) => c.organisation_id === orgId);
      const allIdentities = isEmailAdmin(actor)
        ? state.senderIdentities.filter((i) => i.organisation_id === orgId)
        : authorizedSenders;

      res.json({
        ok: true,
        organisationId: orgId,
        isAdmin: isEmailAdmin(actor),
        folderCounts: counts,
        analytics,
        diagnostics: getEmailProviderDiagnostics(),
        authorizedSenders,
        senderIdentities: allIdentities,
        templates,
        signatures,
        notificationRules,
        syncCheckpoints,
      });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Searchable, filterable, sortable message list
  router.get('/email/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canAccessEmailModule(actor, 'view')) {
        res.status(403).json({ ok: false, code: 'FORBIDDEN', error: 'Email module access denied.' });
        return;
      }
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      if (surfaceExpiredSnoozedMessages(db, orgId)) {
        saveErpStore(db);
      }

      const folderRaw = String(req.query.folder || 'INBOX').toUpperCase() as EmailFolder;
      const folder: EmailFolder = VALID_FOLDERS.includes(folderRaw) ? folderRaw : 'INBOX';
      const q = String(req.query.q || '').trim().toLowerCase();
      const fromFilter = String(req.query.from || '').trim().toLowerCase();
      const toFilter = String(req.query.to || '').trim().toLowerCase();
      const categoryFilter = String(req.query.category || '').trim().toUpperCase();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();
      const hasAttachment = req.query.hasAttachment === '1' || req.query.hasAttachment === 'true';
      const unreadOnly = req.query.unread === '1' || req.query.unread === 'true';
      const starredOnly = req.query.starred === '1' || req.query.starred === 'true';
      const importantOnly = req.query.important === '1' || req.query.important === 'true';
      const sort = String(req.query.sort || 'newest').toLowerCase();
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '30'), 10) || 30));

      const state = ensureEmailState(db);
      let items = state.messages.filter((m) => m.organisation_id === orgId);

      if (folder === 'STARRED') {
        items = items.filter((m) => m.isStarred && m.folder !== 'TRASH' && m.folder !== 'SPAM');
      } else if (folder === 'IMPORTANT') {
        items = items.filter((m) => m.isImportant && m.folder !== 'TRASH' && m.folder !== 'SPAM');
      } else {
        items = items.filter((m) => m.folder === folder);
      }

      if (q) {
        items = items.filter((m) => {
          const toStr = m.toRecipients.map((r) => `${r.name || ''} ${r.email}`).join(' ').toLowerCase();
          const ccStr = m.ccRecipients.map((r) => `${r.name || ''} ${r.email}`).join(' ').toLowerCase();
          return (
            m.subject.toLowerCase().includes(q) ||
            m.fromAddress.toLowerCase().includes(q) ||
            m.fromName.toLowerCase().includes(q) ||
            m.bodyText.toLowerCase().includes(q) ||
            toStr.includes(q) ||
            ccStr.includes(q) ||
            (m.linkedDocRef || '').toLowerCase().includes(q)
          );
        });
      }
      if (fromFilter) {
        items = items.filter(
          (m) =>
            m.fromAddress.toLowerCase().includes(fromFilter) ||
            m.fromName.toLowerCase().includes(fromFilter)
        );
      }
      if (toFilter) {
        items = items.filter((m) =>
          [...m.toRecipients, ...m.ccRecipients].some(
            (r) =>
              r.email.toLowerCase().includes(toFilter) ||
              (r.name || '').toLowerCase().includes(toFilter)
          )
        );
      }
      if (categoryFilter && VALID_TEMPLATE_CATEGORIES.has(categoryFilter as EmailTemplateCategory)) {
        items = items.filter((m) => m.category === categoryFilter);
      }
      if (dateFrom) {
        const ms = new Date(dateFrom).getTime();
        if (Number.isFinite(ms)) {
          items = items.filter(
            (m) => new Date(m.sentAt || m.receivedAt || m.createdAt).getTime() >= ms
          );
        }
      }
      if (dateTo) {
        const ms = new Date(dateTo).getTime() + 86400000 - 1;
        if (Number.isFinite(ms)) {
          items = items.filter(
            (m) => new Date(m.sentAt || m.receivedAt || m.createdAt).getTime() <= ms
          );
        }
      }
      if (hasAttachment) items = items.filter((m) => m.hasAttachments || m.attachments.length > 0);
      if (unreadOnly) items = items.filter((m) => !m.isRead);
      if (starredOnly) items = items.filter((m) => m.isStarred);
      if (importantOnly) items = items.filter((m) => m.isImportant);

      items.sort((a, b) => {
        if (sort === 'oldest') {
          return (a.sentAt || a.receivedAt || a.createdAt).localeCompare(
            b.sentAt || b.receivedAt || b.createdAt
          );
        }
        if (sort === 'sender') {
          return a.fromName.localeCompare(b.fromName);
        }
        if (sort === 'subject') {
          return a.subject.localeCompare(b.subject);
        }
        return (b.sentAt || b.receivedAt || b.createdAt).localeCompare(
          a.sentAt || a.receivedAt || a.createdAt
        );
      });

      const total = items.length;
      const start = (page - 1) * limit;
      const pageItems = items.slice(start, start + limit);
      const { counts } = computeFolderCountsAndAnalytics(db, orgId, actor.id);

      res.json({
        ok: true,
        folder,
        total,
        page,
        limit,
        folderCounts: counts,
        messages: pageItems,
      });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Single message (strict org isolation)
  router.get('/email/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const msg = state.messages.find(
        (m) => m.id === req.params.id && m.organisation_id === orgId
      );
      if (!msg) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Email message not found.' });
        return;
      }
      res.json({ ok: true, message: { ...msg, bodyHtml: sanitizeEmailHtml(msg.bodyHtml) } });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Conversation thread (strict org isolation)
  router.get('/email/threads/:threadId', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const threadMsgs = state.messages
        .filter((m) => m.threadId === req.params.threadId && m.organisation_id === orgId)
        .sort((a, b) =>
          (a.sentAt || a.receivedAt || a.createdAt).localeCompare(
            b.sentAt || b.receivedAt || b.createdAt
          )
        )
        .map((m) => ({ ...m, bodyHtml: sanitizeEmailHtml(m.bodyHtml) }));

      if (threadMsgs.length === 0) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Conversation thread not found.' });
        return;
      }
      res.json({ ok: true, threadId: req.params.threadId, messages: threadMsgs });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // ERP Contact & Directory autocomplete (RBAC & privacy filtered)
  router.get('/email/directory', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const q = String(req.query.q || '');
      const canViewHr = checkUserPrivilege(actor, 'hcm', 'view');
      const canViewVendors = checkUserPrivilege(actor, 'mm', 'view');
      const canViewCustomers = checkUserPrivilege(actor, 'sd', 'view');
      const contacts = buildDirectoryContacts(
        db,
        orgId,
        actor,
        q,
        canViewHr,
        canViewVendors,
        canViewCustomers
      );
      res.json({ ok: true, contacts });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Send or Schedule Email (real provider only — NEVER fakes Sent status)
  router.post('/email/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canAccessEmailModule(actor, 'create')) {
        res.status(403).json({ ok: false, code: 'FORBIDDEN', error: 'Not authorised to send emails.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      const state = ensureEmailState(db);

      // Idempotency check (prevents duplicate sends on double-click or network retry)
      const idempotencyKey = stripHeaderInjection(String(body.idempotencyKey || ''), 120) || generateEmailId('idem');
      const existingByKey = state.messages.find(
        (m) =>
          m.organisation_id === orgId &&
          m.idempotencyKey === idempotencyKey &&
          (m.deliveryStatus === 'SENT' || m.deliveryStatus === 'SCHEDULED' || m.deliveryStatus === 'SENDING')
      );
      if (existingByKey) {
        res.json({
          ok: true,
          deduplicated: true,
          status: existingByKey.deliveryStatus,
          message: existingByKey,
        });
        return;
      }

      // Enforce backend sender authorisation
      const requestedFrom = String(body.fromAddress || actor.email || '').trim();
      const senderIdentity = assertAuthorizedSender(db, orgId, actor, requestedFrom);

      // Validate and deduplicate recipients
      const { to, cc, bcc, duplicatesRemoved } = validateAndDeduplicateRecipients(
        body.toRecipients,
        body.ccRecipients,
        body.bccRecipients
      );

      const subject = stripHeaderInjection(String(body.subject || ''), 240);
      if (!subject) {
        throw new EmailGuardError(400, 'SUBJECT_REQUIRED', 'Email subject is required before sending.');
      }

      const rawHtml = String(body.bodyHtml || '');
      const rawText = String(body.bodyText || '');
      const sanitizedHtml = sanitizeEmailHtml(rawHtml || `<p>${rawText.replace(/\n/g, '<br/>')}</p>`);
      const bodyText = rawText.trim() ? rawText.trim() : htmlToPlainText(sanitizedHtml);
      if (!bodyText && !sanitizedHtml) {
        throw new EmailGuardError(400, 'BODY_REQUIRED', 'Email body cannot be empty.');
      }

      const linkInspection = inspectEmailLinks(sanitizedHtml);
      const categoryRaw = String(body.category || 'GENERAL').toUpperCase() as EmailTemplateCategory;
      const category: EmailTemplateCategory = VALID_TEMPLATE_CATEGORIES.has(categoryRaw)
        ? categoryRaw
        : 'GENERAL';

      // Verify attachments belong strictly to orgId
      const attachmentIds = Array.isArray(body.attachmentIds)
        ? body.attachmentIds.map((x) => String(x)).filter(Boolean)
        : [];
      const linkedAttachments: EmailAttachmentMeta[] = [];
      for (const attId of attachmentIds) {
        const meta = state.attachments.find((a) => a.id === attId && a.organisation_id === orgId);
        if (!meta) {
          throw new EmailGuardError(404, 'ATTACHMENT_NOT_FOUND', `Attachment "${attId}" not found in this organisation.`);
        }
        linkedAttachments.push(meta);
      }

      // Thread continuity (Reply / Reply All / Forward)
      const inReplyTo = body.inReplyTo ? stripHeaderInjection(String(body.inReplyTo), 240) : undefined;
      const referencesHeaders = Array.isArray(body.referencesHeaders)
        ? body.referencesHeaders.map((r) => stripHeaderInjection(String(r), 240)).filter(Boolean)
        : inReplyTo
          ? [inReplyTo]
          : [];
      let threadId = body.threadId ? String(body.threadId).trim() : '';
      if (threadId) {
        const existingInThread = state.messages.find(
          (m) => m.threadId === threadId && m.organisation_id === orgId
        );
        if (!existingInThread) {
          threadId = generateEmailId('emthr');
        }
      } else {
        threadId = generateEmailId('emthr');
      }

      const now = new Date().toISOString();
      const msgId = generateEmailId('emmsg');
      const rfcMessageId = generateRfcMessageId(senderIdentity.emailAddress.split('@')[1] || 'dharmendra-erp.local');
      const draftId = body.draftId ? String(body.draftId) : undefined;
      const scheduledForRaw = body.scheduledFor ? String(body.scheduledFor).trim() : '';
      const scheduledMs = scheduledForRaw ? new Date(scheduledForRaw).getTime() : NaN;
      const isScheduled = Boolean(scheduledForRaw && Number.isFinite(scheduledMs) && scheduledMs > Date.now() + 5000);

      // Link attachment metadata to message
      for (const att of linkedAttachments) {
        att.messageId = msgId;
      }

      const baseMessage: EmailMessageRecord = {
        id: msgId,
        organisation_id: orgId,
        threadId,
        folder: isScheduled ? 'SCHEDULED' : 'DRAFTS',
        direction: 'OUTBOUND',
        deliveryStatus: isScheduled ? 'SCHEDULED' : 'SENDING',
        fromAddress: senderIdentity.emailAddress,
        fromName: stripHeaderInjection(String(body.fromName || senderIdentity.displayName), 120),
        authorizedSenderUserId: actor.id,
        toRecipients: to,
        ccRecipients: cc,
        bccRecipients: bcc,
        replyTo: body.replyTo && isValidEmailAddress(String(body.replyTo))
          ? normalizeEmailAddress(String(body.replyTo))
          : senderIdentity.emailAddress,
        subject,
        bodyHtml: sanitizedHtml,
        bodyText,
        snippet: buildMessageSnippet(bodyText),
        rfcMessageId,
        inReplyTo,
        referencesHeaders,
        idempotencyKey,
        retryCount: 0,
        isRead: true,
        isStarred: false,
        isImportant: Boolean(body.isImportant),
        hasAttachments: linkedAttachments.length > 0,
        attachments: linkedAttachments,
        labels: [],
        category,
        linkedModule: body.linkedModule ? String(body.linkedModule).slice(0, 40) : undefined,
        linkedDocRef: body.linkedDocRef ? String(body.linkedDocRef).slice(0, 80) : undefined,
        scheduledFor: isScheduled ? new Date(scheduledMs).toISOString() : undefined,
        securityFlags: {
          hasExternalLinks: linkInspection.hasExternalLinks,
          suspiciousLinkCount: linkInspection.suspiciousLinkCount,
          sanitizedHtml: true,
          spfStatus: 'UNVERIFIED',
          dkimStatus: 'UNVERIFIED',
          dmarcStatus: 'UNVERIFIED',
        },
        ownerUserId: actor.id,
        createdAt: now,
        updatedAt: now,
      };

      // Update recent contacts for quick future selection
      upsertRecentContacts(db, orgId, actor.id, [...to, ...cc, ...bcc]);

      // Remove draft if sending from one
      if (draftId) {
        state.drafts = state.drafts.filter(
          (d) => !(d.id === draftId && d.organisation_id === orgId && d.ownerUserId === actor.id)
        );
      }

      if (isScheduled) {
        state.messages.unshift(baseMessage);
        const job: EmailScheduledJob = {
          id: generateEmailId('emjob'),
          organisation_id: orgId,
          ownerUserId: actor.id,
          messageId: msgId,
          draftId,
          scheduledFor: new Date(scheduledMs).toISOString(),
          status: 'PENDING',
          attemptCount: 0,
          maxAttempts: 3,
          idempotencyKey,
          createdAt: now,
          updatedAt: now,
        };
        state.scheduledJobs.unshift(job);
        appendEmailAudit(db, {
          orgId,
          actor,
          action: 'EMAIL_SCHEDULED',
          targetId: msgId,
          summary: `Scheduled email "${subject}" for ${job.scheduledFor} (${to.length} recipient(s))`,
          metadata: { duplicatesRemoved },
        });
        saveErpStore(db);
        mirrorMessageSnapshot(baseMessage);
        mirrorScheduledJob(job);
        res.status(201).json({
          ok: true,
          status: 'SCHEDULED',
          duplicatesRemoved,
          message: baseMessage,
          scheduledJob: job,
        });
        return;
      }

      // Read attachment binaries for real provider delivery
      const attachmentPayloads: Array<{ fileName: string; mimeType: string; content: Buffer }> = [];
      for (const att of linkedAttachments) {
        const buf = await readEmailAttachmentBinary(att);
        if (!buf) {
          throw new EmailGuardError(
            500,
            'ATTACHMENT_READ_ERROR',
            `Could not read stored binary for attachment "${att.fileName}".`
          );
        }
        attachmentPayloads.push({
          fileName: att.fileName,
          mimeType: att.mimeType,
          content: buf,
        });
      }

      // Dispatch through real configured provider (Gmail API v1 or SMTP)
      const dispatch = await dispatchRealEmail({
        fromName: baseMessage.fromName,
        fromAddress: baseMessage.fromAddress,
        to,
        cc,
        bcc,
        replyTo: baseMessage.replyTo,
        subject,
        bodyHtml: sanitizedHtml,
        bodyText,
        rfcMessageId,
        inReplyTo,
        references: referencesHeaders,
        attachments: attachmentPayloads,
      });

      const finishedAt = new Date().toISOString();
      baseMessage.providerUsed = dispatch.provider;
      baseMessage.updatedAt = finishedAt;

      if (dispatch.ok && dispatch.providerMessageId) {
        baseMessage.folder = 'SENT';
        baseMessage.deliveryStatus = 'SENT';
        baseMessage.providerMessageId = dispatch.providerMessageId;
        baseMessage.providerThreadId = dispatch.providerThreadId;
        baseMessage.sentAt = finishedAt;
        state.messages.unshift(baseMessage);

        appendEmailAudit(db, {
          orgId,
          actor,
          action: 'EMAIL_SENT',
          targetId: msgId,
          summary: `Sent email "${subject}" via ${dispatch.provider} to ${to.map((r) => r.email).join(', ')}`,
          metadata: {
            provider: dispatch.provider,
            providerMessageId: dispatch.providerMessageId,
            attachmentCount: linkedAttachments.length,
            duplicatesRemoved,
          },
        });
        saveErpStore(db);
        mirrorMessageSnapshot(baseMessage);

        res.json({
          ok: true,
          status: 'SENT',
          provider: dispatch.provider,
          duplicatesRemoved,
          message: baseMessage,
        });
        return;
      }

      // Provider unconfigured or rejected — NEVER fake Sent status
      baseMessage.folder = 'DRAFTS';
      baseMessage.deliveryStatus = dispatch.status; // FAILED or PENDING_CONFIG
      baseMessage.errorCode = dispatch.errorCode;
      baseMessage.errorMessage = dispatch.errorMessage;
      state.messages.unshift(baseMessage);

      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_SEND_FAILED',
        targetId: msgId,
        summary: `Email "${subject}" was NOT sent (${dispatch.status}): ${dispatch.errorMessage || ''}`,
        metadata: { code: dispatch.errorCode || 'UNKNOWN' },
      });
      saveErpStore(db);
      mirrorMessageSnapshot(baseMessage);

      const httpStatus = dispatch.status === 'PENDING_CONFIG' ? 503 : 502;
      res.status(httpStatus).json({
        ok: false,
        status: dispatch.status,
        code: dispatch.errorCode || 'EMAIL_DELIVERY_FAILED',
        error: dispatch.errorMessage || 'Email provider did not confirm delivery.',
        message: baseMessage,
      });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Retry failed or pending-config message
  router.post('/email/messages/:id/retry', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const msg = state.messages.find(
        (m) => m.id === req.params.id && m.organisation_id === orgId
      );
      if (!msg) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Message not found.' });
        return;
      }
      if (msg.deliveryStatus === 'SENT') {
        res.json({ ok: true, deduplicated: true, status: 'SENT', message: msg });
        return;
      }
      // Verify current user is still authorised for sender address
      assertAuthorizedSender(db, orgId, actor, msg.fromAddress);

      const attachmentPayloads: Array<{ fileName: string; mimeType: string; content: Buffer }> = [];
      for (const att of msg.attachments) {
        const buf = await readEmailAttachmentBinary(att, msg.providerMessageId);
        if (buf) {
          attachmentPayloads.push({ fileName: att.fileName, mimeType: att.mimeType, content: buf });
        }
      }

      const dispatch = await dispatchRealEmail({
        fromName: msg.fromName,
        fromAddress: msg.fromAddress,
        to: msg.toRecipients,
        cc: msg.ccRecipients,
        bcc: msg.bccRecipients,
        replyTo: msg.replyTo,
        subject: msg.subject,
        bodyHtml: msg.bodyHtml,
        bodyText: msg.bodyText,
        rfcMessageId: msg.rfcMessageId,
        inReplyTo: msg.inReplyTo,
        references: msg.referencesHeaders,
        attachments: attachmentPayloads,
      });

      const now = new Date().toISOString();
      msg.retryCount += 1;
      msg.providerUsed = dispatch.provider;
      msg.updatedAt = now;

      if (dispatch.ok && dispatch.providerMessageId) {
        msg.folder = 'SENT';
        msg.deliveryStatus = 'SENT';
        msg.providerMessageId = dispatch.providerMessageId;
        msg.providerThreadId = dispatch.providerThreadId || msg.providerThreadId;
        msg.sentAt = now;
        msg.errorCode = undefined;
        msg.errorMessage = undefined;
        appendEmailAudit(db, {
          orgId,
          actor,
          action: 'EMAIL_SENT',
          targetId: msg.id,
          summary: `Retried email delivered via ${dispatch.provider}: ${msg.subject}`,
        });
        saveErpStore(db);
        mirrorMessageSnapshot(msg);
        res.json({ ok: true, status: 'SENT', message: msg });
        return;
      }

      msg.deliveryStatus = dispatch.status;
      msg.errorCode = dispatch.errorCode;
      msg.errorMessage = dispatch.errorMessage;
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_SEND_FAILED',
        targetId: msg.id,
        summary: `Retry failed for "${msg.subject}": ${dispatch.errorMessage || ''}`,
      });
      saveErpStore(db);
      mirrorMessageSnapshot(msg);

      res.status(dispatch.status === 'PENDING_CONFIG' ? 503 : 502).json({
        ok: false,
        status: dispatch.status,
        code: dispatch.errorCode || 'RETRY_FAILED',
        error: dispatch.errorMessage || 'Retry failed.',
        message: msg,
      });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Single message action (read/unread/star/important/archive/move/delete/restore/snooze/permanent_delete)
  router.post('/email/messages/:id/action', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const action = String(req.body?.action || '').toLowerCase();
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const idx = state.messages.findIndex(
        (m) => m.id === req.params.id && m.organisation_id === orgId
      );
      if (idx === -1) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Message not found.' });
        return;
      }
      const msg = state.messages[idx];
      const now = new Date().toISOString();

      switch (action) {
        case 'read':
          msg.isRead = true;
          break;
        case 'unread':
          msg.isRead = false;
          break;
        case 'star':
          msg.isStarred = true;
          break;
        case 'unstar':
          msg.isStarred = false;
          break;
        case 'important':
          msg.isImportant = true;
          break;
        case 'unimportant':
          msg.isImportant = false;
          break;
        case 'archive':
          msg.previousFolder = msg.folder;
          msg.folder = 'ARCHIVE';
          break;
        case 'spam':
          msg.previousFolder = msg.folder;
          msg.folder = 'SPAM';
          break;
        case 'move': {
          const target = String(req.body?.folder || '').toUpperCase() as EmailFolder;
          if (!VALID_FOLDERS.includes(target)) {
            throw new EmailGuardError(400, 'INVALID_FOLDER', `Unknown folder "${target}".`);
          }
          msg.previousFolder = msg.folder;
          msg.folder = target;
          if (target === 'TRASH') msg.trashedAt = now;
          break;
        }
        case 'delete':
        case 'trash':
          msg.previousFolder = msg.folder;
          msg.folder = 'TRASH';
          msg.trashedAt = now;
          break;
        case 'restore':
          msg.folder =
            msg.previousFolder && msg.previousFolder !== 'TRASH' ? msg.previousFolder : 'INBOX';
          msg.trashedAt = undefined;
          break;
        case 'snooze': {
          const until = String(req.body?.snoozedUntil || '').trim();
          const ms = new Date(until).getTime();
          if (!until || !Number.isFinite(ms) || ms <= Date.now()) {
            throw new EmailGuardError(400, 'INVALID_SNOOZE', 'Provide a valid future snooze date/time.');
          }
          msg.previousFolder = msg.folder;
          msg.folder = 'SNOOZED';
          msg.snoozedUntil = new Date(ms).toISOString();
          break;
        }
        case 'unsnooze':
          msg.folder =
            msg.previousFolder && msg.previousFolder !== 'SNOOZED' ? msg.previousFolder : 'INBOX';
          msg.snoozedUntil = undefined;
          break;
        case 'permanent_delete': {
          for (const att of msg.attachments) {
            await deleteEmailAttachmentBinary(att);
            state.attachments = state.attachments.filter((a) => a.id !== att.id);
          }
          state.messages.splice(idx, 1);
          appendEmailAudit(db, {
            orgId,
            actor,
            action: 'EMAIL_FOLDER_MOVED',
            targetId: msg.id,
            summary: `Permanently deleted message: ${msg.subject}`,
          });
          saveErpStore(db);
          res.json({ ok: true, deleted: true, id: msg.id });
          return;
        }
        default:
          throw new EmailGuardError(400, 'INVALID_ACTION', `Unsupported message action "${action}".`);
      }

      msg.updatedAt = now;
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_FOLDER_MOVED',
        targetId: msg.id,
        summary: `Message action "${action}" applied to "${msg.subject}"`,
      });
      saveErpStore(db);
      mirrorMessageSnapshot(msg);
      res.json({ ok: true, message: msg });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Bulk message actions
  router.post('/email/messages/bulk', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(Boolean) : [];
      const action = String(req.body?.action || '').toLowerCase();
      if (ids.length === 0) {
        throw new EmailGuardError(400, 'NO_SELECTION', 'Select at least one message.');
      }
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const idSet = new Set(ids);
      const now = new Date().toISOString();
      let updated = 0;

      for (const msg of state.messages) {
        if (msg.organisation_id !== orgId || !idSet.has(msg.id)) continue;
        if (action === 'read') msg.isRead = true;
        else if (action === 'unread') msg.isRead = false;
        else if (action === 'star') msg.isStarred = true;
        else if (action === 'unstar') msg.isStarred = false;
        else if (action === 'important') msg.isImportant = true;
        else if (action === 'archive') {
          msg.previousFolder = msg.folder;
          msg.folder = 'ARCHIVE';
        } else if (action === 'spam') {
          msg.previousFolder = msg.folder;
          msg.folder = 'SPAM';
        } else if (action === 'delete' || action === 'trash') {
          msg.previousFolder = msg.folder;
          msg.folder = 'TRASH';
          msg.trashedAt = now;
        } else if (action === 'restore') {
          msg.folder =
            msg.previousFolder && msg.previousFolder !== 'TRASH' ? msg.previousFolder : 'INBOX';
          msg.trashedAt = undefined;
        } else {
          throw new EmailGuardError(400, 'INVALID_ACTION', `Unsupported bulk action "${action}".`);
        }
        msg.updatedAt = now;
        mirrorMessageSnapshot(msg);
        updated++;
      }

      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_BULK_ACTION',
        summary: `Bulk action "${action}" applied to ${updated} message(s).`,
        metadata: { action, updated },
      });
      saveErpStore(db);
      res.json({ ok: true, updated });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Empty Trash with explicit confirmation
  router.post('/email/trash/empty', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (req.body?.confirm !== true) {
        throw new EmailGuardError(400, 'CONFIRMATION_REQUIRED', 'Explicit confirmation is required to empty Trash.');
      }
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const toRemove = state.messages.filter(
        (m) => m.organisation_id === orgId && m.folder === 'TRASH'
      );
      for (const msg of toRemove) {
        for (const att of msg.attachments) {
          await deleteEmailAttachmentBinary(att);
          state.attachments = state.attachments.filter((a) => a.id !== att.id);
        }
      }
      state.messages = state.messages.filter(
        (m) => !(m.organisation_id === orgId && m.folder === 'TRASH')
      );
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_BULK_ACTION',
        summary: `Emptied Trash (${toRemove.length} message(s) permanently deleted).`,
      });
      saveErpStore(db);
      res.json({ ok: true, deletedCount: toRemove.length });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Drafts CRUD (autosave + recovery)
  router.get('/email/drafts', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const drafts = ensureEmailState(db)
        .drafts.filter((d) => d.organisation_id === orgId && d.ownerUserId === actor.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      res.json({ ok: true, drafts });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/drafts', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const now = new Date().toISOString();
      const requestedId = body.id ? String(body.id) : '';

      let draft = requestedId
        ? state.drafts.find(
            (d) => d.id === requestedId && d.organisation_id === orgId && d.ownerUserId === actor.id
          )
        : undefined;

      const bodyHtml = sanitizeEmailHtml(String(body.bodyHtml || ''));
      const bodyText = String(body.bodyText || '').trim() || htmlToPlainText(bodyHtml);

      if (draft) {
        draft.fromAddress = normalizeEmailAddress(String(body.fromAddress || draft.fromAddress || actor.email || ''));
        draft.fromName = stripHeaderInjection(String(body.fromName || draft.fromName || actor.name || ''), 120);
        draft.toRecipients = Array.isArray(body.toRecipients) ? body.toRecipients : draft.toRecipients;
        draft.ccRecipients = Array.isArray(body.ccRecipients) ? body.ccRecipients : draft.ccRecipients;
        draft.bccRecipients = Array.isArray(body.bccRecipients) ? body.bccRecipients : draft.bccRecipients;
        draft.subject = stripHeaderInjection(String(body.subject ?? draft.subject), 240);
        draft.bodyHtml = bodyHtml;
        draft.bodyText = bodyText;
        draft.signatureId = body.signatureId ? String(body.signatureId) : undefined;
        draft.templateId = body.templateId ? String(body.templateId) : undefined;
        draft.attachmentIds = Array.isArray(body.attachmentIds)
          ? body.attachmentIds.map(String)
          : draft.attachmentIds;
        draft.scheduledFor = body.scheduledFor ? String(body.scheduledFor) : undefined;
        draft.autosaveVersion += 1;
        draft.updatedAt = now;
      } else {
        draft = {
          id: requestedId || generateEmailId('emdrf'),
          organisation_id: orgId,
          ownerUserId: actor.id,
          ownerEmail: normalizeEmailAddress(actor.email || ''),
          threadId: body.threadId ? String(body.threadId) : undefined,
          replyMode: (body.replyMode as EmailDraftRecord['replyMode']) || 'NEW',
          replyToMessageId: body.replyToMessageId ? String(body.replyToMessageId) : undefined,
          inReplyTo: body.inReplyTo ? String(body.inReplyTo) : undefined,
          referencesHeaders: Array.isArray(body.referencesHeaders)
            ? body.referencesHeaders.map(String)
            : [],
          fromAddress: normalizeEmailAddress(String(body.fromAddress || actor.email || '')),
          fromName: stripHeaderInjection(String(body.fromName || actor.name || ''), 120),
          toRecipients: Array.isArray(body.toRecipients) ? body.toRecipients : [],
          ccRecipients: Array.isArray(body.ccRecipients) ? body.ccRecipients : [],
          bccRecipients: Array.isArray(body.bccRecipients) ? body.bccRecipients : [],
          subject: stripHeaderInjection(String(body.subject || ''), 240),
          bodyHtml,
          bodyText,
          signatureId: body.signatureId ? String(body.signatureId) : undefined,
          templateId: body.templateId ? String(body.templateId) : undefined,
          attachmentIds: Array.isArray(body.attachmentIds) ? body.attachmentIds.map(String) : [],
          linkedModule: body.linkedModule ? String(body.linkedModule) : undefined,
          linkedDocRef: body.linkedDocRef ? String(body.linkedDocRef) : undefined,
          scheduledFor: body.scheduledFor ? String(body.scheduledFor) : undefined,
          idempotencyKey: stripHeaderInjection(String(body.idempotencyKey || ''), 120) || generateEmailId('idem'),
          autosaveVersion: 1,
          createdAt: now,
          updatedAt: now,
        };
        state.drafts.unshift(draft);
      }

      saveErpStore(db);
      void mirrorEmailRowToPostgres(
        'email_drafts',
        {
          id: draft.id,
          organisation_id: draft.organisation_id,
          owner_user_id: draft.ownerUserId,
          owner_email: draft.ownerEmail,
          thread_id: draft.threadId ?? null,
          reply_mode: draft.replyMode ?? 'NEW',
          reply_to_message_id: draft.replyToMessageId ?? null,
          in_reply_to: draft.inReplyTo ?? null,
          references_headers: draft.referencesHeaders,
          from_address: draft.fromAddress,
          from_name: draft.fromName,
          to_recipients: draft.toRecipients,
          cc_recipients: draft.ccRecipients,
          bcc_recipients: draft.bccRecipients,
          subject: draft.subject,
          body_html: draft.bodyHtml,
          body_text: draft.bodyText,
          signature_id: draft.signatureId ?? null,
          template_id: draft.templateId ?? null,
          attachment_ids: draft.attachmentIds,
          scheduled_for: draft.scheduledFor ?? null,
          idempotency_key: draft.idempotencyKey,
          autosave_version: draft.autosaveVersion,
          created_at: draft.createdAt,
          updated_at: draft.updatedAt,
        },
        'id'
      );
      res.json({ ok: true, draft });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.delete('/email/drafts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const before = state.drafts.length;
      state.drafts = state.drafts.filter(
        (d) => !(d.id === req.params.id && d.organisation_id === orgId && d.ownerUserId === actor.id)
      );
      if (state.drafts.length === before) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Draft not found.' });
        return;
      }
      saveErpStore(db);
      res.json({ ok: true, deleted: true });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Attachment upload (base64 JSON up to 10 MB; strict ext/MIME/magic-byte validation + org isolation)
  router.post('/email/attachments', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canAccessEmailModule(actor, 'create')) {
        res.status(403).json({ ok: false, code: 'FORBIDDEN', error: 'Upload permission denied.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const fileName = String(body.fileName || '').trim();
      const mimeType = String(body.mimeType || 'application/octet-stream').trim();
      const contentBase64 = String(body.contentBase64 || '').trim();
      if (!fileName || !contentBase64) {
        throw new EmailGuardError(400, 'MISSING_FILE', 'fileName and contentBase64 are required.');
      }

      const cleanedBase64 = contentBase64.includes(',') ? contentBase64.split(',')[1] : contentBase64;
      const estimatedBytes = Math.floor((cleanedBase64.length * 3) / 4);
      if (estimatedBytes > MAX_ATTACHMENT_BYTES + 1024) {
        throw new EmailGuardError(413, 'FILE_TOO_LARGE', 'Attachment exceeds the 10 MB per-file security limit.');
      }

      const buffer = Buffer.from(cleanedBase64, 'base64');
      const allowZip = Boolean(body.allowZip !== false);
      const validation = validateAttachmentUpload({
        fileName,
        mimeType,
        sizeBytes: buffer.length,
        allowZip,
      });
      if (validation.ok === false) {
        throw new EmailGuardError(400, 'INVALID_ATTACHMENT', validation.error);
      }

      if (!validateAttachmentMagicBytes(buffer, validation.ext)) {
        throw new EmailGuardError(
          400,
          'MAGIC_BYTE_MISMATCH',
          `File content does not match the declared "${validation.ext}" format and was rejected for security.`
        );
      }

      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const attId = generateEmailId('ematt');
      const stored = await storeEmailAttachmentBinary({
        orgId,
        attachmentId: attId,
        safeFileName: validation.safeName,
        mimeType,
        buffer,
      });

      const meta: EmailAttachmentMeta = {
        id: attId,
        organisation_id: orgId,
        draftId: body.draftId ? String(body.draftId) : undefined,
        fileName: validation.safeName,
        mimeType: mimeType || 'application/octet-stream',
        sizeBytes: buffer.length,
        sha256,
        storageBackend: stored.storageBackend,
        storagePath: stored.storagePath,
        uploadedByUserId: actor.id,
        uploadedByName: actor.name,
        scanStatus: 'VERIFIED',
        createdAt: new Date().toISOString(),
      };

      const db = getErpStoreSync();
      ensureEmailState(db).attachments.unshift(meta);
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_ATTACHMENT_UPLOADED',
        targetId: attId,
        summary: `Uploaded verified attachment "${meta.fileName}" (${meta.sizeBytes} bytes, ${meta.storageBackend})`,
      });
      saveErpStore(db);
      void mirrorEmailRowToPostgres(
        'email_attachments',
        {
          id: meta.id,
          organisation_id: meta.organisation_id,
          draft_id: meta.draftId ?? null,
          file_name: meta.fileName,
          mime_type: meta.mimeType,
          size_bytes: meta.sizeBytes,
          sha256: meta.sha256,
          storage_backend: meta.storageBackend,
          storage_path: meta.storagePath,
          uploaded_by_user_id: meta.uploadedByUserId,
          uploaded_by_name: meta.uploadedByName,
          scan_status: meta.scanStatus,
          created_at: meta.createdAt,
        },
        'id'
      );

      res.status(201).json({ ok: true, attachment: meta });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Attachment secure download / inline preview (strict org isolation + nosniff)
  router.get('/email/attachments/:id/download', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const meta = state.attachments.find(
        (a) => a.id === req.params.id && a.organisation_id === orgId
      );
      if (!meta) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Attachment not found.' });
        return;
      }
      const parentMsg = meta.messageId
        ? state.messages.find((m) => m.id === meta.messageId && m.organisation_id === orgId)
        : undefined;
      const buf = await readEmailAttachmentBinary(meta, parentMsg?.providerMessageId);
      if (!buf) {
        res.status(404).json({ ok: false, code: 'BINARY_MISSING', error: 'Attachment binary is unavailable.' });
        return;
      }

      const inlineRequested = req.query.preview === '1';
      const safeExt = path.extname(meta.fileName).toLowerCase();
      const safeInline = inlineRequested && ['.png', '.jpg', '.jpeg', '.pdf', '.txt'].includes(safeExt);
      const safeHeaderName = meta.fileName.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${safeInline ? 'inline' : 'attachment'}; filename="${safeHeaderName}"`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_ATTACHMENT_DOWNLOADED',
        targetId: meta.id,
        summary: `Downloaded attachment "${meta.fileName}"`,
      });
      saveErpStore(db);
      res.send(buf);
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.delete('/email/attachments/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const idx = state.attachments.findIndex(
        (a) => a.id === req.params.id && a.organisation_id === orgId
      );
      if (idx === -1) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Attachment not found.' });
        return;
      }
      const meta = state.attachments[idx];
      if (meta.messageId) {
        throw new EmailGuardError(
          409,
          'ATTACHMENT_LOCKED',
          'Cannot delete an attachment belonging to a sent/received email record.'
        );
      }
      await deleteEmailAttachmentBinary(meta);
      state.attachments.splice(idx, 1);
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_ATTACHMENT_DELETED',
        targetId: meta.id,
        summary: `Deleted draft attachment "${meta.fileName}"`,
      });
      saveErpStore(db);
      res.json({ ok: true, deleted: true });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Real incoming email sync (Gmail REST API v1; SMTP clearly marked send-only; zero fake messages)
  router.post('/email/sync', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      const state = ensureEmailState(db);

      const pageToken = req.body?.pageToken ? String(req.body.pageToken) : undefined;
      const syncResult = await syncInboxFromProvider({
        pageToken,
        maxResults: 20,
      });

      const now = new Date().toISOString();
      const mailboxId = `emmbx-${orgId.toLowerCase()}-primary`;
      let checkpoint = state.syncCheckpoints.find(
        (c) => c.organisation_id === orgId && c.mailboxAccountId === mailboxId
      );
      if (!checkpoint) {
        checkpoint = {
          id: generateEmailId('emsyn'),
          organisation_id: orgId,
          mailboxAccountId: mailboxId,
          provider: syncResult.provider,
          syncedCount: 0,
          lastStatus: syncResult.status,
          updatedAt: now,
        };
        state.syncCheckpoints.push(checkpoint);
      }

      if (!syncResult.ok) {
        checkpoint.provider = syncResult.provider;
        checkpoint.lastStatus = syncResult.status;
        checkpoint.lastError = syncResult.errorMessage;
        checkpoint.updatedAt = now;
        appendEmailAudit(db, {
          orgId,
          actor,
          action: 'EMAIL_SYNC_ERROR',
          summary: `Inbox sync (${syncResult.provider}): ${syncResult.errorMessage || 'Unavailable'}`,
        });
        saveErpStore(db);
        res.status(syncResult.status === 'NOT_CONFIGURED' ? 503 : 502).json({
          ok: false,
          provider: syncResult.provider,
          status: syncResult.status,
          scopeLimitation: Boolean(syncResult.scopeLimitation),
          error: syncResult.errorMessage,
          checkpoint,
        });
        return;
      }

      let importedCount = 0;
      let duplicateCount = 0;

      for (const inbound of syncResult.messages) {
        const exists = state.messages.some(
          (m) =>
            m.organisation_id === orgId &&
            (m.providerMessageId === inbound.providerMessageId ||
              (inbound.rfcMessageId && m.rfcMessageId === inbound.rfcMessageId))
        );
        if (exists) {
          duplicateCount++;
          continue;
        }

        // Thread matching by providerThreadId or In-Reply-To / References
        let threadId = '';
        if (inbound.providerThreadId) {
          const matched = state.messages.find(
            (m) => m.organisation_id === orgId && m.providerThreadId === inbound.providerThreadId
          );
          if (matched) threadId = matched.threadId;
        }
        if (!threadId && (inbound.inReplyTo || inbound.referencesHeaders.length > 0)) {
          const refSet = new Set([inbound.inReplyTo, ...inbound.referencesHeaders].filter(Boolean));
          const matched = state.messages.find(
            (m) => m.organisation_id === orgId && refSet.has(m.rfcMessageId)
          );
          if (matched) threadId = matched.threadId;
        }
        if (!threadId) threadId = generateEmailId('emthr');

        const safeHtml = sanitizeEmailHtml(
          inbound.bodyHtml || `<p>${inbound.bodyText.replace(/\n/g, '<br/>')}</p>`
        );
        const bodyText = inbound.bodyText || htmlToPlainText(safeHtml);
        const linkCheck = inspectEmailLinks(safeHtml);
        const msgId = generateEmailId('emmsg');

        const attMetas: EmailAttachmentMeta[] = inbound.attachments.map((a) => {
          const meta: EmailAttachmentMeta = {
            id: generateEmailId('ematt'),
            organisation_id: orgId,
            messageId: msgId,
            fileName: a.fileName.replace(/[\r\n\0<>:"/\\|?*]+/g, '_').slice(0, 140),
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
            sha256: 'provider-managed',
            storageBackend: 'PROVIDER_REF',
            storagePath: `${inbound.providerMessageId}/${a.providerAttachmentId}`,
            providerAttachmentId: a.providerAttachmentId,
            uploadedByUserId: 'PROVIDER',
            uploadedByName: inbound.fromName,
            scanStatus: 'PENDING',
            createdAt: now,
          };
          state.attachments.unshift(meta);
          return meta;
        });

        const record: EmailMessageRecord = {
          id: msgId,
          organisation_id: orgId,
          threadId,
          mailboxAccountId: mailboxId,
          folder: 'INBOX',
          direction: 'INBOUND',
          deliveryStatus: 'RECEIVED',
          fromAddress: normalizeEmailAddress(inbound.fromAddress),
          fromName: inbound.fromName,
          toRecipients: inbound.toRecipients,
          ccRecipients: inbound.ccRecipients,
          bccRecipients: [],
          subject: inbound.subject,
          bodyHtml: safeHtml,
          bodyText,
          snippet: buildMessageSnippet(bodyText),
          providerMessageId: inbound.providerMessageId,
          providerThreadId: inbound.providerThreadId,
          rfcMessageId: inbound.rfcMessageId,
          inReplyTo: inbound.inReplyTo,
          referencesHeaders: inbound.referencesHeaders,
          providerUsed: 'GMAIL_API',
          retryCount: 0,
          isRead: inbound.isRead,
          isStarred: inbound.isStarred,
          isImportant: inbound.isImportant,
          hasAttachments: attMetas.length > 0,
          attachments: attMetas,
          labels: [],
          receivedAt: inbound.receivedAt,
          securityFlags: {
            hasExternalLinks: linkCheck.hasExternalLinks,
            suspiciousLinkCount: linkCheck.suspiciousLinkCount,
            sanitizedHtml: true,
            spfStatus: 'UNKNOWN',
            dkimStatus: 'UNKNOWN',
            dmarcStatus: 'UNKNOWN',
          },
          createdAt: now,
          updatedAt: now,
        };
        state.messages.unshift(record);
        mirrorMessageSnapshot(record);
        importedCount++;
      }

      checkpoint.provider = syncResult.provider;
      checkpoint.lastStatus = 'OK';
      checkpoint.lastError = undefined;
      checkpoint.lastSyncedAt = now;
      checkpoint.historyIdOrCursor = syncResult.nextCheckpoint || checkpoint.historyIdOrCursor;
      checkpoint.pageToken = syncResult.nextPageToken;
      checkpoint.syncedCount += importedCount;
      checkpoint.updatedAt = now;

      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_RECEIVED_SYNC',
        summary: `Inbox sync completed: ${importedCount} new, ${duplicateCount} duplicate skipped.`,
        metadata: { importedCount, duplicateCount },
      });
      saveErpStore(db);

      res.json({
        ok: true,
        provider: syncResult.provider,
        importedCount,
        duplicateCount,
        nextPageToken: syncResult.nextPageToken,
        checkpoint,
      });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Scheduled email jobs (list / edit / cancel / process)
  router.get('/email/scheduled', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const jobs = ensureEmailState(getErpStoreSync())
        .scheduledJobs.filter((j) => j.organisation_id === orgId)
        .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
      res.json({ ok: true, jobs });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.patch('/email/scheduled/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const scheduledFor = String(req.body?.scheduledFor || '').trim();
      const ms = new Date(scheduledFor).getTime();
      if (!scheduledFor || !Number.isFinite(ms) || ms <= Date.now() + 5000) {
        throw new EmailGuardError(400, 'INVALID_SCHEDULE', 'Scheduled time must be in the future.');
      }
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const job = state.scheduledJobs.find(
        (j) => j.id === req.params.id && j.organisation_id === orgId && j.status === 'PENDING'
      );
      if (!job) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Pending scheduled job not found.' });
        return;
      }
      const iso = new Date(ms).toISOString();
      job.scheduledFor = iso;
      job.updatedAt = new Date().toISOString();
      const msg = state.messages.find((m) => m.id === job.messageId && m.organisation_id === orgId);
      if (msg) {
        msg.scheduledFor = iso;
        msg.updatedAt = job.updatedAt;
        mirrorMessageSnapshot(msg);
      }
      mirrorScheduledJob(job);
      saveErpStore(db);
      res.json({ ok: true, job });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/scheduled/:id/cancel', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const job = state.scheduledJobs.find(
        (j) => j.id === req.params.id && j.organisation_id === orgId && j.status === 'PENDING'
      );
      if (!job) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Pending scheduled job not found.' });
        return;
      }
      const now = new Date().toISOString();
      job.status = 'CANCELLED';
      job.updatedAt = now;
      const msg = state.messages.find((m) => m.id === job.messageId && m.organisation_id === orgId);
      if (msg) {
        msg.folder = 'DRAFTS';
        msg.deliveryStatus = 'CANCELLED';
        msg.scheduledFor = undefined;
        msg.updatedAt = now;
        mirrorMessageSnapshot(msg);
      }
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_SCHEDULE_CANCELLED',
        targetId: job.messageId,
        summary: `Cancelled scheduled send job ${job.id}`,
      });
      mirrorScheduledJob(job);
      saveErpStore(db);
      res.json({ ok: true, job });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Serverless-safe scheduled processor (supports Vercel Cron EMAIL_CRON_SECRET OR admin user)
  router.post('/email/scheduled/process', async (req: AuthedRequest, res: Response) => {
    try {
      const cronSecret = (process.env.EMAIL_CRON_SECRET ?? '').trim();
      const authHeader = String(req.headers.authorization || '');
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const isCronAuthorized = Boolean(cronSecret && bearer && bearer === cronSecret);

      if (!isCronAuthorized) {
        await new Promise<void>((resolve, reject) => {
          requireAuth(req, res, (err?: unknown) => {
            if (err) reject(err);
            else resolve();
          });
        });
        if (res.headersSent) return;
      }

      const db = getErpStoreSync();
      const orgFilter =
        isCronAuthorized || !req.authUser
          ? undefined
          : resolveEffectiveOrg(req.authUser, String(req.body?.orgId || ''));
      const stats = await processDueScheduledEmails(db, orgFilter);
      if (stats.processed > 0) saveErpStore(db);
      res.json({ ok: true, ...stats });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Templates CRUD
  router.get('/email/templates', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      saveErpStore(db);
      const templates = ensureEmailState(db).templates.filter(
        (t) => t.organisation_id === orgId && t.active
      );
      res.json({ ok: true, templates });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/templates', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const name = String(body.name || '').trim().slice(0, 120);
      const categoryRaw = String(body.category || 'GENERAL').toUpperCase() as EmailTemplateCategory;
      const category: EmailTemplateCategory = VALID_TEMPLATE_CATEGORIES.has(categoryRaw)
        ? categoryRaw
        : 'GENERAL';
      const subjectTemplate = stripHeaderInjection(String(body.subjectTemplate || ''), 240);
      const bodyHtmlTemplate = sanitizeEmailHtml(String(body.bodyHtmlTemplate || ''));
      if (!name || !subjectTemplate || !bodyHtmlTemplate) {
        throw new EmailGuardError(400, 'INVALID_TEMPLATE', 'Template name, subject, and body are required.');
      }
      const vars = Array.from(
        new Set(
          [...`${subjectTemplate} ${bodyHtmlTemplate}`.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map(
            (m) => m[1]
          )
        )
      );
      const now = new Date().toISOString();
      const tpl: EmailTemplateRecord = {
        id: generateEmailId('emtpl'),
        organisation_id: orgId,
        name,
        category,
        subjectTemplate,
        bodyHtmlTemplate,
        bodyTextTemplate: htmlToPlainText(bodyHtmlTemplate),
        variables: vars,
        isSystemDefault: false,
        active: true,
        createdBy: actor.id,
        createdByName: actor.name,
        createdAt: now,
        updatedAt: now,
      };
      const db = getErpStoreSync();
      ensureEmailState(db).templates.unshift(tpl);
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_TEMPLATE_SAVED',
        targetId: tpl.id,
        summary: `Created email template "${tpl.name}" (${tpl.category})`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, template: tpl });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.put('/email/templates/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      const tpl = ensureEmailState(db).templates.find(
        (t) => t.id === req.params.id && t.organisation_id === orgId
      );
      if (!tpl) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Template not found.' });
        return;
      }
      if (body.name) tpl.name = String(body.name).trim().slice(0, 120);
      if (body.category && VALID_TEMPLATE_CATEGORIES.has(String(body.category).toUpperCase() as EmailTemplateCategory)) {
        tpl.category = String(body.category).toUpperCase() as EmailTemplateCategory;
      }
      if (body.subjectTemplate) tpl.subjectTemplate = stripHeaderInjection(String(body.subjectTemplate), 240);
      if (body.bodyHtmlTemplate) {
        tpl.bodyHtmlTemplate = sanitizeEmailHtml(String(body.bodyHtmlTemplate));
        tpl.bodyTextTemplate = htmlToPlainText(tpl.bodyHtmlTemplate);
      }
      tpl.variables = Array.from(
        new Set(
          [...`${tpl.subjectTemplate} ${tpl.bodyHtmlTemplate}`.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map(
            (m) => m[1]
          )
        )
      );
      tpl.updatedAt = new Date().toISOString();
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_TEMPLATE_SAVED',
        targetId: tpl.id,
        summary: `Updated email template "${tpl.name}"`,
      });
      saveErpStore(db);
      res.json({ ok: true, template: tpl });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.delete('/email/templates/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const tpl = state.templates.find(
        (t) => t.id === req.params.id && t.organisation_id === orgId
      );
      if (!tpl) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Template not found.' });
        return;
      }
      tpl.active = false;
      tpl.updatedAt = new Date().toISOString();
      saveErpStore(db);
      res.json({ ok: true, deleted: true });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Template preview helper
  router.post('/email/templates/:id/preview', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const tpl = ensureEmailState(db).templates.find(
        (t) => t.id === req.params.id && t.organisation_id === orgId
      );
      if (!tpl) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Template not found.' });
        return;
      }
      const vars = (req.body?.variables ?? {}) as Record<string, string | number | undefined>;
      const subject = applyTemplateVariables(tpl.subjectTemplate, vars);
      const bodyHtml = sanitizeEmailHtml(applyTemplateVariables(tpl.bodyHtmlTemplate, vars));
      res.json({ ok: true, subject, bodyHtml, bodyText: htmlToPlainText(bodyHtml) });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Signatures CRUD
  router.get('/email/signatures', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const signatures = ensureEmailState(getErpStoreSync()).signatures.filter(
        (s) =>
          s.organisation_id === orgId &&
          (s.scope === 'ORGANISATION' ||
            s.scope === 'DEPARTMENT' ||
            s.ownerUserId === actor.id ||
            isEmailAdmin(actor))
      );
      res.json({ ok: true, signatures });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/signatures', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const scopeRaw = String(body.scope || 'PERSONAL').toUpperCase();
      const scope = (
        ['PERSONAL', 'DEPARTMENT', 'ORGANISATION'].includes(scopeRaw) ? scopeRaw : 'PERSONAL'
      ) as EmailSignatureRecord['scope'];
      if (scope !== 'PERSONAL' && !isEmailAdmin(actor)) {
        throw new EmailGuardError(
          403,
          'ADMIN_REQUIRED',
          'Only administrators can create department- or organisation-wide signatures.'
        );
      }

      const name = String(body.name || 'Default Signature').trim().slice(0, 100);
      const officialEmail = normalizeEmailAddress(String(body.officialEmail || actor.email || ''));
      if (!isValidEmailAddress(officialEmail)) {
        throw new EmailGuardError(400, 'INVALID_EMAIL', 'A valid official email is required in signature.');
      }

      const sigBase = {
        ownerUserId: scope === 'PERSONAL' ? actor.id : undefined,
        name,
        scope,
        department: body.department ? String(body.department).slice(0, 80) : actor.department,
        employeeName: String(body.employeeName || actor.name || '').slice(0, 120),
        designation: String(body.designation || actor.roleTitle || '').slice(0, 120),
        officialEmail,
        contactNumber: body.contactNumber ? String(body.contactNumber).slice(0, 40) : undefined,
        organisationName: String(body.organisationName || orgId).slice(0, 140),
        logoUrl: body.logoUrl ? String(body.logoUrl).slice(0, 300) : undefined,
        website: body.website ? String(body.website).slice(0, 200) : undefined,
        address: body.address ? String(body.address).slice(0, 240) : undefined,
        disclaimer: body.disclaimer ? String(body.disclaimer).slice(0, 600) : undefined,
        includePhoneOnExternal: Boolean(body.includePhoneOnExternal),
        isDefault: Boolean(body.isDefault),
      };
      const rendered = renderSignatureHtmlAndText(sigBase);
      const now = new Date().toISOString();
      const db = getErpStoreSync();
      const state = ensureEmailState(db);

      if (sigBase.isDefault) {
        for (const existing of state.signatures) {
          if (
            existing.organisation_id === orgId &&
            existing.scope === scope &&
            (scope !== 'PERSONAL' || existing.ownerUserId === actor.id)
          ) {
            existing.isDefault = false;
          }
        }
      }

      const record: EmailSignatureRecord = {
        id: generateEmailId('emsig'),
        organisation_id: orgId,
        ...sigBase,
        renderedHtml: rendered.html,
        renderedText: rendered.text,
        createdAt: now,
        updatedAt: now,
      };
      state.signatures.unshift(record);
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_SIGNATURE_SAVED',
        targetId: record.id,
        summary: `Saved ${record.scope.toLowerCase()} email signature "${record.name}"`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, signature: record });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.put('/email/signatures/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const sig = state.signatures.find(
        (s) => s.id === req.params.id && s.organisation_id === orgId
      );
      if (!sig) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Signature not found.' });
        return;
      }
      if (sig.ownerUserId && sig.ownerUserId !== actor.id && !isEmailAdmin(actor)) {
        throw new EmailGuardError(403, 'FORBIDDEN', 'Cannot edit another user signature.');
      }

      if (body.name) sig.name = String(body.name).slice(0, 100);
      if (body.employeeName) sig.employeeName = String(body.employeeName).slice(0, 120);
      if (body.designation !== undefined) sig.designation = String(body.designation).slice(0, 120);
      if (body.department !== undefined) sig.department = String(body.department).slice(0, 80);
      if (body.officialEmail) sig.officialEmail = normalizeEmailAddress(String(body.officialEmail));
      if (body.contactNumber !== undefined) sig.contactNumber = String(body.contactNumber).slice(0, 40) || undefined;
      if (body.organisationName) sig.organisationName = String(body.organisationName).slice(0, 140);
      if (body.logoUrl !== undefined) sig.logoUrl = String(body.logoUrl).slice(0, 300) || undefined;
      if (body.website !== undefined) sig.website = String(body.website).slice(0, 200) || undefined;
      if (body.address !== undefined) sig.address = String(body.address).slice(0, 240) || undefined;
      if (body.disclaimer !== undefined) sig.disclaimer = String(body.disclaimer).slice(0, 600) || undefined;
      if (body.includePhoneOnExternal !== undefined) sig.includePhoneOnExternal = Boolean(body.includePhoneOnExternal);
      if (body.isDefault !== undefined) {
        sig.isDefault = Boolean(body.isDefault);
        if (sig.isDefault) {
          for (const other of state.signatures) {
            if (other.id !== sig.id && other.organisation_id === orgId && other.ownerUserId === sig.ownerUserId) {
              other.isDefault = false;
            }
          }
        }
      }
      const rendered = renderSignatureHtmlAndText(sig);
      sig.renderedHtml = rendered.html;
      sig.renderedText = rendered.text;
      sig.updatedAt = new Date().toISOString();
      saveErpStore(db);
      res.json({ ok: true, signature: sig });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.delete('/email/signatures/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const sig = state.signatures.find(
        (s) => s.id === req.params.id && s.organisation_id === orgId
      );
      if (!sig) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Signature not found.' });
        return;
      }
      if (sig.ownerUserId && sig.ownerUserId !== actor.id && !isEmailAdmin(actor)) {
        throw new EmailGuardError(403, 'FORBIDDEN', 'Cannot delete another user signature.');
      }
      state.signatures = state.signatures.filter((s) => s.id !== sig.id);
      saveErpStore(db);
      res.json({ ok: true, deleted: true });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Authorised Sender Identities (Admin-only write)
  router.get('/email/identities', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      saveErpStore(db);
      const list = isEmailAdmin(actor)
        ? ensureEmailState(db).senderIdentities.filter((i) => i.organisation_id === orgId)
        : getAuthorizedSendersForUser(db, orgId, actor);
      res.json({ ok: true, identities: list });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/identities', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!isEmailAdmin(actor)) {
        throw new EmailGuardError(403, 'ADMIN_REQUIRED', 'Only administrators can authorise shared sender identities.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const emailAddress = normalizeEmailAddress(String(body.emailAddress || ''));
      if (!isValidEmailAddress(emailAddress)) {
        throw new EmailGuardError(400, 'INVALID_EMAIL', 'A valid sender email address is required.');
      }
      const typeRaw = String(body.identityType || 'SHARED').toUpperCase();
      const identityType = (
        ['PERSONAL', 'DEPARTMENT', 'SHARED', 'ALIAS'].includes(typeRaw) ? typeRaw : 'SHARED'
      ) as EmailSenderIdentity['identityType'];
      const now = new Date().toISOString();
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      if (state.senderIdentities.some((i) => i.organisation_id === orgId && i.emailAddress === emailAddress)) {
        throw new EmailGuardError(409, 'DUPLICATE_IDENTITY', `Sender identity "${emailAddress}" already exists.`);
      }
      const record: EmailSenderIdentity = {
        id: generateEmailId('emid'),
        organisation_id: orgId,
        emailAddress,
        displayName: stripHeaderInjection(String(body.displayName || emailAddress), 120),
        identityType,
        department: body.department ? String(body.department).slice(0, 80) : undefined,
        authorizedUserIds: Array.isArray(body.authorizedUserIds) ? body.authorizedUserIds.map(String) : [actor.id],
        authorizedRoles: Array.isArray(body.authorizedRoles) ? body.authorizedRoles.map(String) : [],
        verified: Boolean(body.verified),
        active: body.active !== false,
        createdBy: actor.id,
        createdAt: now,
        updatedAt: now,
      };
      state.senderIdentities.push(record);
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_IDENTITY_UPDATED',
        targetId: record.id,
        summary: `Added ${record.identityType} sender identity "${record.emailAddress}"`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, identity: record });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.put('/email/identities/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!isEmailAdmin(actor)) {
        throw new EmailGuardError(403, 'ADMIN_REQUIRED', 'Admin access required.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      const ident = ensureEmailState(db).senderIdentities.find(
        (i) => i.id === req.params.id && i.organisation_id === orgId
      );
      if (!ident) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Sender identity not found.' });
        return;
      }
      if (body.displayName) ident.displayName = stripHeaderInjection(String(body.displayName), 120);
      if (body.department !== undefined) ident.department = String(body.department).slice(0, 80) || undefined;
      if (Array.isArray(body.authorizedUserIds)) ident.authorizedUserIds = body.authorizedUserIds.map(String);
      if (Array.isArray(body.authorizedRoles)) ident.authorizedRoles = body.authorizedRoles.map(String);
      if (body.verified !== undefined) ident.verified = Boolean(body.verified);
      if (body.active !== undefined) ident.active = Boolean(body.active);
      ident.updatedAt = new Date().toISOString();
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_IDENTITY_UPDATED',
        targetId: ident.id,
        summary: `Updated sender identity "${ident.emailAddress}" (active=${ident.active}, verified=${ident.verified})`,
      });
      saveErpStore(db);
      res.json({ ok: true, identity: ident });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.delete('/email/identities/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!isEmailAdmin(actor)) {
        throw new EmailGuardError(403, 'ADMIN_REQUIRED', 'Admin access required.');
      }
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      state.senderIdentities = state.senderIdentities.filter(
        (i) => !(i.id === req.params.id && i.organisation_id === orgId)
      );
      saveErpStore(db);
      res.json({ ok: true, deleted: true });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // ERP Workflow Notification Rules
  router.get('/email/rules', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      saveErpStore(db);
      const rules = ensureEmailState(db).notificationRules.filter(
        (r) => r.organisation_id === orgId
      );
      res.json({ ok: true, rules });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.put('/email/rules/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!isEmailAdmin(actor)) {
        throw new EmailGuardError(403, 'ADMIN_REQUIRED', 'Only administrators can edit workflow notification rules.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      const rule = ensureEmailState(db).notificationRules.find(
        (r) => r.id === req.params.id && r.organisation_id === orgId
      );
      if (!rule) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Notification rule not found.' });
        return;
      }
      if (body.enabled !== undefined) rule.enabled = Boolean(body.enabled);
      if (body.templateId !== undefined) rule.templateId = body.templateId ? String(body.templateId) : undefined;
      if (body.senderIdentityAddress !== undefined) {
        rule.senderIdentityAddress = body.senderIdentityAddress
          ? normalizeEmailAddress(String(body.senderIdentityAddress))
          : undefined;
      }
      if (Array.isArray(body.recipientRoles)) rule.recipientRoles = body.recipientRoles.map(String);
      if (Array.isArray(body.recipientEmails)) {
        rule.recipientEmails = body.recipientEmails
          .map((e) => normalizeEmailAddress(String(e)))
          .filter(isValidEmailAddress);
      }
      if (body.includeRecordOwner !== undefined) rule.includeRecordOwner = Boolean(body.includeRecordOwner);
      rule.updatedBy = actor.name;
      rule.updatedAt = new Date().toISOString();
      appendEmailAudit(db, {
        orgId,
        actor,
        action: 'EMAIL_RULE_UPDATED',
        targetId: rule.id,
        summary: `Updated workflow rule ${rule.moduleKey.toUpperCase()}/${rule.eventKey} (enabled=${rule.enabled})`,
      });
      saveErpStore(db);
      res.json({ ok: true, rule });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/workflow-trigger', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const moduleKey = String(body.moduleKey || '').toLowerCase() as EmailNotificationRule['moduleKey'];
      const eventKey = String(body.eventKey || '').toUpperCase();
      const docRef = String(body.docRef || '').trim();
      if (!moduleKey || !eventKey || !docRef) {
        throw new EmailGuardError(400, 'INVALID_TRIGGER', 'moduleKey, eventKey, and docRef are required.');
      }
      const db = getErpStoreSync();
      ensureOrgEmailBootstrap(db, orgId, actor);
      const result = await triggerErpWorkflowEmail(db, {
        orgId,
        moduleKey,
        eventKey,
        docRef,
        title: body.title ? String(body.title) : undefined,
        ownerEmail: body.ownerEmail ? String(body.ownerEmail) : undefined,
        extraVariables: (body.extraVariables as Record<string, string | number | undefined>) || undefined,
        actor,
      });
      saveErpStore(db);
      res.json({ ok: true, ...result });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Saved contacts CRUD
  router.get('/email/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const contacts = ensureEmailState(getErpStoreSync())
        .contacts.filter((c) => c.organisation_id === orgId && c.ownerUserId === actor.id)
        .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
      res.json({ ok: true, contacts });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.post('/email/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const email = normalizeEmailAddress(String(body.email || ''));
      if (!isValidEmailAddress(email)) {
        throw new EmailGuardError(400, 'INVALID_EMAIL', 'Valid contact email is required.');
      }
      const name = String(body.name || email.split('@')[0]).trim().slice(0, 120);
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      const now = new Date().toISOString();
      let contact = state.contacts.find(
        (c) => c.organisation_id === orgId && c.ownerUserId === actor.id && c.email === email
      );
      if (contact) {
        contact.name = name;
        contact.designation = body.designation ? String(body.designation).slice(0, 80) : contact.designation;
        contact.department = body.department ? String(body.department).slice(0, 80) : contact.department;
        contact.company = body.company ? String(body.company).slice(0, 120) : contact.company;
        contact.category = 'CONTACT';
        contact.lastUsedAt = now;
      } else {
        contact = {
          id: generateEmailId('emct'),
          organisation_id: orgId,
          ownerUserId: actor.id,
          name,
          email,
          designation: body.designation ? String(body.designation).slice(0, 80) : undefined,
          department: body.department ? String(body.department).slice(0, 80) : undefined,
          company: body.company ? String(body.company).slice(0, 120) : undefined,
          category: 'CONTACT',
          lastUsedAt: now,
          useCount: 0,
          createdAt: now,
        };
        state.contacts.unshift(contact);
      }
      saveErpStore(db);
      res.status(201).json({ ok: true, contact });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  router.delete('/email/contacts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureEmailState(db);
      state.contacts = state.contacts.filter(
        (c) => !(c.id === req.params.id && c.organisation_id === orgId && c.ownerUserId === actor.id)
      );
      saveErpStore(db);
      res.json({ ok: true, deleted: true });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Analytics & Diagnostics (100% real counts)
  router.get('/email/analytics', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const data = computeFolderCountsAndAnalytics(db, orgId, actor.id);
      res.json({ ok: true, ...data });
    } catch (err) {
      handleEmailError(res, err);
    }
  });

  // Audit Log
  router.get('/email/audit', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const events = ensureEmailState(getErpStoreSync())
        .auditEvents.filter((e) => e.organisation_id === orgId)
        .slice(0, 200);
      res.json({ ok: true, events });
    } catch (err) {
      handleEmailError(res, err);
    }
  });
}
