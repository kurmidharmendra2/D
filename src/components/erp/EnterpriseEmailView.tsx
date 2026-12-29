import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CalendarClock,
  Check,
  Clock,
  Download,
  FileEdit,
  Filter,
  Forward,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  ReplyAll,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { ModuleKey } from '../../types/erp';
import type {
  EmailDraftRecord,
  EmailFolder,
  EmailMessageRecord,
  EmailNotificationRule,
  EmailProviderDiagnostics,
  EmailScheduledJob,
  EmailSenderIdentity,
  EmailSignatureRecord,
  EmailTemplateCategory,
  EmailTemplateRecord,
} from '../../types/enterpriseEmail';
import {
  buildMessagesQuery,
  emailFetch,
  type EmailAnalytics,
  type EmailBootstrapResponse,
  type EmailMessagesListResponse,
} from './email/emailApi';
import {
  formatBytes,
  formatEmailDate,
  sanitizeEmailHtmlClient,
} from './email/emailClientSanitizer';
import { EmailComposerModal, type ComposerSeed } from './email/EmailComposerModal';
import { EmailSettingsDrawer } from './email/EmailSettingsDrawer';

interface EnterpriseEmailViewProps {
  onNavigateModule?: (moduleKey: ModuleKey) => void;
}

const FOLDER_ITEMS: Array<{ key: EmailFolder; label: string; icon: React.ReactNode }> = [
  { key: 'INBOX', label: 'Inbox', icon: <Inbox className="w-4 h-4" /> },
  { key: 'STARRED', label: 'Starred', icon: <Star className="w-4 h-4" /> },
  { key: 'IMPORTANT', label: 'Important', icon: <AlertCircle className="w-4 h-4" /> },
  { key: 'SNOOZED', label: 'Snoozed', icon: <Clock className="w-4 h-4" /> },
  { key: 'SENT', label: 'Sent', icon: <Send className="w-4 h-4" /> },
  { key: 'SCHEDULED', label: 'Scheduled', icon: <CalendarClock className="w-4 h-4" /> },
  { key: 'DRAFTS', label: 'Drafts', icon: <FileEdit className="w-4 h-4" /> },
  { key: 'ARCHIVE', label: 'Archive', icon: <Archive className="w-4 h-4" /> },
  { key: 'SPAM', label: 'Spam', icon: <ShieldAlert className="w-4 h-4" /> },
  { key: 'TRASH', label: 'Trash', icon: <Trash2 className="w-4 h-4" /> },
];

const EMPTY_COUNTS: Record<EmailFolder, number> = {
  INBOX: 0,
  SENT: 0,
  DRAFTS: 0,
  STARRED: 0,
  IMPORTANT: 0,
  SNOOZED: 0,
  SCHEDULED: 0,
  ARCHIVE: 0,
  SPAM: 0,
  TRASH: 0,
};

