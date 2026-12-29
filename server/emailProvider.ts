import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import type {
  EmailAttachmentMeta,
  EmailProviderDiagnostics,
  EmailRecipient,
} from '../src/types/enterpriseEmail.ts';
import { resolveWritableDataDir } from './envConfig.ts';
import { stripHeaderInjection } from './emailSanitizer.ts';

function maskEmail(email: string | null | undefined): string | null {
  const clean = String(email || '').trim();
  if (!clean || !clean.includes('@')) return null;
  const [local, domain] = clean.split('@');
  if (!domain) return null;
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function maskHost(host: string | null | undefined): string | null {
  const clean = String(host || '').trim();
  if (!clean) return null;
  const parts = clean.split('.');
  if (parts.length <= 2) return clean;
  return `${parts[0].slice(0, 3)}***.${parts.slice(1).join('.')}`;
}

export function getSmtpProviderConfig() {
  const host = (process.env.SMTP_HOST ?? '').trim();
  const portRaw = Number(process.env.SMTP_PORT ?? '587');
  const port = Number.isInteger(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 587;
  const secure = String(process.env.SMTP_SECURE ?? 'false').trim().toLowerCase() === 'true';
  const user = (process.env.SMTP_USER ?? '').trim();
  const rawPass = (process.env.SMTP_PASS ?? '').trim();
  const pass = host.toLowerCase().includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
  const fromName = (process.env.SMTP_FROM_NAME ?? 'Dharmendra.ai Studio').trim().slice(0, 80);
  const fromEmail = (process.env.SMTP_FROM_EMAIL ?? user).trim();
  const configured = Boolean(host && user && pass && fromEmail);
  return { host, port, secure, user, pass, fromName, fromEmail, configured };
}

export function getGmailApiConfig() {
  const clientId = (process.env.GMAIL_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.GMAIL_CLIENT_SECRET ?? '').trim();
  const refreshToken = (process.env.GMAIL_REFRESH_TOKEN ?? '').trim();
  const accessToken = (process.env.GMAIL_ACCESS_TOKEN ?? '').trim();
  const userEmail = (process.env.GMAIL_USER_EMAIL ?? process.env.SMTP_FROM_EMAIL ?? '').trim();
  const scopesRaw = (process.env.GMAIL_SCOPES ?? '').trim();
  const hasOAuth = Boolean((clientId && clientSecret && refreshToken) || accessToken);
  const explicitSendOnly = scopesRaw
    ? !/gmail\.readonly|gmail\.modify|mail\.google\.com/i.test(scopesRaw)
    : false;
  const canSend = hasOAuth;
  const canReadInbox = hasOAuth && !explicitSendOnly;
  return {
    clientId,
    clientSecret,
    refreshToken,
    accessToken,
    userEmail,
    scopesRaw,
    configured: hasOAuth,
    canSend,
    canReadInbox,
  };
}

export function getSupabaseStorageConfig() {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const bucket = (process.env.EMAIL_STORAGE_BUCKET ?? 'erp-email-attachments').trim();
  return {
    configured: Boolean(url && serviceKey && bucket),
    url,
    serviceKey,
    bucket,
  };
}

/**
 * Returns secret-free readiness & capability diagnostics for SMTP, Gmail API, Supabase Storage, and domain auth.
 */
export function getEmailProviderDiagnostics(): EmailProviderDiagnostics {
  const smtp = getSmtpProviderConfig();
  const gmail = getGmailApiConfig();
  const storage = getSupabaseStorageConfig();

  const activeProvider = gmail.configured ? 'GMAIL_API' : smtp.configured ? 'SMTP' : 'NONE';
  const sendConfigured = gmail.canSend || smtp.configured;
  const inboxSyncConfigured = gmail.canReadInbox;

  let limitationNote: string | null = null;
  if (!sendConfigured && !inboxSyncConfigured) {
    limitationNote =
      'No live email provider is configured. Set Gmail API OAuth variables (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN) for two-way send + inbox sync, or SMTP variables (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL) for outbound sending.';
  } else if (sendConfigured && !inboxSyncConfigured && gmail.configured) {
    limitationNote =
      'Gmail credentials are configured for sending only. Add the gmail.readonly or gmail.modify scope to GMAIL_SCOPES and re-authorise to enable real incoming inbox synchronisation.';
  } else if (sendConfigured && !inboxSyncConfigured && smtp.configured) {
    limitationNote =
      'Authenticated SMTP supports outbound sending only and cannot read incoming emails. Configure Gmail API OAuth (gmail.readonly / gmail.modify) to enable real inbox synchronisation.';
  }

  return {
    configured: sendConfigured || inboxSyncConfigured,
    sendConfigured,
    inboxSyncConfigured,
    activeProvider,
    smtp: {
      configured: smtp.configured,
      hostMasked: maskHost(smtp.host),
      port: smtp.port,
      secure: smtp.secure,
      fromEmailMasked: maskEmail(smtp.fromEmail),
      fromName: smtp.fromName,
      supportsSend: smtp.configured,
      supportsInboxSync: false,
    },
    gmailApi: {
      configured: gmail.configured,
      canSend: gmail.canSend,
      canReadInbox: gmail.canReadInbox,
      scopesHint: gmail.scopesRaw || (gmail.configured ? 'Assume send + read (verified on sync)' : 'Not configured'),
      userEmailMasked: maskEmail(gmail.userEmail),
    },
    supabaseStorage: {
      configured: storage.configured,
      bucket: storage.configured ? storage.bucket : null,
    },
    domainAuth: {
      spf: 'UNVERIFIED',
      dkim: 'UNVERIFIED',
      dmarc: 'UNVERIFIED',
      guidance:
        'Verify SPF (TXT record), DKIM (provider selector CNAME/TXT), and DMARC (_dmarc TXT policy) in your DNS zone before sending high-volume organisational mail. Domain authentication is never marked active until verified.',
    },
    limitationNote,
  };
}

export interface SendEmailDispatchInput {
  fromName: string;
  fromAddress: string;
  to: EmailRecipient[];
  cc?: EmailRecipient[];
  bcc?: EmailRecipient[];
  replyTo?: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  rfcMessageId: string;
  inReplyTo?: string;
  references?: string[];
  attachments?: Array<{
    fileName: string;
    mimeType: string;
    content: Buffer;
  }>;
}

export interface SendEmailDispatchResult {
  ok: boolean;
  provider: 'GMAIL_API' | 'SMTP' | 'NONE';
  status: 'SENT' | 'FAILED' | 'PENDING_CONFIG';
  providerMessageId?: string;
  providerThreadId?: string;
  errorCode?: string;
  errorMessage?: string;
}

function formatAddressHeader(r: EmailRecipient): string {
  const safeEmail = stripHeaderInjection(r.email, 254);
  const safeName = stripHeaderInjection(r.name || '', 120).replace(/"/g, '');
  return safeName ? `"${safeName}" <${safeEmail}>` : safeEmail;
}

function buildMimeRawMessage(input: SendEmailDispatchInput): string {
  const boundaryMixed = `=_erp_mixed_${crypto.randomBytes(8).toString('hex')}`;
  const boundaryAlt = `=_erp_alt_${crypto.randomBytes(8).toString('hex')}`;

  const safeFromName = stripHeaderInjection(input.fromName, 120).replace(/"/g, '');
  const headers: string[] = [
    `From: "${safeFromName}" <${stripHeaderInjection(input.fromAddress, 254)}>`,
    `To: ${input.to.map(formatAddressHeader).join(', ')}`,
    ...(input.cc && input.cc.length > 0 ? [`Cc: ${input.cc.map(formatAddressHeader).join(', ')}`] : []),
    ...(input.bcc && input.bcc.length > 0 ? [`Bcc: ${input.bcc.map(formatAddressHeader).join(', ')}`] : []),
    ...(input.replyTo ? [`Reply-To: ${stripHeaderInjection(input.replyTo, 254)}`] : []),
    `Subject: ${stripHeaderInjection(input.subject, 240)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${stripHeaderInjection(input.rfcMessageId, 240)}`,
    ...(input.inReplyTo ? [`In-Reply-To: ${stripHeaderInjection(input.inReplyTo, 240)}`] : []),
    ...(input.references && input.references.length > 0
      ? [`References: ${input.references.map((r) => stripHeaderInjection(r, 240)).join(' ')}`]
      : []),
    'MIME-Version: 1.0',
  ];

  const hasFiles = Boolean(input.attachments && input.attachments.length > 0);
  if (hasFiles) {
    headers.push(`Content-Type: multipart/mixed; boundary="${boundaryMixed}"`);
  } else {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundaryAlt}"`);
  }

  const parts: string[] = [];
  if (hasFiles) {
    parts.push(`--${boundaryMixed}`);
    parts.push(`Content-Type: multipart/alternative; boundary="${boundaryAlt}"`);
    parts.push('');
  }

  parts.push(`--${boundaryAlt}`);
  parts.push('Content-Type: text/plain; charset="UTF-8"');
  parts.push('Content-Transfer-Encoding: base64');
  parts.push('');
  parts.push(Buffer.from(input.bodyText || '', 'utf8').toString('base64'));
  parts.push('');

  parts.push(`--${boundaryAlt}`);
  parts.push('Content-Type: text/html; charset="UTF-8"');
  parts.push('Content-Transfer-Encoding: base64');
  parts.push('');
  parts.push(Buffer.from(input.bodyHtml || '', 'utf8').toString('base64'));
  parts.push('');
  parts.push(`--${boundaryAlt}--`);

  if (hasFiles && input.attachments) {
    for (const att of input.attachments) {
      const safeFile = stripHeaderInjection(att.fileName, 140).replace(/"/g, '_');
      parts.push(`--${boundaryMixed}`);
      parts.push(`Content-Type: ${stripHeaderInjection(att.mimeType, 120)}; name="${safeFile}"`);
      parts.push('Content-Transfer-Encoding: base64');
      parts.push(`Content-Disposition: attachment; filename="${safeFile}"`);
      parts.push('');
      parts.push(att.content.toString('base64'));
      parts.push('');
    }
    parts.push(`--${boundaryMixed}--`);
  }

  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
}

function toBase64Url(str: string): string {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function resolveGmailAccessToken(): Promise<string> {
  const cfg = getGmailApiConfig();
  if (cfg.accessToken && !cfg.refreshToken) {
    return cfg.accessToken;
  }
  if (!cfg.clientId || !cfg.clientSecret || !cfg.refreshToken) {
    throw new Error('GMAIL_API credentials are incomplete.');
  }
  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const tokenData = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || `Gmail OAuth token error (HTTP ${tokenResp.status}).`
    );
  }
  return tokenData.access_token;
}

async function sendViaGmailApi(input: SendEmailDispatchInput): Promise<SendEmailDispatchResult> {
  try {
    const accessToken = await resolveGmailAccessToken();
    const rawMime = buildMimeRawMessage(input);
    const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: toBase64Url(rawMime) }),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      threadId?: string;
      error?: { message?: string; status?: string };
    };
    if (!resp.ok || !data.id) {
      return {
        ok: false,
        provider: 'GMAIL_API',
        status: 'FAILED',
        errorCode: data.error?.status || `GMAIL_HTTP_${resp.status}`,
        errorMessage: (data.error?.message || `Gmail API rejected send (HTTP ${resp.status}).`).slice(0, 260),
      };
    }
    return {
      ok: true,
      provider: 'GMAIL_API',
      status: 'SENT',
      providerMessageId: data.id,
      providerThreadId: data.threadId,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'GMAIL_API',
      status: 'FAILED',
      errorCode: 'GMAIL_SEND_ERROR',
      errorMessage: (err instanceof Error ? err.message : 'Gmail API dispatch failed.').slice(0, 260),
    };
  }
}

