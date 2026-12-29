import React, { useEffect, useState } from 'react';
import {
  FileText,
  History,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Signature,
  Trash2,
  UserCheck,
  Workflow,
  X,
} from 'lucide-react';
import type {
  EmailAuditEvent,
  EmailNotificationRule,
  EmailProviderDiagnostics,
  EmailSenderIdentity,
  EmailSignatureRecord,
  EmailTemplateCategory,
  EmailTemplateRecord,
} from '../../../types/enterpriseEmail';
import { emailFetch } from './emailApi';
import { sanitizeEmailHtmlClient } from './emailClientSanitizer';

type SettingsTab = 'templates' | 'signatures' | 'identities' | 'rules' | 'diagnostics' | 'audit';

interface EmailSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  orgId: string;
  authToken: string | null;
  isAdmin: boolean;
  diagnostics: EmailProviderDiagnostics | null;
  templates: EmailTemplateRecord[];
  signatures: EmailSignatureRecord[];
  senderIdentities: EmailSenderIdentity[];
  notificationRules: EmailNotificationRule[];
  onRefresh: () => void;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const CATEGORIES: EmailTemplateCategory[] = [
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
];

export const EmailSettingsDrawer: React.FC<EmailSettingsDrawerProps> = ({
  open,
  onClose,
  orgId,
  authToken,
  isAdmin,
  diagnostics,
  templates,
  signatures,
  senderIdentities,
  notificationRules,
  onRefresh,
  notify,
}) => {
  const [tab, setTab] = useState<SettingsTab>('diagnostics');
  const [auditEvents, setAuditEvents] = useState<EmailAuditEvent[]>([]);

  // Template form
  const [tplName, setTplName] = useState('');
  const [tplCat, setTplCat] = useState<EmailTemplateCategory>('GENERAL');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('<p>Dear {{recipient_name}},</p><p></p>');

  // Signature form
  const [sigName, setSigName] = useState('');
  const [sigScope, setSigScope] = useState<'PERSONAL' | 'DEPARTMENT' | 'ORGANISATION'>('PERSONAL');
  const [sigEmpName, setSigEmpName] = useState('');
  const [sigDesig, setSigDesig] = useState('');
  const [sigDept, setSigDept] = useState('');
  const [sigEmail, setSigEmail] = useState('');
  const [sigPhone, setSigPhone] = useState('');
  const [sigPhoneExternal, setSigPhoneExternal] = useState(false);
  const [sigWebsite, setSigWebsite] = useState('');
  const [sigAddress, setSigAddress] = useState('');
  const [sigDisclaimer, setSigDisclaimer] = useState('');
  const [sigDefault, setSigDefault] = useState(true);

  // Sender identity form (admin)
  const [identEmail, setIdentEmail] = useState('');
  const [identDisplay, setIdentDisplay] = useState('');
  const [identType, setIdentType] = useState<'SHARED' | 'DEPARTMENT' | 'ALIAS'>('SHARED');
  const [identDept, setIdentDept] = useState('');
  const [identVerified, setIdentVerified] = useState(false);

  useEffect(() => {
    if (!open || tab !== 'audit') return;
    void emailFetch<{ ok: true; events: EmailAuditEvent[] }>(
      `/api/email/audit?orgId=${encodeURIComponent(orgId)}`,
      { token: authToken }
    )
      .then((res) => setAuditEvents(res.events || []))
      .catch(() => setAuditEvents([]));
  }, [open, tab, orgId, authToken]);

  if (!open) return null;

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await emailFetch('/api/email/templates', {
        method: 'POST',
        token: authToken,
        body: {
          orgId,
          name: tplName,
          category: tplCat,
          subjectTemplate: tplSubject,
          bodyHtmlTemplate: tplBody,
        },
      });
      setTplName('');
      setTplSubject('');
      setTplBody('<p>Dear {{recipient_name}},</p><p></p>');
      notify('Template saved.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save template.', 'error');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await emailFetch(`/api/email/templates/${encodeURIComponent(id)}?orgId=${encodeURIComponent(orgId)}`, {
        method: 'DELETE',
        token: authToken,
      });
      notify('Template removed.', 'info');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleSaveSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await emailFetch('/api/email/signatures', {
        method: 'POST',
        token: authToken,
        body: {
          orgId,
          name: sigName || 'Default Signature',
          scope: sigScope,
          employeeName: sigEmpName,
          designation: sigDesig,
          department: sigDept,
          officialEmail: sigEmail,
          contactNumber: sigPhone,
          includePhoneOnExternal: sigPhoneExternal,
          organisationName: orgId,
          website: sigWebsite,
          address: sigAddress,
          disclaimer: sigDisclaimer,
          isDefault: sigDefault,
        },
      });
      setSigName('');
      notify('Signature saved.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save signature.', 'error');
    }
  };

  const handleDeleteSignature = async (id: string) => {
    try {
      await emailFetch(`/api/email/signatures/${encodeURIComponent(id)}?orgId=${encodeURIComponent(orgId)}`, {
        method: 'DELETE',
        token: authToken,
      });
      notify('Signature deleted.', 'info');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleAddIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await emailFetch('/api/email/identities', {
        method: 'POST',
        token: authToken,
        body: {
          orgId,
          emailAddress: identEmail,
          displayName: identDisplay,
          identityType: identType,
          department: identDept,
          verified: identVerified,
        },
      });
      setIdentEmail('');
      setIdentDisplay('');
      setIdentDept('');
      setIdentVerified(false);
      notify('Sender identity added.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add sender identity.', 'error');
    }
  };

  const handleToggleRule = async (rule: EmailNotificationRule) => {
    try {
      await emailFetch(`/api/email/rules/${encodeURIComponent(rule.id)}`, {
        method: 'PUT',
        token: authToken,
        body: { orgId, enabled: !rule.enabled },
      });
      notify(`${rule.eventLabel} ${!rule.enabled ? 'enabled' : 'disabled'}.`, 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update rule.', 'error');
    }
  };

  const tabs: Array<{ key: SettingsTab; label: string; icon: React.ReactNode }> = [
    { key: 'diagnostics', label: 'Provider & DNS', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { key: 'templates', label: 'Templates', icon: <FileText className="w-3.5 h-3.5" /> },
    { key: 'signatures', label: 'Signatures', icon: <Signature className="w-3.5 h-3.5" /> },
    { key: 'identities', label: 'Senders', icon: <UserCheck className="w-3.5 h-3.5" /> },
    { key: 'rules', label: 'ERP Alerts', icon: <Workflow className="w-3.5 h-3.5" /> },
    { key: 'audit', label: 'Audit Log', icon: <History className="w-3.5 h-3.5" /> },
  ];

  const inputCls =
    'w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50" role="dialog" aria-modal="true">
      <div className="w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-800/70">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Enterprise Email Settings & Security
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
            aria-label="Close settings"
          >
            <X className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          </button>
        </div>

        <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-700 px-2 bg-white dark:bg-slate-900">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                tab === t.key
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'diagnostics' && diagnostics && (
            <div className="space-y-3 text-xs">
              {diagnostics.limitationNote && (
                <div className="p-3 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 flex gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{diagnostics.limitationNote}</span>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Gmail REST API v1</div>
                  <div>Status: {diagnostics.gmailApi.configured ? 'Configured' : 'Not configured'}</div>
                  <div>Send: {diagnostics.gmailApi.canSend ? 'Enabled' : 'Disabled'}</div>
                  <div>Inbox Sync: {diagnostics.gmailApi.canReadInbox ? 'Enabled' : 'Disabled'}</div>
                  <div className="text-slate-500">Account: {diagnostics.gmailApi.userEmailMasked || '—'}</div>
                </div>
                <div className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Authenticated SMTP</div>
                  <div>Status: {diagnostics.smtp.configured ? 'Configured' : 'Not configured'}</div>
                  <div>Host: {diagnostics.smtp.hostMasked || '—'} ({diagnostics.smtp.port})</div>
                  <div>Send: {diagnostics.smtp.supportsSend ? 'Enabled' : 'Disabled'}</div>
                  <div className="text-slate-500">Inbox Sync: Not supported (send-only)</div>
                </div>
              </div>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Attachment Storage</div>
                <div>
                  Backend:{' '}
                  {diagnostics.supabaseStorage.configured
                    ? `Supabase Storage (${diagnostics.supabaseStorage.bucket})`
                    : 'Server-confined local disk fallback (configure SUPABASE_SERVICE_ROLE_KEY for durable cloud storage)'}
                </div>
              </div>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Domain Authentication (SPF / DKIM / DMARC)
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                    SPF: {diagnostics.domainAuth.spf}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                    DKIM: {diagnostics.domainAuth.dkim}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                    DMARC: {diagnostics.domainAuth.dmarc}
                  </span>
                </div>
                <p className="text-slate-500 dark:text-slate-400">{diagnostics.domainAuth.guidance}</p>
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveTemplate} className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Create Reusable Template</div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <input required value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Template name" className={inputCls} />
                  <select value={tplCat} onChange={(e) => setTplCat(e.target.value as EmailTemplateCategory)} className={inputCls}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <input required value={tplSubject} onChange={(e) => setTplSubject(e.target.value)} placeholder="Subject template (supports {{reference_no}})" className={inputCls} />
                <textarea required rows={3} value={tplBody} onChange={(e) => setTplBody(e.target.value)} placeholder="HTML body template" className={inputCls} />
                <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">
                  <Plus className="w-3.5 h-3.5" /> Save Template
                </button>
              </form>

              <div className="space-y-2">
                {templates.map((t) => (
                  <div key={t.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {t.name}{' '}
                        <span className="ml-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                          {t.category}
                        </span>
                      </div>
                      <div className="text-slate-500 truncate">{t.subjectTemplate}</div>
                    </div>
                    {!t.isSystemDefault && (
                      <button type="button" onClick={() => void handleDeleteTemplate(t.id)} className="text-slate-400 hover:text-red-500">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'signatures' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveSignature} className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Create Email Signature</div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <input required value={sigName} onChange={(e) => setSigName(e.target.value)} placeholder="Signature label" className={inputCls} />
                  <select value={sigScope} onChange={(e) => setSigScope(e.target.value as 'PERSONAL' | 'DEPARTMENT' | 'ORGANISATION')} className={inputCls}>
                    <option value="PERSONAL">Personal</option>
                    {isAdmin && <option value="DEPARTMENT">Department</option>}
                    {isAdmin && <option value="ORGANISATION">Organisation</option>}
                  </select>
                  <input required value={sigEmpName} onChange={(e) => setSigEmpName(e.target.value)} placeholder="Full name" className={inputCls} />
                  <input required value={sigDesig} onChange={(e) => setSigDesig(e.target.value)} placeholder="Designation" className={inputCls} />
                  <input value={sigDept} onChange={(e) => setSigDept(e.target.value)} placeholder="Department" className={inputCls} />
                  <input required type="email" value={sigEmail} onChange={(e) => setSigEmail(e.target.value)} placeholder="Official email" className={inputCls} />
                  <input value={sigPhone} onChange={(e) => setSigPhone(e.target.value)} placeholder="Contact phone (optional)" className={inputCls} />
                  <input value={sigWebsite} onChange={(e) => setSigWebsite(e.target.value)} placeholder="Website URL (https://...)" className={inputCls} />
                </div>
                <input value={sigAddress} onChange={(e) => setSigAddress(e.target.value)} placeholder="Organisation address" className={inputCls} />
                <textarea rows={2} value={sigDisclaimer} onChange={(e) => setSigDisclaimer(e.target.value)} placeholder="Confidentiality disclaimer (optional)" className={inputCls} />
                <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={sigDefault} onChange={(e) => setSigDefault(e.target.checked)} />
                    Set as default
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={sigPhoneExternal} onChange={(e) => setSigPhoneExternal(e.target.checked)} />
                    Show phone on external emails
                  </label>
                </div>
                <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">
                  <Plus className="w-3.5 h-3.5" /> Save Signature
                </button>
              </form>

              <div className="space-y-2">
                {signatures.map((s) => (
                  <div key={s.id} className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {s.name} ({s.scope}){s.isDefault ? ' · Default' : ''}
                      </div>
                      <button type="button" onClick={() => void handleDeleteSignature(s.id)} className="text-slate-400 hover:text-red-500">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div
                      className="p-2 rounded bg-slate-50 dark:bg-slate-800/60"
                      // Safe: server & client allowlist sanitized signature HTML
                      dangerouslySetInnerHTML={{ __html: sanitizeEmailHtmlClient(s.renderedHtml) }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'identities' && (
            <div className="space-y-4 text-xs">
              {isAdmin && (
                <form onSubmit={handleAddIdentity} className="p-3 rounded border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Authorise Shared / Department Sender</div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <input required type="email" value={identEmail} onChange={(e) => setIdentEmail(e.target.value)} placeholder="purchase@company.com" className={inputCls} />
                    <input required value={identDisplay} onChange={(e) => setIdentDisplay(e.target.value)} placeholder="Display name" className={inputCls} />
                    <select value={identType} onChange={(e) => setIdentType(e.target.value as 'SHARED' | 'DEPARTMENT' | 'ALIAS')} className={inputCls}>
                      <option value="SHARED">Shared Mailbox</option>
                      <option value="DEPARTMENT">Department</option>
                      <option value="ALIAS">Alias</option>
                    </select>
                    <input value={identDept} onChange={(e) => setIdentDept(e.target.value)} placeholder="Department" className={inputCls} />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <input type="checkbox" checked={identVerified} onChange={(e) => setIdentVerified(e.target.checked)} />
                    Mark mailbox verified with provider
                  </label>
                  <div>
                    <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700">
                      <Plus className="w-3.5 h-3.5" /> Add Identity
                    </button>
                  </div>
                </form>
              )}
              <div className="space-y-2">
                {senderIdentities.map((i) => (
                  <div key={i.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {i.displayName} &lt;{i.emailAddress}&gt;
                      </div>
                      <div className="text-slate-500">
                        {i.identityType} · {i.verified ? 'Verified' : 'Unverified'} · {i.active ? 'Active' : 'Disabled'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'rules' && (
            <div className="space-y-2 text-xs">
              <p className="text-slate-500 dark:text-slate-400">
                ERP workflow notifications default to off until enabled by an administrator and backed by a live email provider.
              </p>
              {notificationRules.map((rule) => (
                <div key={rule.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      [{rule.moduleKey.toUpperCase()}] {rule.eventLabel}
                    </div>
                    <div className="text-slate-500 truncate">
                      Roles: {rule.recipientRoles.join(', ') || 'None'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => void handleToggleRule(rule)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium shrink-0 disabled:opacity-50 ${
                      rule.enabled
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {rule.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'audit' && (
            <div className="space-y-2 text-xs">
              {auditEvents.length === 0 && (
                <div className="text-slate-500">No email audit events recorded yet.</div>
              )}
              {auditEvents.map((ev) => (
                <div key={ev.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{ev.action}</span>
                    <span className="text-[10px] text-slate-500">{new Date(ev.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">{ev.summary}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Actor: {ev.actorName}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
