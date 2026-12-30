import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import {
  BILLING_CYCLE_MONTHS,
  computePlanQuote,
  createDefaultPricingState,
  roundMoney,
  toPublicPricingPlan,
  type BillingCycle,
  type ModuleAddonPrice,
  type OrgPricingOverride,
  type PaymentStatus,
  type PlanFeatureRestrictions,
  type PlanTier,
  type PricingCoupon,
  type PricingCurrency,
  type PricingInquiry,
  type PricingInquiryStatus,
  type PricingPaymentRecord,
  type PricingPlan,
  type PricingPolicySettings,
  type PricingState,
  type PricingSubscription,
  type PublicPricingResponseDTO,
  type ServiceChargeItem,
  type SubscriptionStatus,
} from '../src/config/pricing.config.ts';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import {
  appendServerAudit,
  getErpStoreSync,
  isSuperSuperAdmin,
  saveErpStore,
} from './erpStore.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
  isGuestSession?: boolean;
}

export interface PricingRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
}

const VALID_CYCLES = new Set<BillingCycle>(['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL']);
const VALID_TIERS = new Set<PlanTier>(['FREE', 'BASIC', 'PROFESSIONAL', 'ENTERPRISE', 'CUSTOMISED']);
const VALID_CURRENCIES = new Set<PricingCurrency>(['INR', 'USD', 'EUR']);
const VALID_SUB_STATUS = new Set<SubscriptionStatus>(['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED']);
const VALID_PAY_STATUS = new Set<PaymentStatus>(['PAID', 'PENDING', 'FAILED', 'REFUNDED']);
const VALID_INQ_STATUS = new Set<PricingInquiryStatus>(['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED']);
const VALID_UPGRADE_POLICIES = new Set<PricingPolicySettings['upgradePolicy']>(['IMMEDIATE_PRORATED', 'NEXT_CYCLE', 'APPROVAL_REQUIRED']);
const VALID_DOWNGRADE_POLICIES = new Set<PricingPolicySettings['downgradePolicy']>(['END_OF_CYCLE', 'IMMEDIATE_CREDIT', 'APPROVAL_REQUIRED']);

const inquiryRateBuckets = new Map<string, number[]>();

function checkInquiryRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const max = 20;
  const recent = (inquiryRateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    inquiryRateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  inquiryRateBuckets.set(ip, recent);
  return true;
}