export const EnterpriseEmailView: React.FC<EnterpriseEmailViewProps> = () => {
  const { activeUser, activeOrgId, authToken, notify } = useErp();

  const [folder, setFolder] = useState<EmailFolder>('INBOX');
  const [folderCounts, setFolderCounts] = useState<Record<EmailFolder, number>>(EMPTY_COUNTS);
  const [analytics, setAnalytics] = useState<EmailAnalytics | null>(null);
  const [diagnostics, setDiagnostics] = useState<EmailProviderDiagnostics | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authorizedSenders, setAuthorizedSenders] = useState<EmailSenderIdentity[]>([]);
  const [senderIdentities, setSenderIdentities] = useState<EmailSenderIdentity[]>([]);
  const [templates, setTemplates] = useState<EmailTemplateRecord[]>([]);
  const [signatures, setSignatures] = useState<EmailSignatureRecord[]>([]);
  const [notificationRules, setNotificationRules] = useState<EmailNotificationRule[]>([]);

  const [messages, setMessages] = useState<EmailMessageRecord[]>([]);
  const [drafts, setDrafts] = useState<EmailDraftRecord[]>([]);
  const [scheduledJobs, setScheduledJobs] = useState<EmailScheduledJob[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedMessage, setSelectedMessage] = useState<EmailMessageRecord | null>(null);
  const [threadMessages, setThreadMessages] = useState<EmailMessageRecord[]>([]);
  const [viewPlainText, setViewPlainText] = useState(false);

  // Search / filters / sort
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterHasAttachment, setFilterHasAttachment] = useState(false);
  const [filterUnread, setFilterUnread] = useState(false);
  const [filterStarred, setFilterStarred] = useState(false);
  const [filterCategory, setFilterCategory] = useState<EmailTemplateCategory | ''>('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'sender' | 'subject'>('newest');

  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);

  // Modals / Drawers
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerSeed, setComposerSeed] = useState<ComposerSeed>({ mode: 'NEW' });
  const [settingsOpen, setSettingsOpen] = useState(false);

  const loadBootstrap = useCallback(async () => {
    if (!activeOrgId) return;
    try {
      const data = await emailFetch<EmailBootstrapResponse>(
        `/api/email/bootstrap?orgId=${encodeURIComponent(activeOrgId)}`,
        { token: authToken }
      );
      setFolderCounts(data.folderCounts);
      setAnalytics(data.analytics);
      setDiagnostics(data.diagnostics);
      setIsAdmin(data.isAdmin);
      setAuthorizedSenders(data.authorizedSenders);
      setSenderIdentities(data.senderIdentities);
      setTemplates(data.templates);
      setSignatures(data.signatures);
      setNotificationRules(data.notificationRules);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load email settings.', 'error');
    }
  }, [activeOrgId, authToken, notify]);

  const loadFolderItems = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setSelectedIds(new Set());
    try {
      const url = buildMessagesQuery({
        orgId: activeOrgId,
        folder,
        q: searchQuery.trim() || undefined,
        hasAttachment: filterHasAttachment,
        unread: filterUnread,
        starred: filterStarred,
        category: filterCategory,
        dateFrom: filterDateFrom || undefined,
        dateTo: filterDateTo || undefined,
        sort: sortBy,
        limit: 50,
      });
      const res = await emailFetch<EmailMessagesListResponse>(url, { token: authToken });
      setMessages(res.messages);
      setFolderCounts(res.folderCounts);

      if (folder === 'DRAFTS') {
        const drfRes = await emailFetch<{ ok: true; drafts: EmailDraftRecord[] }>(
          `/api/email/drafts?orgId=${encodeURIComponent(activeOrgId)}`,
          { token: authToken }
        );
        setDrafts(drfRes.drafts || []);
      }
      if (folder === 'SCHEDULED') {
        const jobRes = await emailFetch<{ ok: true; jobs: EmailScheduledJob[] }>(
          `/api/email/scheduled?orgId=${encodeURIComponent(activeOrgId)}`,
          { token: authToken }
        );
        setScheduledJobs(jobRes.jobs || []);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load emails.', 'error');
    } finally {
      setLoading(false);
    }
  }, [
    activeOrgId,
    authToken,
    folder,
    searchQuery,
    filterHasAttachment,
    filterUnread,
    filterStarred,
    filterCategory,
    filterDateFrom,
    filterDateTo,
    sortBy,
    notify,
  ]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    void loadFolderItems();
  }, [loadFolderItems]);

  const openMessage = async (msg: EmailMessageRecord) => {
    setSelectedMessage(msg);
    setViewPlainText(false);
    try {
      const res = await emailFetch<{ ok: true; messages: EmailMessageRecord[] }>(
        `/api/email/threads/${encodeURIComponent(msg.threadId)}?orgId=${encodeURIComponent(activeOrgId)}`,
        { token: authToken }
      );
      setThreadMessages(res.messages || [msg]);
    } catch {
      setThreadMessages([msg]);
    }
    if (!msg.isRead) {
      try {
        await emailFetch(`/api/email/messages/${encodeURIComponent(msg.id)}/action`, {
          method: 'POST',
          token: authToken,
          body: { orgId: activeOrgId, action: 'read' },
        });
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, isRead: true } : m)));
        void loadBootstrap();
      } catch {
        // non-blocking
      }
    }
  };

  const handleMessageAction = async (
    msg: EmailMessageRecord,
    action: string,
    extra?: Record<string, unknown>
  ) => {
    try {
      await emailFetch(`/api/email/messages/${encodeURIComponent(msg.id)}/action`, {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId, action, ...extra },
      });
      notify(`Action "${action}" applied.`, 'success');
      if (['archive', 'trash', 'delete', 'spam', 'restore', 'permanent_delete', 'snooze'].includes(action)) {
        setSelectedMessage(null);
        setThreadMessages([]);
      }
      await Promise.all([loadFolderItems(), loadBootstrap()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const handleBulkAction = async (action: string) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      await emailFetch('/api/email/messages/bulk', {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId, ids, action },
      });
      notify(`Updated ${ids.length} message(s).`, 'success');
      setSelectedIds(new Set());
      setSelectedMessage(null);
      await Promise.all([loadFolderItems(), loadBootstrap()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk action failed.', 'error');
    }
  };

  const handleEmptyTrash = async () => {
    try {
      const res = await emailFetch<{ ok: true; deletedCount: number }>('/api/email/trash/empty', {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId, confirm: true },
      });
      setConfirmEmptyTrash(false);
      setSelectedMessage(null);
      notify(`Trash emptied (${res.deletedCount} removed).`, 'info');
      await Promise.all([loadFolderItems(), loadBootstrap()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not empty Trash.', 'error');
    }
  };

  const handleRetrySend = async (msg: EmailMessageRecord) => {
    try {
      await emailFetch(`/api/email/messages/${encodeURIComponent(msg.id)}/retry`, {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId },
      });
      notify('Email delivered on retry.', 'success');
      await Promise.all([loadFolderItems(), loadBootstrap()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Retry failed.', 'error');
    }
  };

  const handleCancelScheduled = async (jobId: string) => {
    try {
      await emailFetch(`/api/email/scheduled/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId },
      });
      notify('Scheduled email cancelled and moved to Drafts.', 'info');
      await Promise.all([loadFolderItems(), loadBootstrap()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not cancel schedule.', 'error');
    }
  };

  const handleSyncInbox = async () => {
    setSyncing(true);
    setSyncBanner(null);
    try {
      const res = await emailFetch<{
        ok: true;
        importedCount: number;
        duplicateCount: number;
      }>('/api/email/sync', {
        method: 'POST',
        token: authToken,
        body: { orgId: activeOrgId },
      });
      const summary = `Synced ${res.importedCount} new email(s) (${res.duplicateCount} duplicate skipped).`;
      setSyncBanner(summary);
      notify(summary, 'success');
      await Promise.all([loadFolderItems(), loadBootstrap()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Inbox sync unavailable.';
      setSyncBanner(msg);
      notify(msg, 'error');
      void loadBootstrap();
    } finally {
      setSyncing(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const downloadAttachment = (attId: string, preview = false) => {
    const url = `/api/email/attachments/${encodeURIComponent(attId)}/download?orgId=${encodeURIComponent(activeOrgId)}${preview ? '&preview=1' : ''}`;
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    void fetch(url, { headers, credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        const disp = res.headers.get('content-disposition') || '';
        const match = disp.match(/filename="([^"]+)"/);
        a.download = match ? match[1] : 'attachment';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
      })
      .catch((err) => notify(err instanceof Error ? err.message : 'Download failed.', 'error'));
  };

  const openComposer = (nextSeed: ComposerSeed) => {
    setComposerSeed(nextSeed);
    setComposerOpen(true);
  };

  const statusBadge = (status: EmailMessageRecord['deliveryStatus']) => {
    if (status === 'SENT') {
      return <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-medium">SENT</span>;
    }
    if (status === 'FAILED') {
      return <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 text-[10px] font-medium">FAILED</span>;
    }
    if (status === 'PENDING_CONFIG') {
      return <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-medium">PENDING CONFIG</span>;
    }
    if (status === 'SCHEDULED') {
      return <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 text-[10px] font-medium">SCHEDULED</span>;
    }
    return null;
  };

  return (
    <div className="erp-card flex flex-col h-[calc(100vh-110px)] min-h-[600px] overflow-hidden">
      {/* Top Bar: Title, Analytics Summary, Provider Status, Sync & Settings */}
      <div className="erp-header-wash px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold font-display text-slate-900 dark:text-slate-100 truncate">
              Enterprise Inbox
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Unread: <strong className="text-slate-800 dark:text-slate-200 font-mono">{analytics?.inboxUnread ?? 0}</strong></span>
              <span>Received: <strong className="text-slate-800 dark:text-slate-200 font-mono">{analytics?.receivedTotal ?? 0}</strong></span>
              <span>Sent: <strong className="text-slate-800 dark:text-slate-200 font-mono">{analytics?.sentTotal ?? 0}</strong></span>
              <span>Drafts: <strong className="text-slate-800 dark:text-slate-200 font-mono">{analytics?.draftsTotal ?? 0}</strong></span>
              <span>Scheduled: <strong className="text-slate-800 dark:text-slate-200 font-mono">{analytics?.scheduledTotal ?? 0}</strong></span>
              {(analytics?.failedTotal ?? 0) + (analytics?.pendingTotal ?? 0) > 0 && (
                <span className="text-rose-600 dark:text-rose-400">
                  Failed/Pending: <strong className="font-mono">{(analytics?.failedTotal ?? 0) + (analytics?.pendingTotal ?? 0)}</strong>
                </span>
              )}
              <span>
                Provider:{' '}
                <strong className={diagnostics?.sendConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                  {diagnostics?.activeProvider === 'GMAIL_API'
                    ? 'Gmail API'
                    : diagnostics?.activeProvider === 'SMTP'
                      ? 'SMTP (Send-only)'
                      : 'Not configured'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncInbox()}
            className="erp-btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync Inbox
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="erp-btn-secondary"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings
          </button>
        </div>
      </div>

      {/* Provider Limitation / Sync feedback banner */}
      {(syncBanner || diagnostics?.limitationNote) && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/70 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{syncBanner || diagnostics?.limitationNote}</span>
          </div>
          {syncBanner && (
            <button type="button" onClick={() => setSyncBanner(null)} className="text-amber-700 hover:underline shrink-0">
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main 3-Pane Webmail Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Folder Rail */}
        <aside className="w-full lg:w-52 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-2.5 flex flex-col gap-2 overflow-y-auto">
          <button
            type="button"
            onClick={() => openComposer({ mode: 'NEW' })}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <PenSquare className="w-3.5 h-3.5" />
            Compose
          </button>

          <nav className="flex lg:flex-col gap-0.5 overflow-x-auto lg:overflow-x-visible">
            {FOLDER_ITEMS.map((item) => {
              const count =
                item.key === 'INBOX'
                  ? analytics?.inboxUnread || 0
                  : folderCounts[item.key] || 0;
              const active = folder === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setFolder(item.key);
                    setSelectedMessage(null);
                    setThreadMessages([]);
                  }}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {item.icon}
                    {item.label}
                  </span>
                  {count > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Middle Message List */}
        <section className="w-full lg:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0 bg-white dark:bg-slate-900">
          {/* Search & Sort Toolbar */}
          <div className="p-2 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search ${folder.toLowerCase()}...`}
                  className="w-full pl-8 pr-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFilters((s) => !s)}
                title="Filters"
                className={`p-1.5 rounded border text-xs ${
                  showFilters
                    ? 'border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
              </button>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'sender' | 'subject')}
                aria-label="Sort emails"
                className="px-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="sender">Sender</option>
                <option value="subject">Subject</option>
              </select>
            </div>

            {showFilters && (
              <div className="p-2 rounded bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-[11px]">
                <div className="flex flex-wrap gap-3 text-slate-700 dark:text-slate-300">
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={filterUnread} onChange={(e) => setFilterUnread(e.target.checked)} />
                    Unread
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={filterStarred} onChange={(e) => setFilterStarred(e.target.checked)} />
                    Starred
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={filterHasAttachment} onChange={(e) => setFilterHasAttachment(e.target.checked)} />
                    Has Attachment
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="date" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                  <input type="date" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                </div>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value as EmailTemplateCategory | '')}
                  className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">All Categories</option>
                  <option value="PROCUREMENT">Procurement</option>
                  <option value="WAREHOUSE">Warehouse</option>
                  <option value="QUALITY_ASSURANCE">Quality Assurance</option>
                  <option value="QUALITY_CONTROL">Quality Control</option>
                  <option value="HR">HR</option>
                  <option value="FINANCE">Finance</option>
                  <option value="DOCUMENT_CONTROL">Document Control</option>
                </select>
              </div>
            )}

            {/* Bulk Action Bar */}
            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded bg-blue-50 dark:bg-blue-950/40 text-[11px]">
                <span className="font-semibold text-blue-700 dark:text-blue-300 px-1">
                  {selectedIds.size} selected
                </span>
                <button type="button" onClick={() => void handleBulkAction('read')} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">Read</button>
                <button type="button" onClick={() => void handleBulkAction('unread')} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">Unread</button>
                <button type="button" onClick={() => void handleBulkAction('star')} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">Star</button>
                <button type="button" onClick={() => void handleBulkAction('archive')} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">Archive</button>
                {folder === 'TRASH' ? (
                  <button type="button" onClick={() => void handleBulkAction('restore')} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">Restore</button>
                ) : (
                  <button type="button" onClick={() => void handleBulkAction('trash')} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-red-200 text-red-600">Trash</button>
                )}
              </div>
            )}

            {/* Empty Trash confirm */}
            {folder === 'TRASH' && messages.length > 0 && (
              <div className="flex items-center justify-between px-2 py-1 rounded bg-red-50 dark:bg-red-950/40 text-[11px] text-red-700 dark:text-red-300">
                <span>Items in Trash</span>
                {confirmEmptyTrash ? (
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => void handleEmptyTrash()} className="px-2 py-0.5 rounded bg-red-600 text-white font-medium">Confirm Delete All</button>
                    <button type="button" onClick={() => setConfirmEmptyTrash(false)} className="underline">Cancel</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmEmptyTrash(true)} className="font-semibold underline">
                    Empty Trash
                  </button>
                )}
              </div>
            )}
          </div>

          {/* List Body */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading && (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading messages...
              </div>
            )}

            {/* Autosaved drafts in DRAFTS folder */}
            {!loading &&
              folder === 'DRAFTS' &&
              drafts.map((drf) => (
                <button
                  key={drf.id}
                  type="button"
                  onClick={() => openComposer({ mode: 'DRAFT', draft: drf })}
                  className="w-full text-left p-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-700 dark:text-amber-400">Draft</span>
                    <span className="text-[10px] text-slate-400">{formatEmailDate(drf.updatedAt)}</span>
                  </div>
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                    {drf.subject || '(No Subject)'}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    To: {drf.toRecipients.map((r) => r.email).join(', ') || '(No recipients)'}
                  </div>
                </button>
              ))}

            {!loading &&
              messages.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                const checked = selectedIds.has(msg.id);
                const matchingJob =
                  folder === 'SCHEDULED'
                    ? scheduledJobs.find((j) => j.messageId === msg.id && j.status === 'PENDING')
                    : undefined;
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2 p-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    } ${!msg.isRead ? 'bg-slate-50/60 dark:bg-slate-800/30' : ''}`}
                    onClick={() => void openMessage(msg)}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleSelect(msg.id)}
                      className="mt-1 rounded border-slate-300"
                      aria-label={`Select ${msg.subject}`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs truncate ${!msg.isRead ? 'font-bold text-slate-900 dark:text-white' : 'font-medium text-slate-700 dark:text-slate-200'}`}>
                          {msg.direction === 'OUTBOUND'
                            ? `To: ${msg.toRecipients.map((r) => r.name || r.email).join(', ') || '(none)'}`
                            : msg.fromName || msg.fromAddress}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatEmailDate(msg.sentAt || msg.receivedAt || msg.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`text-xs truncate ${!msg.isRead ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-300'}`}>
                          {msg.subject}
                        </span>
                        {msg.hasAttachments && <Paperclip className="w-3 h-3 text-slate-400 shrink-0" />}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {msg.snippet}
                        </p>
                        <div className="flex items-center gap-1 shrink-0">
                          {statusBadge(msg.deliveryStatus)}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleMessageAction(msg, msg.isStarred ? 'unstar' : 'star');
                            }}
                            aria-label="Toggle star"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                msg.isStarred
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                      {matchingJob && (
                        <div className="mt-1 flex items-center justify-between text-[10px] text-blue-600 dark:text-blue-400">
                          <span>Scheduled: {new Date(matchingJob.scheduledFor).toLocaleString()}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCancelScheduled(matchingJob.id);
                            }}
                            className="underline text-red-600"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

            {!loading && messages.length === 0 && (folder !== 'DRAFTS' || drafts.length === 0) && (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <MailOpen className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                <div className="font-medium">No emails in {folder.toLowerCase()}</div>
                <div className="text-[11px]">
                  {folder === 'INBOX'
                    ? 'Click "Sync Inbox" once Gmail API OAuth is configured, or compose a new email.'
                    : 'Messages matching this folder and filter will appear here.'}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Reading / Thread Pane */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-white dark:bg-slate-900">
          {!selectedMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
              <Mail className="w-10 h-10 opacity-40" />
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Select an email to read
              </div>
              <div className="text-xs max-w-sm">
                Full conversation threading, sanitized HTML preview, attachment downloads, and Reply / Reply All / Forward actions appear here.
              </div>
            </div>
          ) : (
            <>
              {/* Action toolbar */}
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 bg-slate-50/70 dark:bg-slate-900 shrink-0">
                <button
                  type="button"
                  onClick={() => openComposer({ mode: 'REPLY', replyToMessage: selectedMessage })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-50"
                >
                  <Reply className="w-3.5 h-3.5" /> Reply
                </button>
                <button
                  type="button"
                  onClick={() => openComposer({ mode: 'REPLY_ALL', replyToMessage: selectedMessage })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-50"
                >
                  <ReplyAll className="w-3.5 h-3.5" /> Reply All
                </button>
                <button
                  type="button"
                  onClick={() => openComposer({ mode: 'FORWARD', replyToMessage: selectedMessage })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-50"
                >
                  <Forward className="w-3.5 h-3.5" /> Forward
                </button>
                {selectedMessage.attachments.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openComposer({
                        mode: 'FORWARD',
                        replyToMessage: selectedMessage,
                        includeForwardAttachments: true,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-50"
                  >
                    <Paperclip className="w-3.5 h-3.5" /> Fwd w/ Files
                  </button>
                )}

                <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                <button
                  type="button"
                  onClick={() => void handleMessageAction(selectedMessage, 'archive')}
                  className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  title="Archive"
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleMessageAction(selectedMessage, 'unread')}
                  className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  title="Mark Unread"
                >
                  <Mail className="w-3.5 h-3.5" />
                </button>
                {selectedMessage.folder === 'TRASH' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleMessageAction(selectedMessage, 'restore')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-emerald-700 hover:bg-emerald-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMessageAction(selectedMessage, 'permanent_delete')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Forever
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleMessageAction(selectedMessage, 'trash')}
                    className="p-1.5 rounded hover:bg-red-50 text-red-600"
                    title="Move to Trash"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setViewPlainText((p) => !p)}
                  className="ml-auto px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300"
                >
                  {viewPlainText ? 'View HTML' : 'Plain Text'}
                </button>
              </div>

              {/* Thread content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {selectedMessage.subject}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {statusBadge(selectedMessage.deliveryStatus)}
                    {selectedMessage.linkedDocRef && (
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 text-[10px] font-medium">
                        ERP Ref: {selectedMessage.linkedDocRef}
                      </span>
                    )}
                    {selectedMessage.deliveryStatus === 'FAILED' ||
                    selectedMessage.deliveryStatus === 'PENDING_CONFIG' ? (
                      <button
                        type="button"
                        onClick={() => void handleRetrySend(selectedMessage)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-medium hover:bg-blue-700"
                      >
                        <RefreshCw className="w-3 h-3" /> Retry Send
                      </button>
                    ) : null}
                  </div>
                </div>

                {(selectedMessage.securityFlags?.suspiciousLinkCount ?? 0) > 0 && (
                  <div className="p-2.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      Security warning: This email contains {selectedMessage.securityFlags?.suspiciousLinkCount} link(s) flagged as potentially risky (unencrypted HTTP, IP address, or mismatched text). Verify before clicking.
                    </span>
                  </div>
                )}

                {selectedMessage.errorMessage && (
                  <div className="p-2.5 rounded border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    <strong>Delivery Error:</strong> {selectedMessage.errorMessage}
                  </div>
                )}

                <div className="space-y-3">
                  {threadMessages.map((msg) => (
                    <article
                      key={msg.id}
                      className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                    >
                      <header className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {msg.fromName}{' '}
                            <span className="font-normal text-slate-500">&lt;{msg.fromAddress}&gt;</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            To: {msg.toRecipients.map((r) => r.email).join(', ')}
                            {msg.ccRecipients.length > 0 && ` · Cc: ${msg.ccRecipients.map((r) => r.email).join(', ')}`}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-400 shrink-0">
                          {new Date(msg.sentAt || msg.receivedAt || msg.createdAt).toLocaleString()}
                        </div>
                      </header>

                      <div className="p-4 text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                        {viewPlainText ? (
                          <pre className="whitespace-pre-wrap font-sans text-xs">{msg.bodyText}</pre>
                        ) : (
                          <div
                            className="break-words space-y-2"
                            // Safe: strictly sanitized server-side AND client-side via allowlist DOMParser
                            dangerouslySetInnerHTML={{
                              __html: sanitizeEmailHtmlClient(msg.bodyHtml),
                            }}
                          />
                        )}
                      </div>

                      {msg.attachments.length > 0 && (
                        <footer className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex flex-wrap gap-2">
                          {msg.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => downloadAttachment(att.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs hover:bg-slate-100 dark:hover:bg-slate-700"
                            >
                              <Paperclip className="w-3 h-3 text-blue-500" />
                              <span className="truncate max-w-[180px]">{att.fileName}</span>
                              <span className="text-[10px] text-slate-400">{formatBytes(att.sizeBytes)}</span>
                              <Download className="w-3 h-3 text-slate-500" />
                            </button>
                          ))}
                        </footer>
                      )}
                    </article>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="text-[11px] text-slate-400">
                    Message-ID: {selectedMessage.rfcMessageId}
                    {selectedMessage.providerMessageId ? ` · Provider ID: ${selectedMessage.providerMessageId}` : ''}
                  </span>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* Composer Modal */}
      <EmailComposerModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        orgId={activeOrgId}
        authToken={authToken}
        currentUserEmail={activeUser?.email || ''}
        currentUserName={activeUser?.name || ''}
        authorizedSenders={authorizedSenders}
        templates={templates}
        signatures={signatures}
        seed={composerSeed}
        onSentOrScheduled={() => {
          void Promise.all([loadFolderItems(), loadBootstrap()]);
        }}
        onDraftSaved={() => {
          void loadBootstrap();
        }}
        notify={notify}
      />

      {/* Settings & Diagnostics Drawer */}
      <EmailSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        orgId={activeOrgId}
        authToken={authToken}
        isAdmin={isAdmin}
        diagnostics={diagnostics}
        templates={templates}
        signatures={signatures}
        senderIdentities={senderIdentities}
        notificationRules={notificationRules}
        onRefresh={() => {
          void loadBootstrap();
        }}
        notify={notify}
      />
    </div>
  );
};