async function sendViaSmtp(input: SendEmailDispatchInput): Promise<SendEmailDispatchResult> {
  const smtp = getSmtpProviderConfig();
  if (!smtp.configured) {
    return {
      ok: false,
      provider: 'NONE',
      status: 'PENDING_CONFIG',
      errorCode: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      errorMessage:
        'Email sending provider is not configured on the server. Set SMTP_HOST/SMTP_USER/SMTP_PASS/SMTP_FROM_EMAIL or Gmail API OAuth credentials.',
    };
  }
  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    const replyToHeader =
      input.replyTo ||
      (input.fromAddress.toLowerCase() !== smtp.fromEmail.toLowerCase() ? input.fromAddress : undefined);

    const info = await transporter.sendMail({
      from: formatAddressHeader({ email: smtp.fromEmail, name: input.fromName }),
      sender: formatAddressHeader({ email: smtp.fromEmail, name: smtp.fromName }),
      to: input.to.map(formatAddressHeader),
      cc: input.cc?.length ? input.cc.map(formatAddressHeader) : undefined,
      bcc: input.bcc?.length ? input.bcc.map(formatAddressHeader) : undefined,
      replyTo: replyToHeader,
      subject: stripHeaderInjection(input.subject, 240),
      text: input.bodyText,
      html: input.bodyHtml,
      messageId: input.rfcMessageId,
      inReplyTo: input.inReplyTo,
      references: input.references?.length ? input.references.join(' ') : undefined,
      attachments: input.attachments?.map((a) => ({
        filename: a.fileName,
        content: a.content,
        contentType: a.mimeType,
      })),
    });

    if (!info?.messageId) {
      return {
        ok: false,
        provider: 'SMTP',
        status: 'FAILED',
        errorCode: 'SMTP_NO_MESSAGE_ID',
        errorMessage: 'SMTP server did not return a confirmation message ID.',
      };
    }

    return {
      ok: true,
      provider: 'SMTP',
      status: 'SENT',
      providerMessageId: String(info.messageId),
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'SMTP',
      status: 'FAILED',
      errorCode: 'SMTP_SEND_ERROR',
      errorMessage: (err instanceof Error ? err.message : 'SMTP dispatch error.').slice(0, 260),
    };
  }
}

