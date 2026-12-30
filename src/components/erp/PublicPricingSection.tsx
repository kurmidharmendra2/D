import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  ShieldCheck,
  Sparkles,
  Tag,
  Users,
  X,
} from 'lucide-react';
import {
  BILLING_CYCLE_LABELS,
  CURRENCY_SYMBOLS,
  PLAN_TIER_LABELS,
  type BillingCycle,
  type PricingCurrency,
  type PublicPricingPlanDTO,
  type PublicPricingResponseDTO,
} from '../../config/pricing.config';

const CYCLES: BillingCycle[] = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL'];

function cyclePrice(plan: PublicPricingPlanDTO, cycle: BillingCycle): number {
  switch (cycle) {
    case 'QUARTERLY':
      return plan.quarterlyPrice;
    case 'HALF_YEARLY':
      return plan.halfYearlyPrice;
    case 'ANNUAL':
      return plan.annualPrice;
    case 'MONTHLY':
    default:
      return plan.monthlyPrice;
  }
}

function cycleSuffix(cycle: BillingCycle): string {
  switch (cycle) {
    case 'QUARTERLY':
      return '/ quarter';
    case 'HALF_YEARLY':
      return '/ 6 months';
    case 'ANNUAL':
      return '/ year';
    case 'MONTHLY':
    default:
      return '/ month';
  }
}

