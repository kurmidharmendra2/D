import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  Inbox,
  Layers,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BILLING_CYCLE_LABELS,
  CURRENCY_SYMBOLS,
  PLAN_TIER_LABELS,
  type BillingCycle,
  type ModuleAddonPrice,
  type OrgPricingOverride,
  type PaymentStatus,
  type PlanTier,
  type PricingCoupon,
  type PricingCurrency,
  type PricingInquiry,
  type PricingInquiryStatus,
  type PricingPlan,
  type PricingPolicySettings,
  type PricingState,
  type ServiceChargeItem,
  type SubscriptionStatus,
} from '../../config/pricing.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

type PricingTab = 'plans' | 'modules' | 'coupons' | 'overrides' | 'billing' | 'policies' | 'inquiries';

interface OrgSummaryOption {
  organisation_id: string;
  name: string;
  industry: string;
  city: string;
}

const ALL_CYCLES: BillingCycle[] = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL'];
const ALL_TIERS: PlanTier[] = ['FREE', 'BASIC', 'PROFESSIONAL', 'ENTERPRISE', 'CUSTOMISED'];

function fmtMoney(amount: number, currency: PricingCurrency): string {
  const sym = CURRENCY_SYMBOLS[currency] || '₹';
  return `${sym}${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function emptyPlanDraft(sortOrder: number): Omit<PricingPlan, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    code: '',
    name: '',
    tier: 'CUSTOMISED',
    tagline: '',
    description: '',
    isActive: true,
    isPublic: true,
    isFeatured: false,
    sortOrder,
    currency: 'INR',
    monthlyPrice: 0,
    quarterlyPrice: 0,
    halfYearlyPrice: 0,
    annualPrice: 0,
    includedUsers: 10,
    maxUsers: 50,
    pricePerExtraUserMonthly: 0,
    includedStorageGb: 50,
    maxStorageGb: 500,
    pricePerExtraStorageGbMonthly: 0,
    freeTrialDays: 14,
    validityDays: 30,
    autoRenewDefault: true,
    renewalReminderDays: 7,
    expiryGracePeriodDays: 7,
    includedModules: [],
    keyFeatures: [],
    restrictions: {
      allowApiAccess: true,
      allowCustomWorkflows: true,
      allowMultiPlant: false,
      allowAuditExport: true,
      allowAiAssistant: false,
      allowWhiteLabel: false,
      allowSsoMfa: true,
      maxPlants: 2,
      maxApiCallsPerMonth: 50000,
    },
    ctaLabel: 'Subscribe Now',
    contactSalesOnly: false,
    internalNotes: '',
  };
}

export const PricingManagementPanel: React.FC<{
  authToken: string | null;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}> = ({ authToken, notify }) => {
  const [tab, setTab] = useState<PricingTab>('plans');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [state, setState] = useState<PricingState | null>(null);
  const [orgs, setOrgs] = useState<OrgSummaryOption[]>([]);
  const [pendingDelete, setPendingDelete] = useState<{ type: 'plan' | 'coupon' | 'override'; id: string; label: string } | null>(null);

  // Plan editor modal
  const [editingPlanId, setEditingPlanId] = useState<string | 'NEW' | null>(null);
  const [planDraft, setPlanDraft] = useState<Omit<PricingPlan, 'id' | 'createdAt' | 'updatedAt'>>(emptyPlanDraft(5));
  const [modulesText, setModulesText] = useState('');
  const [featuresText, setFeaturesText] = useState('');

  // Modules & Services drafts
  const [moduleDrafts, setModuleDrafts] = useState<ModuleAddonPrice[]>([]);
  const [serviceDrafts, setServiceDrafts] = useState<ServiceChargeItem[]>([]);

  // Coupon modal/draft
  const [editingCouponId, setEditingCouponId] = useState<string | 'NEW' | null>(null);
  const [couponDraft, setCouponDraft] = useState({
    code: '',
    label: '',
    discountType: 'PERCENT' as 'PERCENT' | 'FLAT',
    discountValue: 10,
    maxRedemptions: 0,
    minOrderAmount: 0,
    validFrom: new Date().toISOString().slice(0, 10),
    validUntil: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
    applicableCycles: [] as BillingCycle[],
    isActive: true,
    showPublicly: false,
  });

  // Org override draft
  const [overrideOrgId, setOverrideOrgId] = useState('');
  const [overrideDraft, setOverrideDraft] = useState({
    planId: '',
    customMonthlyPrice: '',
    customQuarterlyPrice: '',
    customHalfYearlyPrice: '',
    customAnnualPrice: '',
    customUserLimit: '',
    customStorageGbLimit: '',
    customDiscountPct: '',
    specialTaxExemption: false,
    validUntil: '',
    contractNotes: '',
    isActive: true,
  });

  // Policies draft
  const [policyDraft, setPolicyDraft] = useState<PricingPolicySettings | null>(null);

  // Subscription & payment forms
  const [subDraft, setSubDraft] = useState({
    organisation_id: '',
    planId: '',
    billingCycle: 'ANNUAL' as BillingCycle,
    status: 'ACTIVE' as SubscriptionStatus,
    userSeats: 25,
    storageGb: 100,
    couponCode: '',
    notes: '',
  });
  const [paymentModalSubId, setPaymentModalSubId] = useState<string | null>(null);
  const [paymentDraft, setPaymentDraft] = useState({
    amount: '',
    taxAmount: '',
    paymentMethod: 'Bank Transfer / NEFT',
    referenceNo: '',
    status: 'PAID' as PaymentStatus,
    notes: '',
  });

  const api = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(url, { ...init, headers, credentials: 'include' });
      const data = await parseApiResponse<T & { error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [authToken]
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{
        ok: true;
        canEdit: boolean;
        pricingState: PricingState;
        organisations: OrgSummaryOption[];
      }>('/api/pricing/overview');
      setCanEdit(data.canEdit);
      setState(data.pricingState);
      setOrgs(data.organisations ?? []);
      setModuleDrafts(data.pricingState.modulePrices);
      setServiceDrafts(data.pricingState.serviceCharges);
      setPolicyDraft(data.pricingState.policies);
      if (!subDraft.planId && data.pricingState.plans.length > 0) {
        setSubDraft((d) => ({ ...d, planId: data.pricingState.plans[0].id }));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load pricing overview.', 'error');
    } finally {
      setLoading(false);
    }
  }, [api, notify, subDraft.planId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const syncNextState = (next: PricingState) => {
    setState(next);
    setModuleDrafts(next.modulePrices);
    setServiceDrafts(next.serviceCharges);
    setPolicyDraft(next.policies);
  };

  const openNewPlan = () => {
    setEditingPlanId('NEW');
    setPlanDraft(emptyPlanDraft((state?.plans.length ?? 0) + 1));
    setModulesText('');
    setFeaturesText('');
  };

  const openEditPlan = (p: PricingPlan) => {
    setEditingPlanId(p.id);
    setPlanDraft({
      code: p.code,
      name: p.name,
      tier: p.tier,
      tagline: p.tagline,
      description: p.description,
      isActive: p.isActive,
      isPublic: p.isPublic,
      isFeatured: p.isFeatured,
      sortOrder: p.sortOrder,
      currency: p.currency,
      monthlyPrice: p.monthlyPrice,
      quarterlyPrice: p.quarterlyPrice,
      halfYearlyPrice: p.halfYearlyPrice,
      annualPrice: p.annualPrice,
      includedUsers: p.includedUsers,
      maxUsers: p.maxUsers,
      pricePerExtraUserMonthly: p.pricePerExtraUserMonthly,
      includedStorageGb: p.includedStorageGb,
      maxStorageGb: p.maxStorageGb,
      pricePerExtraStorageGbMonthly: p.pricePerExtraStorageGbMonthly,
      freeTrialDays: p.freeTrialDays,
      validityDays: p.validityDays,
      autoRenewDefault: p.autoRenewDefault,
      renewalReminderDays: p.renewalReminderDays,
      expiryGracePeriodDays: p.expiryGracePeriodDays,
      includedModules: p.includedModules,
      keyFeatures: p.keyFeatures,
      restrictions: { ...p.restrictions },
      ctaLabel: p.ctaLabel,
      contactSalesOnly: p.contactSalesOnly,
      internalNotes: p.internalNotes || '',
    });
    setModulesText(p.includedModules.join('\n'));
    setFeaturesText(p.keyFeatures.join('\n'));
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        ...planDraft,
        includedModules: modulesText.split('\n').map((s) => s.trim()).filter(Boolean),
        keyFeatures: featuresText.split('\n').map((s) => s.trim()).filter(Boolean),
      };
      const url =
        editingPlanId === 'NEW'
          ? '/api/root-control/pricing/plans'
          : `/api/root-control/pricing/plans/${encodeURIComponent(editingPlanId!)}`;
      const method = editingPlanId === 'NEW' ? 'POST' : 'PUT';
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(url, {
        method,
        body: JSON.stringify(payload),
      });
      syncNextState(res.pricingState);
      setEditingPlanId(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save plan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const togglePlanFlag = async (plan: PricingPlan, patch: Partial<Pick<PricingPlan, 'isActive' | 'isPublic'>>) => {
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/plans/${encodeURIComponent(plan.id)}/status`,
        { method: 'PATCH', body: JSON.stringify(patch) }
      );
      syncNextState(res.pricingState);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update plan status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const deletePlan = async (plan: PricingPlan) => {
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/plans/${encodeURIComponent(plan.id)}`,
        { method: 'DELETE' }
      );
      syncNextState(res.pricingState);
      setPendingDelete(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete plan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveModulesAndServices = async () => {
    setBusy(true);
    try {
      const r1 = await api<{ ok: true; pricingState: PricingState }>('/api/root-control/pricing/modules', {
        method: 'PUT',
        body: JSON.stringify({ modulePrices: moduleDrafts }),
      });
      const r2 = await api<{ ok: true; pricingState: PricingState; message: string }>('/api/root-control/pricing/services', {
        method: 'PUT',
        body: JSON.stringify({ serviceCharges: serviceDrafts }),
      });
      syncNextState(r2.pricingState || r1.pricingState);
      notify('Module add-ons and service charges saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save add-ons.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const url =
        editingCouponId === 'NEW'
          ? '/api/root-control/pricing/coupons'
          : `/api/root-control/pricing/coupons/${encodeURIComponent(editingCouponId!)}`;
      const method = editingCouponId === 'NEW' ? 'POST' : 'PUT';
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(url, {
        method,
        body: JSON.stringify({
          ...couponDraft,
          validFrom: new Date(`${couponDraft.validFrom}T00:00:00.000Z`).toISOString(),
          validUntil: new Date(`${couponDraft.validUntil}T23:59:59.000Z`).toISOString(),
        }),
      });
      syncNextState(res.pricingState);
      setEditingCouponId(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save coupon.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteCoupon = async (c: PricingCoupon) => {
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/coupons/${encodeURIComponent(c.id)}`,
        { method: 'DELETE' }
      );
      syncNextState(res.pricingState);
      setPendingDelete(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete coupon.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveOrgOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const orgId = overrideOrgId.trim().toUpperCase();
    if (!orgId) {
      notify('Select or enter an Organisation ID.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/org-overrides/${encodeURIComponent(orgId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            planId: overrideDraft.planId || undefined,
            customMonthlyPrice: overrideDraft.customMonthlyPrice === '' ? null : Number(overrideDraft.customMonthlyPrice),
            customQuarterlyPrice: overrideDraft.customQuarterlyPrice === '' ? null : Number(overrideDraft.customQuarterlyPrice),
            customHalfYearlyPrice: overrideDraft.customHalfYearlyPrice === '' ? null : Number(overrideDraft.customHalfYearlyPrice),
            customAnnualPrice: overrideDraft.customAnnualPrice === '' ? null : Number(overrideDraft.customAnnualPrice),
            customUserLimit: overrideDraft.customUserLimit === '' ? null : Number(overrideDraft.customUserLimit),
            customStorageGbLimit: overrideDraft.customStorageGbLimit === '' ? null : Number(overrideDraft.customStorageGbLimit),
            customDiscountPct: overrideDraft.customDiscountPct === '' ? null : Number(overrideDraft.customDiscountPct),
            specialTaxExemption: overrideDraft.specialTaxExemption,
            validUntil: overrideDraft.validUntil || undefined,
            contractNotes: overrideDraft.contractNotes,
            isActive: overrideDraft.isActive,
          }),
        }
      );
      syncNextState(res.pricingState);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save override.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteOrgOverride = async (o: OrgPricingOverride) => {
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/org-overrides/${encodeURIComponent(o.organisation_id)}`,
        { method: 'DELETE' }
      );
      syncNextState(res.pricingState);
      setPendingDelete(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove override.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const createSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        '/api/root-control/pricing/subscriptions',
        { method: 'POST', body: JSON.stringify(subDraft) }
      );
      syncNextState(res.pricingState);
      setSubDraft((d) => ({ ...d, organisation_id: '', couponCode: '', notes: '' }));
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create subscription.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateSubscriptionStatus = async (subId: string, status: SubscriptionStatus) => {
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/subscriptions/${encodeURIComponent(subId)}`,
        { method: 'PUT', body: JSON.stringify({ status }) }
      );
      syncNextState(res.pricingState);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update subscription.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalSubId) return;
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        '/api/root-control/pricing/payments',
        {
          method: 'POST',
          body: JSON.stringify({
            subscriptionId: paymentModalSubId,
            amount: paymentDraft.amount === '' ? undefined : Number(paymentDraft.amount),
            taxAmount: paymentDraft.taxAmount === '' ? undefined : Number(paymentDraft.taxAmount),
            paymentMethod: paymentDraft.paymentMethod,
            referenceNo: paymentDraft.referenceNo,
            status: paymentDraft.status,
            notes: paymentDraft.notes,
          }),
        }
      );
      syncNextState(res.pricingState);
      setPaymentModalSubId(null);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record payment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const savePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyDraft) return;
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        '/api/root-control/pricing/policies',
        { method: 'PUT', body: JSON.stringify(policyDraft) }
      );
      syncNextState(res.pricingState);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save policies.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateInquiryStatus = async (inq: PricingInquiry, status: PricingInquiryStatus) => {
    setBusy(true);
    try {
      const res = await api<{ ok: true; pricingState: PricingState; message: string }>(
        `/api/root-control/pricing/inquiries/${encodeURIComponent(inq.id)}`,
        { method: 'PATCH', body: JSON.stringify({ status }) }
      );
      syncNextState(res.pricingState);
      notify(res.message, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update inquiry.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !state) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Loading pricing &amp; subscription catalog...
      </div>
    );
  }

  const newInquiriesCount = state.inquiries.filter((i) => i.status === 'NEW').length;
  const totalCollected = state.payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.totalAmount, 0);

  const tabs: Array<{ id: PricingTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }> = [
    { id: 'plans', label: 'Plans', icon: Layers, badge: state.plans.length },
    { id: 'modules', label: 'Modules & Services', icon: CreditCard },
    { id: 'coupons', label: 'Coupons & Offers', icon: Tag, badge: state.coupons.length },
    { id: 'overrides', label: 'Org Custom Pricing', icon: Building2, badge: state.orgOverrides.length },
    { id: 'billing', label: 'Subscriptions & Billing', icon: Receipt, badge: state.subscriptions.length },
    { id: 'policies', label: 'Tax & Policies', icon: ShieldCheck },
    { id: 'inquiries', label: 'Sales Inquiries', icon: Inbox, badge: newInquiriesCount || undefined },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-blue-600" />
            Pricing &amp; Subscription Management
          </h3>
          <p className="text-xs text-slate-500">
            Super-Super Admin exclusively controls all plans, billing cycles, module add-ons, coupons, GST/tax rules, org overrides, and billing history. Every mutation is recorded in the immutable audit log.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          {canEdit && tab === 'plans' && (
            <button
              type="button"
              onClick={openNewPlan}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" /> New Pricing Plan
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs">
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-[11px] text-slate-500">Active Public Plans</div>
          <div className="text-lg font-bold text-slate-900 dark:text-white tabular-data">
            {state.plans.filter((p) => p.isActive && p.isPublic).length} / {state.plans.length}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-[11px] text-slate-500">Active Subscriptions</div>
          <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-data">
            {state.subscriptions.filter((s) => s.status === 'ACTIVE' || s.status === 'TRIAL').length}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-[11px] text-slate-500">Org Custom Deals</div>
          <div className="text-lg font-bold text-blue-700 dark:text-sky-400 tabular-data">
            {state.orgOverrides.length}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-[11px] text-slate-500">Total Collected</div>
          <div className="text-lg font-bold text-slate-900 dark:text-white tabular-data">
            {fmtMoney(totalCollected, state.policies.defaultCurrency)}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-[11px] text-slate-500">Tax Rule</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
            {state.policies.taxEnabled ? `${state.policies.taxLabel} ${state.policies.taxPct}%` : 'Tax Disabled'}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-800 dark:bg-sky-900 dark:text-sky-200'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. PLANS TAB */}
      {tab === 'plans' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {state.plans.map((p) => (
            <div
              key={p.id}
              className={`p-4 rounded-xl border space-y-3 ${
                p.isActive
                  ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
                  : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 opacity-80'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">{p.name}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {p.code}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 dark:bg-sky-950 text-blue-700 dark:text-sky-300">
                      {PLAN_TIER_LABELS[p.tier]}
                    </span>
                    {p.isFeatured && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                        Featured
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{p.tagline}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={!canEdit || busy}
                    title={p.isPublic ? 'Hide from public homepage' : 'Publish on homepage'}
                    onClick={() => void togglePlanFlag(p, { isPublic: !p.isPublic })}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {p.isPublic ? <Eye className="w-3.5 h-3.5 text-emerald-600" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditPlan(p)}
                        className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-sky-950 text-blue-600"
                        title="Edit plan"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingDelete({ type: 'plan', id: p.id, label: `Delete plan "${p.name}" (${p.code})?` })}
                        className="p-1.5 rounded border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950 text-rose-600"
                        title="Delete plan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-[11px] bg-slate-50 dark:bg-slate-900 rounded-lg p-2.5">
                <div>
                  <div className="text-slate-500">Monthly</div>
                  <div className="font-mono font-bold">{fmtMoney(p.monthlyPrice, p.currency)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Quarterly</div>
                  <div className="font-mono font-bold">{fmtMoney(p.quarterlyPrice, p.currency)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Half-Yearly</div>
                  <div className="font-mono font-bold">{fmtMoney(p.halfYearlyPrice, p.currency)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Annual</div>
                  <div className="font-mono font-bold text-blue-700 dark:text-sky-300">{fmtMoney(p.annualPrice, p.currency)}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>Users: <strong>{p.includedUsers}</strong> incl. / {p.maxUsers === -1 ? 'Unlimited' : p.maxUsers} max (+{fmtMoney(p.pricePerExtraUserMonthly, p.currency)}/user/mo)</span>
                <span>Storage: <strong>{p.includedStorageGb} GB</strong> / {p.maxStorageGb === -1 ? 'Unlimited' : `${p.maxStorageGb} GB`}</span>
                <span>Trial: <strong>{p.freeTrialDays} days</strong></span>
                <span>Modules: <strong>{p.includedModules.length}</strong></span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className={`font-semibold ${p.isActive ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {p.isActive ? 'Active' : 'Inactive'}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">{p.isPublic ? 'Public Homepage' : 'Private / Internal'}</span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void togglePlanFlag(p, { isActive: !p.isActive })}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {p.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 2. MODULES & SERVICE CHARGES TAB */}
      {tab === 'modules' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-xs text-slate-900 dark:text-white">Module-Wise Add-On Pricing</h4>
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    setModuleDrafts((prev) => [
                      ...prev,
                      {
                        moduleKey: `addon_${Date.now().toString(36)}`,
                        moduleName: 'New Add-On Module',
                        category: 'Add-on',
                        monthlyPrice: 999,
                        quarterlyPrice: 2799,
                        halfYearlyPrice: 5399,
                        annualPrice: 9999,
                        isActive: true,
                        updatedAt: new Date().toISOString(),
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-500 text-blue-600 text-[11px] font-semibold"
                >
                  <Plus className="w-3 h-3" /> Add Module Price
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-left py-2 pr-2">Module Key</th>
                    <th className="text-left py-2 pr-2">Module Name</th>
                    <th className="text-right py-2 px-1">Monthly</th>
                    <th className="text-right py-2 px-1">Quarterly</th>
                    <th className="text-right py-2 px-1">Half-Yearly</th>
                    <th className="text-right py-2 px-1">Annual</th>
                    <th className="text-center py-2 px-1">Active</th>
                    <th className="py-2 pl-1"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {moduleDrafts.map((m, i) => (
                    <tr key={`${m.moduleKey}-${i}`}>
                      <td className="py-1.5 pr-2">
                        <input
                          value={m.moduleKey}
                          disabled={!canEdit}
                          onChange={(e) => setModuleDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, moduleKey: e.target.value } : x)))}
                          className="w-28 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          value={m.moduleName}
                          disabled={!canEdit}
                          onChange={(e) => setModuleDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, moduleName: e.target.value } : x)))}
                          className="w-full min-w-[180px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                        />
                      </td>
                      {(['monthlyPrice', 'quarterlyPrice', 'halfYearlyPrice', 'annualPrice'] as const).map((field) => (
                        <td key={field} className="py-1.5 px-1 text-right">
                          <input
                            type="number"
                            min={0}
                            disabled={!canEdit}
                            value={m[field]}
                            onChange={(e) =>
                              setModuleDrafts((prev) =>
                                prev.map((x, idx) => (idx === i ? { ...x, [field]: Number(e.target.value) } : x))
                              )
                            }
                            className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono text-[11px]"
                          />
                        </td>
                      ))}
                      <td className="py-1.5 px-1 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={m.isActive}
                          onChange={(e) => setModuleDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, isActive: e.target.checked } : x)))}
                        />
                      </td>
                      <td className="py-1.5 pl-1 text-right">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setModuleDrafts((prev) => prev.filter((_, idx) => idx !== i))}
                            className="text-rose-500 hover:text-rose-700 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-xs text-slate-900 dark:text-white">Additional Storage &amp; Service Charges</h4>
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    setServiceDrafts((prev) => [
                      ...prev,
                      {
                        id: `svc-${Date.now().toString(36)}`,
                        name: 'New Service Charge',
                        description: '',
                        billingType: 'ONE_TIME',
                        unitLabel: 'per engagement',
                        amount: 5000,
                        isActive: true,
                        updatedAt: new Date().toISOString(),
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-500 text-blue-600 text-[11px] font-semibold"
                >
                  <Plus className="w-3 h-3" /> Add Service Charge
                </button>
              )}
            </div>
            <div className="space-y-2">
              {serviceDrafts.map((s, i) => (
                <div key={s.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <input
                    value={s.name}
                    disabled={!canEdit}
                    onChange={(e) => setServiceDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)))}
                    placeholder="Service name"
                    className="md:col-span-4 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                  />
                  <select
                    value={s.billingType}
                    disabled={!canEdit}
                    onChange={(e) =>
                      setServiceDrafts((prev) =>
                        prev.map((x, idx) => (idx === i ? { ...x, billingType: e.target.value as ServiceChargeItem['billingType'] } : x))
                      )
                    }
                    className="md:col-span-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                  >
                    <option value="ONE_TIME">One-Time</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="PER_UNIT">Per Unit</option>
                  </select>
                  <input
                    value={s.unitLabel}
                    disabled={!canEdit}
                    onChange={(e) => setServiceDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, unitLabel: e.target.value } : x)))}
                    placeholder="Unit label"
                    className="md:col-span-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                  />
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={s.amount}
                    onChange={(e) => setServiceDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, amount: Number(e.target.value) } : x)))}
                    className="md:col-span-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono text-[11px]"
                  />
                  <div className="md:col-span-2 flex items-center justify-end gap-2">
                    <label className="inline-flex items-center gap-1 text-[11px]">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={s.isActive}
                        onChange={(e) => setServiceDrafts((prev) => prev.map((x, idx) => (idx === i ? { ...x, isActive: e.target.checked } : x)))}
                      />
                      Active
                    </label>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setServiceDrafts((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-rose-500 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {canEdit && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveModulesAndServices()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  <Save className="w-3.5 h-3.5" /> Save Module &amp; Service Pricing
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. COUPONS & OFFERS TAB */}
      {tab === 'coupons' && (
        <div className="space-y-3">
          {canEdit && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingCouponId('NEW');
                  setCouponDraft({
                    code: '',
                    label: '',
                    discountType: 'PERCENT',
                    discountValue: 15,
                    maxRedemptions: 100,
                    minOrderAmount: 0,
                    validFrom: new Date().toISOString().slice(0, 10),
                    validUntil: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
                    applicableCycles: ['ANNUAL'],
                    isActive: true,
                    showPublicly: true,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> New Coupon / Offer
              </button>
            </div>
          )}
          {state.coupons.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              No promotional coupons configured yet. Create a percentage or flat discount coupon above.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {state.coupons.map((c) => (
                <div key={c.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-sm text-blue-700 dark:text-sky-400">{c.code}</div>
                      <div className="text-slate-600 dark:text-slate-300">{c.label}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                      {c.discountType === 'PERCENT' ? `${c.discountValue}% OFF` : `${fmtMoney(c.discountValue, state.policies.defaultCurrency)} OFF`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                    <span>Used: {c.usedCount}/{c.maxRedemptions === 0 ? '∞' : c.maxRedemptions}</span>
                    <span>Valid until: {new Date(c.validUntil).toLocaleDateString()}</span>
                    <span>{c.showPublicly ? 'Shown on Homepage' : 'Private Code'}</span>
                    <span className={c.isActive ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                      {c.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  {canEdit && (
                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCouponId(c.id);
                          setCouponDraft({
                            code: c.code,
                            label: c.label,
                            discountType: c.discountType,
                            discountValue: c.discountValue,
                            maxRedemptions: c.maxRedemptions,
                            minOrderAmount: c.minOrderAmount,
                            validFrom: c.validFrom.slice(0, 10),
                            validUntil: c.validUntil.slice(0, 10),
                            applicableCycles: c.applicableCycles,
                            isActive: c.isActive,
                            showPublicly: c.showPublicly,
                          });
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete({ type: 'coupon', id: c.id, label: `Delete coupon "${c.code}"?` })}
                        className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 text-[11px] font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. ORGANISATION CUSTOM PRICING TAB */}
      {tab === 'overrides' && (
        <div className="space-y-4">
          {canEdit && (
            <form onSubmit={(e) => void saveOrgOverride(e)} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-3 text-xs">
              <div className="font-bold text-slate-900 dark:text-white">Configure Organisation-Wise Customised Pricing</div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Organisation</label>
                  <select
                    value={overrideOrgId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOverrideOrgId(val);
                      const prev = state.orgOverrides.find((o) => o.organisation_id === val);
                      if (prev) {
                        setOverrideDraft({
                          planId: prev.planId || '',
                          customMonthlyPrice: prev.customMonthlyPrice?.toString() ?? '',
                          customQuarterlyPrice: prev.customQuarterlyPrice?.toString() ?? '',
                          customHalfYearlyPrice: prev.customHalfYearlyPrice?.toString() ?? '',
                          customAnnualPrice: prev.customAnnualPrice?.toString() ?? '',
                          customUserLimit: prev.customUserLimit?.toString() ?? '',
                          customStorageGbLimit: prev.customStorageGbLimit?.toString() ?? '',
                          customDiscountPct: prev.customDiscountPct?.toString() ?? '',
                          specialTaxExemption: Boolean(prev.specialTaxExemption),
                          validUntil: prev.validUntil?.slice(0, 10) ?? '',
                          contractNotes: prev.contractNotes ?? '',
                          isActive: prev.isActive,
                        });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">Select organisation...</option>
                    {orgs.map((o) => (
                      <option key={o.organisation_id} value={o.organisation_id}>
                        {o.organisation_id} — {o.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Linked Base Plan</label>
                  <select
                    value={overrideDraft.planId}
                    onChange={(e) => setOverrideDraft((d) => ({ ...d, planId: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">Any plan</option>
                    {state.plans.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Monthly</label>
                  <input type="number" min={0} value={overrideDraft.customMonthlyPrice} onChange={(e) => setOverrideDraft((d) => ({ ...d, customMonthlyPrice: e.target.value }))} placeholder="Default" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Annual</label>
                  <input type="number" min={0} value={overrideDraft.customAnnualPrice} onChange={(e) => setOverrideDraft((d) => ({ ...d, customAnnualPrice: e.target.value }))} placeholder="Default" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Quarterly</label>
                  <input type="number" min={0} value={overrideDraft.customQuarterlyPrice} onChange={(e) => setOverrideDraft((d) => ({ ...d, customQuarterlyPrice: e.target.value }))} placeholder="Default" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Half-Yearly</label>
                  <input type="number" min={0} value={overrideDraft.customHalfYearlyPrice} onChange={(e) => setOverrideDraft((d) => ({ ...d, customHalfYearlyPrice: e.target.value }))} placeholder="Default" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Discount %</label>
                  <input type="number" min={0} max={100} value={overrideDraft.customDiscountPct} onChange={(e) => setOverrideDraft((d) => ({ ...d, customDiscountPct: e.target.value }))} placeholder="0" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Valid Until</label>
                  <input type="date" value={overrideDraft.validUntil} onChange={(e) => setOverrideDraft((d) => ({ ...d, validUntil: e.target.value }))} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom User Limit</label>
                  <input type="number" min={-1} value={overrideDraft.customUserLimit} onChange={(e) => setOverrideDraft((d) => ({ ...d, customUserLimit: e.target.value }))} placeholder="-1 unlimited" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Storage (GB)</label>
                  <input type="number" min={-1} value={overrideDraft.customStorageGbLimit} onChange={(e) => setOverrideDraft((d) => ({ ...d, customStorageGbLimit: e.target.value }))} placeholder="-1 unlimited" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-1">Contract Notes (Internal Only)</label>
                  <input value={overrideDraft.contractNotes} onChange={(e) => setOverrideDraft((d) => ({ ...d, contractNotes: e.target.value }))} placeholder="Negotiated enterprise terms..." className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11px]">
                  <input type="checkbox" checked={overrideDraft.specialTaxExemption} onChange={(e) => setOverrideDraft((d) => ({ ...d, specialTaxExemption: e.target.checked }))} />
                  Tax / GST Exempt (e.g. SEZ / Export)
                </label>
                <button type="submit" disabled={busy || !overrideOrgId} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold disabled:opacity-50">
                  <Save className="w-3.5 h-3.5" /> Save Org Override
                </button>
              </div>
            </form>
          )}

          {state.orgOverrides.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              No organisation-specific custom pricing deals configured.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
              {state.orgOverrides.map((o) => (
                <div key={o.organisation_id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-950">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      <span className="font-mono text-blue-700 dark:text-sky-400">{o.organisation_id}</span> · {o.organisationName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Monthly: {o.customMonthlyPrice ?? 'default'} · Annual: {o.customAnnualPrice ?? 'default'} · Discount: {o.customDiscountPct ?? 0}% {o.specialTaxExemption ? '· TAX EXEMPT' : ''}
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ type: 'override', id: o.organisation_id, label: `Remove custom pricing override for ${o.organisation_id}?` })}
                      className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 text-[11px] font-semibold"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. SUBSCRIPTIONS & BILLING HISTORY TAB */}
      {tab === 'billing' && (
        <div className="space-y-4 text-xs">
          {canEdit && (
            <form onSubmit={(e) => void createSubscription(e)} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-3">
              <div className="font-bold text-slate-900 dark:text-white">Assign / Create Organisation Subscription</div>
              <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
                <select required value={subDraft.organisation_id} onChange={(e) => setSubDraft((d) => ({ ...d, organisation_id: e.target.value }))} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <option value="">Organisation...</option>
                  {orgs.map((o) => <option key={o.organisation_id} value={o.organisation_id}>{o.organisation_id} — {o.name}</option>)}
                </select>
                <select required value={subDraft.planId} onChange={(e) => setSubDraft((d) => ({ ...d, planId: e.target.value }))} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  {state.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select value={subDraft.billingCycle} onChange={(e) => setSubDraft((d) => ({ ...d, billingCycle: e.target.value as BillingCycle }))} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                  {ALL_CYCLES.map((c) => <option key={c} value={c}>{BILLING_CYCLE_LABELS[c]}</option>)}
                </select>
                <input type="number" min={1} value={subDraft.userSeats} onChange={(e) => setSubDraft((d) => ({ ...d, userSeats: Number(e.target.value) }))} placeholder="Seats" className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
                <input value={subDraft.couponCode} onChange={(e) => setSubDraft((d) => ({ ...d, couponCode: e.target.value.toUpperCase() }))} placeholder="Coupon (opt.)" className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono uppercase" />
                <button type="submit" disabled={busy || !subDraft.organisation_id || !subDraft.planId} className="px-3 py-1.5 rounded bg-blue-600 text-white font-semibold disabled:opacity-50">
                  Create Sub
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            <h4 className="font-bold text-slate-900 dark:text-white">Subscriptions ({state.subscriptions.length})</h4>
            {state.subscriptions.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-slate-500">
                No subscriptions created yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
                    <tr>
                      <th className="text-left p-2.5">Organisation</th>
                      <th className="text-left p-2.5">Plan / Cycle</th>
                      <th className="text-right p-2.5">Seats / Storage</th>
                      <th className="text-right p-2.5">Total (incl. tax)</th>
                      <th className="text-center p-2.5">Status</th>
                      <th className="text-right p-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-950">
                    {state.subscriptions.map((s) => (
                      <tr key={s.id}>
                        <td className="p-2.5">
                          <div className="font-bold">{s.organisation_id}</div>
                          <div className="text-slate-500">{s.organisationName}</div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-semibold">{s.planName}</div>
                          <div className="text-slate-500">{BILLING_CYCLE_LABELS[s.billingCycle]} · Renews {new Date(s.renewsAt).toLocaleDateString()}</div>
                        </td>
                        <td className="p-2.5 text-right font-mono">{s.userSeats} / {s.storageGb} GB</td>
                        <td className="p-2.5 text-right font-mono font-bold">{fmtMoney(s.totalAmount, s.currency)}</td>
                        <td className="p-2.5 text-center">
                          <select
                            disabled={!canEdit}
                            value={s.status}
                            onChange={(e) => void updateSubscriptionStatus(s.id, e.target.value as SubscriptionStatus)}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                          >
                            {(['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED'] as SubscriptionStatus[]).map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2.5 text-right">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentModalSubId(s.id);
                                setPaymentDraft({
                                  amount: String(Math.max(0, s.baseAmount - s.discountAmount)),
                                  taxAmount: String(s.taxAmount),
                                  paymentMethod: 'Bank Transfer / NEFT',
                                  referenceNo: '',
                                  status: 'PAID',
                                  notes: '',
                                });
                              }}
                              className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                            >
                              + Record Payment
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-slate-900 dark:text-white">Payments &amp; Billing History ({state.payments.length})</h4>
            {state.payments.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-slate-500">
                No payment invoices recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
                    <tr>
                      <th className="text-left p-2.5">Invoice</th>
                      <th className="text-left p-2.5">Organisation</th>
                      <th className="text-left p-2.5">Method / Ref</th>
                      <th className="text-right p-2.5">Total</th>
                      <th className="text-center p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-950">
                    {state.payments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="p-2.5 font-mono font-bold">{pay.invoiceNo}</td>
                        <td className="p-2.5">{pay.organisation_id} · {pay.organisationName}</td>
                        <td className="p-2.5">{pay.paymentMethod} {pay.referenceNo ? `(${pay.referenceNo})` : ''}</td>
                        <td className="p-2.5 text-right font-mono font-bold">{fmtMoney(pay.totalAmount, pay.currency)}</td>
                        <td className="p-2.5 text-center font-semibold">{pay.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. TAX & POLICIES TAB */}
      {tab === 'policies' && policyDraft && (
        <form onSubmit={(e) => void savePolicies(e)} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Currency</label>
              <select disabled={!canEdit} value={policyDraft.defaultCurrency} onChange={(e) => setPolicyDraft({ ...policyDraft, defaultCurrency: e.target.value as PricingCurrency })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Tax Label</label>
              <input disabled={!canEdit} value={policyDraft.taxLabel} onChange={(e) => setPolicyDraft({ ...policyDraft, taxLabel: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Tax / GST %</label>
              <input disabled={!canEdit} type="number" min={0} max={100} step="0.01" value={policyDraft.taxPct} onChange={(e) => setPolicyDraft({ ...policyDraft, taxPct: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">HSN / SAC Code</label>
              <input disabled={!canEdit} value={policyDraft.hsnSacCode} onChange={(e) => setPolicyDraft({ ...policyDraft, hsnSacCode: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Upgrade Policy</label>
              <select disabled={!canEdit} value={policyDraft.upgradePolicy} onChange={(e) => setPolicyDraft({ ...policyDraft, upgradePolicy: e.target.value as PricingPolicySettings['upgradePolicy'] })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                <option value="IMMEDIATE_PRORATED">Immediate (Prorated)</option>
                <option value="NEXT_CYCLE">Effective Next Billing Cycle</option>
                <option value="APPROVAL_REQUIRED">Super-Super Admin Approval</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Downgrade Policy</label>
              <select disabled={!canEdit} value={policyDraft.downgradePolicy} onChange={(e) => setPolicyDraft({ ...policyDraft, downgradePolicy: e.target.value as PricingPolicySettings['downgradePolicy'] })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                <option value="END_OF_CYCLE">End of Current Cycle</option>
                <option value="IMMEDIATE_CREDIT">Immediate (Account Credit)</option>
                <option value="APPROVAL_REQUIRED">Super-Super Admin Approval</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Invoice Prefix</label>
              <input disabled={!canEdit} value={policyDraft.invoicePrefix} onChange={(e) => setPolicyDraft({ ...policyDraft, invoicePrefix: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Cancellation Notice (Days)</label>
              <input disabled={!canEdit} type="number" min={0} value={policyDraft.cancellationNoticeDays} onChange={(e) => setPolicyDraft({ ...policyDraft, cancellationNoticeDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Grace Period (Days)</label>
              <input disabled={!canEdit} type="number" min={0} value={policyDraft.defaultGracePeriodDays} onChange={(e) => setPolicyDraft({ ...policyDraft, defaultGracePeriodDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Public Billing / GST Note</label>
            <textarea rows={2} disabled={!canEdit} value={policyDraft.billingContactNote} onChange={(e) => setPolicyDraft({ ...policyDraft, billingContactNote: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </div>
          <div className="flex flex-wrap gap-4 text-[11px]">
            <label className="inline-flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={policyDraft.taxEnabled} onChange={(e) => setPolicyDraft({ ...policyDraft, taxEnabled: e.target.checked })} /> Enable Tax / GST</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={policyDraft.pricesIncludeTax} onChange={(e) => setPolicyDraft({ ...policyDraft, pricesIncludeTax: e.target.checked })} /> Prices Inclusive of Tax</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={policyDraft.allowMidCyclePlanSwitch} onChange={(e) => setPolicyDraft({ ...policyDraft, allowMidCyclePlanSwitch: e.target.checked })} /> Allow Mid-Cycle Plan Switch</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={policyDraft.allowSelfServiceCancellation} onChange={(e) => setPolicyDraft({ ...policyDraft, allowSelfServiceCancellation: e.target.checked })} /> Allow Self-Service Cancellation</label>
          </div>
          {canEdit && (
            <div className="flex justify-end">
              <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
                <Save className="w-3.5 h-3.5" /> Save Tax &amp; Policy Settings
              </button>
            </div>
          )}
        </form>
      )}

      {/* 7. SALES INQUIRIES TAB */}
      {tab === 'inquiries' && (
        <div className="space-y-2 text-xs">
          {state.inquiries.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-slate-500">
              No Subscribe or Contact Sales inquiries received yet.
            </div>
          ) : (
            state.inquiries.map((inq) => (
              <div key={inq.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-blue-700 dark:text-sky-400">{inq.referenceId}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">{inq.inquiryType}</span>
                    {inq.planName && <span className="font-semibold">{inq.planName} ({BILLING_CYCLE_LABELS[inq.billingCycle]})</span>}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">{inq.fullName} — {inq.organisation}</div>
                  <div className="text-[11px] text-slate-500">{inq.email} {inq.phone ? `· ${inq.phone}` : ''} {inq.estimatedUsers ? `· ~${inq.estimatedUsers} users` : ''} {inq.couponCode ? `· Coupon: ${inq.couponCode}` : ''}</div>
                  {inq.message && <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">{inq.message}</p>}
                </div>
                <select
                  disabled={!canEdit}
                  value={inq.status}
                  onChange={(e) => void updateInquiryStatus(inq, e.target.value as PricingInquiryStatus)}
                  className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  {(['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED'] as PricingInquiryStatus[]).map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {/* PLAN CREATE / EDIT MODAL */}
      {editingPlanId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={(e) => void savePlan(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="font-bold text-sm">{editingPlanId === 'NEW' ? 'Create New Pricing Plan' : `Edit Pricing Plan: ${planDraft.name}`}</div>
              <button type="button" onClick={() => setEditingPlanId(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div><label className="block text-[11px] text-slate-500 mb-1">Plan Name *</label><input required value={planDraft.name} onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Plan Code *</label><input required value={planDraft.code} onChange={(e) => setPlanDraft({ ...planDraft, code: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Tier</label><select value={planDraft.tier} onChange={(e) => setPlanDraft({ ...planDraft, tier: e.target.value as PlanTier })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">{ALL_TIERS.map((t) => <option key={t} value={t}>{PLAN_TIER_LABELS[t]}</option>)}</select></div>
              <div className="md:col-span-2"><label className="block text-[11px] text-slate-500 mb-1">Tagline</label><input value={planDraft.tagline} onChange={(e) => setPlanDraft({ ...planDraft, tagline: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Currency</label><select value={planDraft.currency} onChange={(e) => setPlanDraft({ ...planDraft, currency: e.target.value as PricingCurrency })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"><option value="INR">INR (₹)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option></select></div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div><label className="block text-[11px] text-slate-500 mb-1">Monthly Price</label><input type="number" min={0} value={planDraft.monthlyPrice} onChange={(e) => setPlanDraft({ ...planDraft, monthlyPrice: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Quarterly Price</label><input type="number" min={0} value={planDraft.quarterlyPrice} onChange={(e) => setPlanDraft({ ...planDraft, quarterlyPrice: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Half-Yearly Price</label><input type="number" min={0} value={planDraft.halfYearlyPrice} onChange={(e) => setPlanDraft({ ...planDraft, halfYearlyPrice: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Annual Price</label><input type="number" min={0} value={planDraft.annualPrice} onChange={(e) => setPlanDraft({ ...planDraft, annualPrice: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Included Users</label><input type="number" min={0} value={planDraft.includedUsers} onChange={(e) => setPlanDraft({ ...planDraft, includedUsers: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Max Users (-1 unlim.)</label><input type="number" min={-1} value={planDraft.maxUsers} onChange={(e) => setPlanDraft({ ...planDraft, maxUsers: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Extra User / Mo</label><input type="number" min={0} value={planDraft.pricePerExtraUserMonthly} onChange={(e) => setPlanDraft({ ...planDraft, pricePerExtraUserMonthly: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Free Trial Days</label><input type="number" min={0} value={planDraft.freeTrialDays} onChange={(e) => setPlanDraft({ ...planDraft, freeTrialDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Included Storage (GB)</label><input type="number" min={0} value={planDraft.includedStorageGb} onChange={(e) => setPlanDraft({ ...planDraft, includedStorageGb: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Max Storage (-1 unlim.)</label><input type="number" min={-1} value={planDraft.maxStorageGb} onChange={(e) => setPlanDraft({ ...planDraft, maxStorageGb: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Extra GB / Mo</label><input type="number" min={0} value={planDraft.pricePerExtraStorageGbMonthly} onChange={(e) => setPlanDraft({ ...planDraft, pricePerExtraStorageGbMonthly: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Validity Days</label><input type="number" min={0} value={planDraft.validityDays} onChange={(e) => setPlanDraft({ ...planDraft, validityDays: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div><label className="block text-[11px] text-slate-500 mb-1">Included Modules (one per line)</label><textarea rows={4} value={modulesText} onChange={(e) => setModulesText(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Key Features (one per line)</label><textarea rows={4} value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.isActive} onChange={(e) => setPlanDraft({ ...planDraft, isActive: e.target.checked })} /> Active</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.isPublic} onChange={(e) => setPlanDraft({ ...planDraft, isPublic: e.target.checked })} /> Public Homepage</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.isFeatured} onChange={(e) => setPlanDraft({ ...planDraft, isFeatured: e.target.checked })} /> Featured</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.contactSalesOnly} onChange={(e) => setPlanDraft({ ...planDraft, contactSalesOnly: e.target.checked })} /> Contact Sales Only</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.restrictions.allowApiAccess} onChange={(e) => setPlanDraft({ ...planDraft, restrictions: { ...planDraft.restrictions, allowApiAccess: e.target.checked } })} /> API Access</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.restrictions.allowMultiPlant} onChange={(e) => setPlanDraft({ ...planDraft, restrictions: { ...planDraft.restrictions, allowMultiPlant: e.target.checked } })} /> Multi-Plant</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.restrictions.allowAiAssistant} onChange={(e) => setPlanDraft({ ...planDraft, restrictions: { ...planDraft.restrictions, allowAiAssistant: e.target.checked } })} /> Sahayak AI</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={planDraft.restrictions.allowAuditExport} onChange={(e) => setPlanDraft({ ...planDraft, restrictions: { ...planDraft.restrictions, allowAuditExport: e.target.checked } })} /> Audit Export</label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setEditingPlanId(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Save Plan</button>
            </div>
          </form>
        </div>
      )}

      {/* COUPON CREATE / EDIT MODAL */}
      {editingCouponId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={(e) => void saveCoupon(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between"><span className="font-bold text-sm">{editingCouponId === 'NEW' ? 'New Coupon' : 'Edit Coupon'}</span><button type="button" onClick={() => setEditingCouponId(null)}><X className="w-4 h-4" /></button></div>
            <input required disabled={editingCouponId !== 'NEW'} value={couponDraft.code} onChange={(e) => setCouponDraft({ ...couponDraft, code: e.target.value.toUpperCase() })} placeholder="Coupon Code (e.g. LAUNCH20)" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase" />
            <input required value={couponDraft.label} onChange={(e) => setCouponDraft({ ...couponDraft, label: e.target.value })} placeholder="Offer description" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-2">
              <select value={couponDraft.discountType} onChange={(e) => setCouponDraft({ ...couponDraft, discountType: e.target.value as 'PERCENT' | 'FLAT' })} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"><option value="PERCENT">Percent (%)</option><option value="FLAT">Flat Amount</option></select>
              <input type="number" min={0} value={couponDraft.discountValue} onChange={(e) => setCouponDraft({ ...couponDraft, discountValue: Number(e.target.value) })} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              <input type="date" value={couponDraft.validFrom} onChange={(e) => setCouponDraft({ ...couponDraft, validFrom: e.target.value })} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="date" value={couponDraft.validUntil} onChange={(e) => setCouponDraft({ ...couponDraft, validUntil: e.target.value })} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div className="flex gap-4 text-[11px]">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={couponDraft.isActive} onChange={(e) => setCouponDraft({ ...couponDraft, isActive: e.target.checked })} /> Active</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={couponDraft.showPublicly} onChange={(e) => setCouponDraft({ ...couponDraft, showPublicly: e.target.checked })} /> Show on Public Homepage</label>
            </div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingCouponId(null)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">Cancel</button><button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-blue-600 text-white font-semibold">Save</button></div>
          </form>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {paymentModalSubId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={(e) => void recordPayment(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between"><span className="font-bold text-sm">Record Payment / Invoice</span><button type="button" onClick={() => setPaymentModalSubId(null)}><X className="w-4 h-4" /></button></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-[11px] text-slate-500 mb-1">Base Amount</label><input type="number" min={0} value={paymentDraft.amount} onChange={(e) => setPaymentDraft({ ...paymentDraft, amount: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block text-[11px] text-slate-500 mb-1">Tax Amount</label><input type="number" min={0} value={paymentDraft.taxAmount} onChange={(e) => setPaymentDraft({ ...paymentDraft, taxAmount: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" /></div>
            </div>
            <input value={paymentDraft.paymentMethod} onChange={(e) => setPaymentDraft({ ...paymentDraft, paymentMethod: e.target.value })} placeholder="Payment method" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input value={paymentDraft.referenceNo} onChange={(e) => setPaymentDraft({ ...paymentDraft, referenceNo: e.target.value })} placeholder="UTR / Transaction reference" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <select value={paymentDraft.status} onChange={(e) => setPaymentDraft({ ...paymentDraft, status: e.target.value as PaymentStatus })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="PAID">PAID</option><option value="PENDING">PENDING</option><option value="FAILED">FAILED</option><option value="REFUNDED">REFUNDED</option>
            </select>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setPaymentModalSubId(null)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">Cancel</button><button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-emerald-600 text-white font-semibold">Save Invoice</button></div>
          </form>
        </div>
      )}
      {/* INLINE DELETE CONFIRMATION MODAL (iframe-safe) */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-3 shadow-2xl text-xs">
            <div className="font-bold text-sm text-slate-900 dark:text-white">Confirm Deletion</div>
            <p className="text-slate-600 dark:text-slate-300">{pendingDelete.label}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPendingDelete(null)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (pendingDelete.type === 'plan') {
                    const target = state.plans.find((x) => x.id === pendingDelete.id);
                    if (target) void deletePlan(target);
                  } else if (pendingDelete.type === 'coupon') {
                    const target = state.coupons.find((x) => x.id === pendingDelete.id);
                    if (target) void deleteCoupon(target);
                  } else if (pendingDelete.type === 'override') {
                    const target = state.orgOverrides.find((x) => x.organisation_id === pendingDelete.id);
                    if (target) void deleteOrgOverride(target);
                  }
                }}
                className="px-4 py-1.5 rounded bg-rose-600 text-white font-semibold"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
