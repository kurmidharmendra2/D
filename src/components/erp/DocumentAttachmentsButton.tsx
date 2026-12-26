import React, { useRef, useState } from 'react';
import {
  Download,
  FileText,
  History,
  Paperclip,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { DocumentAttachment, ModuleKey } from '../../types/erp';

interface DocumentAttachmentsButtonProps {
  module: ModuleKey;
  recordRef: string;
  label?: string;
  compact?: boolean;
}

const ACCEPT_EXTENSIONS =
  '.pdf,.jpg,.jpeg,.png,.webp,.gif,.xlsx,.xls,.csv,.doc,.docx,.txt';

export const DocumentAttachmentsButton: React.FC<DocumentAttachmentsButtonProps> = ({
  module,
  recordRef,
  label = 'Docs',
  compact = true,
}) => {
  const {
    can,
    isGuestMode,
    documents,
    documentAuditLogs,
    uploadDocument,
    downloadDocument,
    deleteDocument,
  } = useErp();

  const [open, setOpen] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [replaceTarget, setReplaceTarget] = useState<DocumentAttachment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentAttachment | null>(null);
  const [deleteRemarks, setDeleteRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const canUpload = !isGuestMode && (can(module, 'add') || can(module, 'edit'));
  const canDelete = !isGuestMode && can(module, 'delete');

  const recordDocs = documents.filter(
    (d) => d.module === module && d.recordRef === recordRef && d.status !== 'DELETED'
  );
  const activeCount = recordDocs.filter((d) => d.status === 'ACTIVE').length;
  const recordAudit = documentAuditLogs.filter(
    (a) => a.module === module && a.recordRef === recordRef
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (file.size > 5 * 1024 * 1024) {
      setError('Maximum file size is 5 MB.');
      return;
    }
    setBusy(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });
      const ok = await uploadDocument({
        module,
        recordRef,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        remarks: remarks.trim() || (replaceTarget ? 'Replaced with updated revision' : 'Supporting compliance document'),
        replaceDocId: replaceTarget?.id,
      });
      if (ok) {
        setRemarks('');
        setReplaceTarget(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const ok = await deleteDocument(
      deleteTarget.id,
      deleteRemarks.trim() || 'Removed by authorized user'
    );
    setBusy(false);
    if (ok) {
      setDeleteTarget(null);
      setDeleteRemarks('');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
        title={`Attachments & immutable audit trail for ${recordRef}`}
      >
        <Paperclip className="w-3 h-3 text-[#0A6ED1] dark:text-sky-400" />
        <span>{label}</span>
        {activeCount > 0 && (
          <span className="font-mono text-[10px] font-bold text-[#0A6ED1] dark:text-sky-400">
            ({activeCount})
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end">
          <div className="bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 w-full max-w-lg h-full flex flex-col shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0A6ED1]" />
                  Documents &amp; Compliance Vault
                </h3>
                <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                  {module.toUpperCase()} · {recordRef}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {canUpload && (
                <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-2.5">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>
                      {replaceTarget
                        ? `Replace v${replaceTarget.version}: ${replaceTarget.fileName}`
                        : 'Upload New Attachment (PDF, JPG/PNG, Excel, Word)'}
                    </span>
                    {replaceTarget && (
                      <button
                        type="button"
                        onClick={() => setReplaceTarget(null)}
                        className="text-[11px] text-rose-600 hover:underline"
                      >
                        Cancel replace
                      </button>
                    )}
                  </div>
                  <input
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Remarks / reason (recorded in immutable audit trail)"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-xs"
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept={ACCEPT_EXTENSIONS}
                    onChange={(e) => void handleFileChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {busy ? 'Uploading...' : replaceTarget ? 'Select Revised File' : 'Choose & Upload File'}
                  </button>
                  {error && <div className="text-rose-600 text-[11px] font-medium">{error}</div>}
                </div>
              )}

              {/* Active & Replaced Files */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Attached Files ({recordDocs.length})
                </div>
                {recordDocs.length === 0 ? (
                  <div className="p-4 text-center text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded">
                    No attachments uploaded for {recordRef} yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded">
                    {recordDocs.map((doc) => (
                      <div key={doc.id} className="p-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {doc.fileName}{' '}
                            <span className="font-mono text-[10px] text-[#0A6ED1] dark:text-sky-400">
                              v{doc.version}
                            </span>
                            {doc.status === 'REPLACED' && (
                              <span className="ml-1.5 text-[10px] font-mono text-amber-600">
                                [SUPERSEDED]
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {(doc.sizeBytes / 1024).toFixed(1)} KB · {doc.uploadedByName} ({doc.uploadedByRole})
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(doc.uploadedAt).toLocaleString()} · {doc.remarks}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void downloadDocument(doc.id, doc.fileName)}
                            className="p-1.5 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Download (logged)"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {canUpload && doc.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => setReplaceTarget(doc)}
                              className="p-1.5 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Upload new version"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && doc.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(doc)}
                              className="p-1.5 border border-rose-300 dark:border-rose-800 text-rose-600 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Remove document (requires Delete right)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {deleteTarget && (
                <div className="p-3 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 space-y-2">
                  <div className="font-semibold text-rose-800 dark:text-rose-200">
                    Confirm removal of {deleteTarget.fileName} (v{deleteTarget.version})
                  </div>
                  <input
                    value={deleteRemarks}
                    onChange={(e) => setDeleteRemarks(e.target.value)}
                    placeholder="Reason for deletion (mandatory for QA audit trail)"
                    className="w-full px-2.5 py-1.5 border border-rose-300 dark:border-rose-700 rounded bg-white dark:bg-slate-900"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(null)}
                      className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void confirmDelete()}
                      className="px-3 py-1 font-semibold bg-rose-600 text-white rounded"
                    >
                      Confirm Remove
                    </button>
                  </div>
                </div>
              )}

              {/* Immutable Document Audit Trail */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Immutable Document Audit Trail ({recordAudit.length})
                </div>
                {recordAudit.length === 0 ? (
                  <div className="text-[11px] text-slate-400">
                    No document events logged yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recordAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 space-y-0.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-mono font-bold ${
                              entry.action === 'DELETED'
                                ? 'text-rose-600'
                                : entry.action === 'REPLACED'
                                  ? 'text-amber-600'
                                  : entry.action === 'VIEWED_DOWNLOADED'
                                    ? 'text-sky-600'
                                    : 'text-emerald-600'
                            }`}
                          >
                            {entry.action} · v{entry.version}
                          </span>
                          <span className="text-slate-400 font-mono">
                            {new Date(entry.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {entry.documentName}
                        </div>
                        <div className="text-slate-600 dark:text-slate-400">
                          By: {entry.actorName} ({entry.actorRole} · <span className="font-mono">{entry.actorUserId}</span>)
                        </div>
                        <div className="text-slate-500">Remarks: {entry.remarks}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
