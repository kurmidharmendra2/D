import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Inbox,
  MinusCircle,
} from 'lucide-react';

/* ============================================================================
 * Dharmendra.ai Studio — Shared Enterprise SaaS Design System
 * Clean blue-and-white corporate primitives, accessible contrast, zero bloat.
 * ============================================================================ */

export interface ErpPageHeaderProps {
  icon?: React.FC<{ className?: string }>;
  kicker?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export const ErpPageHeader: React.FC<ErpPageHeaderProps> = ({
  icon: Icon,
  kicker,
  title,
  subtitle,
  actions,
}) => (
  <div className="erp-card erp-header-wash px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
    <div className="flex items-start gap-3.5 min-w-0">
      {Icon && (
        <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <div className="min-w-0 space-y-0.5">
        {kicker && (
          <div className="text-[11px] font-medium text-blue-700 dark:text-sky-400 truncate">
            {kicker}
          </div>
        )}
        <h1 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight leading-snug">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
    )}
  </div>
);

export type ErpKpiTone = 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';

const KPI_ICON_STYLES: Record<ErpKpiTone, string> = {
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const KPI_VALUE_STYLES: Record<ErpKpiTone, string> = {
  blue: 'text-blue-800 dark:text-sky-300',
  emerald: 'text-emerald-700 dark:text-emerald-400',
  amber: 'text-amber-700 dark:text-amber-400',
  rose: 'text-rose-700 dark:text-rose-400',
  slate: 'text-slate-900 dark:text-slate-100',
};

export interface ErpKpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.FC<{ className?: string }>;
  tone?: ErpKpiTone;
  onClick?: () => void;
}

export const ErpKpiCard: React.FC<ErpKpiCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'blue',
  onClick,
}) => {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
          {label}
        </span>
        {Icon && (
          <span
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${KPI_ICON_STYLES[tone]}`}
          >
            <Icon className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
      <div
        className={`text-xl font-bold font-mono tabular-nums tracking-tight mt-2 ${KPI_VALUE_STYLES[tone]}`}
      >
        {value}
      </div>
      {sublabel && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
          {sublabel}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="erp-card-interactive p-4 text-left w-full flex flex-col justify-between"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="erp-card p-4 flex flex-col justify-between">{content}</div>
  );
};

export type ErpStatusVariant =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral';

const STATUS_META: Record<
  ErpStatusVariant,
  { cls: string; Icon: React.FC<{ className?: string }> }
> = {
  success: {
    cls: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  warning: {
    cls: 'text-amber-700 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  danger: {
    cls: 'text-rose-700 dark:text-rose-400',
    Icon: AlertCircle,
  },
  info: {
    cls: 'text-blue-700 dark:text-sky-400',
    Icon: Clock,
  },
  neutral: {
    cls: 'text-slate-500 dark:text-slate-400',
    Icon: MinusCircle,
  },
};

export const ErpStatusIndicator: React.FC<{
  variant: ErpStatusVariant;
  label: string;
}> = ({ variant, label }) => {
  const { cls, Icon } = STATUS_META[variant];
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};

export const ErpEmptyState: React.FC<{
  icon?: React.FC<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon: Icon = Inbox, title, description, actionLabel, onAction }) => (
  <div className="py-10 px-6 text-center flex flex-col items-center justify-center gap-2">
    <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-sky-400 flex items-center justify-center">
      <Icon className="w-5 h-5" />
    </div>
    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
      {title}
    </h3>
    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <button type="button" onClick={onAction} className="erp-btn-primary mt-2">
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErpLoadingSkeleton: React.FC<{ label?: string }> = ({
  label = 'Loading workspace',
}) => (
  <div
    className="space-y-4 animate-pulse"
    aria-busy="true"
    aria-label={label}
  >
    <div className="erp-card p-5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="space-y-2">
          <div className="h-4 w-52 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-3 w-72 bg-slate-100 dark:bg-slate-800/70 rounded" />
        </div>
      </div>
      <div className="h-8 w-28 bg-slate-200 dark:bg-slate-800 rounded-lg" />
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="erp-card p-4 space-y-2.5">
          <div className="h-3 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-6 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-2.5 w-32 bg-slate-100 dark:bg-slate-800/70 rounded" />
        </div>
      ))}
    </div>
    <div className="erp-card p-5 space-y-3">
      <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
      <div className="h-10 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
      <div className="h-10 w-full bg-slate-100 dark:bg-slate-800/50 rounded-lg" />
      <div className="h-10 w-full bg-slate-100 dark:bg-slate-800/40 rounded-lg" />
    </div>
  </div>
);

export interface ErpTimelineStep {
  id: string;
  label: string;
  count: number;
  sublabel?: string;
  active?: boolean;
  onClick?: () => void;
}

export const ErpWorkflowTimeline: React.FC<{
  title: string;
  subtitle?: string;
  steps: ErpTimelineStep[];
}> = ({ title, subtitle, steps }) => (
  <div className="erp-card p-4 sm:p-5 space-y-3.5">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
          {title}
        </h3>
        {subtitle && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      {steps.map((step, idx) => (
        <button
          key={step.id}
          type="button"
          onClick={step.onClick}
          disabled={!step.onClick}
          className={`group relative rounded-lg border px-3 py-2.5 text-left transition-colors ${
            step.active
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/30'
          } disabled:cursor-default`}
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">
              {idx + 1}. {step.label}
            </span>
            {idx < steps.length - 1 && (
              <ArrowRight className="w-3 h-3 text-slate-300 dark:text-slate-600 hidden lg:block shrink-0" />
            )}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {step.count}
          </div>
          {step.sublabel && (
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {step.sublabel}
            </div>
          )}
        </button>
      ))}
    </div>
  </div>
);