/**
 * Dispatches an email through the configured provider (Gmail API preferred, then SMTP).
 * Never reports SENT unless the provider confirms acceptance with a message ID.
 */
export async function dispatchRealEmail(input: SendEmailDispatchInput): Promise<SendEmailDispatchResult> {
  const gmail = getGmailApiConfig();
  if (gmail.canSend) {
    return sendViaGmailApi(input);
  }
  const smtp = getSmtpProviderConfig();
  if (smtp.configured) {
    return sendViaSmtp(input);
  }
  return {
    ok: false,
    provider: 'NONE',
    status: 'PENDING_CONFIG',
    errorCode: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    errorMessage:
      'No email sending provider is configured. Configure Gmail API OAuth (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN) or SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL) on the server. Message was NOT marked as Sent.',
  };
}

export interface SyncedInboundMessage {
  providerMessageId: string;
  providerThreadId?: string;
  rfcMessageId: string;
  inReplyTo?: string;
  referencesHeaders: string[];
  fromAddress: string;
  fromName: string;
  toRecipients: EmailRecipient[];
  ccRecipients: EmailRecipient[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  receivedAt: string;
  isRead: boolean;
  isStarred: boolean;
  isImportant: boolean;
  attachments: Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    providerAttachmentId: string;
  }>;
}