function cleanStr(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function cleanNum(val: unknown, fallback = 0, min = 0, max = 100_000_000): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanNullableNum(val: unknown, min = 0, max = 100_000_000): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

function cleanStrArray(val: unknown, maxItems = 50, maxLen = 120): string[] {
  if (Array.isArray(val)) {
    return val
      .map((item) => cleanStr(item, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof val === 'string') {
    return val
      .split(/[\n,]/)
      .map((item) => cleanStr(item, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

function cleanRestrictions(raw: unknown, fallback?: PlanFeatureRestrictions): PlanFeatureRestrictions {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    allowApiAccess: typeof obj.allowApiAccess === 'boolean' ? obj.allowApiAccess : fallback?.allowApiAccess ?? true,
    allowCustomWorkflows:
      typeof obj.allowCustomWorkflows === 'boolean' ? obj.allowCustomWorkflows : fallback?.allowCustomWorkflows ?? false,
    allowMultiPlant: typeof obj.allowMultiPlant === 'boolean' ? obj.allowMultiPlant : fallback?.allowMultiPlant ?? false,
    allowAuditExport: typeof obj.allowAuditExport === 'boolean' ? obj.allowAuditExport : fallback?.allowAuditExport ?? true,
    allowAiAssistant: typeof obj.allowAiAssistant === 'boolean' ? obj.allowAiAssistant : fallback?.allowAiAssistant ?? false,
    allowWhiteLabel: typeof obj.allowWhiteLabel === 'boolean' ? obj.allowWhiteLabel : fallback?.allowWhiteLabel ?? false,
    allowSsoMfa: typeof obj.allowSsoMfa === 'boolean' ? obj.allowSsoMfa : fallback?.allowSsoMfa ?? true,
    maxPlants: Math.floor(cleanNum(obj.maxPlants, fallback?.maxPlants ?? 1, -1, 10000)),
    maxApiCallsPerMonth: Math.floor(cleanNum(obj.maxApiCallsPerMonth, fallback?.maxApiCallsPerMonth ?? 10000, -1, 100_000_000)),
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function getPricingState(db: ErpDatabaseState): PricingState {
  const def = createDefaultPricingState();
  if (!db.pricingState || typeof db.pricingState !== 'object') return def;
  return {
    ...def,
    ...db.pricingState,
    plans: Array.isArray(db.pricingState.plans) ? db.pricingState.plans : def.plans,
    modulePrices: Array.isArray(db.pricingState.modulePrices) ? db.pricingState.modulePrices : def.modulePrices,
    serviceCharges: Array.isArray(db.pricingState.serviceCharges) ? db.pricingState.serviceCharges : def.serviceCharges,
    coupons: Array.isArray(db.pricingState.coupons) ? db.pricingState.coupons : def.coupons,
    orgOverrides: Array.isArray(db.pricingState.orgOverrides) ? db.pricingState.orgOverrides : def.orgOverrides,
    subscriptions: Array.isArray(db.pricingState.subscriptions) ? db.pricingState.subscriptions : def.subscriptions,
    payments: Array.isArray(db.pricingState.payments) ? db.pricingState.payments : def.payments,
    inquiries: Array.isArray(db.pricingState.inquiries) ? db.pricingState.inquiries : def.inquiries,
    policies:
      db.pricingState.policies && typeof db.pricingState.policies === 'object'
        ? { ...def.policies, ...db.pricingState.policies }
        : def.policies,
  };
}

function auditOrgFor(db: ErpDatabaseState, actor: ErpUser): string {
  return actor.organisation_id || db.organisations[0]?.organisation_id || 'ORG-ROOT';
}

function isStandardAdmin(actor: ErpUser): boolean {
  return Boolean(actor.isSuperAdmin || actor.roleTemplate === 'SUPER_ADMIN');
}

function isPricingActiveCoupon(c: PricingCoupon, nowMs = Date.now()): boolean {
  if (!c.isActive) return false;
  const startMs = Date.parse(c.validFrom);
  const endMs = Date.parse(c.validUntil);
  if (Number.isFinite(startMs) && nowMs < startMs) return false;
  if (Number.isFinite(endMs) && nowMs > endMs) return false;
  if (c.maxRedemptions > 0 && c.usedCount >= c.maxRedemptions) return false;
  return true;
}

export function buildPublicPricingResponse(db: ErpDatabaseState): PublicPricingResponseDTO {
  const ps = getPricingState(db);
  const nowMs = Date.now();
  const plans = [...ps.plans]
    .filter((p) => p.isActive && p.isPublic)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.monthlyPrice - b.monthlyPrice)
    .map(toPublicPricingPlan);

  const addons = ps.modulePrices
    .filter((m) => m.isActive)
    .map((m) => ({
      moduleKey: m.moduleKey,
      moduleName: m.moduleName,
      category: m.category,
      monthlyPrice: m.monthlyPrice,
      quarterlyPrice: m.quarterlyPrice,
      halfYearlyPrice: m.halfYearlyPrice,
      annualPrice: m.annualPrice,
    }));

  const publicCoupons = ps.coupons
    .filter((c) => c.showPublicly && isPricingActiveCoupon(c, nowMs))
    .map((c) => ({
      code: c.code,
      label: c.label,
      discountType: c.discountType,
      discountValue: c.discountValue,
      validUntil: c.validUntil,
      applicableCycles: c.applicableCycles,
    }));

  return {
    ok: true,
    currency: ps.policies.defaultCurrency,
    tax: {
      enabled: ps.policies.taxEnabled,
      label: ps.policies.taxLabel,
      pct: ps.policies.taxPct,
      pricesIncludeTax: ps.policies.pricesIncludeTax,
    },
    policies: {
      upgradePolicy: ps.policies.upgradePolicy,
      downgradePolicy: ps.policies.downgradePolicy,
      allowMidCyclePlanSwitch: ps.policies.allowMidCyclePlanSwitch,
      billingContactNote: ps.policies.billingContactNote,
    },
    plans,
    addons,
    publicCoupons,
    updatedAt: ps.updatedAt,
  };
}

export function mountPricingRoutes(router: Router, deps: PricingRouteDeps): void {
  const { requireAuth } = deps;

  const requireRootPricing = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const actor = req.authUser;
    if (!actor || req.isGuestSession || !isSuperSuperAdmin(actor)) {
      res.status(403).json({
        ok: false,
        error: 'Access denied. Only authenticated Super-Super Admin can create, modify, or delete pricing configuration.',
      });
      return;
    }
    next();
  };

  // ---------------- PUBLIC HOMEPAGE ENDPOINTS (No internal controls / no org overrides) ----------------
  router.get('/public/pricing', (_req, res) => {
    const db = getErpStoreSync();
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPublicPricingResponse(db));
  });

  router.post('/public/pricing/inquiry', (req, res) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
    if (!checkInquiryRateLimit(ip)) {
      res.status(429).json({
        ok: false,
        error: 'Too many pricing inquiries submitted. Please try again in a few minutes.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const fullName = cleanStr(body.fullName, 120);
    const organisation = cleanStr(body.organisation, 160);
    const email = cleanStr(body.email, 160).toLowerCase();
    const phone = cleanStr(body.phone, 40);
    const message = cleanStr(body.message, 1000);
    const couponCode = cleanStr(body.couponCode, 40).toUpperCase();
    const inquiryType = body.inquiryType === 'SUBSCRIBE' ? 'SUBSCRIBE' : 'CONTACT_SALES';
    const billingCycle = VALID_CYCLES.has(body.billingCycle as BillingCycle)
      ? (body.billingCycle as BillingCycle)
      : 'ANNUAL';

    if (fullName.length < 2) {
      res.status(400).json({ ok: false, error: 'Please provide your full name.' });
      return;
    }
    if (organisation.length < 2) {
      res.status(400).json({ ok: false, error: 'Please provide your organisation name.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ ok: false, error: 'Please provide a valid work email address.' });
      return;
    }

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const planId = cleanStr(body.planId, 80);
    const matchedPlan = planId ? ps.plans.find((p) => p.id === planId && p.isActive && p.isPublic) : undefined;
    if (planId && !matchedPlan) {
      res.status(400).json({ ok: false, error: 'Selected pricing plan is unavailable.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const refId = `PRQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const inquiry: PricingInquiry = {
      id: `inq-${crypto.randomUUID()}`,
      referenceId: refId,
      inquiryType,
      planId: matchedPlan?.id,
      planName: matchedPlan?.name,
      billingCycle,
      fullName,
      organisation,
      email,
      phone: phone || undefined,
      estimatedUsers: body.estimatedUsers !== undefined ? Math.floor(cleanNum(body.estimatedUsers, 10, 1, 1_000_000)) : undefined,
      estimatedStorageGb: body.estimatedStorageGb !== undefined ? Math.floor(cleanNum(body.estimatedStorageGb, 50, 1, 1_000_000)) : undefined,
      couponCode: couponCode || undefined,
      message: message || undefined,
      status: 'NEW',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextPs: PricingState = {
      ...ps,
      inquiries: [inquiry, ...ps.inquiries].slice(0, 500),
      updatedAt: nowIso,
    };
    saveErpStore({ ...db, pricingState: nextPs });

    res.status(201).json({
      ok: true,
      referenceId: refId,
      message:
        inquiryType === 'SUBSCRIBE'
          ? `Subscription request ${refId} received. Our billing administrator will activate your plan and contact ${email}.`
          : `Sales inquiry ${refId} received. Our enterprise team will reach out to ${email}.`,
    });
  });

  // ---------------- AUTHENTICATED READ-ONLY OVERVIEW (Super-Super Admin full, Standard Admin scoped) ----------------
  router.get('/pricing/overview', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (req.isGuestSession) {
      res.status(403).json({ ok: false, error: 'Pricing overview is not available in Guest Demo sessions.' });
      return;
    }

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const isRoot = isSuperSuperAdmin(actor);

    if (isRoot) {
      res.json({
        ok: true,
        canEdit: true,
        roleScope: 'SUPER_SUPER_ADMIN',
        pricingState: ps,
        organisations: db.organisations.map((o) => ({
          organisation_id: o.organisation_id,
          name: o.name,
          industry: o.industry,
          city: o.city,
        })),
      });
      return;
    }

    if (!isStandardAdmin(actor)) {
      res.status(403).json({
        ok: false,
        error: 'Access denied. Only authorised administrators can view internal pricing details.',
      });
      return;
    }

    // Standard Admin: strictly READ-ONLY & scoped to their OWN organisation only
    const orgId = actor.organisation_id;
    const ownOverride = ps.orgOverrides.filter((o) => o.organisation_id === orgId && o.isActive);
    const ownSubscriptions = ps.subscriptions.filter((s) => s.organisation_id === orgId);
    const ownPayments = ps.payments.filter((p) => p.organisation_id === orgId);
    const visiblePlans = ps.plans
      .filter((p) => p.isActive && (p.isPublic || ownOverride.some((o) => o.planId === p.id)))
      .map(toPublicPricingPlan);

    res.json({
      ok: true,
      canEdit: false,
      roleScope: 'ORG_ADMIN_READONLY',
      pricingState: {
        plans: visiblePlans,
        modulePrices: ps.modulePrices.filter((m) => m.isActive),
        serviceCharges: ps.serviceCharges.filter((s) => s.isActive),
        coupons: [],
        orgOverrides: ownOverride,
        policies: ps.policies,
        subscriptions: ownSubscriptions,
        payments: ownPayments,
        inquiries: [],
        updatedAt: ps.updatedAt,
      },
      organisations: [],
    });
  });

  // ---------------- SUPER-SUPER ADMIN ONLY MUTATION ENDPOINTS ----------------
  router.post('/root-control/pricing/plans', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = cleanStr(body.name, 100);
    const code = cleanStr(body.code, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const tier = VALID_TIERS.has(body.tier as PlanTier) ? (body.tier as PlanTier) : 'CUSTOMISED';
    const currency = VALID_CURRENCIES.has(body.currency as PricingCurrency) ? (body.currency as PricingCurrency) : 'INR';

    if (name.length < 2) {
      res.status(400).json({ ok: false, error: 'Plan name is required (min 2 characters).' });
      return;
    }
    if (code.length < 2) {
      res.status(400).json({ ok: false, error: 'Plan code is required (letters, numbers, hyphen or underscore).' });
      return;
    }

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    if (ps.plans.some((p) => p.code.toUpperCase() === code)) {
      res.status(409).json({ ok: false, error: `A pricing plan with code "${code}" already exists.` });
      return;
    }

    const nowIso = new Date().toISOString();
    const monthlyPrice = roundMoney(cleanNum(body.monthlyPrice, 0));
    const plan: PricingPlan = {
      id: `plan-${crypto.randomUUID().slice(0, 8)}`,
      code,
      name,
      tier,
      tagline: cleanStr(body.tagline, 180),
      description: cleanStr(body.description, 500),
      isActive: typeof body.isActive === 'boolean' ? body.isActive : true,
      isPublic: typeof body.isPublic === 'boolean' ? body.isPublic : true,
      isFeatured: Boolean(body.isFeatured),
      sortOrder: Math.floor(cleanNum(body.sortOrder, ps.plans.length + 1, 0, 9999)),
      currency,
      monthlyPrice,
      quarterlyPrice: roundMoney(cleanNum(body.quarterlyPrice, monthlyPrice * 3)),
      halfYearlyPrice: roundMoney(cleanNum(body.halfYearlyPrice, monthlyPrice * 6)),
      annualPrice: roundMoney(cleanNum(body.annualPrice, monthlyPrice * 12)),
      includedUsers: Math.floor(cleanNum(body.includedUsers, 10, 0, 1_000_000)),
      maxUsers: Math.floor(cleanNum(body.maxUsers, -1, -1, 1_000_000)),
      pricePerExtraUserMonthly: roundMoney(cleanNum(body.pricePerExtraUserMonthly, 0)),
      includedStorageGb: Math.floor(cleanNum(body.includedStorageGb, 25, 0, 10_000_000)),
      maxStorageGb: Math.floor(cleanNum(body.maxStorageGb, -1, -1, 10_000_000)),
      pricePerExtraStorageGbMonthly: roundMoney(cleanNum(body.pricePerExtraStorageGbMonthly, 0)),
      freeTrialDays: Math.floor(cleanNum(body.freeTrialDays, 0, 0, 365)),
      validityDays: Math.floor(cleanNum(body.validityDays, 30, 0, 3650)),
      autoRenewDefault: typeof body.autoRenewDefault === 'boolean' ? body.autoRenewDefault : true,
      renewalReminderDays: Math.floor(cleanNum(body.renewalReminderDays, 7, 0, 180)),
      expiryGracePeriodDays: Math.floor(cleanNum(body.expiryGracePeriodDays, 7, 0, 180)),
      includedModules: cleanStrArray(body.includedModules, 60, 100),
      keyFeatures: cleanStrArray(body.keyFeatures, 40, 160),
      restrictions: cleanRestrictions(body.restrictions),
      ctaLabel: cleanStr(body.ctaLabel, 40) || 'Subscribe Now',
      contactSalesOnly: Boolean(body.contactSalesOnly),
      internalNotes: cleanStr(body.internalNotes, 500) || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: actor.name,
    };

    const nextPs: PricingState = {
      ...ps,
      plans: [...ps.plans, plan].sort((a, b) => a.sortOrder - b.sortOrder),
      updatedAt: nowIso,
    };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'CREATE',
      recordRef: plan.id,
      oldValue: 'N/A',
      newValue: `Created plan ${plan.code} (${plan.name}, ${plan.tier}) at ${plan.currency} ${plan.monthlyPrice}/mo`,
    });
    saveErpStore(nextDb);

    res.status(201).json({ ok: true, plan, pricingState: nextPs, message: `Created pricing plan "${plan.name}".` });
  });

  router.put('/root-control/pricing/plans/:id', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const planId = cleanStr(req.params.id, 80);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const idx = ps.plans.findIndex((p) => p.id === planId);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Pricing plan not found.' });
      return;
    }

    const prev = ps.plans[idx];
    const nextCode =
      body.code !== undefined
        ? cleanStr(body.code, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '')
        : prev.code;
    if (!nextCode || nextCode.length < 2) {
      res.status(400).json({ ok: false, error: 'Valid plan code is required.' });
      return;
    }
    if (nextCode !== prev.code && ps.plans.some((p) => p.code.toUpperCase() === nextCode)) {
      res.status(409).json({ ok: false, error: `Plan code "${nextCode}" is already in use.` });
      return;
    }

    const nowIso = new Date().toISOString();
    const updated: PricingPlan = {
      ...prev,
      code: nextCode,
      name: body.name !== undefined ? cleanStr(body.name, 100) || prev.name : prev.name,
      tier: VALID_TIERS.has(body.tier as PlanTier) ? (body.tier as PlanTier) : prev.tier,
      tagline: body.tagline !== undefined ? cleanStr(body.tagline, 180) : prev.tagline,
      description: body.description !== undefined ? cleanStr(body.description, 500) : prev.description,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : prev.isActive,
      isPublic: typeof body.isPublic === 'boolean' ? body.isPublic : prev.isPublic,
      isFeatured: typeof body.isFeatured === 'boolean' ? body.isFeatured : prev.isFeatured,
      sortOrder: body.sortOrder !== undefined ? Math.floor(cleanNum(body.sortOrder, prev.sortOrder, 0, 9999)) : prev.sortOrder,
      currency: VALID_CURRENCIES.has(body.currency as PricingCurrency) ? (body.currency as PricingCurrency) : prev.currency,
      monthlyPrice: body.monthlyPrice !== undefined ? roundMoney(cleanNum(body.monthlyPrice, prev.monthlyPrice)) : prev.monthlyPrice,
      quarterlyPrice: body.quarterlyPrice !== undefined ? roundMoney(cleanNum(body.quarterlyPrice, prev.quarterlyPrice)) : prev.quarterlyPrice,
      halfYearlyPrice: body.halfYearlyPrice !== undefined ? roundMoney(cleanNum(body.halfYearlyPrice, prev.halfYearlyPrice)) : prev.halfYearlyPrice,
      annualPrice: body.annualPrice !== undefined ? roundMoney(cleanNum(body.annualPrice, prev.annualPrice)) : prev.annualPrice,
      includedUsers: body.includedUsers !== undefined ? Math.floor(cleanNum(body.includedUsers, prev.includedUsers, 0, 1_000_000)) : prev.includedUsers,
      maxUsers: body.maxUsers !== undefined ? Math.floor(cleanNum(body.maxUsers, prev.maxUsers, -1, 1_000_000)) : prev.maxUsers,
      pricePerExtraUserMonthly:
        body.pricePerExtraUserMonthly !== undefined
          ? roundMoney(cleanNum(body.pricePerExtraUserMonthly, prev.pricePerExtraUserMonthly))
          : prev.pricePerExtraUserMonthly,
      includedStorageGb:
        body.includedStorageGb !== undefined
          ? Math.floor(cleanNum(body.includedStorageGb, prev.includedStorageGb, 0, 10_000_000))
          : prev.includedStorageGb,
      maxStorageGb:
        body.maxStorageGb !== undefined
          ? Math.floor(cleanNum(body.maxStorageGb, prev.maxStorageGb, -1, 10_000_000))
          : prev.maxStorageGb,
      pricePerExtraStorageGbMonthly:
        body.pricePerExtraStorageGbMonthly !== undefined
          ? roundMoney(cleanNum(body.pricePerExtraStorageGbMonthly, prev.pricePerExtraStorageGbMonthly))
          : prev.pricePerExtraStorageGbMonthly,
      freeTrialDays:
        body.freeTrialDays !== undefined ? Math.floor(cleanNum(body.freeTrialDays, prev.freeTrialDays, 0, 365)) : prev.freeTrialDays,
      validityDays:
        body.validityDays !== undefined ? Math.floor(cleanNum(body.validityDays, prev.validityDays, 0, 3650)) : prev.validityDays,
      autoRenewDefault: typeof body.autoRenewDefault === 'boolean' ? body.autoRenewDefault : prev.autoRenewDefault,
      renewalReminderDays:
        body.renewalReminderDays !== undefined
          ? Math.floor(cleanNum(body.renewalReminderDays, prev.renewalReminderDays, 0, 180))
          : prev.renewalReminderDays,
      expiryGracePeriodDays:
        body.expiryGracePeriodDays !== undefined
          ? Math.floor(cleanNum(body.expiryGracePeriodDays, prev.expiryGracePeriodDays, 0, 180))
          : prev.expiryGracePeriodDays,
      includedModules: body.includedModules !== undefined ? cleanStrArray(body.includedModules, 60, 100) : prev.includedModules,
      keyFeatures: body.keyFeatures !== undefined ? cleanStrArray(body.keyFeatures, 40, 160) : prev.keyFeatures,
      restrictions: body.restrictions !== undefined ? cleanRestrictions(body.restrictions, prev.restrictions) : prev.restrictions,
      ctaLabel: body.ctaLabel !== undefined ? cleanStr(body.ctaLabel, 40) || prev.ctaLabel : prev.ctaLabel,
      contactSalesOnly: typeof body.contactSalesOnly === 'boolean' ? body.contactSalesOnly : prev.contactSalesOnly,
      internalNotes: body.internalNotes !== undefined ? cleanStr(body.internalNotes, 500) || undefined : prev.internalNotes,
      updatedAt: nowIso,
      updatedBy: actor.name,
    };

    const plans = [...ps.plans];
    plans[idx] = updated;
    plans.sort((a, b) => a.sortOrder - b.sortOrder);

    const nextPs: PricingState = { ...ps, plans, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: updated.id,
      oldValue: `${prev.code} (${prev.currency} ${prev.monthlyPrice}/mo, active=${prev.isActive}, public=${prev.isPublic})`,
      newValue: `${updated.code} (${updated.currency} ${updated.monthlyPrice}/mo, active=${updated.isActive}, public=${updated.isPublic})`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, plan: updated, pricingState: nextPs, message: `Updated plan "${updated.name}".` });
  });

  router.patch('/root-control/pricing/plans/:id/status', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const planId = cleanStr(req.params.id, 80);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const idx = ps.plans.findIndex((p) => p.id === planId);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Pricing plan not found.' });
      return;
    }
    const prev = ps.plans[idx];
    const nowIso = new Date().toISOString();
    const updated: PricingPlan = {
      ...prev,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : prev.isActive,
      isPublic: typeof body.isPublic === 'boolean' ? body.isPublic : prev.isPublic,
      updatedAt: nowIso,
      updatedBy: actor.name,
    };
    const plans = [...ps.plans];
    plans[idx] = updated;
    const nextPs: PricingState = { ...ps, plans, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: updated.id,
      oldValue: `active=${prev.isActive}, public=${prev.isPublic}`,
      newValue: `active=${updated.isActive}, public=${updated.isPublic}`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, plan: updated, pricingState: nextPs, message: `Updated visibility for "${updated.name}".` });
  });

  router.delete('/root-control/pricing/plans/:id', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const planId = cleanStr(req.params.id, 80);
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const target = ps.plans.find((p) => p.id === planId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Pricing plan not found.' });
      return;
    }
    const hasActiveSub = ps.subscriptions.some((s) => s.planId === planId && (s.status === 'ACTIVE' || s.status === 'TRIAL'));
    if (hasActiveSub) {
      res.status(409).json({
        ok: false,
        error: 'Cannot delete a plan with active or trial subscriptions. Deactivate it instead.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextPs: PricingState = {
      ...ps,
      plans: ps.plans.filter((p) => p.id !== planId),
      updatedAt: nowIso,
    };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'DELETE',
      recordRef: target.id,
      oldValue: `${target.code} (${target.name})`,
      newValue: 'DELETED',
    });
    saveErpStore(nextDb);

    res.json({ ok: true, pricingState: nextPs, message: `Deleted plan "${target.name}".` });
  });

  // Module-wise pricing
  router.put('/root-control/pricing/modules', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const items = Array.isArray(req.body?.modulePrices) ? (req.body.modulePrices as unknown[]) : null;
    if (!items) {
      res.status(400).json({ ok: false, error: 'modulePrices array is required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const normalized: ModuleAddonPrice[] = items
      .map((raw) => {
        const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const moduleKey = cleanStr(obj.moduleKey, 60);
        const moduleName = cleanStr(obj.moduleName, 120);
        if (!moduleKey || !moduleName) return null;
        return {
          moduleKey,
          moduleName,
          category: cleanStr(obj.category, 60) || 'Add-on',
          monthlyPrice: roundMoney(cleanNum(obj.monthlyPrice, 0)),
          quarterlyPrice: roundMoney(cleanNum(obj.quarterlyPrice, 0)),
          halfYearlyPrice: roundMoney(cleanNum(obj.halfYearlyPrice, 0)),
          annualPrice: roundMoney(cleanNum(obj.annualPrice, 0)),
          isActive: typeof obj.isActive === 'boolean' ? obj.isActive : true,
          updatedAt: nowIso,
        };
      })
      .filter((x): x is ModuleAddonPrice => x !== null);

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const nextPs: PricingState = { ...ps, modulePrices: normalized, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: 'MODULE_ADDON_PRICING',
      oldValue: `${ps.modulePrices.length} module price(s)`,
      newValue: `${normalized.length} module price(s) updated`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, pricingState: nextPs, message: 'Module-wise pricing saved.' });
  });

  // Additional service charges
  router.put('/root-control/pricing/services', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const items = Array.isArray(req.body?.serviceCharges) ? (req.body.serviceCharges as unknown[]) : null;
    if (!items) {
      res.status(400).json({ ok: false, error: 'serviceCharges array is required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const normalized: ServiceChargeItem[] = items
      .map((raw) => {
        const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const name = cleanStr(obj.name, 140);
        if (!name) return null;
        const bt = obj.billingType === 'MONTHLY' || obj.billingType === 'PER_UNIT' ? obj.billingType : 'ONE_TIME';
        return {
          id: cleanStr(obj.id, 60) || `svc-${crypto.randomUUID().slice(0, 8)}`,
          name,
          description: cleanStr(obj.description, 300),
          billingType: bt,
          unitLabel: cleanStr(obj.unitLabel, 60) || 'per unit',
          amount: roundMoney(cleanNum(obj.amount, 0)),
          isActive: typeof obj.isActive === 'boolean' ? obj.isActive : true,
          updatedAt: nowIso,
        };
      })
      .filter((x): x is ServiceChargeItem => x !== null);

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const nextPs: PricingState = { ...ps, serviceCharges: normalized, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: 'SERVICE_CHARGES',
      oldValue: `${ps.serviceCharges.length} service charge(s)`,
      newValue: `${normalized.length} service charge(s) updated`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, pricingState: nextPs, message: 'Additional service charges saved.' });
  });

  // Tax (GST), currency, trial & upgrade/downgrade policies
  router.put('/root-control/pricing/policies', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const prev = ps.policies;
    const nowIso = new Date().toISOString();

    const nextPolicies: PricingPolicySettings = {
      ...prev,
      defaultCurrency: VALID_CURRENCIES.has(body.defaultCurrency as PricingCurrency)
        ? (body.defaultCurrency as PricingCurrency)
        : prev.defaultCurrency,
      taxEnabled: typeof body.taxEnabled === 'boolean' ? body.taxEnabled : prev.taxEnabled,
      taxLabel: body.taxLabel !== undefined ? cleanStr(body.taxLabel, 24) || 'GST' : prev.taxLabel,
      taxPct: body.taxPct !== undefined ? roundMoney(cleanNum(body.taxPct, prev.taxPct, 0, 100)) : prev.taxPct,
      hsnSacCode: body.hsnSacCode !== undefined ? cleanStr(body.hsnSacCode, 20) : prev.hsnSacCode,
      pricesIncludeTax: typeof body.pricesIncludeTax === 'boolean' ? body.pricesIncludeTax : prev.pricesIncludeTax,
      upgradePolicy: VALID_UPGRADE_POLICIES.has(body.upgradePolicy as PricingPolicySettings['upgradePolicy'])
        ? (body.upgradePolicy as PricingPolicySettings['upgradePolicy'])
        : prev.upgradePolicy,
      downgradePolicy: VALID_DOWNGRADE_POLICIES.has(body.downgradePolicy as PricingPolicySettings['downgradePolicy'])
        ? (body.downgradePolicy as PricingPolicySettings['downgradePolicy'])
        : prev.downgradePolicy,
      allowMidCyclePlanSwitch:
        typeof body.allowMidCyclePlanSwitch === 'boolean' ? body.allowMidCyclePlanSwitch : prev.allowMidCyclePlanSwitch,
      allowSelfServiceCancellation:
        typeof body.allowSelfServiceCancellation === 'boolean'
          ? body.allowSelfServiceCancellation
          : prev.allowSelfServiceCancellation,
      cancellationNoticeDays:
        body.cancellationNoticeDays !== undefined
          ? Math.floor(cleanNum(body.cancellationNoticeDays, prev.cancellationNoticeDays, 0, 365))
          : prev.cancellationNoticeDays,
      defaultGracePeriodDays:
        body.defaultGracePeriodDays !== undefined
          ? Math.floor(cleanNum(body.defaultGracePeriodDays, prev.defaultGracePeriodDays, 0, 180))
          : prev.defaultGracePeriodDays,
      invoicePrefix: body.invoicePrefix !== undefined ? cleanStr(body.invoicePrefix, 24) || 'INV-DAPP' : prev.invoicePrefix,
      billingContactNote:
        body.billingContactNote !== undefined ? cleanStr(body.billingContactNote, 400) : prev.billingContactNote,
      updatedAt: nowIso,
      updatedBy: actor.name,
    };

    const nextPs: PricingState = { ...ps, policies: nextPolicies, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: 'PRICING_POLICIES',
      oldValue: `${prev.taxLabel} ${prev.taxPct}% (${prev.defaultCurrency}), up=${prev.upgradePolicy}, down=${prev.downgradePolicy}`,
      newValue: `${nextPolicies.taxLabel} ${nextPolicies.taxPct}% (${nextPolicies.defaultCurrency}), up=${nextPolicies.upgradePolicy}, down=${nextPolicies.downgradePolicy}`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, pricingState: nextPs, message: 'Tax, billing & upgrade/downgrade policies saved.' });
  });

  // Coupons & promotional offers
  router.post('/root-control/pricing/coupons', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = cleanStr(body.code, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const label = cleanStr(body.label, 120);
    if (code.length < 2 || label.length < 2) {
      res.status(400).json({ ok: false, error: 'Coupon code and label are required.' });
      return;
    }

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    if (ps.coupons.some((c) => c.code.toUpperCase() === code)) {
      res.status(409).json({ ok: false, error: `Coupon code "${code}" already exists.` });
      return;
    }

    const nowIso = new Date().toISOString();
    const discountType = body.discountType === 'FLAT' ? 'FLAT' : 'PERCENT';
    const maxVal = discountType === 'PERCENT' ? 100 : 10_000_000;
    const coupon: PricingCoupon = {
      id: `cpn-${crypto.randomUUID().slice(0, 8)}`,
      code,
      label,
      discountType,
      discountValue: roundMoney(cleanNum(body.discountValue, 10, 0, maxVal)),
      applicablePlanIds: cleanStrArray(body.applicablePlanIds, 30, 80),
      applicableCycles: (Array.isArray(body.applicableCycles) ? body.applicableCycles : [])
        .filter((c): c is BillingCycle => VALID_CYCLES.has(c as BillingCycle)),
      maxRedemptions: Math.floor(cleanNum(body.maxRedemptions, 0, 0, 1_000_000)),
      usedCount: 0,
      minOrderAmount: roundMoney(cleanNum(body.minOrderAmount, 0)),
      validFrom: cleanStr(body.validFrom, 40) || nowIso,
      validUntil: cleanStr(body.validUntil, 40) || new Date(Date.now() + 90 * 86400_000).toISOString(),
      isActive: typeof body.isActive === 'boolean' ? body.isActive : true,
      showPublicly: Boolean(body.showPublicly),
      updatedAt: nowIso,
    };

    const nextPs: PricingState = { ...ps, coupons: [coupon, ...ps.coupons], updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'CREATE',
      recordRef: coupon.id,
      oldValue: 'N/A',
      newValue: `Created coupon ${coupon.code} (${coupon.discountType} ${coupon.discountValue})`,
    });
    saveErpStore(nextDb);

    res.status(201).json({ ok: true, coupon, pricingState: nextPs, message: `Created coupon "${coupon.code}".` });
  });

  router.put('/root-control/pricing/coupons/:id', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const couponId = cleanStr(req.params.id, 80);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const idx = ps.coupons.findIndex((c) => c.id === couponId);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Coupon not found.' });
      return;
    }

    const prev = ps.coupons[idx];
    const discountType = body.discountType === 'FLAT' ? 'FLAT' : body.discountType === 'PERCENT' ? 'PERCENT' : prev.discountType;
    const maxVal = discountType === 'PERCENT' ? 100 : 10_000_000;
    const nowIso = new Date().toISOString();
    const updated: PricingCoupon = {
      ...prev,
      label: body.label !== undefined ? cleanStr(body.label, 120) || prev.label : prev.label,
      discountType,
      discountValue:
        body.discountValue !== undefined ? roundMoney(cleanNum(body.discountValue, prev.discountValue, 0, maxVal)) : prev.discountValue,
      applicablePlanIds: body.applicablePlanIds !== undefined ? cleanStrArray(body.applicablePlanIds, 30, 80) : prev.applicablePlanIds,
      applicableCycles:
        body.applicableCycles !== undefined && Array.isArray(body.applicableCycles)
          ? body.applicableCycles.filter((c): c is BillingCycle => VALID_CYCLES.has(c as BillingCycle))
          : prev.applicableCycles,
      maxRedemptions:
        body.maxRedemptions !== undefined ? Math.floor(cleanNum(body.maxRedemptions, prev.maxRedemptions, 0, 1_000_000)) : prev.maxRedemptions,
      minOrderAmount: body.minOrderAmount !== undefined ? roundMoney(cleanNum(body.minOrderAmount, prev.minOrderAmount)) : prev.minOrderAmount,
      validFrom: body.validFrom !== undefined ? cleanStr(body.validFrom, 40) || prev.validFrom : prev.validFrom,
      validUntil: body.validUntil !== undefined ? cleanStr(body.validUntil, 40) || prev.validUntil : prev.validUntil,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : prev.isActive,
      showPublicly: typeof body.showPublicly === 'boolean' ? body.showPublicly : prev.showPublicly,
      updatedAt: nowIso,
    };

    const coupons = [...ps.coupons];
    coupons[idx] = updated;
    const nextPs: PricingState = { ...ps, coupons, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: updated.id,
      oldValue: `${prev.code} (${prev.discountType} ${prev.discountValue}, active=${prev.isActive})`,
      newValue: `${updated.code} (${updated.discountType} ${updated.discountValue}, active=${updated.isActive})`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, coupon: updated, pricingState: nextPs, message: `Updated coupon "${updated.code}".` });
  });

  router.delete('/root-control/pricing/coupons/:id', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const couponId = cleanStr(req.params.id, 80);
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const target = ps.coupons.find((c) => c.id === couponId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Coupon not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextPs: PricingState = {
      ...ps,
      coupons: ps.coupons.filter((c) => c.id !== couponId),
      updatedAt: nowIso,
    };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'DELETE',
      recordRef: target.id,
      oldValue: target.code,
      newValue: 'DELETED',
    });
    saveErpStore(nextDb);

    res.json({ ok: true, pricingState: nextPs, message: `Deleted coupon "${target.code}".` });
  });

  // Organisation-wise customised pricing overrides
  router.put('/root-control/pricing/org-overrides/:orgId', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const orgId = cleanStr(req.params.orgId, 60).toUpperCase();
    if (!orgId) {
      res.status(400).json({ ok: false, error: 'Organisation ID is required.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const org = db.organisations.find((o) => o.organisation_id.toUpperCase() === orgId);
    const existing = ps.orgOverrides.find((o) => o.organisation_id.toUpperCase() === orgId);
    const nowIso = new Date().toISOString();

    const record: OrgPricingOverride = {
      organisation_id: org?.organisation_id || orgId,
      organisationName: org?.name || cleanStr(body.organisationName, 140) || orgId,
      planId: cleanStr(body.planId, 80) || existing?.planId || undefined,
      customMonthlyPrice: cleanNullableNum(body.customMonthlyPrice) ?? existing?.customMonthlyPrice ?? null,
      customQuarterlyPrice: cleanNullableNum(body.customQuarterlyPrice) ?? existing?.customQuarterlyPrice ?? null,
      customHalfYearlyPrice: cleanNullableNum(body.customHalfYearlyPrice) ?? existing?.customHalfYearlyPrice ?? null,
      customAnnualPrice: cleanNullableNum(body.customAnnualPrice) ?? existing?.customAnnualPrice ?? null,
      customUserLimit: cleanNullableNum(body.customUserLimit, -1, 1_000_000) ?? existing?.customUserLimit ?? null,
      customStorageGbLimit: cleanNullableNum(body.customStorageGbLimit, -1, 10_000_000) ?? existing?.customStorageGbLimit ?? null,
      customPricePerExtraUserMonthly:
        cleanNullableNum(body.customPricePerExtraUserMonthly) ?? existing?.customPricePerExtraUserMonthly ?? null,
      customPricePerExtraStorageGbMonthly:
        cleanNullableNum(body.customPricePerExtraStorageGbMonthly) ?? existing?.customPricePerExtraStorageGbMonthly ?? null,
      customDiscountPct: cleanNullableNum(body.customDiscountPct, 0, 100) ?? existing?.customDiscountPct ?? null,
      customModulesAllowed:
        body.customModulesAllowed !== undefined ? cleanStrArray(body.customModulesAllowed, 60, 100) : existing?.customModulesAllowed,
      specialTaxExemption: typeof body.specialTaxExemption === 'boolean' ? body.specialTaxExemption : Boolean(existing?.specialTaxExemption),
      contractNotes: body.contractNotes !== undefined ? cleanStr(body.contractNotes, 500) : existing?.contractNotes,
      validUntil: body.validUntil !== undefined ? cleanStr(body.validUntil, 40) || undefined : existing?.validUntil,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : true,
      updatedAt: nowIso,
      updatedBy: actor.name,
    };

    // Allow explicit null clearing when field was passed as null or ''
    if (body.customMonthlyPrice === null || body.customMonthlyPrice === '') record.customMonthlyPrice = null;
    if (body.customQuarterlyPrice === null || body.customQuarterlyPrice === '') record.customQuarterlyPrice = null;
    if (body.customHalfYearlyPrice === null || body.customHalfYearlyPrice === '') record.customHalfYearlyPrice = null;
    if (body.customAnnualPrice === null || body.customAnnualPrice === '') record.customAnnualPrice = null;
    if (body.customUserLimit === null || body.customUserLimit === '') record.customUserLimit = null;
    if (body.customStorageGbLimit === null || body.customStorageGbLimit === '') record.customStorageGbLimit = null;
    if (body.customDiscountPct === null || body.customDiscountPct === '') record.customDiscountPct = null;

    const others = ps.orgOverrides.filter((o) => o.organisation_id.toUpperCase() !== orgId);
    const nextPs: PricingState = { ...ps, orgOverrides: [record, ...others], updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: existing ? 'UPDATE' : 'CREATE',
      recordRef: record.organisation_id,
      oldValue: existing ? `Override disc=${existing.customDiscountPct ?? 0}%` : 'Standard Pricing',
      newValue: `Custom org pricing saved (mo=${record.customMonthlyPrice ?? 'default'}, disc=${record.customDiscountPct ?? 0}%)`,
    });
    saveErpStore(nextDb);

    res.json({
      ok: true,
      override: record,
      pricingState: nextPs,
      message: `Saved custom pricing override for ${record.organisation_id}.`,
    });
  });

  router.delete('/root-control/pricing/org-overrides/:orgId', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const orgId = cleanStr(req.params.orgId, 60).toUpperCase();
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const target = ps.orgOverrides.find((o) => o.organisation_id.toUpperCase() === orgId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Organisation pricing override not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextPs: PricingState = {
      ...ps,
      orgOverrides: ps.orgOverrides.filter((o) => o.organisation_id.toUpperCase() !== orgId),
      updatedAt: nowIso,
    };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'DELETE',
      recordRef: target.organisation_id,
      oldValue: 'Custom Org Override',
      newValue: 'Reverted to Standard Plan Pricing',
    });
    saveErpStore(nextDb);

    res.json({ ok: true, pricingState: nextPs, message: `Removed custom override for ${target.organisation_id}.` });
  });

  // Subscriptions & Billing History
  router.post('/root-control/pricing/subscriptions', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgId = cleanStr(body.organisation_id, 60).toUpperCase();
    const planId = cleanStr(body.planId, 80);
    const billingCycle = VALID_CYCLES.has(body.billingCycle as BillingCycle) ? (body.billingCycle as BillingCycle) : 'ANNUAL';
    const status = VALID_SUB_STATUS.has(body.status as SubscriptionStatus) ? (body.status as SubscriptionStatus) : 'ACTIVE';

    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const plan = ps.plans.find((p) => p.id === planId);
    if (!orgId || !plan) {
      res.status(400).json({ ok: false, error: 'Valid organisation_id and planId are required.' });
      return;
    }

    const org = db.organisations.find((o) => o.organisation_id.toUpperCase() === orgId);
    const orgOverride = ps.orgOverrides.find((o) => o.organisation_id.toUpperCase() === orgId && o.isActive) ?? null;
    const couponCode = cleanStr(body.couponCode, 40).toUpperCase();
    const coupon = couponCode ? ps.coupons.find((c) => c.code.toUpperCase() === couponCode) ?? null : null;
    const addonKeys = cleanStrArray(body.addonModules, 30, 60);
    const addonModules = ps.modulePrices.filter((m) => addonKeys.includes(m.moduleKey));
    const userSeats = Math.floor(cleanNum(body.userSeats, plan.includedUsers, 1, 1_000_000));
    const storageGb = Math.floor(cleanNum(body.storageGb, plan.includedStorageGb, 1, 10_000_000));

    const quote = computePlanQuote({
      plan,
      cycle: billingCycle,
      userCount: userSeats,
      storageGb,
      extraModules: addonModules,
      coupon,
      policies: ps.policies,
      orgOverride,
    });

    const now = new Date();
    const nowIso = now.toISOString();
    const renewDate = new Date(now.getTime() + BILLING_CYCLE_MONTHS[billingCycle] * 30 * 86400_000).toISOString();
    const trialEndsAt =
      status === 'TRIAL' && plan.freeTrialDays > 0
        ? new Date(now.getTime() + plan.freeTrialDays * 86400_000).toISOString()
        : undefined;

    const sub: PricingSubscription = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: org?.organisation_id || orgId,
      organisationName: org?.name || cleanStr(body.organisationName, 140) || orgId,
      planId: plan.id,
      planName: plan.name,
      tier: plan.tier,
      billingCycle,
      status,
      userSeats,
      storageGb,
      addonModules: addonKeys,
      couponCode: quote.couponApplied && coupon ? coupon.code : undefined,
      baseAmount: quote.subtotal,
      discountAmount: quote.discountAmount,
      taxAmount: quote.taxAmount,
      totalAmount: quote.totalAmount,
      currency: plan.currency,
      startedAt: nowIso,
      renewsAt: cleanStr(body.renewsAt, 40) || renewDate,
      trialEndsAt,
      expiresAt: cleanStr(body.expiresAt, 40) || undefined,
      autoRenew: typeof body.autoRenew === 'boolean' ? body.autoRenew : plan.autoRenewDefault,
      notes: cleanStr(body.notes, 400) || undefined,
      updatedAt: nowIso,
    };

    const coupons =
      quote.couponApplied && coupon
        ? ps.coupons.map((c) => (c.id === coupon.id ? { ...c, usedCount: c.usedCount + 1, updatedAt: nowIso } : c))
        : ps.coupons;

    const nextPs: PricingState = {
      ...ps,
      coupons,
      subscriptions: [sub, ...ps.subscriptions],
      updatedAt: nowIso,
    };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'CREATE',
      recordRef: sub.id,
      oldValue: 'N/A',
      newValue: `Subscription ${sub.organisation_id} -> ${sub.planName} (${sub.billingCycle}, ${sub.currency} ${sub.totalAmount})`,
    });
    saveErpStore(nextDb);

    res.status(201).json({ ok: true, subscription: sub, pricingState: nextPs, message: `Subscription created for ${sub.organisation_id}.` });
  });

  router.put('/root-control/pricing/subscriptions/:id', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const subId = cleanStr(req.params.id, 80);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const idx = ps.subscriptions.findIndex((s) => s.id === subId);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Subscription not found.' });
      return;
    }

    const prev = ps.subscriptions[idx];
    const nowIso = new Date().toISOString();
    const updated: PricingSubscription = {
      ...prev,
      status: VALID_SUB_STATUS.has(body.status as SubscriptionStatus) ? (body.status as SubscriptionStatus) : prev.status,
      billingCycle: VALID_CYCLES.has(body.billingCycle as BillingCycle) ? (body.billingCycle as BillingCycle) : prev.billingCycle,
      autoRenew: typeof body.autoRenew === 'boolean' ? body.autoRenew : prev.autoRenew,
      renewsAt: body.renewsAt !== undefined ? cleanStr(body.renewsAt, 40) || prev.renewsAt : prev.renewsAt,
      expiresAt: body.expiresAt !== undefined ? cleanStr(body.expiresAt, 40) || undefined : prev.expiresAt,
      notes: body.notes !== undefined ? cleanStr(body.notes, 400) : prev.notes,
      updatedAt: nowIso,
    };

    const subscriptions = [...ps.subscriptions];
    subscriptions[idx] = updated;
    const nextPs: PricingState = { ...ps, subscriptions, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: updated.id,
      oldValue: `status=${prev.status}, cycle=${prev.billingCycle}`,
      newValue: `status=${updated.status}, cycle=${updated.billingCycle}`,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, subscription: updated, pricingState: nextPs, message: `Updated subscription ${updated.id}.` });
  });

  router.post('/root-control/pricing/payments', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const subscriptionId = cleanStr(body.subscriptionId, 80);
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const sub = ps.subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) {
      res.status(404).json({ ok: false, error: 'Subscription not found for payment record.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const amount = roundMoney(cleanNum(body.amount, sub.baseAmount - sub.discountAmount));
    const taxAmount = roundMoney(cleanNum(body.taxAmount, sub.taxAmount));
    const totalAmount = roundMoney(amount + taxAmount);
    const status = VALID_PAY_STATUS.has(body.status as PaymentStatus) ? (body.status as PaymentStatus) : 'PAID';
    const seq = String(ps.payments.length + 1).padStart(4, '0');
    const payment: PricingPaymentRecord = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      invoiceNo: cleanStr(body.invoiceNo, 50) || `${ps.policies.invoicePrefix}-${new Date().getFullYear()}-${seq}`,
      subscriptionId: sub.id,
      organisation_id: sub.organisation_id,
      organisationName: sub.organisationName,
      amount,
      taxAmount,
      totalAmount,
      currency: sub.currency,
      paymentMethod: cleanStr(body.paymentMethod, 60) || 'Bank Transfer / NEFT',
      referenceNo: cleanStr(body.referenceNo, 100) || undefined,
      status,
      paidAt: cleanStr(body.paidAt, 40) || nowIso,
      notes: cleanStr(body.notes, 300) || undefined,
      createdAt: nowIso,
    };

    const nextPs: PricingState = {
      ...ps,
      payments: [payment, ...ps.payments],
      updatedAt: nowIso,
    };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'CREATE',
      recordRef: payment.invoiceNo,
      oldValue: 'N/A',
      newValue: `Payment ${payment.invoiceNo} (${payment.status}) ${payment.currency} ${payment.totalAmount} for ${payment.organisation_id}`,
    });
    saveErpStore(nextDb);

    res.status(201).json({ ok: true, payment, pricingState: nextPs, message: `Recorded invoice ${payment.invoiceNo}.` });
  });

  router.get('/root-control/pricing/billing-history', requireAuth, requireRootPricing, (_req: AuthedRequest, res) => {
    const ps = getPricingState(getErpStoreSync());
    res.json({
      ok: true,
      subscriptions: ps.subscriptions,
      payments: ps.payments,
      totalCollected: roundMoney(
        ps.payments.filter((p) => p.status === 'PAID').reduce((sum, p) => sum + p.totalAmount, 0)
      ),
    });
  });

  router.patch('/root-control/pricing/inquiries/:id', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const id = cleanStr(req.params.id, 80);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const db = getErpStoreSync();
    const ps = getPricingState(db);
    const idx = ps.inquiries.findIndex((q) => q.id === id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Pricing inquiry not found.' });
      return;
    }

    const prev = ps.inquiries[idx];
    const nowIso = new Date().toISOString();
    const updated: PricingInquiry = {
      ...prev,
      status: VALID_INQ_STATUS.has(body.status as PricingInquiryStatus) ? (body.status as PricingInquiryStatus) : prev.status,
      adminNotes: body.adminNotes !== undefined ? cleanStr(body.adminNotes, 500) : prev.adminNotes,
      handledBy: actor.name,
      updatedAt: nowIso,
    };

    const inquiries = [...ps.inquiries];
    inquiries[idx] = updated;
    const nextPs: PricingState = { ...ps, inquiries, updatedAt: nowIso };
    const nextDb: ErpDatabaseState = { ...db, pricingState: nextPs };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrgFor(db, actor), {
      module: 'Pricing & Billing',
      action: 'UPDATE',
      recordRef: updated.referenceId,
      oldValue: prev.status,
      newValue: updated.status,
    });
    saveErpStore(nextDb);

    res.json({ ok: true, inquiry: updated, pricingState: nextPs, message: `Updated inquiry ${updated.referenceId}.` });
  });

  router.post('/root-control/pricing/quote', requireAuth, requireRootPricing, (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const ps = getPricingState(getErpStoreSync());
    const plan = ps.plans.find((p) => p.id === cleanStr(body.planId, 80));
    if (!plan) {
      res.status(404).json({ ok: false, error: 'Pricing plan not found.' });
      return;
    }
    const cycle = VALID_CYCLES.has(body.billingCycle as BillingCycle) ? (body.billingCycle as BillingCycle) : 'ANNUAL';
    const orgId = cleanStr(body.organisation_id, 60).toUpperCase();
    const orgOverride = orgId ? ps.orgOverrides.find((o) => o.organisation_id.toUpperCase() === orgId && o.isActive) ?? null : null;
    const couponCode = cleanStr(body.couponCode, 40).toUpperCase();
    const coupon = couponCode ? ps.coupons.find((c) => c.code.toUpperCase() === couponCode) ?? null : null;
    const addonKeys = cleanStrArray(body.addonModules, 30, 60);
    const addonModules = ps.modulePrices.filter((m) => addonKeys.includes(m.moduleKey));

    const quote = computePlanQuote({
      plan,
      cycle,
      userCount: Math.floor(cleanNum(body.userCount, plan.includedUsers, 1, 1_000_000)),
      storageGb: Math.floor(cleanNum(body.storageGb, plan.includedStorageGb, 1, 10_000_000)),
      extraModules: addonModules,
      coupon,
      policies: ps.policies,
      orgOverride,
    });
    res.json({ ok: true, quote });
  });
}