function fmtPrice(amount: number, currency: PricingCurrency): string {
  const sym = CURRENCY_SYMBOLS[currency] || '₹';
  return `${sym}${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export const PublicPricingSection: React.FC = () => {
  const [data, setData] = useState<PublicPricingResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cycle, setCycle] = useState<BillingCycle>('ANNUAL');

  // Inquiry / Subscribe modal
  const [modalPlan, setModalPlan] = useState<PublicPricingPlanDTO | null>(null);
  const [modalMode, setModalMode] = useState<'SUBSCRIBE' | 'CONTACT_SALES'>('SUBSCRIBE');
  const [form, setForm] = useState({
    fullName: '',
    organisation: '',
    email: '',
    phone: '',
    estimatedUsers: '25',
    estimatedStorageGb: '100',
    couponCode: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedRef, setSubmittedRef] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetch('/api/public/pricing', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load pricing plans.');
        return (await res.json()) as PublicPricingResponseDTO;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
      })
      .catch(() => {
        if (!active) return;
        setError('Pricing plans are temporarily unavailable. Please try again shortly.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openModal = (plan: PublicPricingPlanDTO | null, mode: 'SUBSCRIBE' | 'CONTACT_SALES') => {
    setModalPlan(plan);
    setModalMode(mode);
    setSubmitError('');
    setSubmittedRef('');
    setSubmittedMsg('');
    setForm((prev) => ({
      ...prev,
      estimatedUsers: plan ? String(Math.max(1, plan.includedUsers)) : prev.estimatedUsers,
      estimatedStorageGb: plan ? String(Math.max(1, plan.includedStorageGb)) : prev.estimatedStorageGb,
    }));
  };

  const handleCloseModal = () => {
    setModalPlan(null);
    setSubmittedRef('');
    setSubmitError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/public/pricing/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryType: modalMode,
          planId: modalPlan?.id,
          billingCycle: cycle,
          fullName: form.fullName.trim(),
          organisation: form.organisation.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          estimatedUsers: Number(form.estimatedUsers) || undefined,
          estimatedStorageGb: Number(form.estimatedStorageGb) || undefined,
          couponCode: form.couponCode.trim().toUpperCase(),
          message: form.message.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; referenceId?: string; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        setSubmitError(json.error || 'Could not submit your request. Please check the fields and try again.');
        return;
      }
      setSubmittedRef(json.referenceId || '');
      setSubmittedMsg(json.message || 'Your request has been submitted.');
    } catch {
      setSubmitError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="pricing" className="scroll-mt-20 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl space-y-1.5">
          <div className="text-xs font-semibold text-blue-700 dark:text-sky-400">Pricing</div>
          <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
            Transparent Plans for Every Stage of Scale
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            All active plans are served dynamically from the enterprise pricing catalog. Choose a billing cycle to view current rates.
          </p>
        </div>

        {/* Billing Cycle Switcher */}
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl border border-slate-200 dark:border-sky-900/60 bg-white dark:bg-[#0b1c36]">
          {CYCLES.map((c) => {
            const active = cycle === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCycle(c)}
                className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-blue-700 text-white dark:bg-sky-600'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sky-950/60'
                }`}
              >
                {BILLING_CYCLE_LABELS[c]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Public active coupons (only displayed if Super-Super Admin explicitly flags showPublicly) */}
      {data && data.publicCoupons.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {data.publicCoupons.map((cpn) => (
            <div
              key={cpn.code}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/60 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono font-bold">{cpn.code}</span>
              <span>— {cpn.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Dynamic Plans Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="erp-card p-5 space-y-3 animate-pulse">
              <div className="h-4 w-24 rounded bg-slate-200 dark:bg-sky-900/50" />
              <div className="h-8 w-32 rounded bg-slate-200 dark:bg-sky-900/50" />
              <div className="h-3 w-full rounded bg-slate-100 dark:bg-sky-900/30" />
              <div className="h-3 w-5/6 rounded bg-slate-100 dark:bg-sky-900/30" />
              <div className="h-9 w-full rounded bg-slate-200 dark:bg-sky-900/50 mt-4" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="erp-card p-6 text-center text-xs text-slate-600 dark:text-slate-300">
          {error}
        </div>
      ) : !data || data.plans.length === 0 ? (
        <div className="erp-card p-6 text-center text-xs text-slate-600 dark:text-slate-300">
          No public pricing plans are currently published. Please contact sales for a tailored quotation.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {data.plans.map((plan) => {
            const price = cyclePrice(plan, cycle);
            const isFree = price === 0 && plan.tier === 'FREE';
            return (
              <div
                key={plan.id}
                className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                  plan.isFeatured
                    ? 'bg-white dark:bg-[#0d2244] border-blue-600 dark:border-sky-400 shadow-lg ring-1 ring-blue-600/20'
                    : 'erp-card'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold text-blue-700 dark:text-sky-400">
                        {PLAN_TIER_LABELS[plan.tier]}
                      </div>
                      <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white leading-tight">
                        {plan.name}
                      </h3>
                    </div>
                    {plan.isFeatured && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold shrink-0">
                        <Sparkles className="w-3 h-3" /> Popular
                      </span>
                    )}
                  </div>

                  {plan.tagline && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                      {plan.tagline}
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-sky-900/50">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="text-2xl font-mono font-bold text-slate-900 dark:text-white tabular-data">
                        {isFree ? fmtPrice(0, plan.currency) : fmtPrice(price, plan.currency)}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isFree ? 'forever' : cycleSuffix(cycle)}
                      </span>
                    </div>
                    {!isFree && data.tax.enabled && (
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {data.tax.pricesIncludeTax
                          ? `Inclusive of ${data.tax.pct}% ${data.tax.label}`
                          : `+ ${data.tax.pct}% ${data.tax.label} applicable`}
                      </div>
                    )}
                    {plan.freeTrialDays > 0 && (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                        {plan.freeTrialDays}-day free trial included
                      </div>
                    )}
                  </div>

                  {/* User & Storage Limits */}
                  <div className="space-y-1.5 rounded-lg bg-slate-50 dark:bg-[#081830] border border-slate-200/80 dark:border-sky-900/60 p-2.5 text-[11px] text-slate-700 dark:text-slate-200">
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-blue-700 dark:text-sky-400 shrink-0" />
                      <span>
                        <strong>{plan.includedUsers}</strong> users incl.
                        {plan.maxUsers === -1 ? ' · Unlimited max' : ` · Up to ${plan.maxUsers}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Database className="w-3.5 h-3.5 text-blue-700 dark:text-sky-400 shrink-0" />
                      <span>
                        <strong>{plan.includedStorageGb} GB</strong> storage
                        {plan.maxStorageGb === -1 ? ' · Scalable' : ` · Max ${plan.maxStorageGb} GB`}
                      </span>
                    </div>
                  </div>

                  {/* Included Modules */}
                  {plan.includedModules.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Included Modules
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {plan.includedModules.slice(0, 6).map((mod) => (
                          <span
                            key={mod}
                            className="px-2 py-0.5 text-[10px] font-medium rounded bg-blue-50 dark:bg-sky-500/15 text-blue-800 dark:text-sky-200 border border-blue-200/70 dark:border-sky-500/30"
                          >
                            {mod}
                          </span>
                        ))}
                        {plan.includedModules.length > 6 && (
                          <span className="px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            +{plan.includedModules.length - 6} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Key Features */}
                  {plan.keyFeatures.length > 0 && (
                    <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {plan.keyFeatures.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => openModal(plan, plan.contactSalesOnly ? 'CONTACT_SALES' : 'SUBSCRIBE')}
                    className={`w-full min-h-[44px] py-2.5 text-xs font-semibold rounded-lg transition-colors ${
                      plan.isFeatured
                        ? 'bg-blue-700 hover:bg-blue-800 text-white dark:bg-sky-600 dark:hover:bg-sky-500'
                        : 'erp-btn-primary'
                    }`}
                  >
                    {plan.ctaLabel || (plan.contactSalesOnly ? 'Contact Sales' : 'Subscribe')}
                  </button>
                  {!plan.contactSalesOnly && (
                    <button
                      type="button"
                      onClick={() => openModal(plan, 'CONTACT_SALES')}
                      className="w-full min-h-[44px] sm:min-h-[32px] py-1.5 text-[11px] font-medium text-blue-700 dark:text-sky-400 hover:underline"
                    >
                      Need custom pricing? Contact Sales
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && data.policies.billingContactNote && (
        <div className="erp-card p-4 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-400 bg-blue-50/40 dark:bg-[#091c3a]">
          <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0 mt-0.5" />
          <span>{data.policies.billingContactNote}</span>
        </div>
      )}

      {/* Subscribe / Contact Sales Modal */}
      {modalPlan && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
        >
          <div className="bg-white dark:bg-[#0b1c36] border border-slate-200 dark:border-sky-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 erp-hero-gradient text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold font-display">
                  {modalMode === 'SUBSCRIBE' ? `Subscribe — ${modalPlan.name}` : `Contact Sales — ${modalPlan.name}`}
                </h3>
                <p className="text-[11px] text-sky-200">
                  {BILLING_CYCLE_LABELS[cycle]} billing · {fmtPrice(cyclePrice(modalPlan, cycle), modalPlan.currency)} {cycleSuffix(cycle)}
                </p>
              </div>
              <button type="button" onClick={handleCloseModal} aria-label="Close pricing inquiry" className="min-w-[44px] min-h-[44px] -m-2 flex items-center justify-center rounded-lg text-white/80 hover:text-white hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 text-xs">
              {submittedRef ? (
                <div className="text-center py-4 space-y-3">
                  <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
                  <div className="font-bold text-sm text-slate-900 dark:text-white">Request Received</div>
                  <div className="inline-flex px-3 py-1 rounded-lg bg-blue-50 dark:bg-sky-950/60 border border-blue-200 dark:border-sky-700 font-mono font-bold text-blue-800 dark:text-sky-200">
                    Reference: {submittedRef}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{submittedMsg}</p>
                  <button type="button" onClick={handleCloseModal} className="erp-btn-primary px-5">
                    Done
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                  {submitError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                      {submitError}
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Full Name *</label>
                    <input required minLength={2} value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} placeholder="Your full name" className="erp-input" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Organisation *</label>
                      <input required minLength={2} value={form.organisation} onChange={(e) => setForm((f) => ({ ...f, organisation: e.target.value }))} placeholder="Company name" className="erp-input" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Work Email *</label>
                      <input required type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@company.com" className="erp-input" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Phone</label>
                      <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+91..." className="erp-input" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Est. Users</label>
                      <input type="number" min={1} value={form.estimatedUsers} onChange={(e) => setForm((f) => ({ ...f, estimatedUsers: e.target.value }))} className="erp-input font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Promo Code</label>
                      <input value={form.couponCode} onChange={(e) => setForm((f) => ({ ...f, couponCode: e.target.value.toUpperCase() }))} placeholder="Optional" className="erp-input font-mono uppercase" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Requirements / Notes</label>
                    <textarea rows={2} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} placeholder="Share modules, plant count, or custom needs..." className="erp-input" />
                  </div>
                  <button type="submit" disabled={submitting} className="erp-btn-primary w-full py-2.5 disabled:opacity-60">
                    {submitting ? 'Submitting...' : modalMode === 'SUBSCRIBE' ? 'Submit Subscription Request' : 'Request Sales Quotation'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