export interface InboxSyncResult {
  ok: boolean;
  provider: 'GMAIL_API' | 'SMTP' | 'NONE';
  status: 'OK' | 'PARTIAL' | 'ERROR' | 'NOT_CONFIGURED';
  messages: SyncedInboundMessage[];
  nextPageToken?: string;
  nextCheckpoint?: string;
  errorMessage?: string;
  scopeLimitation?: boolean;
}

function parseAddressList(raw: string): EmailRecipient[] {
  if (!raw) return [];
  const results: EmailRecipient[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(?:"?([^"<]+)"?\s*)?<([^>\s]+@[^>\s]+)>$/);
    if (match) {
      results.push({ name: (match[1] || '').trim(), email: match[2].trim().toLowerCase(), source: 'MANUAL' });
    } else if (trimmed.includes('@')) {
      results.push({ email: trimmed.toLowerCase(), source: 'MANUAL' });
    }
  }
  return results;
}

function decodeBase64UrlToBuffer(raw: string): Buffer {
  const padded = raw.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64');
}

interface GmailPart {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
}

function extractGmailBodiesAndAttachments(part: GmailPart | undefined): {
  html: string;
  text: string;
  attachments: Array<{ fileName: string; mimeType: string; sizeBytes: number; providerAttachmentId: string }>;
} {
  let html = '';
  let text = '';
  const attachments: Array<{ fileName: string; mimeType: string; sizeBytes: number; providerAttachmentId: string }> = [];

  const walk = (node: GmailPart | undefined) => {
    if (!node) return;
    if (node.filename && node.body?.attachmentId) {
      attachments.push({
        fileName: node.filename,
        mimeType: node.mimeType || 'application/octet-stream',
        sizeBytes: Number(node.body.size || 0),
        providerAttachmentId: node.body.attachmentId,
      });
      return;
    }
    if (node.mimeType === 'text/html' && node.body?.data && !html) {
      html = decodeBase64UrlToBuffer(node.body.data).toString('utf8');
    } else if (node.mimeType === 'text/plain' && node.body?.data && !text) {
      text = decodeBase64UrlToBuffer(node.body.data).toString('utf8');
    }
    if (Array.isArray(node.parts)) {
      for (const child of node.parts) walk(child);
    }
  };
  walk(part);
  return { html, text, attachments };
}

