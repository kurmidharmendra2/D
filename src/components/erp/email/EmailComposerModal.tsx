import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Loader2,
  Paperclip,
  Send,
  Signature,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  EmailAttachmentMeta,
  EmailDraftRecord,
  EmailMessageRecord,
  EmailRecipient,
  EmailSenderIdentity,
  EmailSignatureRecord,
  EmailTemplateRecord,
} from '../../../types/enterpriseEmail';
import { emailFetch, fileToBase64, type EmailApiError } from './emailApi';
import {
  escapeClientText,
  formatBytes,
  isValidClientEmail,
  sanitizeEmailHtmlClient,
  stripHtmlToTextClient,
} from './emailClientSanitizer';
import { RecipientInput } from './RecipientInput';
import { RichTextEmailEditor } from './RichTextEmailEditor';

export interface ComposerSeed {
  mode: 'NEW' | 'REPLY' | 'REPLY_ALL' | 'FORWARD' | 'DRAFT';
  replyToMessage?: EmailMessageRecord;
  draft?: EmailDraftRecord;
  includeForwardAttachments?: boolean;
}

interface EmailComposerModalProps {
  open: boolean;
  onClose: () => void;
  orgId: string;
  authToken: string | null;
  currentUserEmail: string;
  currentUserName: string;
  authorizedSenders: EmailSenderIdentity[];
  templates: EmailTemplateRecord[];
  signatures: EmailSignatureRecord[];
  seed: ComposerSeed;
  onSentOrScheduled: (status: 'SENT' | 'SCHEDULED', msg: EmailMessageRecord) => void;
  onDraftSaved?: () => void;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function makeIdempotencyKey(): string {
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const EmailComposerModal: React.FC<EmailComposerModalProps> = ({
  open,
  onClose,
  orgId,
  authToken,
  currentUserEmail,
  currentUserName,
  authorizedSenders,
  templates,
  signatures,
  seed,
  onSentOrScheduled,
  onDraftSaved,
  notify,
}) => {
  const defaultFrom =
    authorizedSenders[0]?.emailAddress || currentUserEmail.trim().toLowerCase();
  const defaultSig = useMemo(
    () => signatures.find((s) => s.isDefault) || signatures[0],
    [signatures]
  );

  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeIdempotencyKey);
  const [fromAddress, setFromAddress] = useState<string>(defaultFrom);
  const [toRecipients, setToRecipients] = useState<EmailRecipient[]>([]);
  const [ccRecipients, setCcRecipients] = useState<EmailRecipient[]>([]);
  const [bccRecipients, setBccRecipients] = useState<EmailRecipient[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [attachments, setAttachments] = useState<EmailAttachmentMeta[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [selectedSignatureId, setSelectedSignatureId] = useState('');
  const [threadId, setThreadId] = useState<string | undefined>(undefined);
  const [inReplyTo, setInReplyTo] = useState<string | undefined>(undefined);
  const [referencesHeaders, setReferencesHeaders] = useState<string[]>([]);

  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<'IDLE' | 'SAVING' | 'SAVED' | 'ERROR'>('IDLE');
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  // Initialize composer fields whenever opened / seed changes
  useEffect(() => {
    if (!open) return;
    setDeliveryError(null);
    setAutosaveStatus('IDLE');
    setShowSchedule(false);
    setScheduledFor('');
    setSelectedTemplateId('');
    setIdempotencyKey(makeIdempotencyKey());

    const src = seed.replyToMessage;
    const drf = seed.draft;

    if (seed.mode === 'DRAFT' && drf) {
      setDraftId(drf.id);
      setIdempotencyKey(drf.idempotencyKey || makeIdempotencyKey());
      setFromAddress(drf.fromAddress || defaultFrom);
      setToRecipients(drf.toRecipients || []);
      setCcRecipients(drf.ccRecipients || []);
      setBccRecipients(drf.bccRecipients || []);
      setShowCc((drf.ccRecipients || []).length > 0);
      setShowBcc((drf.bccRecipients || []).length > 0);
      setSubject(drf.subject || '');
      setBodyHtml(drf.bodyHtml || '');
      setAttachments([]);
      setThreadId(drf.threadId);
      setInReplyTo(drf.inReplyTo);
      setReferencesHeaders(drf.referencesHeaders || []);
      setSelectedSignatureId(drf.signatureId || '');
      return;
    }

    setDraftId(undefined);
    setFromAddress(defaultFrom);
    setSelectedSignatureId(defaultSig?.id || '');
    const sigBlock = defaultSig ? `<br/>${defaultSig.renderedHtml}` : '';

    if ((seed.mode === 'REPLY' || seed.mode === 'REPLY_ALL') && src) {
      const replySubject = /^re:/i.test(src.subject) ? src.subject : `Re: ${src.subject}`;
      const myEmail = (defaultFrom || currentUserEmail).toLowerCase();
      const targetTo: EmailRecipient[] =
        src.direction === 'OUTBOUND' && src.toRecipients.length > 0
          ? src.toRecipients
          : [{ email: src.fromAddress, name: src.fromName, source: 'MANUAL' }];
      const targetCc: EmailRecipient[] =
        seed.mode === 'REPLY_ALL'
          ? [...src.toRecipients, ...src.ccRecipients].filter(
              (r) =>
                r.email.toLowerCase() !== myEmail &&
                !targetTo.some((t) => t.email.toLowerCase() === r.email.toLowerCase())
            )
          : [];
      const quoted = `<br/><br/><blockquote style="border-left: 2px solid #cbd5e1; margin: 8px 0; padding-left: 10px; color: #475569;"><p style="font-size:12px;color:#64748b;">On ${escapeClientText(new Date(src.sentAt || src.receivedAt || src.createdAt).toLocaleString())}, ${escapeClientText(src.fromName)} &lt;${escapeClientText(src.fromAddress)}&gt; wrote:</p>${sanitizeEmailHtmlClient(src.bodyHtml)}</blockquote>`;
      setToRecipients(targetTo);
      setCcRecipients(targetCc);
      setBccRecipients([]);
      setShowCc(targetCc.length > 0);
      setShowBcc(false);
      setSubject(replySubject);
      setBodyHtml(`<p></p>${sigBlock}${quoted}`);
      setAttachments([]);
      setThreadId(src.threadId);
      setInReplyTo(src.rfcMessageId);
      setReferencesHeaders(
        Array.from(new Set([...(src.referencesHeaders || []), src.rfcMessageId].filter(Boolean)))
      );
      return;
    }

    if (seed.mode === 'FORWARD' && src) {
      const fwdSubject = /^fwd:/i.test(src.subject) ? src.subject : `Fwd: ${src.subject}`;
      const fwdHeader = `<br/><br/><div style="border-top: 1px solid #cbd5e1; padding-top: 8px; color: #475569;"><p style="font-size:12px;"><strong>---------- Forwarded message ----------</strong><br/>From: ${escapeClientText(src.fromName)} &lt;${escapeClientText(src.fromAddress)}&gt;<br/>Date: ${escapeClientText(new Date(src.sentAt || src.receivedAt || src.createdAt).toLocaleString())}<br/>Subject: ${escapeClientText(src.subject)}</p>${sanitizeEmailHtmlClient(src.bodyHtml)}</div>`;
      setToRecipients([]);
      setCcRecipients([]);
      setBccRecipients([]);
      setShowCc(false);
      setShowBcc(false);
      setSubject(fwdSubject);
      setBodyHtml(`<p></p>${sigBlock}${fwdHeader}`);
      setAttachments(seed.includeForwardAttachments ? src.attachments || [] : []);
      setThreadId(undefined);
      setInReplyTo(undefined);
      setReferencesHeaders([]);
      return;
    }

    setToRecipients([]);
    setCcRecipients([]);
    setBccRecipients([]);
    setShowCc(false);
    setShowBcc(false);
    setSubject('');
    setBodyHtml(`<p></p>${sigBlock}`);
    setAttachments([]);
    setThreadId(undefined);
    setInReplyTo(undefined);
    setReferencesHeaders([]);
  }, [open, seed, defaultFrom, defaultSig, currentUserEmail]);

  // Debounced autosave draft (only when user typed content)
  useEffect(() => {
    if (!open) return;
    if (!subject.trim() && !stripHtmlToTextClient(bodyHtml) && toRecipients.length === 0) return;

    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(async () => {
      setAutosaveStatus('SAVING');
      try {
        const res = await emailFetch<{ ok: true; draft: EmailDraftRecord }>('/api/email/drafts', {
          method: 'POST',
          token: authToken,
          body: {
            id: draftId,
            orgId,
            fromAddress,
            fromName: authorizedSenders.find((s) => s.emailAddress === fromAddress)?.displayName || currentUserName,
            toRecipients,
            ccRecipients,
            bccRecipients,
            subject,
            bodyHtml,
            bodyText: stripHtmlToTextClient(bodyHtml),
            signatureId: selectedSignatureId || undefined,
            templateId: selectedTemplateId || undefined,
            attachmentIds: attachments.map((a) => a.id),
            threadId,
            inReplyTo,
            referencesHeaders,
            replyMode: seed.mode === 'DRAFT' ? 'NEW' : seed.mode,
            idempotencyKey,
          },
        });
        setDraftId(res.draft.id);
        setAutosaveStatus('SAVED');
        onDraftSaved?.();
      } catch {
        setAutosaveStatus('ERROR');
      }
    }, 1800);

    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [
    open,
    subject,
    bodyHtml,
    toRecipients,
    ccRecipients,
    bccRecipients,
    fromAddress,
    attachments,
  ]);

  if (!open) return null;

  const handleApplyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const recipientName = toRecipients[0]?.name || 'Team';
    const replaceVars = (str: string) =>
      str
        .replace(/\{\{\s*recipient_name\s*\}\}/g, recipientName)
        .replace(/\{\{\s*sender_name\s*\}\}/g, currentUserName || 'ERP User')
        .replace(/\{\{\s*organisation_name\s*\}\}/g, orgId);
    setSubject(replaceVars(tpl.subjectTemplate));
    const sig = signatures.find((s) => s.id === selectedSignatureId);
    setBodyHtml(`${replaceVars(tpl.bodyHtmlTemplate)}${sig ? `<br/>${sig.renderedHtml}` : ''}`);
  };

  const handleInsertSignature = (sigId: string) => {
    setSelectedSignatureId(sigId);
    const sig = signatures.find((s) => s.id === sigId);
    if (!sig) return;
    setBodyHtml((prev) => `${prev}<br/>${sig.renderedHtml}`);
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploading(true);
    setDeliveryError(null);
    try {
      for (const file of Array.from(fileList)) {
        if (file.size > 10 * 1024 * 1024) {
          notify(`"${file.name}" exceeds the 10 MB security limit.`, 'error');
          continue;
        }
        const contentBase64 = await fileToBase64(file);
        const res = await emailFetch<{ ok: true; attachment: EmailAttachmentMeta }>(
          '/api/email/attachments',
          {
            method: 'POST',
            token: authToken,
            body: {
              orgId,
              draftId,
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              contentBase64,
            },
          }
        );
        setAttachments((prev) => [...prev, res.attachment]);
        notify(`Attached "${res.attachment.fileName}"`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Attachment upload failed.';
      setDeliveryError(msg);
      notify(msg, 'error');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = async (att: EmailAttachmentMeta) => {
    setAttachments((prev) => prev.filter((a) => a.id !== att.id));
    if (!att.messageId) {
      try {
        await emailFetch(`/api/email/attachments/${encodeURIComponent(att.id)}?orgId=${encodeURIComponent(orgId)}`, {
          method: 'DELETE',
          token: authToken,
        });
      } catch {
        // non-blocking cleanup
      }
    }
  };

  const handleSend = async (isScheduleSubmit: boolean) => {
    setDeliveryError(null);
    if (!isValidClientEmail(fromAddress)) {
      setDeliveryError('Select a valid authorised sender identity.');
      return;
    }
    if (toRecipients.length === 0) {
      setDeliveryError('Add at least one valid "To" recipient before sending.');
      return;
    }
    if (!subject.trim()) {
      setDeliveryError('Enter an email subject before sending.');
      return;
    }
    if (isScheduleSubmit) {
      if (!scheduledFor || new Date(scheduledFor).getTime() <= Date.now() + 10000) {
        setDeliveryError('Choose a future date and time to schedule this email.');
        return;
      }
    }

    setIsSending(true);
    try {
      const selectedSender = authorizedSenders.find((s) => s.emailAddress === fromAddress);
      const res = await emailFetch<{
        ok: true;
        status: 'SENT' | 'SCHEDULED';
        message: EmailMessageRecord;
      }>('/api/email/send', {
        method: 'POST',
        token: authToken,
        body: {
          orgId,
          draftId,
          idempotencyKey,
          fromAddress,
          fromName: selectedSender?.displayName || currentUserName,
          toRecipients,
          ccRecipients,
          bccRecipients,
          subject: subject.trim(),
          bodyHtml,
          bodyText: stripHtmlToTextClient(bodyHtml),
          attachmentIds: attachments.map((a) => a.id),
          threadId,
          inReplyTo,
          referencesHeaders,
          scheduledFor: isScheduleSubmit ? new Date(scheduledFor).toISOString() : undefined,
        },
      });
      notify(
        res.status === 'SCHEDULED'
          ? `Email scheduled for ${new Date(scheduledFor).toLocaleString()}.`
          : 'Email delivered and confirmed by provider.',
        'success'
      );
      onSentOrScheduled(res.status, res.message);
      onClose();
    } catch (err) {
      const apiErr = err as EmailApiError;
      const errText = apiErr.message || 'Email was not sent.';
      setDeliveryError(errText);
      notify(errText, 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Compose Email"
    >
      <div className="w-full max-w-4xl max-h-[94vh] flex flex-col rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Send className="w-4 h-4 text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold truncate">
              {seed.mode === 'REPLY'
                ? 'Reply to Email'
                : seed.mode === 'REPLY_ALL'
                  ? 'Reply All'
                  : seed.mode === 'FORWARD'
                    ? 'Forward Email'
                    : seed.mode === 'DRAFT'
                      ? 'Resume Draft'
                      : 'New Enterprise Email'}
            </h2>
            {autosaveStatus === 'SAVING' && (
              <span className="text-[11px] text-slate-300">Saving draft...</span>
            )}
            {autosaveStatus === 'SAVED' && (
              <span className="text-[11px] text-emerald-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Draft saved
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-700 transition-colors"
            aria-label="Close composer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error banner (honest delivery/config error) */}
        {deliveryError && (
          <div className="px-4 py-2 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">
              <strong className="font-semibold">Not Delivered: </strong>
              <span>{deliveryError}</span>
            </div>
          </div>
        )}

        {/* Body scroll area */}
        <div
          className={`flex-1 overflow-y-auto px-4 py-2 space-y-1 ${
            isDragging ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleUploadFiles(e.dataTransfer.files);
          }}
        >
          {/* From dropdown (strictly backend-authorised identities) */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700/80 py-1.5">
            <span className="w-12 shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              From
            </span>
            <select
              value={fromAddress}
              onChange={(e) => setFromAddress(e.target.value)}
              className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none py-1"
            >
              {authorizedSenders.length === 0 && (
                <option value={currentUserEmail}>{currentUserEmail || 'No authorised sender email'}</option>
              )}
              {authorizedSenders.map((ident) => (
                <option key={ident.id} value={ident.emailAddress}>
                  {ident.displayName} &lt;{ident.emailAddress}&gt; ({ident.identityType})
                </option>
              ))}
            </select>
          </div>

          {/* To / CC / BCC */}
          <RecipientInput
            label="To"
            recipients={toRecipients}
            onChange={setToRecipients}
            orgId={orgId}
            authToken={authToken}
            otherRecipientEmails={[...ccRecipients, ...bccRecipients].map((r) => r.email)}
            rightAddon={
              <div className="flex items-center gap-2 text-[11px] text-blue-600 dark:text-blue-400">
                {!showCc && (
                  <button type="button" onClick={() => setShowCc(true)} className="hover:underline">
                    Cc
                  </button>
                )}
                {!showBcc && (
                  <button type="button" onClick={() => setShowBcc(true)} className="hover:underline">
                    Bcc
                  </button>
                )}
              </div>
            }
          />
          {showCc && (
            <RecipientInput
              label="Cc"
              recipients={ccRecipients}
              onChange={setCcRecipients}
              orgId={orgId}
              authToken={authToken}
              otherRecipientEmails={[...toRecipients, ...bccRecipients].map((r) => r.email)}
            />
          )}
          {showBcc && (
            <RecipientInput
              label="Bcc"
              recipients={bccRecipients}
              onChange={setBccRecipients}
              orgId={orgId}
              authToken={authToken}
              otherRecipientEmails={[...toRecipients, ...ccRecipients].map((r) => r.email)}
            />
          )}

          {/* Subject */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700/80 py-1.5">
            <span className="w-12 shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Subject
            </span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Enter clear email subject..."
              className="flex-1 bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none py-1"
            />
          </div>

          {/* Template & Signature quick pickers */}
          <div className="flex flex-wrap items-center gap-2 py-1.5">
            <div className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedTemplateId}
                onChange={(e) => handleApplyTemplate(e.target.value)}
                aria-label="Apply email template"
                className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 max-w-[230px]"
              >
                <option value="">Insert ERP Template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.category}] {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="inline-flex items-center gap-1.5">
              <Signature className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedSignatureId}
                onChange={(e) => handleInsertSignature(e.target.value)}
                aria-label="Insert email signature"
                className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 max-w-[210px]"
              >
                <option value="">Insert Signature...</option>
                {signatures.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.scope})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {isUploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Paperclip className="w-3 h-3" />}
              Attach Files
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.csv,.png,.jpg,.jpeg,.txt,.zip"
              className="sr-only"
              onChange={(e) => void handleUploadFiles(e.target.files)}
            />
          </div>

          {/* Rich Text Editor */}
          <RichTextEmailEditor valueHtml={bodyHtml} onChangeHtml={setBodyHtml} />

          {/* Attachments tray */}
          {attachments.length > 0 && (
            <div className="pt-2 space-y-1">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Attachments ({attachments.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <Paperclip className="w-3 h-3 text-blue-500 shrink-0" />
                    <span className="truncate max-w-[190px] text-slate-800 dark:text-slate-100">
                      {att.fileName}
                    </span>
                    <span className="text-[10px] text-slate-500">{formatBytes(att.sizeBytes)}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAttachment(att)}
                      className="text-slate-400 hover:text-red-500"
                      aria-label={`Remove ${att.fileName}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isDragging && (
            <div className="flex items-center justify-center gap-2 py-3 rounded border-2 border-dashed border-blue-400 text-xs font-medium text-blue-600 dark:text-blue-300">
              <Upload className="w-4 h-4" /> Drop files here to attach (max 10 MB each)
            </div>
          )}

          {/* Optional schedule panel */}
          {showSchedule && (
            <div className="mt-2 p-2.5 rounded border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 flex flex-wrap items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                Schedule Send:
              </span>
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={isSending || isUploading}
                onClick={() => void handleSend(true)}
                className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
              >
                Confirm Schedule
              </button>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSending || isUploading}
              onClick={() => void handleSend(false)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              {isSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {isSending ? 'Sending...' : 'Send'}
            </button>
            <button
              type="button"
              onClick={() => setShowSchedule((s) => !s)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Send Later
            </button>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Allowed: PDF, DOCX, XLSX, CSV, PNG, JPG, TXT, ZIP (max 10 MB)
          </span>
        </div>
      </div>
    </div>
  );
};
