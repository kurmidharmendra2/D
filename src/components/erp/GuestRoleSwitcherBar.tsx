import React, { useState } from 'react';
import { RotateCcw, Shield, UserCheck, Eye, Wrench, Briefcase } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { GuestSandboxRole } from '../../types/erp';

const ROLE_OPTIONS: Array<{
  role: GuestSandboxRole;
  label: string;
  sub: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { role: 'OFFICER', label: 'Officer', sub: 'Maker', icon: Wrench },
  { role: 'SUPERVISOR', label: 'Supervisor', sub: 'Checker', icon: UserCheck },
  { role: 'MANAGER', label: 'Manager', sub: 'Approver', icon: Briefcase },
  { role: 'VIEWER', label: 'View-Only', sub: 'Read', icon: Eye },
];

/**
 * Compact floating role-switcher bar rendered strictly during Guest Demo Sandbox sessions.
 * Allows evaluators to switch between Maker -> Checker -> Approver -> View-Only roles
 * to test full Maker-Checker workflows in an isolated ORG-DEMO sandbox.
 */
export const GuestRoleSwitcherBar: React.FC = () => {
  const { isGuestMode, guestRole, switchGuestRole, resetGuestSandbox } = useErp();
  const [busy, setBusy] = useState(false);

  if (!isGuestMode) return null;

  const handleSwitch = async (role: GuestSandboxRole) => {
    if (busy || role === guestRole) return;
    setBusy(true);
    try {
      await switchGuestRole(role);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await resetGuestSandbox();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed bottom-12 left-4 z-40 flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur print:hidden"
      role="region"
      aria-label="Guest Sandbox Role Switcher"
    >
      <div className="flex items-center gap-1.5 pr-1.5 border-r border-amber-200">
        <Shield className="h-3.5 w-3.5 text-amber-600" />
        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
          Demo Sandbox
        </span>
      </div>

      {ROLE_OPTIONS.map(({ role, label, sub, icon: Icon }) => {
        const active = guestRole === role;
        return (
          <button
            key={role}
            type="button"
            disabled={busy}
            onClick={() => handleSwitch(role)}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
              active
                ? 'bg-[#0A6ED1] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            } disabled:opacity-60`}
            title={`Switch sandbox role to ${label} (${sub})`}
          >
            <Icon className="h-3 w-3" />
            <span>{label}</span>
            <span className={`text-[9px] ${active ? 'text-blue-100' : 'text-slate-500'}`}>
              ({sub})
            </span>
          </button>
        );
      })}

      <button
        type="button"
        disabled={busy}
        onClick={handleReset}
        className="ml-0.5 inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition disabled:opacity-60"
        title="Reset isolated Guest Sandbox to fresh demo data"
      >
        <RotateCcw className="h-3 w-3" />
        Reset
      </button>
    </div>
  );
};