/**
 * Synchronises real incoming emails from Gmail REST API v1.
 * Never fabricates demo messages; clearly reports send-only or unconfigured credentials.
 */
export async function syncInboxFromProvider(params: {
  pageToken?: string;
  maxResults?: number;
  query?: string;
}): Promise<InboxSyncResult> {
  const gmail = getGmailApiConfig();
  if (!gmail.configured) {
    const smtp = getSmtpProviderConfig();
    if (smtp.configured) {
      return {
        ok: false,
        provider: 'SMTP',
        status: 'NOT_CONFIGURED',
        messages: [],
        scopeLimitation: true,
        errorMessage:
          'SMTP supports outbound sending only and cannot read incoming emails. Configure Gmail API OAuth with gmail.readonly or gmail.modify scope to sync your real inbox.',
      };
    }
    return {
      ok: false,
      provider: 'NONE',
      status: 'NOT_CONFIGURED',
      messages: [],
      errorMessage:
        'No incoming email provider is configured. Set Gmail API OAuth credentials (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN) with gmail.readonly scope.',
    };
  }
  if (!gmail.canReadInbox) {
    return {
      ok: false,
      provider: 'GMAIL_API',
      status: 'NOT_CONFIGURED',
      messages: [],
      scopeLimitation: true,
      errorMessage:
        'Configured Gmail OAuth credentials permit sending only. Grant the gmail.readonly or gmail.modify scope to enable incoming inbox synchronisation.',
    };
  }

  try {
    const accessToken = await resolveGmailAccessToken();
    const qs = new URLSearchParams({
      maxResults: String(Math.min(50, Math.max(1, params.maxResults ?? 20))),
      labelIds: 'INBOX',
    });
    if (params.pageToken) qs.set('pageToken', params.pageToken);
    if (params.query) qs.set('q', params.query);

    const listResp = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?${qs.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15000),
      }
    );
    const listData = (await listResp.json().catch(() => ({}))) as {
      messages?: Array<{ id: string; threadId?: string }>;
      nextPageToken?: string;
      error?: { message?: string; code?: number };
    };
    if (!listResp.ok) {
      const scopeErr =
        listResp.status === 403 && /insufficient|scope/i.test(listData.error?.message || '');
      return {
        ok: false,
        provider: 'GMAIL_API',
        status: 'ERROR',
        messages: [],
        scopeLimitation: scopeErr,
        errorMessage: scopeErr
          ? 'Gmail credentials lack inbox read permission (gmail.readonly or gmail.modify scope required).'
          : (listData.error?.message || `Gmail list error (HTTP ${listResp.status}).`).slice(0, 260),
      };
    }

    const refs = listData.messages || [];
    const results: SyncedInboundMessage[] = [];
    let latestHistoryId: string | undefined;

    for (const ref of refs.slice(0, 20)) {
      const msgResp = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!msgResp.ok) continue;
      const msgData = (await msgResp.json()) as {
        id: string;
        threadId?: string;
        historyId?: string;
        internalDate?: string;
        labelIds?: string[];
        payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
      };
      if (msgData.historyId) latestHistoryId = msgData.historyId;

      const hdrMap = new Map<string, string>();
      for (const h of msgData.payload?.headers || []) {
        hdrMap.set(h.name.toLowerCase(), h.value);
      }
      const fromParsed = parseAddressList(hdrMap.get('from') || '');
      const from = fromParsed[0] || { email: 'unknown@external', name: 'Unknown Sender' };
      const toRecipients = parseAddressList(hdrMap.get('to') || '');
      const ccRecipients = parseAddressList(hdrMap.get('cc') || '');
      const refsRaw = hdrMap.get('references') || '';
      const referencesHeaders = refsRaw
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const labels = msgData.labelIds || [];
      const extracted = extractGmailBodiesAndAttachments(msgData.payload);
      const internalMs = Number(msgData.internalDate);

      results.push({
        providerMessageId: msgData.id,
        providerThreadId: msgData.threadId,
        rfcMessageId: hdrMap.get('message-id') || `<${msgData.id}@gmail.api>`,
        inReplyTo: hdrMap.get('in-reply-to') || undefined,
        referencesHeaders,
        fromAddress: from.email,
        fromName: from.name || from.email,
        toRecipients,
        ccRecipients,
        subject: hdrMap.get('subject') || '(No Subject)',
        bodyHtml: extracted.html,
        bodyText: extracted.text,
        receivedAt: Number.isFinite(internalMs)
          ? new Date(internalMs).toISOString()
          : new Date().toISOString(),
        isRead: !labels.includes('UNREAD'),
        isStarred: labels.includes('STARRED'),
        isImportant: labels.includes('IMPORTANT'),
        attachments: extracted.attachments,
      });
    }

    return {
      ok: true,
      provider: 'GMAIL_API',
      status: 'OK',
      messages: results,
      nextPageToken: listData.nextPageToken,
      nextCheckpoint: latestHistoryId,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'GMAIL_API',
      status: 'ERROR',
      messages: [],
      errorMessage: (err instanceof Error ? err.message : 'Gmail inbox sync failed.').slice(0, 260),
    };
  }
}

