import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  INTERNAL_ESIGN_NOTICE,
  type ESignDecision,
  type ESignRecord,
} from '../../config/esign.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

export interface ESignApprovalModalProps {
  open: boolean;
  title: string;
  moduleKey: string;
  moduleLabel: string;
  recordId: string;
  recordRef: string;
  stage?: string;
  documentVersion?: string;
  documentSnapshot?: unknown;
  allowedDecisions?: ESignDecision[];
  defaultDecision?: ESignDecision;
  customSubmitUrl?: string;
  customExtraBody?: Record<string, unknown>;
  onClose: () => void;
  onSuccess: (result: { decision: ESignDecision; esign?: ESignRecord; response: Record<string, unknown> }) => void;
}

const DECISION_LABELS: Record<ESignDecision, { label: string; color: string }> = {
  APPROVE: { label: 'Approve & E-Sign', color: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
  REJECT: { label: 'Reject', color: 'bg-rose-600 hover:bg-rose-700 text-white' },
  RETURN_FOR_CORRECTION: { label: 'Return for Correction', color: 'bg-amber-600 hover:bg-amber-700 text-white' },
  HOLD: { label: 'Place on Hold', color: 'bg-slate-700 hover:bg-slate-800 text-white' },
};

export const ESignApprovalModal: React.FC<ESignApprovalModalProps> = ({
  open,
  title,
  moduleKey,
  moduleLabel,
  recordId,
  recordRef,
  stage = 'FINAL_APPROVAL',
  documentVersion = 'v1.0',
  documentSnapshot,
  allowedDecisions = ['APPROVE', 'REJECT', 'RETURN_FOR_CORRECTION', 'HOLD'],
  defaultDecision = 'APPROVE',
  customSubmitUrl,
  customExtraBody,
  onClose,
  onSuccess,
}) => {
  const { authToken, activeOrgId, activeUser, isGuestMode } = useErp();
  const [decision, setDecision] = useState<ESignDecision>(defaultDecision);
  const [comments, setComments] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (isGuestMode) {
      setError('Password-verified E-Sign is disabled in Guest Sandbox. Sign in with your individual account to execute approvals.');
      return;
    }
    if (!password) {
      setError('Please re-enter your individual account password to authorize this action.');
      return;
    }
    if (decision !== 'APPROVE' && comments.trim().length < 4) {
      setError('Remarks/justification (min 4 characters) are mandatory when rejecting, returning, or holding a record.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = customSubmitUrl || '/api/erp/esign/execute';
      const bodyPayload = {
        orgId: activeOrgId,
        moduleKey,
        moduleLabel,
        recordId,
        recordRef,
        stage,
        decision,
        comments: comments.trim(),
        password,
        documentVersion,
        documentSnapshot: documentSnapshot ?? { recordId, recordRef, stage, documentVersion },
        ...(customExtraBody ?? {}),
      };
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(bodyPayload),
      });
      const json = await parseApiResponse<{ esign?: ESignRecord }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'E-Sign password verification failed.');
        setPassword('');
        return;
      }
      setPassword('');
      setComments('');
      onSuccess({ decision, esign: json.esign, response: json });
      onClose();
    } catch {
      setError('Network error during server-side E-Sign verification.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold leading-tight">{title}</h3>
              <p className="text-[10px] text-slate-300 font-mono">{recordRef} · {stage} · {documentVersion}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-xs">
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Signer: {activeUser?.name} ({activeUser?.roleTitle})
              </span>
              <span className="text-[10px] font-mono text-slate-500">ID: {activeUser?.id?.slice(0, 12)}</span>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">
              {INTERNAL_ESIGN_NOTICE.note}
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700 dark:text-slate-300">Approval Decision</span>
            <div className="grid grid-cols-2 gap-1.5">
              {allowedDecisions.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDecision(d)}
                  className={`px-2.5 py-2 rounded-lg text-[11px] font-semibold border transition ${
                    decision === d
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-500'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {d.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Approval Comments / Remarks {decision !== 'APPROVE' && <span className="text-rose-600">*</span>}
            </span>
            <textarea
              rows={2}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder={decision === 'APPROVE' ? 'Optional verification remarks...' : 'Mandatory justification for decision...'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 focus:outline-none focus:border-indigo-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
              Re-enter Your Account Password (Mandatory Server Verification) *
            </span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your individual password — never stored or logged"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono focus:outline-none focus:border-indigo-500"
            />
          </label>

          {error && (
            <div className="flex items-start gap-2 text-[11px] text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
              <Lock className="w-3 h-3" /> SHA-256 tamper-evident hash logged
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isGuestMode}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${DECISION_LABELS[decision].color}`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {submitting ? 'Verifying...' : DECISION_LABELS[decision].label}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
