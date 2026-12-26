import React, { useState } from 'react';
import { AlertTriangle, Lock, ShieldAlert, Trash2 } from 'lucide-react';
import { useErp } from '../../context/ErpContext';

export const SystemPurgeView: React.FC = () => {
  const { activeUser, activeOrgId, knownOrganisations, executeSystemPurge, isBusy } = useErp();

  const [scope, setScope] = useState<'RESET_ORG_DEMO' | 'PURGE_TENANT'>('RESET_ORG_DEMO');
  const [targetOrgId, setTargetOrgId] = useState(activeOrgId || 'ORG-DEMO');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  if (!activeUser?.isSuperDeveloper || activeUser.roleTemplate !== 'SUPER_SUPER_DEVELOPER') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900 rounded-xl p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Restricted System Purge Console
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Lifetime Data Retention Policy blocks standard data deletion across all organisations. Only the permanent SUPER_SUPER_DEVELOPER may access this console.
        </p>
      </div>
    );
  }

  const handleExecutePurge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed) return;
    const ok = await executeSystemPurge({
      password: adminPassword,
      scope,
      targetOrgId: scope === 'RESET_ORG_DEMO' ? 'ORG-DEMO' : targetOrgId,
      confirmed: true,
    });
    if (ok) {
      setAdminPassword('');
      setConfirmed(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
              Super-Super Developer System Purge Console
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              Standard DELETE requests across all ERP modules are permanently disabled under Lifetime Data Retention. Destructive tenant purge or ORG-DEMO factory reset requires explicit confirmation and your Super-Super Developer password.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <button
            type="button"
            onClick={() => {
              setScope('RESET_ORG_DEMO');
              setTargetOrgId('ORG-DEMO');
              setConfirmed(false);
            }}
            className={`p-4 text-left rounded-lg border text-xs ${
              scope === 'RESET_ORG_DEMO'
                ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="font-bold text-slate-900 dark:text-white">Reset ORG-DEMO to Factory Seed</div>
            <div className="text-slate-500 mt-1">
              Restores ORG-DEMO sample records only while preserving all other registered organisations and root credentials.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setScope('PURGE_TENANT');
              setConfirmed(false);
            }}
            className={`p-4 text-left rounded-lg border text-xs ${
              scope === 'PURGE_TENANT'
                ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="font-bold text-slate-900 dark:text-white">Purge Specific Organisation Records</div>
            <div className="text-slate-500 mt-1">
              Clears operational transactions inside the selected Organisation ID (audit record of purge is retained).
            </div>
          </button>
        </div>

        {scope === 'PURGE_TENANT' && (
          <div className="max-w-sm">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Target Organisation ID
            </label>
            <select
              value={targetOrgId}
              onChange={(e) => setTargetOrgId(e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {knownOrganisations.map((o) => (
                <option key={o.organisation_id} value={o.organisation_id}>
                  {o.organisation_id} — {o.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <form
          onSubmit={(e) => void handleExecutePurge(e)}
          className="space-y-3 bg-rose-50/50 dark:bg-rose-950/20 p-4 rounded-lg border border-rose-200 dark:border-rose-900"
        >
          <label className="flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 accent-rose-600"
            />
            <span>
              I explicitly confirm this destructive{' '}
              <span className="font-mono font-semibold">
                {scope === 'RESET_ORG_DEMO' ? 'ORG-DEMO reset' : `${targetOrgId} purge`}
              </span>
              . All other organisations remain retained for life.
            </span>
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="md:col-span-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                <Lock className="w-3.5 h-3.5 text-rose-600" />
                Confirm Super-Super Developer Password
              </label>
              <input
                required
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Enter current Super-Super Developer password"
                className="w-full h-10 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={isBusy || !adminPassword || !confirmed}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Authorize &amp; Execute Purge
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