export async function downloadProviderAttachment(
  providerMessageId: string,
  providerAttachmentId: string
): Promise<Buffer | null> {
  const gmail = getGmailApiConfig();
  if (!gmail.canReadInbox) return null;
  try {
    const accessToken = await resolveGmailAccessToken();
    const resp = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(providerMessageId)}/attachments/${encodeURIComponent(providerAttachmentId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { data?: string };
    if (!data.data) return null;
    return decodeBase64UrlToBuffer(data.data);
  } catch {
    return null;
  }
}

// ---------------- Secure Attachment Storage (Supabase Storage + confined disk fallback) ----------------
function getLocalAttachmentsRoot(): string {
  const root = path.resolve(resolveWritableDataDir(), 'email-attachments');
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

export async function storeEmailAttachmentBinary(params: {
  orgId: string;
  attachmentId: string;
  safeFileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ storageBackend: 'SUPABASE_STORAGE' | 'SERVER_DISK'; storagePath: string }> {
  const safeOrg = params.orgId.replace(/[^A-Z0-9_-]/gi, '_');
  const objectKey = `${safeOrg}/${params.attachmentId}_${params.safeFileName}`;
  const sb = getSupabaseStorageConfig();

  if (sb.configured) {
    const uploadUrl = `${sb.url}/storage/v1/object/${encodeURIComponent(sb.bucket)}/${objectKey
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const resp = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sb.serviceKey}`,
        apikey: sb.serviceKey,
        'Content-Type': params.mimeType || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: new Uint8Array(params.buffer),
      signal: AbortSignal.timeout(15000),
    });
    if (resp.ok) {
      return { storageBackend: 'SUPABASE_STORAGE', storagePath: objectKey };
    }
    throw new Error(`Supabase Storage upload failed (HTTP ${resp.status}).`);
  }

  const baseDir = getLocalAttachmentsRoot();
  const resolvedPath = path.resolve(baseDir, objectKey);
  if (!resolvedPath.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid attachment storage path rejected.');
  }
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  fs.writeFileSync(resolvedPath, params.buffer);
  return { storageBackend: 'SERVER_DISK', storagePath: objectKey };
}

export async function readEmailAttachmentBinary(
  meta: EmailAttachmentMeta,
  providerMessageId?: string
): Promise<Buffer | null> {
  if (meta.storageBackend === 'SUPABASE_STORAGE') {
    const sb = getSupabaseStorageConfig();
    if (!sb.configured) return null;
    const url = `${sb.url}/storage/v1/object/authenticated/${encodeURIComponent(sb.bucket)}/${meta.storagePath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${sb.serviceKey}`,
        apikey: sb.serviceKey,
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) return null;
    const arr = await resp.arrayBuffer();
    return Buffer.from(arr);
  }
  if (meta.storageBackend === 'PROVIDER_REF' && providerMessageId && meta.providerAttachmentId) {
    return downloadProviderAttachment(providerMessageId, meta.providerAttachmentId);
  }
  const baseDir = getLocalAttachmentsRoot();
  const resolvedPath = path.resolve(baseDir, meta.storagePath);
  if (!resolvedPath.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(resolvedPath)) return null;
  return fs.readFileSync(resolvedPath);
}

export async function deleteEmailAttachmentBinary(meta: EmailAttachmentMeta): Promise<void> {
  if (meta.storageBackend === 'SUPABASE_STORAGE') {
    const sb = getSupabaseStorageConfig();
    if (!sb.configured) return;
    const url = `${sb.url}/storage/v1/object/${encodeURIComponent(sb.bucket)}/${meta.storagePath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sb.serviceKey}`, apikey: sb.serviceKey },
      signal: AbortSignal.timeout(10000),
    }).catch(() => undefined);
    return;
  }
  if (meta.storageBackend === 'SERVER_DISK') {
    const baseDir = getLocalAttachmentsRoot();
    const resolvedPath = path.resolve(baseDir, meta.storagePath);
    if (resolvedPath.startsWith(baseDir + path.sep) && fs.existsSync(resolvedPath)) {
      fs.unlinkSync(resolvedPath);
    }
  }
}
