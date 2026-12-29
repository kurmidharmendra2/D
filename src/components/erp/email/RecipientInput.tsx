import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { EmailRecipient } from '../../../types/enterpriseEmail';
import { emailFetch } from './emailApi';
import { isValidClientEmail } from './emailClientSanitizer';

interface RecipientInputProps {
  label: string;
  recipients: EmailRecipient[];
  onChange: (next: EmailRecipient[]) => void;
  orgId: string;
  authToken: string | null;
  placeholder?: string;
  otherRecipientEmails?: string[];
  rightAddon?: React.ReactNode;
}

const SOURCE_BADGE: Record<string, string> = {
  EMPLOYEE: 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  VENDOR: 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  CUSTOMER: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  CONTACT: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  RECENT: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  MANUAL: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
};

export const RecipientInput: React.FC<RecipientInputProps> = ({
  label,
  recipients,
  onChange,
  orgId,
  authToken,
  placeholder = 'Search directory or type email...',
  otherRecipientEmails = [],
  rightAddon,
}) => {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<EmailRecipient[]>([]);
  const [open, setOpen] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await emailFetch<{ ok: true; contacts: EmailRecipient[] }>(
          `/api/email/directory?orgId=${encodeURIComponent(orgId)}&q=${encodeURIComponent(query)}`,
          { token: authToken }
        );
        if (active) {
          const existingSet = new Set(recipients.map((r) => r.email.toLowerCase()));
          setSuggestions(res.contacts.filter((c) => !existingSet.has(c.email.toLowerCase())));
        }
      } catch {
        if (active) setSuggestions([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, open, orgId, authToken, recipients]);

  const addRecipient = (candidate: EmailRecipient) => {
    const cleanEmail = candidate.email.trim().toLowerCase();
    if (!cleanEmail) return;
    if (!isValidClientEmail(cleanEmail)) {
      setWarning(`"${candidate.email}" is not a valid email address.`);
      return;
    }
    const allExisting = new Set([
      ...recipients.map((r) => r.email.toLowerCase()),
      ...otherRecipientEmails.map((e) => e.toLowerCase()),
    ]);
    if (allExisting.has(cleanEmail)) {
      setWarning(`"${cleanEmail}" is already added.`);
      setQuery('');
      return;
    }
    setWarning(null);
    onChange([...recipients, { ...candidate, email: cleanEmail }]);
    setQuery('');
    setOpen(false);
  };

  const commitManualInput = (raw: string) => {
    const parts = raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    let addedAny = false;
    const nextList = [...recipients];
    const seen = new Set([
      ...nextList.map((r) => r.email.toLowerCase()),
      ...otherRecipientEmails.map((e) => e.toLowerCase()),
    ]);
    let warnMsg: string | null = null;
    for (const p of parts) {
      const clean = p.toLowerCase();
      if (!isValidClientEmail(clean)) {
        warnMsg = `Invalid email skipped: "${p}"`;
        continue;
      }
      if (seen.has(clean)) {
        warnMsg = `Duplicate email skipped: "${clean}"`;
        continue;
      }
      seen.add(clean);
      nextList.push({ email: clean, source: 'MANUAL' });
      addedAny = true;
    }
    setWarning(warnMsg);
    if (addedAny) onChange(nextList);
    setQuery('');
  };

  const removeAt = (idx: number) => {
    onChange(recipients.filter((_, i) => i !== idx));
  };

  return (
    <div ref={containerRef} className="relative border-b border-slate-200 dark:border-slate-700/80 py-1.5">
      <div className="flex items-start gap-2">
        <span className="w-12 shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400 pt-1.5">
          {label}
        </span>
        <div className="flex-1 flex flex-wrap items-center gap-1.5 min-h-[28px]">
          {recipients.map((r, idx) => (
            <span
              key={`${r.email}-${idx}`}
              className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
              title={`${r.name ? `${r.name} ` : ''}<${r.email}>${r.department ? ` · ${r.department}` : ''}`}
            >
              <span className="truncate max-w-[200px]">
                {r.name ? `${r.name} <${r.email}>` : r.email}
              </span>
              <button
                type="button"
                onClick={() => removeAt(idx)}
                className="text-slate-400 hover:text-red-500 transition-colors"
                aria-label={`Remove ${r.email}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              if (warning) setWarning(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
                if (query.trim()) {
                  e.preventDefault();
                  commitManualInput(query);
                }
              } else if (e.key === 'Backspace' && !query && recipients.length > 0) {
                removeAt(recipients.length - 1);
              }
            }}
            onBlur={() => {
              if (query.trim() && query.includes('@')) {
                commitManualInput(query);
              }
            }}
            placeholder={recipients.length === 0 ? placeholder : 'Add recipient...'}
            className="flex-1 min-w-[160px] bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none py-1"
          />
        </div>
        {rightAddon && <div className="shrink-0 pt-1">{rightAddon}</div>}
      </div>

      {warning && (
        <div className="ml-14 mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>{warning}</span>
        </div>
      )}

      {open && (
        <div className="absolute left-14 right-2 top-full z-40 mt-0.5 max-h-56 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
          {loading && (
            <div className="px-3 py-2 text-xs text-slate-500">Searching ERP directory...</div>
          )}
          {!loading && suggestions.length === 0 && (
            <div className="px-3 py-2 text-xs text-slate-500">
              {query.trim() && isValidClientEmail(query.trim()) ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addRecipient({ email: query.trim(), source: 'MANUAL' })}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  Add manual email: {query.trim()}
                </button>
              ) : (
                'No matching ERP contacts found. Type a valid email and press Enter.'
              )}
            </div>
          )}
          {!loading &&
            suggestions.map((c) => (
              <button
                key={`${c.source}-${c.email}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addRecipient(c)}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center justify-between gap-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {c.name || c.email}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {c.email}
                    {c.designation ? ` · ${c.designation}` : ''}
                    {c.department ? ` · ${c.department}` : ''}
                  </div>
                </div>
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                    SOURCE_BADGE[c.source || 'CONTACT'] || SOURCE_BADGE.CONTACT
                  }`}
                >
                  {c.source || 'CONTACT'}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
};
